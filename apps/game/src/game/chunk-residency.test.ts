import { describe, expect, it } from 'vitest';
import type { ChunkRenderTiming } from '../chunk-renderer';
import { ChunkResidency, type HorizontalBounds, type ResidencySource } from './chunk-residency';

const NO_WORK: ChunkRenderTiming = {
  meshGenerationMs: 0,
  collisionGeometryMs: 0,
  meshUpdateMs: 0,
  colliderRebuildMs: 0,
};

function point(x: number, z: number): HorizontalBounds {
  return { minX: x, maxX: x, minZ: z, maxZ: z };
}

function fixture(size = 256, chunkWidth = 16, layers = 1, simulatedBuildMs = 0) {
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
      return NO_WORK;
    },
    removeChunk: (key: string) => {
      evictions.push(key);
      meshes.delete(key);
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
  );
  return { residency, meshes, builds, evictions, geometry, allocated };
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
});
