import { describe, expect, it } from 'vitest';
import {
  validateContract,
  type FlightInput,
  type SceneryFireSnapshot,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';
import type { VoxelHit } from '@voxel-strike/voxels';

import { updateSceneryFires } from '../src/combat/scenery-fire.js';
import { DEFAULT_COMBAT_CONFIG } from '../src/combat/config.js';
import { createCombatSession } from '../src/combat/session.js';
import type {
  CombatEnvironment,
  DestructionCommit,
  SceneryFireConfig,
  SceneryFireDamage,
} from '../src/combat/types.js';

const CONFIG: SceneryFireConfig = { durationTicks: 3, maximumActive: 2 };

class FireEnvironment implements CombatEnvironment {
  readonly bounds = { minX: 0, maxX: 100, minZ: 0, maxZ: 100 };
  readonly continuations: DestructionCommit[] = [];
  surfaceHeight(): number {
    return 0;
  }
  traceTerrain(): Readonly<VoxelHit> | undefined {
    return undefined;
  }
  destroyTerrain(): DestructionCommit {
    return commit();
  }
  continueDestruction(): DestructionCommit | undefined {
    return this.continuations.shift();
  }
}

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

function command(tick: number): SortieCommand {
  return {
    formatVersion: '1.0.0',
    type: 'sortie-input',
    tick,
    playerId: 'player-one',
    input: { flight: IDLE, aimPoint: null },
  };
}

function damage(
  id: string,
  kind: SceneryFireDamage['kind'] = 'vegetation',
  position: WorldVector3 | null = { x: 10, y: 2, z: 10 },
): SceneryFireDamage {
  return { id, kind, position };
}

function commit(...sceneryFireDamage: SceneryFireDamage[]): DestructionCommit {
  return {
    center: { x: 0, y: 0, z: 0 },
    revision: 1,
    dirtyChunks: [],
    removedVoxels: [],
    fragments: [],
    pendingStructureIds: [],
    sceneryFireDamage,
  };
}

function update(
  active: SceneryFireSnapshot[],
  commits: readonly DestructionCommit[],
  tick: number,
  config: SceneryFireConfig = CONFIG,
): void {
  updateSceneryFires(active, commits, tick, config, new FireEnvironment());
}

describe('scenery fire state', () => {
  it('projects configured fires through the versioned combat snapshot', () => {
    const environment = new FireEnvironment();
    environment.continuations.push(commit(damage('tree-one')));
    const session = createCombatSession(
      {
        playerId: 'player-one',
        flightSpawn: { playerId: 'player-one', position: { x: 10, y: 10, z: 10 } },
        resources: { armor: 100, fuelTicks: 100, cannonAmmo: 0, rockets: 0 },
        resourceCapacities: { armor: 100, fuelTicks: 100, cannonAmmo: 0, rockets: 0 },
      },
      environment,
      { ...DEFAULT_COMBAT_CONFIG, sceneryFire: CONFIG },
    );

    const snapshot = session.step(command(1)).snapshot;

    expect(snapshot).toMatchObject({
      formatVersion: '3.0.0',
      sceneryFires: [{ id: 'tree-one', ignitedAtTick: 1, expiresAtTick: 4 }],
    });
    expect(validateContract('CombatSnapshot', snapshot)).toBe(true);
  });

  it('uses the last same-tick owner state and does not ignite a fully removed structure', () => {
    const active: SceneryFireSnapshot[] = [];

    update(active, [commit(damage('tree-one')), commit(damage('tree-one', 'vegetation', null))], 1);

    expect(active).toEqual([]);
  });

  it('relocates a surviving fire without refreshing its lifetime and removes a later lost anchor', () => {
    const active: SceneryFireSnapshot[] = [];
    update(active, [commit(damage('tree-one'))], 1);
    update(active, [commit(damage('tree-one', 'vegetation', { x: 12, y: 1, z: 11 }))], 2);

    expect(active).toEqual([
      {
        id: 'tree-one',
        kind: 'vegetation',
        position: { x: 12, y: 1, z: 11 },
        ignitedAtTick: 1,
        expiresAtTick: 4,
      },
    ]);

    update(active, [commit(damage('tree-one', 'vegetation', null))], 3);
    expect(active).toEqual([]);
  });

  it('admits new owners by stable identity up to the configured cap', () => {
    const active: SceneryFireSnapshot[] = [];

    update(active, [commit(damage('tree-c'), damage('tree-a'), damage('tree-b'))], 1);

    expect(active.map(({ id }) => id)).toEqual(['tree-a', 'tree-b']);
  });

  it('expires fires at their exclusive end tick and permits a fresh later ignition', () => {
    const active: SceneryFireSnapshot[] = [];
    update(active, [commit(damage('timber-one', 'timber'))], 1);
    update(active, [], 3);
    expect(active).toHaveLength(1);

    update(active, [], 4);
    expect(active).toEqual([]);

    update(active, [commit(damage('timber-one', 'timber'))], 5);
    expect(active[0]).toMatchObject({ ignitedAtTick: 5, expiresAtTick: 8 });
  });

  it('permits a face on the world edge and rejects anchors outside it', () => {
    const active: SceneryFireSnapshot[] = [];

    update(active, [commit(damage('tree-one', 'vegetation', { x: 100, y: 1, z: 2 }))], 1);
    expect(active).toHaveLength(1);
    expect(() =>
      update(active, [commit(damage('tree-one', 'vegetation', { x: 101, y: 1, z: 2 }))], 2),
    ).toThrow(/invalid surviving anchor/);
  });
});
