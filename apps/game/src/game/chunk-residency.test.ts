import { describe, expect, it } from 'vitest';
import type { ChunkRenderTiming } from '../chunk-renderer';
import {
  ChunkResidency,
  type ChunkResidencyOptions,
  type HorizontalBounds,
  type ResidencySource,
} from './chunk-residency';

const NO_WORK: ChunkRenderTiming = {
  meshGenerationMs: 0,
  collisionGeometryMs: 0,
  meshUpdateMs: 0,
  colliderRebuildMs: 0,
};

function point(x: number, z: number): HorizontalBounds {
  return { minX: x, maxX: x, minZ: z, maxZ: z };
}

function fixture(
  size = 256,
  chunkWidth = 16,
  layers = 1,
  simulatedBuildMs = 0,
  options: Readonly<ChunkResidencyOptions> = {},
  buildTiming: Readonly<ChunkRenderTiming> = NO_WORK,
) {
  const width = Math.ceil(size / chunkWidth);
  const allocated = new Set<string>();
  for (let z = 0; z < width; z += 1) {
    for (let x = 0; x < width; x += 1) {
      for (let y = 0; y < layers; y += 1) allocated.add(`${x},${y},${z}`);
    }
  }
  const geometry = new Map<string, number>();
  const meshes = new Map<string, number>();
  let now = 0;
  const builds: string[] = [];
  const evictions: string[] = [];
  const requestedColliders = new Set<string>();
  const activeColliders = new Set<string>();
  const colliderChanges: string[] = [];
  const source: ResidencySource = {
    hasAllocatedChunk: (key) => allocated.has(key),
    getChunks: () => {
      throw new Error('Residency scanned the entire source.');
    },
    meshChunk: () => {
      throw new Error('The fake renderer owns geometry observation.');
    },
  };
  const renderer = {
    get residentMeshCount() {
      return meshes.size;
    },
    rebuildChunk: (_source: unknown, key: string) => {
      builds.push(key);
      now += simulatedBuildMs;
      const revision = geometry.get(key) ?? 1;
      if (revision === 0) meshes.delete(key);
      else meshes.set(key, revision);
      if (requestedColliders.has(key) && revision !== 0) activeColliders.add(key);
      else activeColliders.delete(key);
      return { ...buildTiming };
    },
    removeChunk: (key: string) => {
      evictions.push(key);
      requestedColliders.delete(key);
      activeColliders.delete(key);
      meshes.delete(key);
    },
    setChunkColliderActive: (key: string, active: boolean) => {
      if (active) requestedColliders.add(key);
      else requestedColliders.delete(key);
      const wasActive = activeColliders.has(key);
      const shouldBeActive = active && (geometry.get(key) ?? 1) !== 0;
      if (shouldBeActive) activeColliders.add(key);
      else activeColliders.delete(key);
      const changed = wasActive !== shouldBeActive;
      if (!changed) return { changed: false, elapsedMs: 0 };
      colliderChanges.push(`${active ? 'on' : 'off'}:${key}`);
      return { changed: true, elapsedMs: active ? 2 : 1 };
    },
  };
  const residency = new ChunkResidency(
    source,
    renderer,
    {
      width: size,
      height: chunkWidth * layers,
      depth: size,
      chunkWidth,
    },
    () => now,
    options,
  );
  return {
    residency,
    meshes,
    builds,
    evictions,
    geometry,
    allocated,
    source,
    requestedColliders,
    activeColliders,
    colliderChanges,
  };
}

describe('ChunkResidency', () => {
  it.each([8, 16])(
    'bounds admitted work independently of world size at %i-unit chunk width',
    (chunkWidth) => {
      const camera = { minX: 70, maxX: 120, minZ: 80, maxZ: 130 };
      const smaller = fixture(256, chunkWidth, 2);
      const larger = fixture(512, chunkWidth, 2);
      smaller.residency.sync(camera, [], true);
      larger.residency.sync(camera, [], true);
      expect(smaller.meshes).toEqual(larger.meshes);
      expect(larger.meshes.size).toBeLessThan(larger.allocated.size / 4);
      expect(larger.residency.getDiagnostics().admittedChunks).toBe(larger.meshes.size);
    },
  );

  it('preloads bounded work, keeps existing chunks through camera oscillation, and evicts after moving away', () => {
    const f = fixture();
    f.residency.sync(point(1, 1), [], true);
    expect(f.meshes.size).toBe(4);
    f.residency.sync(point(17, 1), []);
    expect(f.meshes.has('0,0,0')).toBe(true);
    expect(f.meshes.has('2,0,0')).toBe(true);
    const admissions = f.builds.length;
    f.residency.sync(point(15, 1), []);
    expect(f.builds).toHaveLength(admissions);
    expect(f.evictions).toEqual([]);
    f.residency.sync(point(129, 1), []);
    // The snapped required tile must arrive immediately, plus at most four optional tiles.
    expect(f.meshes.has('8,0,0')).toBe(true);
    expect(f.builds.length - admissions).toBeLessThanOrEqual(5);
    expect(f.meshes.has('0,0,0')).toBe(false);
    expect(f.evictions).toContain('0,0,0');
  });

  it('stops optional admissions after the elapsed budget while required work completes', () => {
    const f = fixture(256, 16, 2, 3);
    f.residency.sync(point(1, 1), []);
    // Two required layers consume six milliseconds, exceeding the optional budget.
    expect(f.builds).toEqual(['0,0,0', '0,1,0']);
    f.residency.sync(point(1, 1), []);
    // The second optional layer crosses the deadline and the next column waits.
    expect(f.builds).toHaveLength(4);
    expect(f.builds.slice(2)).toEqual(['1,0,0', '1,1,0']);
    expect(f.residency.getDiagnostics().lastSyncMs).toBe(6);
  });

  it('prefetches a bounded outer ring ahead of travel and skips repeated stationary requests', () => {
    const f = fixture(512, 16, 4);
    const requests: (readonly string[])[] = [];
    f.source.prefetchChunks = (keys) => requests.push(keys);
    const initial = { minX: 100, maxX: 388, minZ: 100, maxZ: 106 };
    const forward = { ...initial, minZ: 101, maxZ: 107 };

    f.residency.sync(initial, [], true);
    f.residency.sync(forward, []);
    expect(requests).toHaveLength(2);
    expect(requests[1]).toHaveLength(64);
    expect(requests[1].every((key) => key.endsWith(',9'))).toBe(true);
    expect(requests[1].some((key) => f.meshes.has(key))).toBe(false);

    f.residency.sync(forward, []);
    expect(requests).toHaveLength(2);
    f.residency.sync(initial, []);
    expect(requests).toHaveLength(3);
    expect(requests[2]).toHaveLength(64);
    expect(requests[2].every((key) => key.endsWith(',3'))).toBe(true);
  });

  it.each([
    { motion: 1, leadingRow: 6 },
    { motion: -1, leadingRow: 1 },
  ])(
    'preloads the first intersecting leading edge during diagonal motion $motion',
    ({ motion, leadingRow }) => {
      const f = fixture(256, 16, 1, 1);
      f.residency.sync({ minX: 36, maxX: 92, minZ: 36, maxZ: 92 }, []);
      const initialBuilds = f.builds.length;
      // The Z edge reaches its next row before the X edge reaches its next column.
      // A wide camera must warm the full leading row, including its far corners.
      f.residency.sync(
        { minX: 36 + motion, maxX: 92 + motion, minZ: 36 + 2 * motion, maxZ: 92 + 2 * motion },
        [],
      );
      const preloaded = f.builds.slice(initialBuilds);
      expect(preloaded).toHaveLength(4);
      expect(preloaded.every((key) => key.endsWith(`,${leadingRow}`))).toBe(true);
      expect(f.meshes.has(`2,0,${leadingRow}`)).toBe(true);
      expect(f.meshes.has(`5,0,${leadingRow}`)).toBe(true);
    },
  );

  it('admits disjoint debris regions and avoids loading the space between them', () => {
    const f = fixture(512);
    f.residency.sync(point(32.5, 32.5), [point(8.5, 470.5), point(470.5, 8.5), point(-30, 30)], true);
    expect(f.meshes.has('0,0,29')).toBe(true);
    expect(f.meshes.has('29,0,0')).toBe(true);
    expect(f.meshes.has('14,0,14')).toBe(false);
    expect(f.meshes.size).toBeLessThan(20);
    f.residency.sync(point(32.5, 32.5), []);
    expect(f.meshes.has('0,0,29')).toBe(false);
    expect(f.meshes.has('29,0,0')).toBe(false);
  });

  it('skips absent dirty work and admits the latest geometry when revisiting a destroyed area', () => {
    const f = fixture();
    f.residency.sync(point(1, 1), [], true);
    f.geometry.set('0,0,0', 2);
    f.geometry.set('9,0,0', 5);
    f.residency.rebuildDirty(new Set(['0,0,0', '9,0,0']));
    expect(f.meshes.get('0,0,0')).toBe(2);
    expect(f.meshes.has('9,0,0')).toBe(false);
    expect(f.residency.getDiagnostics()).toMatchObject({ totalDirtyRebuilds: 1, totalSkippedDirtyChunks: 1 });
    f.residency.sync(point(145, 1), []);
    expect(f.meshes.get('9,0,0')).toBe(5);
    expect(f.meshes.has('0,0,0')).toBe(false);
    f.geometry.set('0,0,0', 7);
    f.residency.rebuildDirty(new Set(['0,0,0']));
    f.residency.sync(point(1, 1), []);
    expect(f.meshes.get('0,0,0')).toBe(7);
  });

  it('admits occluded and cleared allocated chunks once and rebuilds on dirty exposure', () => {
    const f = fixture();
    f.geometry.set('0,0,0', 0);
    f.residency.sync(point(1, 1), [], true);
    expect(f.residency.getDiagnostics().admittedChunks).toBe(f.meshes.size + 1);
    expect(f.meshes.has('0,0,0')).toBe(false);
    const admissions = f.builds.length;
    f.residency.sync(point(1, 1), []);
    expect(f.builds).toHaveLength(admissions);
    f.geometry.set('0,0,0', 2);
    f.residency.rebuildDirty(new Set(['0,0,0']));
    expect(f.meshes.get('0,0,0')).toBe(2);
    f.geometry.set('0,0,0', 0);
    f.residency.rebuildDirty(new Set(['0,0,0']));
    expect(f.meshes.has('0,0,0')).toBe(false);
    f.residency.sync(point(1, 1), []);
    expect(f.builds).toHaveLength(admissions + 2);
  });

  it('reconsiders a newly allocated dirty chunk in an already admitted column', () => {
    const f = fixture();
    f.allocated.delete('0,0,0');
    f.residency.sync(point(1, 1), [], true);
    expect(f.meshes.has('0,0,0')).toBe(false);
    f.allocated.add('0,0,0');
    f.residency.rebuildDirty(new Set(['0,0,0']));
    f.residency.sync(point(1, 1), []);
    expect(f.meshes.has('0,0,0')).toBe(true);
  });

  it('keeps a debris-free camera admission free of terrain colliders in debris mode', () => {
    const f = fixture(256, 16, 2, 0, { colliderActivation: 'manual' });
    f.residency.sync(point(1, 1), [], true);
    expect(f.meshes.size).toBeGreaterThan(0);
    expect(f.activeColliders).toEqual(new Set());
    expect(f.residency.getDiagnostics()).toMatchObject({
      totalColliderActivations: 0,
      totalColliderDeactivations: 0,
      totalRequiredAdmissions: 2,
    });
  });

  it('synchronously activates complete disjoint debris columns and retains nearby colliders', () => {
    const f = fixture(256, 16, 2, 0, { colliderActivation: 'manual' });
    f.residency.sync(point(1, 1), [point(33, 33), point(225, 225)], true);
    expect(f.activeColliders).toEqual(new Set(['2,0,2', '2,1,2', '14,0,14', '14,1,14']));
    expect(f.residency.getDiagnostics()).toMatchObject({
      totalColliderActivations: 4,
      totalColliderDeactivations: 0,
      lastColliderActivationMs: 8,
      totalColliderActivationMs: 8,
    });

    // Moving within the one-column retention margin does not churn the old shapes.
    f.residency.sync(point(1, 1), [point(49, 33), point(225, 225)]);
    expect(f.activeColliders.has('2,0,2')).toBe(true);
    expect(f.activeColliders.has('3,0,2')).toBe(true);
    expect(f.residency.getDiagnostics().totalColliderDeactivations).toBe(0);

    f.residency.sync(point(1, 1), [point(225, 225)]);
    expect([...f.activeColliders]).toEqual(['14,0,14', '14,1,14']);
    expect(f.residency.getDiagnostics()).toMatchObject({
      totalColliderDeactivations: 4,
      lastColliderDeactivationMs: 4,
      totalColliderDeactivationMs: 4,
    });
  });

  it('preserves active state through dirty rebuilds and activates newly allocated debris chunks', () => {
    const f = fixture(256, 16, 1, 0, { colliderActivation: 'manual' });
    f.allocated.delete('8,0,8');
    f.residency.sync(point(1, 1), [point(129, 129)], true);
    expect(f.activeColliders.has('8,0,8')).toBe(false);

    f.allocated.add('8,0,8');
    f.geometry.set('8,0,8', 2);
    f.residency.rebuildDirty(new Set(['8,0,8']));
    f.residency.sync(point(1, 1), [point(129, 129)]);
    expect(f.meshes.get('8,0,8')).toBe(2);
    expect(f.activeColliders.has('8,0,8')).toBe(true);

    const changes = f.colliderChanges.length;
    f.geometry.set('8,0,8', 3);
    f.residency.rebuildDirty(new Set(['8,0,8']));
    expect(f.meshes.get('8,0,8')).toBe(3);
    expect(f.activeColliders.has('8,0,8')).toBe(true);
    expect(f.colliderChanges).toHaveLength(changes);
  });

  it('tracks empty collider requests independently from actual shape transitions', () => {
    const f = fixture(256, 16, 1, 0, { colliderActivation: 'manual' });
    f.geometry.set('0,0,0', 0);
    f.residency.sync(point(1, 1), [point(1, 1)], true);
    expect(f.requestedColliders.has('0,0,0')).toBe(true);
    expect(f.activeColliders.has('0,0,0')).toBe(false);
    expect(f.residency.getDiagnostics().totalColliderActivations).toBe(0);

    // An active request survives the empty rebuild and materializes when the
    // authoritative chunk exposes geometry again.
    f.geometry.set('0,0,0', 2);
    f.residency.rebuildDirty(new Set(['0,0,0']));
    expect(f.requestedColliders.has('0,0,0')).toBe(true);
    expect(f.activeColliders.has('0,0,0')).toBe(true);

    // Rebuilding to empty removes the shape while preserving the request.
    f.geometry.set('0,0,0', 0);
    f.residency.rebuildDirty(new Set(['0,0,0']));
    expect(f.requestedColliders.has('0,0,0')).toBe(true);
    expect(f.activeColliders.has('0,0,0')).toBe(false);

    // Leaving debris coverage clears the request even though no shape remains
    // to dispose, so later geometry stays inactive until debris returns.
    f.residency.sync(point(1, 1), []);
    expect(f.requestedColliders.has('0,0,0')).toBe(false);
    expect(f.residency.getDiagnostics().totalColliderDeactivations).toBe(0);
    f.geometry.set('0,0,0', 3);
    f.residency.rebuildDirty(new Set(['0,0,0']));
    expect(f.activeColliders.has('0,0,0')).toBe(false);

    f.residency.sync(point(1, 1), [point(1, 1)]);
    expect(f.requestedColliders.has('0,0,0')).toBe(true);
    expect(f.activeColliders.has('0,0,0')).toBe(true);
    expect(f.residency.getDiagnostics().totalColliderActivations).toBe(1);
  });

  it('reports required and bounded preload construction phases separately', () => {
    const f = fixture(
      256,
      16,
      1,
      0,
      {},
      {
        meshGenerationMs: 1,
        collisionGeometryMs: 2,
        meshUpdateMs: 3,
        colliderRebuildMs: 4,
      },
    );
    f.residency.sync(point(1, 1), []);
    expect(f.residency.getDiagnostics()).toMatchObject({
      totalRequiredAdmissions: 1,
      totalPreloadAdmissions: 3,
      lastRequiredAdmission: {
        chunks: 1,
        meshGenerationMs: 1,
        collisionGeometryMs: 2,
        meshUpdateMs: 3,
        colliderRebuildMs: 4,
      },
      lastPreloadAdmission: {
        chunks: 3,
        meshGenerationMs: 3,
        collisionGeometryMs: 6,
        meshUpdateMs: 9,
        colliderRebuildMs: 12,
      },
      totalRequiredAdmission: { chunks: 1, meshGenerationMs: 1 },
      totalPreloadAdmission: { chunks: 3, meshGenerationMs: 3 },
    });
  });

  it('rejects debris collider residency when the renderer cannot activate shapes manually', () => {
    const f = fixture();
    const rendererWithoutActivation = {
      residentMeshCount: 0,
      rebuildChunk: () => NO_WORK,
      removeChunk: () => undefined,
    };
    expect(
      () =>
        new ChunkResidency(
          f.source,
          rendererWithoutActivation,
          { width: 256, height: 16, depth: 256, chunkWidth: 16 },
          () => 0,
          { colliderActivation: 'manual' },
        ),
    ).toThrow('requires manual renderer collider activation');
  });
});
