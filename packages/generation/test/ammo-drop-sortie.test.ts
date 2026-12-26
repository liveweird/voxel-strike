import { surfaceHeight } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  AMMO_DROP_DESERT_FINE_GENERATOR_VERSION,
  COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
  generateSortie,
  isAmmoDropGenerator,
  isCountermeasuresGenerator,
  isExpandedGenerator,
} from '../src/index.js';
import type { GeneratedSortie } from '../src/types.js';

const SITE_RADIUS = 6.5;
const ROTOR_SUPPORT_RADIUS = 4.25;

describe('Expanded Desert Fine ammunition drops', () => {
  it('publishes the exact 1.65 profile identity', () => {
    expect(AMMO_DROP_DESERT_FINE_GENERATOR_VERSION).toBe('1.65.0');
    expect(isAmmoDropGenerator(AMMO_DROP_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isExpandedGenerator(AMMO_DROP_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
  });

  it.each([8, 11, 43, 0xffff_ffff])(
    'guarantees two deterministic dry, rotor-clear and reserved sites for seed %i',
    (seed) => {
      const first = generateSortie(seed, AMMO_DROP_DESERT_FINE_GENERATOR_VERSION);
      const second = generateSortie(seed, AMMO_DROP_DESERT_FINE_GENERATOR_VERSION);
      const drop = first.combat.ammoDrop;

      expect(drop).toEqual(second.combat.ammoDrop);
      expect(drop).toMatchObject({
        id: 'ammo-drop-resupply',
        radius: SITE_RADIUS,
        interactionTicks: 90,
        resources: { cannonAmmo: 100, rockets: 3 },
      });
      expect(drop?.landingSites).toHaveLength(2);
      if (seed === 8) {
        expect(drop?.landingSites).toEqual([
          { x: 50.5, y: 3, z: 52.5 },
          { x: 56.5, y: 5, z: 84.5 },
        ]);
      }
      expect(drop?.landingSites.map(({ x, z }) => ({ x, z }))).toEqual(
        ['pilot-spawn', 'sortie-extraction'].map((id) => {
          const position = first.landmarks.find((landmark) => landmark.id === id)?.position;
          return { x: position?.x, z: position?.z };
        }),
      );
      expect(distance(drop!.landingSites[0], drop!.landingSites[1])).toBeGreaterThanOrEqual(SITE_RADIUS * 2);
      for (const site of drop!.landingSites) assertSafeSite(first, site);
    },
    120_000,
  );

  it('wraps 1.61 without changing its authored world or content', () => {
    const historical = generateSortie(8, EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION);
    const current = generateSortie(8, AMMO_DROP_DESERT_FINE_GENERATOR_VERSION);
    const currentCombat = { ...current.combat };
    delete currentCombat.ammoDrop;

    expect(current.world.getStats()).toEqual(historical.world.getStats());
    expect(current.structures).toEqual(historical.structures);
    expect(current.landmarks).toEqual(historical.landmarks);
    expect(current.materials).toEqual(historical.materials);
    expect(current.equipment).toEqual(historical.equipment);
    expect(current.waterBodies).toEqual(historical.waterBodies);
    expect(current.installations).toEqual(historical.installations);
    expect(currentCombat).toEqual(historical.combat);
    expect(current.mission).toEqual({
      ...historical.mission,
      id: 'desert-sortie-v165-00000008',
      source: { ...historical.mission.source, generatorVersion: '1.65.0' },
    });
  }, 120_000);

  it('preserves the ammo-drop battlefield and ground caches in the countermeasures profile', () => {
    const historical = generateSortie(8, AMMO_DROP_DESERT_FINE_GENERATOR_VERSION);
    const version = COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION;
    const current = generateSortie(8, version);

    expect(isCountermeasuresGenerator(version)).toBe(true);
    expect(isExpandedGenerator(version)).toBe(true);
    expect(current.world.getStats()).toEqual(historical.world.getStats());
    expect(current.structures).toEqual(historical.structures);
    expect(current.combat).toEqual(historical.combat);
    expect(current.combat.supplies?.map(({ id }) => id)).toEqual(
      expect.arrayContaining(['supply-forward', 'supply-deep']),
    );
    expect(current.mission).toEqual({
      ...historical.mission,
      id: 'desert-sortie-v167-00000008',
      source: { ...historical.mission.source, generatorVersion: version },
    });
  }, 120_000);
});

function assertSafeSite(sortie: GeneratedSortie, site: Readonly<{ x: number; y: number; z: number }>): void {
  expect(site.x).toBeGreaterThanOrEqual(SITE_RADIUS);
  expect(site.z).toBeGreaterThanOrEqual(SITE_RADIUS);
  expect(site.x).toBeLessThanOrEqual(sortie.mission.worldSize.x - SITE_RADIUS);
  expect(site.z).toBeLessThanOrEqual(sortie.mission.worldSize.z - SITE_RADIUS);
  expect(site.y).toBe(surfaceHeight(sortie.world, site.x, site.z));

  const heights: number[] = [];
  for (
    let z = site.z - ROTOR_SUPPORT_RADIUS;
    z <= site.z + ROTOR_SUPPORT_RADIUS;
    z += sortie.world.voxelSize
  ) {
    for (
      let x = site.x - ROTOR_SUPPORT_RADIUS;
      x <= site.x + ROTOR_SUPPORT_RADIUS;
      x += sortie.world.voxelSize
    ) {
      heights.push(surfaceHeight(sortie.world, x, z)!);
    }
  }
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);

  for (const landmark of sortie.landmarks.filter(
    ({ id }) => id !== 'pilot-spawn' && id !== 'sortie-extraction',
  )) {
    expect(distance(site, landmark.position)).toBeGreaterThanOrEqual(SITE_RADIUS + landmark.radius);
  }
  for (const body of sortie.waterBodies ?? []) {
    for (const span of body.spans) {
      const overlaps =
        span.z + 1 >= site.z - SITE_RADIUS &&
        span.z <= site.z + SITE_RADIUS &&
        span.maxX >= site.x - SITE_RADIUS &&
        span.minX <= site.x + SITE_RADIUS;
      expect(overlaps).toBe(false);
    }
  }
}

function distance(
  left: Readonly<{ x: number; z: number }>,
  right: Readonly<{ x: number; z: number }>,
): number {
  return Math.hypot(left.x - right.x, left.z - right.z);
}
