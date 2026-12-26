import { describe, expect, it } from 'vitest';

import {
  EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_FINE_GENERATOR_VERSION,
  generateSortie,
  isExpandedGenerator,
  isForestGenerator,
  isSortieGeneratorVersion,
} from '../src/index.js';

const OPERATION_VERSIONS = [
  OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
] as const;

describe('versioned installation operations', () => {
  it('registers the four biome and density identities', () => {
    expect(OPERATION_VERSIONS).toEqual(['1.40.0', '1.41.0', '1.42.0', '1.43.0']);
    for (const version of OPERATION_VERSIONS) {
      expect(isSortieGeneratorVersion(version)).toBe(true);
      expect(isExpandedGenerator(version)).toBe(true);
    }
    expect(isForestGenerator(OPERATIONS_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
    expect(isForestGenerator(OPERATIONS_FOREST_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isForestGenerator(OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION)).toBe(true);
  });

  it.each([
    [OPERATIONS_DESERT_FINE_GENERATOR_VERSION, 0],
    [OPERATIONS_DESERT_FINE_GENERATOR_VERSION, 5],
    [OPERATIONS_DESERT_FINE_GENERATOR_VERSION, 8],
    [OPERATIONS_DESERT_FINE_GENERATOR_VERSION, 11],
    [OPERATIONS_DESERT_FINE_GENERATOR_VERSION, 42],
    [OPERATIONS_DESERT_FINE_GENERATOR_VERSION, 43],
    [OPERATIONS_DESERT_FINE_GENERATOR_VERSION, 67],
    [OPERATIONS_DESERT_FINE_GENERATOR_VERSION, 0xffff_ffff],
    [OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION, 8],
    [OPERATIONS_FOREST_FINE_GENERATOR_VERSION, 42],
    [OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION, 8],
  ] as const)(
    'builds two complete playable site chains for %s seed %i',
    (version, seed) => {
      const sortie = generateSortie(seed, version);
      expect(sortie.mission.objectives).toHaveLength(4);
      expect(sortie.combat.explosives).toHaveLength(4);
      expect(sortie.installations).toHaveLength(2);
      expect(sortie.mission.biome).toBe(version === '1.42.0' || version === '1.43.0' ? 'forest' : 'desert');

      for (const site of sortie.installations ?? []) {
        const destroyId =
          site.kind === 'airfield' ? 'neutralize-airfield-defenses' : 'neutralize-base-defenses';
        const interactionId =
          site.kind === 'airfield' ? 'rescue-airfield-crew' : 'retrieve-base-intelligence';
        const destroy = sortie.mission.objectives.find(({ id }) => id === destroyId);
        const interaction = sortie.mission.objectives.find(({ id }) => id === interactionId);
        expect(destroy?.type).toBe('destroy');
        if (!destroy || destroy.type !== 'destroy') throw new Error('Expected site destroy objective.');
        expect(destroy.targetIds).toHaveLength(3);
        expect(destroy.targetIds).toContain(site.targetId);
        expect(destroy.requiredCount).toBe(3);
        expect(interaction?.type).toBe(site.kind === 'airfield' ? 'rescue' : 'retrieve');
        if (!interaction || (interaction.type !== 'rescue' && interaction.type !== 'retrieve'))
          throw new Error('Expected interaction objective.');
        expect(interaction.prerequisiteIds).toEqual([destroy.id]);

        const landmark = sortie.landmarks.find(({ objectiveId }) => objectiveId === interaction.id);
        expect(landmark?.position).toEqual(interaction.pickupPosition);
        expect(landmark?.position.x).toBeGreaterThan(site.bounds.minX);
        expect(landmark?.position.x).toBeLessThan(site.bounds.maxX);
        expect(landmark?.position.z).toBeGreaterThan(site.bounds.minZ);
        expect(landmark?.position.z).toBeLessThan(site.bounds.maxZ);
        expect(interaction.pickupPosition.x - 3.5).toBeGreaterThanOrEqual(site.bounds.minX);
        expect(interaction.pickupPosition.x + 3.5).toBeLessThanOrEqual(site.bounds.maxX);
        expect(interaction.pickupPosition.z - 3.5).toBeGreaterThanOrEqual(site.bounds.minZ);
        expect(interaction.pickupPosition.z + 3.5).toBeLessThanOrEqual(site.bounds.maxZ);
        assertFlatSupport(sortie, interaction.pickupPosition, 3.5, site.position.y);

        for (const targetId of destroy.targetIds) {
          const threat = sortie.combat.threats?.find(({ id }) => id === targetId);
          expect(threat, targetId).toBeDefined();
          expect(sortie.equipment?.[targetId], targetId).toBeDefined();
          if (targetId !== site.targetId) {
            expect(threat?.hostileWeapon).toBeDefined();
            expect(threat?.protectionClass).toBeDefined();
            expect(threat?.groundFootprintRadius).toBeDefined();
          }
        }
        for (const explosive of sortie.combat.explosives ?? []) {
          if (!site.structureIds.includes(explosive.id)) continue;
          const structure = sortie.structures.find(({ id }) => id === explosive.id);
          expect(structure).toBeDefined();
          const nearestCellDistance = Math.min(
            ...(structure?.cells ?? []).map(({ x, z }) =>
              horizontalDistance(
                {
                  x: (x + 0.5) * sortie.world.voxelSize,
                  z: (z + 0.5) * sortie.world.voxelSize,
                },
                interaction.pickupPosition,
              ),
            ),
          );
          expect(nearestCellDistance).toBeGreaterThanOrEqual(10);
        }
      }
    },
    120_000,
  );

  it('leaves the published explosive generator deterministic and unchanged by optional reservations', () => {
    const first = generateSortie(42, EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION);
    const second = generateSortie(42, EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION);
    expect(first.combat.explosives).toEqual(second.combat.explosives);
    expect(first.world.getStats()).toEqual(second.world.getStats());
  }, 120_000);

  it('repeats operation actors, objectives, props and terrain for a seed', () => {
    const first = generateSortie(42, OPERATIONS_DESERT_FINE_GENERATOR_VERSION);
    const second = generateSortie(42, OPERATIONS_DESERT_FINE_GENERATOR_VERSION);
    expect(first.mission.objectives).toEqual(second.mission.objectives);
    expect(first.combat.threats).toEqual(second.combat.threats);
    expect(first.combat.explosives).toEqual(second.combat.explosives);
    expect(first.equipment).toEqual(second.equipment);
    expect(first.world.getStats()).toEqual(second.world.getStats());
  }, 120_000);
});

function assertFlatSupport(
  sortie: ReturnType<typeof generateSortie>,
  position: Readonly<{ x: number; z: number }>,
  radius: number,
  elevation: number,
): void {
  const scale = 1 / sortie.world.voxelSize;
  for (
    let z = Math.floor((position.z - radius) * scale);
    z < Math.ceil((position.z + radius) * scale);
    z += 1
  )
    for (
      let x = Math.floor((position.x - radius) * scale);
      x < Math.ceil((position.x + radius) * scale);
      x += 1
    ) {
      expect(sortie.world.getColumnSurfaceHeight(x, z)).toBe(elevation * scale);
      expect([20, 21, 24]).not.toContain(sortie.world.getVoxel(x, elevation * scale - 1, z));
    }
}

function horizontalDistance(
  left: Readonly<{ x: number; z: number }>,
  right: Readonly<{ x: number; z: number }>,
): number {
  return Math.hypot(left.x - right.x, left.z - right.z);
}
