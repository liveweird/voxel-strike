import { CONTRACT_FORMAT_VERSION, type SortieSave, type SortieSnapshot } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { restoreSortie, type SortieRuntime } from './sortie-replay';

interface RuntimeSignature {
  snapshot: SortieSnapshot;
  removedVoxels: number;
  occupiedVoxels: number;
  worldHash: number;
}

interface LegacyFixture {
  save: SortieSave;
  atSave: RuntimeSignature;
  initial?: RuntimeSignature;
  afterIdle60?: RuntimeSignature;
}

const FIXTURES = ['active', 'partial', 'supply', 'terminal', 'failure'] as const;
const records = import.meta.glob<LegacyFixture>('./fixtures/v050-*.json', { eager: true, import: 'default' });

function fixture(name: (typeof FIXTURES)[number]): LegacyFixture {
  const record = records[`./fixtures/v050-${name}.json`];
  if (!record) throw new Error(`Missing v0.5.0 compatibility fixture ${name}`);
  return record;
}

function signature(runtime: SortieRuntime): RuntimeSignature {
  const world = runtime.generated.world;
  let hash = 0x811c9dc5;
  for (let z = 0; z < world.dimensions.z; z += 1) {
    for (let y = 0; y < world.dimensions.y; y += 1) {
      for (let x = 0; x < world.dimensions.x; x += 1) {
        hash = Math.imul(hash ^ world.getVoxel(x, y, z), 0x01000193);
      }
    }
  }
  return {
    snapshot: runtime.snapshot,
    removedVoxels: runtime.removedVoxels,
    occupiedVoxels: world.getStats().occupiedVoxels,
    worldHash: hash >>> 0,
  };
}

// Positions and velocities tolerate sub-microvoxel platform rounding. Resource counts,
// terminal ticks, objective progress and voxel occupancy retain exact comparisons.
function normalized(value: RuntimeSignature): unknown {
  return JSON.parse(
    JSON.stringify(value, (_key, item: unknown) =>
      typeof item === 'number' && !Number.isInteger(item) ? Number(item.toFixed(6)) : item,
    ),
  );
}

describe('published v0.5.0 replay compatibility', () => {
  it.each(FIXTURES)('reconstructs the %s golden state and preserves its export identity', (name) => {
    const { save, atSave } = fixture(name);
    const runtime = restoreSortie(save);
    expect(normalized(signature(runtime))).toEqual(normalized(atSave));
    expect(runtime.getSave(save.savedAt)).toEqual(save);
  });

  it('reconstructs the initial state and continues an edited sortie under its original rules', () => {
    const { save, initial, afterIdle60 } = fixture('active');
    expect(normalized(signature(restoreSortie({ ...save, lastTick: 0, commandRuns: [] })))).toEqual(
      normalized(initial!),
    );
    const runtime = restoreSortie(save);
    for (let tick = 0; tick < 60; tick += 1) {
      runtime.step({
        formatVersion: CONTRACT_FORMAT_VERSION,
        type: 'sortie-input',
        tick: runtime.snapshot.combat.tick + 1,
        playerId: save.playerId,
        input: {
          flight: {
            move: { x: 0, z: 0 },
            aim: { x: 0, z: 0 },
            hover: false,
            firePrimary: false,
            fireSecondary: false,
            interact: false,
          },
          aimPoint: null,
        },
      });
    }
    expect(normalized(signature(runtime))).toEqual(normalized(afterIdle60!));
    expect(runtime.getSave(save.savedAt)).toMatchObject({
      formatVersion: save.formatVersion,
      generatorId: save.generatorId,
      generatorVersion: save.generatorVersion,
      rulesVersion: save.rulesVersion,
      lastTick: save.lastTick + 60,
    });
  });
});
