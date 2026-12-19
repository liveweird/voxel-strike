import { createHash } from 'node:crypto';

import { CONTRACT_FORMAT_VERSION, type SortieCommand } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import fixture from './fixtures/v190-inertial-flight-replay.json';
import { normalizedSignature, replaySignature } from './replay-signature.test-helper';
import { createSortieRuntimeFromDescriptor, restoreSortie, type SortieRuntime } from './sortie-replay';
import { latestSortieDescriptor } from './sortie-rules';

interface ExpectedCase {
  readonly generatorVersion: '1.6.0' | '1.7.0';
  readonly voxelSize: 0.5 | 0.25;
  readonly target: { readonly x: number; readonly y: number; readonly z: number };
  readonly save: Evidence;
  readonly continued: Evidence;
}

interface Evidence {
  readonly digest: string;
  readonly tick: number;
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  readonly velocity: { readonly x: number; readonly y: number; readonly z: number };
  readonly removedVoxels: number;
  readonly occupiedVoxels: number;
  readonly worldHash: number;
}

const CASES = [
  ['1.6.0', 0.5],
  ['1.7.0', 0.25],
] as const;
const BEFORE_SAVE = fixture.beforeSaveRuns as readonly Run[];
const CONTINUATION = fixture.continuationRuns as readonly Run[];

describe.each(CASES)('inertial replay generator %s', (generatorVersion, voxelSize) => {
  it('pins coast, turn, hover braking, terrain damage and exact restored continuation', () => {
    expect(fixture.provenance).toMatchObject({
      baselineRelease: 'v0.19.0',
      seed: 43,
      rulesVersion: '1.3.0',
      saveTick: 75,
      continuationTick: 180,
    });
    const expected = (fixture.cases as readonly ExpectedCase[]).find(
      (entry) => entry.generatorVersion === generatorVersion,
    );
    if (!expected) throw new Error(`Missing inertial replay fixture for ${generatorVersion}.`);

    const runtime = createSortieRuntimeFromDescriptor({
      ...latestSortieDescriptor(fixture.provenance.seed, 'standard', generatorVersion),
      rulesVersion: '1.3.0',
    });
    expect(runtime.descriptor.rulesVersion).toBe(fixture.provenance.rulesVersion);
    expect(runtime.generated.world.voxelSize).toBe(voxelSize);
    expect(runtime.generated.world.getVoxel(expected.target.x, expected.target.y, expected.target.z)).toBe(4);
    run(runtime, BEFORE_SAVE);
    expect(runtime.snapshot.combat.tick).toBe(fixture.provenance.saveTick);
    expect(Math.abs(runtime.snapshot.combat.flight.velocity.x)).toBeGreaterThan(0);
    expect(Math.abs(runtime.snapshot.combat.flight.velocity.z)).toBeGreaterThan(0);
    const saveEvidence = evidence(runtime);

    const save = runtime.getSave('2026-12-19T21:30:00Z');
    const restored = restoreSortie(save);
    expect(restored.descriptor).toEqual(runtime.descriptor);
    expect(normalizedSignature(replaySignature(restored))).toEqual(
      normalizedSignature(replaySignature(runtime)),
    );
    expect(restored.getSave(save.savedAt)).toEqual(save);

    run(runtime, CONTINUATION);
    run(restored, CONTINUATION);
    expect(runtime.snapshot.combat.tick).toBe(fixture.provenance.continuationTick);
    expect(runtime.snapshot.combat.flight.hoverActive).toBe(true);
    expect(
      Math.hypot(runtime.snapshot.combat.flight.velocity.x, runtime.snapshot.combat.flight.velocity.z),
    ).toBe(0);
    expect(runtime.removedVoxels).toBeGreaterThan(0);
    expect(runtime.generated.world.getVoxel(expected.target.x, expected.target.y, expected.target.z)).toBe(0);
    const continuedEvidence = evidence(runtime);
    expect(normalizedSignature(replaySignature(restored))).toEqual(
      normalizedSignature(replaySignature(runtime)),
    );
    expect(restored.getSave(save.savedAt)).toEqual(runtime.getSave(save.savedAt));
    expect({ save: saveEvidence, continued: continuedEvidence }).toEqual({
      save: expected.save,
      continued: expected.continued,
    });
  }, 120_000);
});

interface Run {
  readonly count: number;
  readonly input: SortieCommand['input'];
}

function run(runtime: SortieRuntime, runs: readonly Run[]): void {
  for (const { count, input } of runs) {
    for (let tick = 0; tick < count; tick += 1) step(runtime, input);
  }
}

function step(runtime: SortieRuntime, input: SortieCommand['input']): void {
  runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.snapshot.combat.flight.playerId,
    input,
  });
}

function evidence(runtime: SortieRuntime): Evidence {
  const signature = normalizedSignature(replaySignature(runtime));
  const flight = runtime.snapshot.combat.flight;
  return {
    digest: createHash('sha256').update(JSON.stringify(signature)).digest('hex'),
    tick: flight.tick,
    position: roundedVector(flight.position),
    velocity: roundedVector(flight.velocity),
    removedVoxels: runtime.removedVoxels,
    occupiedVoxels: runtime.generated.world.getStats().occupiedVoxels,
    worldHash: replaySignature(runtime).worldHash,
  };
}

function roundedVector(vector: { readonly x: number; readonly y: number; readonly z: number }) {
  return { x: round(vector.x), y: round(vector.y), z: round(vector.z) };
}

function round(value: number): number {
  return Number(value.toFixed(6));
}
