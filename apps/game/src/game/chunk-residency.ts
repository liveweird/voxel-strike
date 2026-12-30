import { chunkKey, parseChunkKey, type ChunkKey } from '@voxel-strike/voxels';
import type { ChunkGeometrySource, ChunkRenderTiming } from '../chunk-renderer';
import { MAX_TERRAIN_PREFETCH_KEYS } from './terrain-prefetch';

export interface HorizontalBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

interface ResidencyGrid {
  /** Physical width/depth of the complete authoritative world. */
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly chunkWidth: number;
}

export interface ResidencySource extends ChunkGeometrySource {
  hasAllocatedChunk(key: ChunkKey): boolean;
  prefetchChunks?(keys: readonly ChunkKey[]): void;
}

interface ResidencyRenderer {
  rebuildChunk(source: ChunkGeometrySource, key: ChunkKey): ChunkRenderTiming;
  removeChunk(key: ChunkKey): void;
  setChunkColliderActive?(key: ChunkKey, active: boolean): Readonly<{ changed: boolean; elapsedMs: number }>;
  readonly residentMeshCount: number;
}

export interface ChunkResidencyOptions {
  /**
   * Keep terrain colliders only around physical debris. The renderer must use
   * manual collider activation when this policy is selected.
   */
  readonly colliderActivation?: 'eager' | 'manual';
}

export interface ResidencyConstructionTiming extends ChunkRenderTiming {
  chunks: number;
}

export interface ResidencyDiagnostics {
  readonly admittedChunks: number;
  readonly residentMeshes: number;
  readonly peakAdmittedChunks: number;
  readonly totalAdmissions: number;
  readonly totalEvictions: number;
  readonly totalDirtyRebuilds: number;
  readonly totalSkippedDirtyChunks: number;
  readonly totalRequiredAdmissions: number;
  readonly totalPreloadAdmissions: number;
  readonly totalColliderActivations: number;
  readonly totalColliderDeactivations: number;
  readonly lastRequiredAdmission: Readonly<ResidencyConstructionTiming>;
  readonly totalRequiredAdmission: Readonly<ResidencyConstructionTiming>;
  readonly lastPreloadAdmission: Readonly<ResidencyConstructionTiming>;
  readonly totalPreloadAdmission: Readonly<ResidencyConstructionTiming>;
  readonly lastColliderActivationMs: number;
  readonly totalColliderActivationMs: number;
  readonly lastColliderDeactivationMs: number;
  readonly totalColliderDeactivationMs: number;
  readonly initialAdmissionMs: number;
  readonly lastSyncMs: number;
  readonly peakSyncMs: number;
  readonly totalSyncMs: number;
}

interface ChunkRange {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

interface ResidentColumn {
  readonly keys: Set<ChunkKey>;
  nextLayer: number;
}

interface AdmissionResult {
  readonly count: number;
  readonly timing: ResidencyConstructionTiming;
}

interface PrioritizedColumn {
  readonly column: number;
  readonly entry: number;
  readonly distance: number;
}

const PRELOAD_CHUNKS = 1;
const RETENTION_CHUNKS = 2;
// Preloaded meshes can read one additional chunk of neighbors for face culling.
const PREFETCH_CHUNKS = 3;
const PRELOAD_PER_FRAME = 4;
const PRELOAD_FRAME_BUDGET_MS = 4;

/**
 * Owns derived terrain admission only. A complete chunk column is resident when
 * it intersects the camera/caster footprint or a live physical debris region.
 * Authoritative edits never depend on the admitted set.
 */
export class ChunkResidency {
  readonly #admitted = new Set<ChunkKey>();
  readonly #residentColumns = new Map<number, ResidentColumn>();
  readonly #columnsX: number;
  readonly #columnsZ: number;
  readonly #layers: number;
  readonly #colliderResidency: 'eager' | 'debris';
  readonly #requestedColliderKeys = new Set<ChunkKey>();
  #peakAdmittedChunks = 0;
  #totalAdmissions = 0;
  #totalEvictions = 0;
  #totalDirtyRebuilds = 0;
  #totalSkippedDirtyChunks = 0;
  #totalRequiredAdmissions = 0;
  #totalPreloadAdmissions = 0;
  #totalColliderActivations = 0;
  #totalColliderDeactivations = 0;
  #lastRequiredAdmission = emptyConstructionTiming();
  #totalRequiredAdmission = emptyConstructionTiming();
  #lastPreloadAdmission = emptyConstructionTiming();
  #totalPreloadAdmission = emptyConstructionTiming();
  #lastColliderActivationMs = 0;
  #totalColliderActivationMs = 0;
  #lastColliderDeactivationMs = 0;
  #totalColliderDeactivationMs = 0;
  #initialAdmissionMs = 0;
  #lastSyncMs = 0;
  #peakSyncMs = 0;
  #totalSyncMs = 0;
  #previousCameraCenter: { x: number; z: number } | undefined;
  #prefetchDirection: number | undefined;
  #prefetchRegion: string | undefined;

  constructor(
    private readonly source: ResidencySource,
    private readonly renderer: ResidencyRenderer,
    private readonly grid: ResidencyGrid,
    private readonly now: () => number = () => performance.now(),
    options: Readonly<ChunkResidencyOptions> = {},
  ) {
    if (![grid.width, grid.height, grid.depth, grid.chunkWidth].every((n) => Number.isFinite(n) && n > 0)) {
      throw new RangeError('Residency requires positive finite physical world and chunk dimensions.');
    }
    this.#columnsX = Math.ceil(grid.width / grid.chunkWidth);
    this.#columnsZ = Math.ceil(grid.depth / grid.chunkWidth);
    this.#layers = Math.ceil(grid.height / grid.chunkWidth);
    this.#colliderResidency = options.colliderActivation === 'manual' ? 'debris' : 'eager';
    if (this.#colliderResidency === 'debris' && renderer.setChunkColliderActive === undefined) {
      throw new RangeError('Debris collider residency requires manual renderer collider activation.');
    }
  }

  /**
   * Required columns are always admitted before the next physics/render step.
   * The outer camera ring is warm-up work, limited per frame after deployment.
   * Existing columns in a second ring survive small camera oscillations.
   */
  sync(camera: HorizontalBounds, debris: readonly HorizontalBounds[], initial = false): void {
    const startedAt = this.now();
    this.#lastRequiredAdmission = emptyConstructionTiming();
    this.#lastPreloadAdmission = emptyConstructionTiming();
    this.#lastColliderActivationMs = 0;
    this.#lastColliderDeactivationMs = 0;
    const required = new Set<number>();
    this.#addColumns(required, camera);
    for (const bounds of debris) this.#addColumns(required, bounds);

    const preload = new Set<number>();
    this.#addColumns(preload, expand(camera, this.grid.chunkWidth * PRELOAD_CHUNKS));
    const retention = new Set(required);
    this.#addColumns(retention, expand(camera, this.grid.chunkWidth * RETENTION_CHUNKS));
    for (const bounds of debris) this.#addColumns(retention, expand(bounds, this.grid.chunkWidth));

    // Required admissions are unbudgeted, including after a camera snap or resize.
    for (const column of required) {
      const admission = this.#admitColumn(column, Number.POSITIVE_INFINITY);
      this.#recordRequiredAdmission(admission);
    }
    const center = { x: (camera.minX + camera.maxX) / 2, z: (camera.minZ + camera.maxZ) / 2 };
    const previous = this.#previousCameraCenter ?? center;
    this.#previousCameraCenter = center;
    const distance = Math.hypot(center.x - previous.x, center.z - previous.z);
    const lead = distance > 0 ? this.grid.chunkWidth / distance : 0;
    const predicted = {
      x: center.x + (center.x - previous.x) * lead,
      z: center.z + (center.z - previous.z) * lead,
    };
    // Prioritize optional work in the direction the camera is traveling. Avoid
    // rescanning completed columns and bound both the count and elapsed time.
    const motion = { x: center.x - previous.x, z: center.z - previous.z };
    this.#prefetchPages(camera, retention, center, motion);
    const pending = [...preload]
      .filter(
        (column) => !required.has(column) && this.#residentColumns.get(column)?.nextLayer !== this.#layers,
      )
      .map((column) => ({
        column,
        entry: this.#cameraEntryTime(column, camera, motion),
        distance: this.#distanceSquared(column, predicted),
      }));
    pending.sort(comparePriority);
    let remainingPreload = initial ? Number.POSITIVE_INFINITY : PRELOAD_PER_FRAME;
    const deadline = initial ? Number.POSITIVE_INFINITY : startedAt + PRELOAD_FRAME_BUDGET_MS;
    for (const { column } of pending) {
      if (remainingPreload <= 0 || this.now() >= deadline) break;
      const admission = this.#admitColumn(column, remainingPreload, deadline);
      remainingPreload -= admission.count;
      this.#recordPreloadAdmission(admission);
    }

    if (this.#colliderResidency === 'debris') this.#syncDebrisColliders(debris);

    this.#peakAdmittedChunks = Math.max(this.#peakAdmittedChunks, this.#admitted.size);
    for (const [column, resident] of this.#residentColumns) {
      if (retention.has(column)) continue;
      for (const key of resident.keys) {
        this.#setColliderActive(key, false);
        this.renderer.removeChunk(key);
        this.#admitted.delete(key);
        this.#totalEvictions += 1;
      }
      this.#residentColumns.delete(column);
    }
    this.#lastSyncMs = this.now() - startedAt;
    this.#peakSyncMs = Math.max(this.#peakSyncMs, this.#lastSyncMs);
    this.#totalSyncMs += this.#lastSyncMs;
    if (initial) this.#initialAdmissionMs = this.#lastSyncMs;
  }

  /** Rebuilds the union of dirty resident chunks before the next physics step. */
  rebuildDirty(dirtyChunks: ReadonlySet<ChunkKey>): ChunkRenderTiming {
    const total: ChunkRenderTiming = {
      meshGenerationMs: 0,
      collisionGeometryMs: 0,
      meshUpdateMs: 0,
      colliderRebuildMs: 0,
    };
    for (const key of dirtyChunks) {
      if (!this.#admitted.has(key)) {
        this.#totalSkippedDirtyChunks += 1;
        // A newly allocated chunk in an already scanned column must be visible
        // on the next sync. Unallocated neighbors of an edit need no meshing.
        if (this.source.hasAllocatedChunk(key)) {
          const coordinate = parseChunkKey(key);
          const column =
            coordinate && this.#residentColumns.get(coordinate.x + coordinate.z * this.#columnsX);
          if (column) column.nextLayer = 0;
        }
        continue;
      }
      const timing = this.renderer.rebuildChunk(this.source, key);
      total.meshGenerationMs += timing.meshGenerationMs;
      total.collisionGeometryMs += timing.collisionGeometryMs;
      total.meshUpdateMs += timing.meshUpdateMs;
      total.colliderRebuildMs += timing.colliderRebuildMs;
      this.#totalDirtyRebuilds += 1;
    }
    return total;
  }

  getDiagnostics(): ResidencyDiagnostics {
    return {
      admittedChunks: this.#admitted.size,
      residentMeshes: this.renderer.residentMeshCount,
      peakAdmittedChunks: this.#peakAdmittedChunks,
      totalAdmissions: this.#totalAdmissions,
      totalEvictions: this.#totalEvictions,
      totalDirtyRebuilds: this.#totalDirtyRebuilds,
      totalSkippedDirtyChunks: this.#totalSkippedDirtyChunks,
      totalRequiredAdmissions: this.#totalRequiredAdmissions,
      totalPreloadAdmissions: this.#totalPreloadAdmissions,
      totalColliderActivations: this.#totalColliderActivations,
      totalColliderDeactivations: this.#totalColliderDeactivations,
      lastRequiredAdmission: { ...this.#lastRequiredAdmission },
      totalRequiredAdmission: { ...this.#totalRequiredAdmission },
      lastPreloadAdmission: { ...this.#lastPreloadAdmission },
      totalPreloadAdmission: { ...this.#totalPreloadAdmission },
      lastColliderActivationMs: this.#lastColliderActivationMs,
      totalColliderActivationMs: this.#totalColliderActivationMs,
      lastColliderDeactivationMs: this.#lastColliderDeactivationMs,
      totalColliderDeactivationMs: this.#totalColliderDeactivationMs,
      initialAdmissionMs: this.#initialAdmissionMs,
      lastSyncMs: this.#lastSyncMs,
      peakSyncMs: this.#peakSyncMs,
      totalSyncMs: this.#totalSyncMs,
    };
  }

  #admitColumn(column: number, limit: number, deadline = Number.POSITIVE_INFINITY): AdmissionResult {
    let resident = this.#residentColumns.get(column);
    if (!resident) {
      resident = { keys: new Set(), nextLayer: 0 };
      this.#residentColumns.set(column, resident);
    }
    if (resident.nextLayer === this.#layers) return { count: 0, timing: emptyConstructionTiming() };
    const x = column % this.#columnsX;
    const z = Math.floor(column / this.#columnsX);
    let admitted = 0;
    const timing = emptyConstructionTiming();
    while (resident.nextLayer < this.#layers && admitted < limit && this.now() < deadline) {
      const key = chunkKey({ x, y: resident.nextLayer, z });
      if (!this.#admitted.has(key) && this.source.hasAllocatedChunk(key)) {
        addTiming(timing, this.renderer.rebuildChunk(this.source, key));
        // An allocated but fully occluded/empty chunk can have no renderer view.
        // It stays admitted so future dirty edits rebuild its newly exposed faces.
        this.#admitted.add(key);
        resident.keys.add(key);
        this.#totalAdmissions += 1;
        admitted += 1;
      }
      resident.nextLayer += 1;
    }
    timing.chunks = admitted;
    return { count: admitted, timing };
  }

  #recordRequiredAdmission(admission: AdmissionResult): void {
    this.#totalRequiredAdmissions += admission.count;
    addTiming(this.#lastRequiredAdmission, admission.timing);
    addTiming(this.#totalRequiredAdmission, admission.timing);
  }

  #recordPreloadAdmission(admission: AdmissionResult): void {
    this.#totalPreloadAdmissions += admission.count;
    addTiming(this.#lastPreloadAdmission, admission.timing);
    addTiming(this.#totalPreloadAdmission, admission.timing);
  }

  #prefetchPages(
    camera: HorizontalBounds,
    retention: ReadonlySet<number>,
    center: { x: number; z: number },
    motion: { x: number; z: number },
  ): void {
    if (!this.source.prefetchChunks) return;
    if (Number.isFinite(motion.x) && Number.isFinite(motion.z) && (motion.x !== 0 || motion.z !== 0)) {
      this.#prefetchDirection = Math.atan2(motion.z, motion.x);
    }
    // Retain the last heading while stationary and refresh when column coverage
    // or the direction octant changes.
    const octant =
      this.#prefetchDirection === undefined
        ? undefined
        : (Math.round((this.#prefetchDirection * 4) / Math.PI) + 8) % 8;
    const halo = this.#chunkRange(expand(camera, this.grid.chunkWidth * RETENTION_CHUNKS));
    const outer = this.#chunkRange(expand(camera, this.grid.chunkWidth * PREFETCH_CHUNKS));
    const region = outer
      ? [
          outer.minX,
          outer.maxX,
          outer.minZ,
          outer.maxZ,
          halo?.minX,
          halo?.maxX,
          halo?.minZ,
          halo?.maxZ,
          octant,
        ].join(',')
      : '';
    if (region === this.#prefetchRegion) return;
    this.#prefetchRegion = region;

    const keys: ChunkKey[] = [];
    if (outer) {
      const angle = this.#prefetchDirection;
      const direction = angle === undefined ? { x: 0, z: 0 } : { x: Math.cos(angle), z: Math.sin(angle) };
      const lead = this.grid.chunkWidth * PREFETCH_CHUNKS;
      const predicted = { x: center.x + direction.x * lead, z: center.z + direction.z * lead };
      const pending: PrioritizedColumn[] = [];
      for (let z = outer.minZ; z <= outer.maxZ; z += 1) {
        for (let x = outer.minX; x <= outer.maxX; x += 1) {
          const column = x + z * this.#columnsX;
          if (retention.has(column)) continue;
          pending.push({
            column,
            entry: this.#cameraEntryTime(column, camera, direction),
            distance: this.#distanceSquared(column, predicted),
          });
        }
      }
      pending.sort(comparePriority);
      for (const { column } of pending) {
        const x = column % this.#columnsX;
        const z = Math.floor(column / this.#columnsX);
        for (let y = 0; y < this.#layers && keys.length < MAX_TERRAIN_PREFETCH_KEYS; y += 1) {
          const key = chunkKey({ x, y, z });
          if (this.source.hasAllocatedChunk(key)) keys.push(key);
        }
        if (keys.length === MAX_TERRAIN_PREFETCH_KEYS) break;
      }
    }
    this.source.prefetchChunks(keys);
  }

  #syncDebrisColliders(debris: readonly HorizontalBounds[]): void {
    const required = new Set<number>();
    const retained = new Set<number>();
    for (const bounds of debris) {
      this.#addColumns(required, bounds);
      this.#addColumns(retained, expand(bounds, this.grid.chunkWidth));
    }
    for (const column of required) {
      const resident = this.#residentColumns.get(column);
      if (!resident) continue;
      for (const key of resident.keys) this.#setColliderActive(key, true);
    }
    for (const key of [...this.#requestedColliderKeys]) {
      const coordinate = parseChunkKey(key);
      if (!coordinate || retained.has(coordinate.x + coordinate.z * this.#columnsX)) continue;
      this.#setColliderActive(key, false);
    }
  }

  #setColliderActive(key: ChunkKey, active: boolean): void {
    if (this.#colliderResidency !== 'debris') return;
    if (active === this.#requestedColliderKeys.has(key)) return;
    const result = this.renderer.setChunkColliderActive?.(key, active);
    if (active) this.#requestedColliderKeys.add(key);
    else this.#requestedColliderKeys.delete(key);
    if (!result?.changed) return;
    if (active) {
      this.#totalColliderActivations += 1;
      this.#lastColliderActivationMs += result.elapsedMs;
      this.#totalColliderActivationMs += result.elapsedMs;
    } else {
      this.#totalColliderDeactivations += 1;
      this.#lastColliderDeactivationMs += result.elapsedMs;
      this.#totalColliderDeactivationMs += result.elapsedMs;
    }
  }

  #cameraEntryTime(column: number, camera: HorizontalBounds, motion: { x: number; z: number }): number {
    const width = this.grid.chunkWidth;
    const x = (column % this.#columnsX) * width;
    const z = Math.floor(column / this.#columnsX) * width;
    const horizontal = axisEntryInterval(camera.minX, camera.maxX, x, x + width, motion.x);
    const depth = axisEntryInterval(camera.minZ, camera.maxZ, z, z + width, motion.z);
    const entry = Math.max(0, horizontal.entry, depth.entry);
    const exit = Math.min(horizontal.exit, depth.exit);
    return entry <= exit ? entry : Number.POSITIVE_INFINITY;
  }

  #distanceSquared(column: number, point: { x: number; z: number }): number {
    const x = ((column % this.#columnsX) + 0.5) * this.grid.chunkWidth;
    const z = (Math.floor(column / this.#columnsX) + 0.5) * this.grid.chunkWidth;
    return (x - point.x) ** 2 + (z - point.z) ** 2;
  }

  #addColumns(columns: Set<number>, bounds: HorizontalBounds): void {
    const range = this.#chunkRange(bounds);
    if (!range) return;
    for (let z = range.minZ; z <= range.maxZ; z += 1) {
      for (let x = range.minX; x <= range.maxX; x += 1) {
        columns.add(x + z * this.#columnsX);
      }
    }
  }

  #chunkRange(bounds: HorizontalBounds): ChunkRange | undefined {
    const { minX, maxX, minZ, maxZ } = bounds;
    if (
      ![minX, maxX, minZ, maxZ].every(Number.isFinite) ||
      minX > maxX ||
      minZ > maxZ ||
      maxX < 0 ||
      maxZ < 0 ||
      minX > this.grid.width ||
      minZ > this.grid.depth
    ) {
      return undefined;
    }
    const edge = this.grid.chunkWidth;
    return {
      minX: Math.max(0, Math.min(this.#columnsX - 1, Math.floor((minX - 1e-6) / edge))),
      maxX: Math.max(0, Math.min(this.#columnsX - 1, Math.floor(maxX / edge))),
      minZ: Math.max(0, Math.min(this.#columnsZ - 1, Math.floor((minZ - 1e-6) / edge))),
      maxZ: Math.max(0, Math.min(this.#columnsZ - 1, Math.floor(maxZ / edge))),
    };
  }
}

function comparePriority(a: PrioritizedColumn, b: PrioritizedColumn): number {
  if (a.entry !== b.entry) return a.entry < b.entry ? -1 : 1;
  return a.distance - b.distance || a.column - b.column;
}

function expand(bounds: HorizontalBounds, margin: number): HorizontalBounds {
  return {
    minX: bounds.minX - margin,
    maxX: bounds.maxX + margin,
    minZ: bounds.minZ - margin,
    maxZ: bounds.maxZ + margin,
  };
}

function emptyConstructionTiming(): ResidencyConstructionTiming {
  return {
    chunks: 0,
    meshGenerationMs: 0,
    collisionGeometryMs: 0,
    meshUpdateMs: 0,
    colliderRebuildMs: 0,
  };
}

function addTiming(target: ResidencyConstructionTiming, timing: Readonly<ChunkRenderTiming>): void {
  target.meshGenerationMs += timing.meshGenerationMs;
  target.collisionGeometryMs += timing.collisionGeometryMs;
  target.meshUpdateMs += timing.meshUpdateMs;
  target.colliderRebuildMs += timing.colliderRebuildMs;
  if ('chunks' in timing && typeof timing.chunks === 'number') target.chunks += timing.chunks;
}

/** Intersection times for a moving camera interval and a fixed terrain column. */
function axisEntryInterval(
  cameraMin: number,
  cameraMax: number,
  columnMin: number,
  columnMax: number,
  delta: number,
) {
  if (delta > 0) return { entry: (columnMin - cameraMax) / delta, exit: (columnMax - cameraMin) / delta };
  if (delta < 0) return { entry: (columnMax - cameraMin) / delta, exit: (columnMin - cameraMax) / delta };
  return cameraMin <= columnMax && cameraMax >= columnMin
    ? { entry: Number.NEGATIVE_INFINITY, exit: Number.POSITIVE_INFINITY }
    : { entry: Number.POSITIVE_INFINITY, exit: Number.NEGATIVE_INFINITY };
}
