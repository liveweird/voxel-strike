import {
  CONTRACT_FORMAT_VERSION,
  type FlightInput,
  type SortieCommand,
  type SortieInput,
  type SortieSave,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { GENERATOR_ID, GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import {
  SORTIE_RULES_VERSION,
  MAX_REPLAY_TICKS,
  SortieRecorder,
  createSortieRuntime,
  restoreSortie,
  restoreSortieAsync,
  type SortieRuntime,
} from './sortie-replay.js';

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

function command(runtime: SortieRuntime, input: SortieInput): SortieCommand {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.generated.combat.playerId,
    input,
  };
}

function step(runtime: SortieRuntime, flight: FlightInput, aimPoint: WorldVector3 | null = null): void {
  runtime.step(command(runtime, { flight, aimPoint }));
}

function worldHash(runtime: SortieRuntime): number {
  const { world } = runtime.generated;
  let hash = 0x811c9dc5;
  for (let z = 0; z < world.dimensions.z; z += 1) {
    for (let y = 0; y < world.dimensions.y; y += 1) {
      for (let x = 0; x < world.dimensions.x; x += 1) {
        hash ^= world.getVoxel(x, y, z);
        hash = Math.imul(hash, 0x01000193);
      }
    }
  }
  return hash >>> 0;
}

describe('SortieRecorder', () => {
  it('rejects a command beyond the bounded replay budget without recording it', () => {
    const recorder = new SortieRecorder({ seed: 42, missionId: 'mission-42', playerId: 'pilot-one' });
    const record = (tick: number) =>
      recorder.record({
        formatVersion: CONTRACT_FORMAT_VERSION,
        type: 'sortie-input',
        tick,
        playerId: 'pilot-one',
        input: { flight: IDLE, aimPoint: null },
      });
    for (let tick = 1; tick <= MAX_REPLAY_TICKS; tick += 1) record(tick);
    expect(() => record(MAX_REPLAY_TICKS + 1)).toThrow(/cannot exceed/);
    expect(recorder.getSave().commandRuns).toEqual([
      { count: MAX_REPLAY_TICKS, input: { flight: IDLE, aimPoint: null } },
    ]);
  });
  it('compresses equal canonical inputs and returns defensive save copies', () => {
    const recorder = new SortieRecorder({ seed: 42, missionId: 'mission-42', playerId: 'pilot-one' });
    const record = (tick: number, flight: FlightInput): void => {
      recorder.record({
        formatVersion: CONTRACT_FORMAT_VERSION,
        type: 'sortie-input',
        tick,
        playerId: 'pilot-one',
        input: { flight, aimPoint: null },
      });
    };
    record(1, IDLE);
    record(2, { ...IDLE });
    record(3, { ...IDLE, hover: true });

    const save = recorder.getSave('2026-12-19T03:00:00Z');
    expect(save).toMatchObject({
      formatVersion: CONTRACT_FORMAT_VERSION,
      generatorId: GENERATOR_ID,
      generatorVersion: GENERATOR_VERSION,
      rulesVersion: SORTIE_RULES_VERSION,
      seed: 42,
      missionId: 'mission-42',
      playerId: 'pilot-one',
      lastTick: 3,
      commandRuns: [{ count: 2 }, { count: 1 }],
    });

    save.commandRuns[0]!.input.flight.move.x = 1;
    expect(recorder.getSave('2026-12-19T03:00:01Z').commandRuns[0]!.input.flight.move.x).toBe(0);
  });

  it('does not record a command rejected by the authoritative session', () => {
    const runtime = createSortieRuntime(7);
    const invalid = command(runtime, { flight: IDLE, aimPoint: null });
    invalid.playerId = 'other-pilot';

    expect(() => runtime.step(invalid)).toThrow(/player/i);
    expect(runtime.snapshot.combat.tick).toBe(0);
  });

  it('exposes only read capabilities and detached or immutable data', () => {
    const runtime = createSortieRuntime(17);
    const exposed = runtime as unknown as Record<string, unknown>;
    const world = runtime.generated.world as unknown as Record<string, unknown>;
    const terrain = runtime.terrain as unknown as Record<string, unknown>;
    expect(exposed.recorder).toBeUndefined();
    expect(exposed.session).toBeUndefined();
    expect(exposed.combat).toBeUndefined();
    expect(world.applyEdits).toBeUndefined();
    expect(terrain.destroyTerrain).toBeUndefined();
    expect(terrain.continueDestruction).toBeUndefined();
    expect(() => {
      (runtime as unknown as { generated: unknown }).generated = {};
    }).toThrow();

    const before = runtime.snapshot;
    before.combat.resources.armor = 0;
    expect(runtime.snapshot.combat.resources.armor).toBeGreaterThan(0);
    expect(() => {
      (runtime.generated.mission as { id: string }).id = 'changed';
    }).toThrow();
    expect(runtime.generated.mission.id).not.toBe('changed');

    const save = runtime.getSave('2026-12-19T03:10:00Z');
    save.missionId = 'changed';
    expect(runtime.getSave('2026-12-19T03:10:01Z').missionId).not.toBe('changed');
    const stats = runtime.generated.world.getStats();
    (stats.dimensions as { x: number }).x = 1;
    expect(runtime.generated.world.getStats().dimensions.x).toBeGreaterThan(1);
  });
});

describe('sortie restoration', () => {
  it('cancels asynchronous reconstruction between replay batches', async () => {
    const original = createSortieRuntime(7);
    for (let tick = 0; tick < 240; tick += 1) step(original, IDLE);
    const controller = new AbortController();
    const progress: number[] = [];
    await expect(
      restoreSortieAsync(
        original.getSave(),
        (completed) => {
          progress.push(completed);
          controller.abort();
        },
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(progress).toEqual([120]);
  });
  it('restores in bounded batches and reports replay progress without changing the result', async () => {
    const original = createSortieRuntime(42);
    for (let tick = 0; tick < 130; tick += 1) step(original, IDLE);
    const progress: number[] = [];
    const restored = await restoreSortieAsync(original.getSave(), (completed, total) => {
      expect(total).toBe(130);
      progress.push(completed);
    });
    expect(progress).toEqual([120, 130]);
    expect(restored.snapshot).toEqual(original.snapshot);
  });
  it('reconstructs authoritative resources and voxel edits, then continues recording', () => {
    const original = createSortieRuntime(91);
    const start = original.snapshot.combat.flight.position;
    const targetX = Math.min(original.generated.world.dimensions.x - 2, Math.floor(start.x) + 10);
    const targetZ = Math.floor(start.z);
    const surface = original.terrain.surfaceHeight(targetX + 0.5, targetZ + 0.5) ?? 1;
    const aimPoint = { x: targetX + 0.5, y: surface - 0.25, z: targetZ + 0.5 };
    for (let tick = 0; tick < 24; tick += 1) {
      step(original, { ...IDLE, fireSecondary: true }, aimPoint);
    }
    expect(original.removedVoxels).toBeGreaterThan(0);

    const save = original.getSave('2026-12-19T03:15:00Z');
    const restored = restoreSortie(structuredClone(save));
    expect(restored.snapshot).toEqual(original.snapshot);
    expect(restored.removedVoxels).toBe(original.removedVoxels);
    expect(restored.generated.world.getStats()).toEqual(original.generated.world.getStats());
    expect(worldHash(restored)).toBe(worldHash(original));

    step(restored, IDLE);
    const appended = restored.getSave('2026-12-19T03:16:00Z');
    expect(appended.lastTick).toBe(save.lastTick + 1);
    expect(appended.commandRuns.slice(0, -1)).toEqual(save.commandRuns);
    expect(appended.commandRuns.at(-1)).toEqual({
      count: 1,
      input: { flight: IDLE, aimPoint: null },
    });
  });

  it.each([
    ['generator id', { generatorId: 'other-generator' }],
    ['generator version', { generatorVersion: '9.0.0' }],
    ['rules version', { rulesVersion: '9.0.0' }],
    ['mission identity', { missionId: 'other-mission' }],
    ['player identity', { playerId: 'other-pilot' }],
  ])('rejects a save with the wrong %s', (_label, change) => {
    const runtime = createSortieRuntime(5);
    const save = { ...runtime.getSave('2026-12-19T03:20:00Z'), ...change };
    expect(() => restoreSortie(save)).toThrow();
  });

  it('rejects malformed, noncanonical and post-terminal command streams', () => {
    expect(() => restoreSortie({})).toThrow();

    const runtime = createSortieRuntime(42);
    step(runtime, IDLE);
    const base = runtime.getSave('2026-12-19T03:30:00Z');
    const duplicateRuns: SortieSave = {
      ...base,
      lastTick: 2,
      commandRuns: [base.commandRuns[0]!, base.commandRuns[0]!],
    };
    expect(() => restoreSortie(duplicateRuns)).toThrow(/must merge/);

    // Enter a defense perimeter through the normal flight path, so terminal replay is
    // verified without running the entire six-minute fuel timer in a unit test.
    const target = runtime.snapshot.combat.threats.find(({ id }) => id === 'turret-north')!.position;
    for (let tick = 0; tick < 2400 && runtime.snapshot.status === 'active'; tick += 1) {
      const { position } = runtime.snapshot.combat.flight;
      const dx = target.x - position.x;
      const dz = target.z - position.z;
      const distance = Math.hypot(dx, dz);
      const move = distance > 12 ? { x: dx / distance, z: dz / distance } : { x: 0, z: 0 };
      step(runtime, { ...IDLE, move });
    }
    expect(runtime.snapshot.status).toBe('failed');
    const terminalSave = runtime.getSave();
    expect(restoreSortie(terminalSave).snapshot).toEqual(runtime.snapshot);
    const pastTerminal = structuredClone(terminalSave);
    pastTerminal.lastTick += 1;
    const lastRun = pastTerminal.commandRuns.at(-1)!;
    if (lastRun.input.flight.move.x === 0 && lastRun.input.flight.move.z === 0) lastRun.count += 1;
    else pastTerminal.commandRuns.push({ count: 1, input: { flight: IDLE, aimPoint: null } });
    expect(() => restoreSortie(pastTerminal)).toThrow(/terminal sortie tick/);
  }, 30_000);
});
