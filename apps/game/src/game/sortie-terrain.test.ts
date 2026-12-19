import {
  CONTRACT_FORMAT_VERSION,
  validateContract,
  type FlightInput,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { generateSortie } from '@voxel-strike/generation';
import { createCombatSession, createSortieSession, findWeaponImpact } from '@voxel-strike/simulation';
import { VoxelWorld, type StructureDefinition } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import { SORTIE_COMBAT_CONFIG } from './sortie-config';
import { SortieTerrain } from './sortie-terrain';

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

function command(tick: number, flight: FlightInput, aimPoint: WorldVector3 | null): SortieCommand {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick,
    playerId: 'pilot-one',
    input: { flight, aimPoint },
  };
}

function direction(from: WorldVector3, to: WorldVector3, scale = 1): { x: number; z: number } {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  if (distance === 0) return { x: 0, z: 0 };
  return { x: (dx / distance) * scale, z: (dz / distance) * scale };
}

describe('authoritative sortie integration', () => {
  it('updates committed blast and collapse occupancy before rendering and sightlines', () => {
    const world = new VoxelWorld({
      dimensions: { x: 32, y: 16, z: 16 },
      materials: [
        {
          formatVersion: CONTRACT_FORMAT_VERSION,
          id: 1,
          key: 'test-sand',
          solid: true,
          blastResistance: 0,
          color: { r: 0.6, g: 0.5, b: 0.3, a: 1 },
        },
      ],
    });
    const foundation = { x: 15, y: 0, z: 5 };
    const structures: StructureDefinition[] = [
      {
        id: 'bridge',
        cells: [
          { x: 15, y: 1, z: 5 },
          { x: 15, y: 2, z: 5 },
          { x: 16, y: 2, z: 5 },
        ],
      },
    ];
    world.applyEdits(
      [foundation, ...structures[0]!.cells].map((coordinate) => ({ coordinate, materialId: 1 })),
    );
    const terrain = new SortieTerrain(world, structures);
    const before = terrain.meshChunk('1,0,0');
    expect(terrain.traceTerrain({ x: 16.5, y: 4, z: 5.5 }, { x: 16.5, y: 0, z: 5.5 })).toBeDefined();
    const commit = terrain.destroyTerrain({ center: { x: 15.5, y: 0.5, z: 5.5 }, radius: 0.6, strength: 1 });
    expect(commit.removedVoxels).toHaveLength(4);
    expect(commit.fragments).toHaveLength(1);
    expect(commit.dirtyChunks).toEqual(['0,0,0', '1,0,0']);
    expect(before.indices.length).toBeGreaterThan(0);
    expect(terrain.meshChunk('1,0,0').indices).toHaveLength(0);
    expect(terrain.traceTerrain({ x: 16.5, y: 4, z: 5.5 }, { x: 16.5, y: 0, z: 5.5 })).toBeUndefined();
    expect(terrain.continueDestruction()).toBeUndefined();
  });

  it.each([0, 42, 0xffff_ffff])(
    'completes seed %i using only fixed-tick flight, weapon and interaction commands',
    (seed) => {
      const generated = generateSortie(seed);
      const terrain = new SortieTerrain(generated.world, generated.structures);
      const combat = createCombatSession(generated.combat, terrain, SORTIE_COMBAT_CONFIG);
      const session = createSortieSession(generated.mission, combat, terrain);
      let snapshot = session.getSnapshot();
      for (let tick = 1; tick <= 9_000 && snapshot.status === 'active'; tick += 1) {
        const position = snapshot.combat.flight.position;
        const liveThreats = snapshot.combat.threats.filter(({ armor }) => armor > 0);
        const threat = liveThreats.sort(
          (a, b) =>
            Math.hypot(a.position.x - position.x, a.position.z - position.z) -
            Math.hypot(b.position.x - position.x, b.position.z - position.z),
        )[0];
        const input = { ...IDLE };
        let aimPoint: WorldVector3 | null = null;
        if (threat) {
          const distance = Math.hypot(threat.position.x - position.x, threat.position.z - position.z);
          aimPoint = threat.position;
          input.aim = direction(position, aimPoint);
          if (distance > 30) input.move = direction(position, threat.position);
          if (distance < 14) input.move = direction(threat.position, position);
          const muzzle = { ...position, y: position.y + SORTIE_COMBAT_CONFIG.muzzleOffsetY };
          const impact = findWeaponImpact(terrain, muzzle, threat.position, snapshot.combat.threats);
          if (distance < 55) {
            input.firePrimary = true;
            input.fireSecondary = distance > 12 && (impact?.kind === 'terrain' || threat.armor >= 50);
            if (impact?.kind === 'terrain' && distance > 14)
              input.move = direction(position, threat.position);
          }
        } else {
          const pending = generated.mission.objectives.find(
            (objective) =>
              objective.type !== 'destroy' &&
              snapshot.objectives.find(({ id }) => id === objective.id)?.status !== 'complete',
          );
          const target =
            pending && pending.type !== 'destroy'
              ? pending.pickupPosition
              : generated.mission.extractionPosition;
          const distance = Math.hypot(target.x - position.x, target.z - position.z);
          input.hover = distance < 15;
          input.move = direction(position, target, input.hover ? Math.min(1, distance / 4) : 1);
          input.interact = input.hover;
        }
        snapshot = session.step(command(tick, input, aimPoint)).snapshot;
      }
      expect(
        snapshot.status,
        JSON.stringify({
          tick: snapshot.combat.tick,
          position: snapshot.combat.flight.position,
          resources: snapshot.combat.resources,
          objectives: snapshot.objectives,
          threats: snapshot.combat.threats,
        }),
      ).toBe('succeeded');
      expect(validateContract('SortieSnapshot', snapshot)).toBe(true);
    },
    30_000,
  );
});
