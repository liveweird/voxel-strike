import type { VoxelEdit, VoxelWorld } from '@voxel-strike/voxels';
import type { ThreatDefinition } from '@voxel-strike/simulation';

import { expandedRoadSegments, type InfrastructurePoint } from './battlefield-infrastructure.js';
import {
  INSTALLATION_ASPHALT as ASPHALT,
  INSTALLATION_RUNWAY_MARKING as WHITE,
  INSTALLATION_SAFETY_MARKING as YELLOW,
  installationModuleSize,
  planInstallationModule,
  type InstallationModuleKind,
} from './installation-modules.js';
import { coordinateNoise } from './random.js';
import type { GeneratedInstallation, GeneratedSortie, InstallationBounds } from './types.js';

type Point = InfrastructurePoint;
type Rotation = 0 | 1 | 2 | 3;
interface Segment {
  readonly start: Point;
  readonly end: Point;
  readonly preserveRadius: number;
}

interface ModulePlacement {
  readonly kind: InstallationModuleKind;
  readonly x: number;
  readonly z: number;
  readonly rotation?: Rotation;
}

interface SiteTemplate {
  readonly kind: GeneratedInstallation['kind'];
  readonly width: number;
  readonly depth: number;
  readonly gateX: number;
  readonly defense: Point;
  readonly modules: readonly ModulePlacement[];
}

const AIRFIELD: SiteTemplate = {
  kind: 'airfield',
  width: 64,
  depth: 44,
  gateX: 8,
  defense: { x: 55, z: 39 },
  modules: [
    { kind: 'hangar', x: 14, z: 27 },
    { kind: 'hangar', x: 30, z: 27 },
    { kind: 'hardened-shelter', x: 49, z: 24 },
    { kind: 'watchtower', x: 49, z: 16 },
    { kind: 'fence', x: 14, z: 43 },
    { kind: 'fence', x: 22, z: 43 },
    { kind: 'fence', x: 30, z: 43 },
    { kind: 'fence', x: 38, z: 43 },
  ],
};
const BASE: SiteTemplate = {
  kind: 'base',
  width: 40,
  depth: 34,
  gateX: 20,
  defense: { x: 20, z: 10 },
  modules: [
    { kind: 'barracks', x: 3, z: 3 },
    { kind: 'command', x: 27, z: 3 },
    { kind: 'radar', x: 29, z: 20 },
    { kind: 'depot', x: 3, z: 17 },
    { kind: 'watchtower', x: 3, z: 28 },
    { kind: 'fence', x: 8, z: 33 },
    { kind: 'fence', x: 13, z: 33 },
    { kind: 'fence', x: 24, z: 33 },
    { kind: 'fence', x: 29, z: 33 },
  ],
};

// A shorter runway and more compact apron preserve all building functions where
// the existing river and road layout leaves less unoccupied space.
const COMPACT_AIRFIELD: SiteTemplate = {
  kind: 'airfield',
  width: 56,
  depth: 36,
  gateX: 8,
  defense: { x: 51, z: 32 },
  modules: [
    { kind: 'hangar', x: 14, z: 22 },
    { kind: 'hangar', x: 28, z: 22 },
    { kind: 'hardened-shelter', x: 44, z: 19 },
    { kind: 'watchtower', x: 44, z: 29 },
    { kind: 'fence', x: 14, z: 35 },
    { kind: 'fence', x: 22, z: 35 },
    { kind: 'fence', x: 30, z: 35 },
    { kind: 'fence', x: 38, z: 35 },
  ],
};
const COMPACT_BASE: SiteTemplate = {
  kind: 'base',
  width: 36,
  depth: 32,
  gateX: 18,
  defense: { x: 18, z: 10 },
  modules: [
    { kind: 'barracks', x: 3, z: 3 },
    { kind: 'command', x: 25, z: 3 },
    { kind: 'radar', x: 26, z: 19 },
    { kind: 'depot', x: 3, z: 17 },
    { kind: 'watchtower', x: 3, z: 27 },
    { kind: 'fence', x: 8, z: 31 },
    { kind: 'fence', x: 13, z: 31 },
    { kind: 'fence', x: 22, z: 31 },
    { kind: 'fence', x: 27, z: 31 },
  ],
};

const LEGACY_BATTLEFIELD_SIZE = 256;
const LARGE_BATTLEFIELD_SIZE = 512;
const MARGIN = 4;
const CONCRETE = 3;
const GROUND = 1;
const ROAD_RESERVED = 1;
const ROAD_GRADE = 2;
const ROAD_CENTER = 4;

interface PlannedSite {
  readonly template: SiteTemplate;
  readonly bounds: InstallationBounds;
  readonly rotation: Rotation;
  readonly accessRoad: readonly Point[];
  readonly score: number;
}

interface PlacementSector {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** Adds two dry, connected military sites to the hydrology world before vegetation. */
export function addMilitaryInstallations(sortie: GeneratedSortie): GeneratedSortie {
  const size = battlefieldSize(sortie);
  if ((size !== LEGACY_BATTLEFIELD_SIZE && size !== LARGE_BATTLEFIELD_SIZE) || !sortie.waterBodies) {
    throw new RangeError('Military installations require an expanded hydrology battlefield.');
  }
  const blocked = protectedColumns(sortie, size);
  const roads = roadColumns(sortie, size);
  const sites = planSitePair(sortie.mission.seed, blocked, roads, size);

  const structures = [...sortie.structures];
  const installations: GeneratedInstallation[] = [];
  const destroy = sortie.mission.objectives.find(({ type }) => type === 'destroy');
  const targetIds = destroy?.type === 'destroy' ? destroy.targetIds : undefined;
  if (!targetIds || targetIds.length !== sites.length)
    throw new Error('Military installations require two fixed targets.');
  const threats = sortie.combat.threats ?? [];
  const targets = new Map<string, ThreatDefinition>();
  for (const [index, site] of sites.entries()) {
    const id = `installation-${site.template.kind}`;
    const elevation = gradeSite(sortie.world, site, roads, size);
    const modulePlans = site.template.modules.map((module, moduleIndex) => {
      const localSize = installationModuleSize(module.kind, module.rotation ?? 0);
      const bounds = transformBounds(site, {
        minX: module.x,
        minZ: module.z,
        maxX: module.x + localSize.x,
        maxZ: module.z + localSize.z,
      });
      return planInstallationModule({
        id: `${id}-${module.kind}-${moduleIndex + 1}`,
        kind: module.kind,
        origin: { x: bounds.minX, y: elevation, z: bounds.minZ },
        quarterTurns: ((site.rotation + (module.rotation ?? 0)) % 4) as Rotation,
        voxelSize: sortie.world.voxelSize as 0.5 | 0.25,
      });
    });
    for (const plan of modulePlans) {
      if (
        plan.edits.some(
          ({ coordinate }) => sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z) !== 0,
        )
      ) {
        throw new Error(
          `Installation module ${plan.definition.id} overlaps solid terrain or another module.`,
        );
      }
      sortie.world.applyEdits(plan.edits);
      structures.push(plan.definition);
    }
    const target = threats.find(({ id }) => id === targetIds[index]);
    if (!target || target.aerial || target.patrol)
      throw new Error('Installation objective target must be stationary.');
    const point = transformPoint(site, site.template.defense);
    targets.set(target.id, { ...target, position: { ...point, y: elevation + target.radius } });
    installations.push({
      id,
      kind: site.template.kind,
      bounds: site.bounds,
      position: {
        x: (site.bounds.minX + site.bounds.maxX) / 2,
        y: elevation,
        z: (site.bounds.minZ + site.bounds.maxZ) / 2,
      },
      structureIds: modulePlans.map(({ definition }) => definition.id),
      accessRoad: site.accessRoad,
      targetId: target.id,
    });
  }
  return {
    ...sortie,
    structures,
    installations,
    combat: { ...sortie.combat, threats: threats.map((threat) => targets.get(threat.id) ?? threat) },
    landmarks: sortie.landmarks.map((landmark) => {
      const target = targets.get(landmark.id);
      return target ? { ...landmark, position: target.position } : landmark;
    }),
  };
}

function pointBounds(point: Point): InstallationBounds {
  return {
    minX: Math.floor(point.x),
    maxX: Math.floor(point.x) + 1,
    minZ: Math.floor(point.z),
    maxZ: Math.floor(point.z) + 1,
  };
}

function markBounds(mask: Uint8Array, bounds: InstallationBounds, margin: number, size: number): void {
  const minX = Math.max(0, Math.floor(bounds.minX - margin));
  const maxX = Math.min(size, Math.ceil(bounds.maxX + margin));
  const minZ = Math.max(0, Math.floor(bounds.minZ - margin));
  const maxZ = Math.min(size, Math.ceil(bounds.maxZ + margin));
  for (let z = minZ; z < maxZ; z += 1) mask.fill(1, z * size + minX, z * size + maxX);
}

function protectedColumns(sortie: GeneratedSortie, size: number): Uint8Array {
  const mask = new Uint8Array(size * size);
  for (const body of sortie.waterBodies ?? [])
    for (const span of body.spans) {
      markBounds(
        mask,
        { minX: span.minX, maxX: span.maxX, minZ: span.z, maxZ: span.z + 1 },
        MARGIN + 2,
        size,
      );
    }
  for (const { cells } of sortie.structures) {
    let minX = size,
      minZ = size,
      maxX = 0,
      maxZ = 0;
    for (const cell of cells) {
      const x = cell.x * sortie.world.voxelSize,
        z = cell.z * sortie.world.voxelSize;
      minX = Math.min(minX, x);
      minZ = Math.min(minZ, z);
      maxX = Math.max(maxX, x + sortie.world.voxelSize);
      maxZ = Math.max(maxZ, z + sortie.world.voxelSize);
    }
    markBounds(mask, { minX, maxX, minZ, maxZ }, MARGIN, size);
  }
  for (const { position, radius } of sortie.landmarks)
    markBounds(
      mask,
      {
        minX: position.x - radius,
        maxX: position.x + radius,
        minZ: position.z - radius,
        maxZ: position.z + radius,
      },
      MARGIN,
      size,
    );
  markBounds(mask, { minX: 0, maxX: size, minZ: 0, maxZ: 5 }, 0, size);
  markBounds(mask, { minX: 0, maxX: size, minZ: size - 5, maxZ: size }, 0, size);
  markBounds(mask, { minX: 0, maxX: 5, minZ: 0, maxZ: size }, 0, size);
  markBounds(mask, { minX: size - 5, maxX: size, minZ: 0, maxZ: size }, 0, size);
  return mask;
}

function travelSegments(sortie: GeneratedSortie): readonly Segment[] {
  // The original pads were authored at integer centers; landmark positions are
  // offset half a unit. The patrol waypoints are inset half a unit from its graded loop.
  const anchor = (point: Point | undefined): Point | undefined =>
    point && { x: point.x - 0.5, z: point.z - 0.5 };
  const find = (id: string) => anchor(sortie.landmarks.find((landmark) => landmark.id === id)?.position);
  const patrol = sortie.combat.threats?.find(({ patrol }) => patrol?.kind === 'scout-loop')?.patrol;
  const loop =
    patrol?.waypoints.map(({ x, z }, _, points) => ({
      x: x === Math.min(...points.map((point) => point.x)) ? x - 0.5 : x + 0.5,
      z: z === Math.min(...points.map((point) => point.z)) ? z - 0.5 : z + 0.5,
    })) ?? [];
  const patrolAccess = loop.length
    ? { x: Math.min(...loop.map(({ x }) => x)), z: Math.min(...loop.map(({ z }) => z)) }
    : undefined;
  const roads = expandedRoadSegments({
    spawn: find('pilot-spawn'),
    service: find('service-shelter'),
    forwardSupply: find('supply-forward'),
    wall: find('checkpoint-wall'),
    bunker: find('bunker-redoubt'),
    deepSupply: find('supply-deep'),
    warehouse: find('warehouse-hammer'),
    objective: anchor(sortie.landmarks.find(({ kind }) => kind === 'objective')?.position),
    tower: find('watchtower-kite'),
    extraction: find('sortie-extraction'),
    patrolAccess,
  }).map(([start, end]) => ({ start, end, preserveRadius: 1 }));
  return [
    ...roads,
    ...loop.map((start, index) => ({ start, end: loop[(index + 1) % loop.length]!, preserveRadius: 2.5 })),
  ];
}

function roadColumns(sortie: GeneratedSortie, size: number): Uint8Array {
  const mask = new Uint8Array(size * size);
  for (const { start, end, preserveRadius } of travelSegments(sortie)) {
    const minX = Math.max(0, Math.floor(Math.min(start.x, end.x) - 5));
    const maxX = Math.min(size, Math.ceil(Math.max(start.x, end.x) + 5));
    const minZ = Math.max(0, Math.floor(Math.min(start.z, end.z) - 5));
    const maxZ = Math.min(size, Math.ceil(Math.max(start.z, end.z) + 5));
    const dx = end.x - start.x,
      dz = end.z - start.z,
      length = dx * dx + dz * dz;
    for (let z = minZ; z < maxZ; z += 1)
      for (let x = minX; x < maxX; x += 1) {
        const t =
          length === 0
            ? 0
            : Math.max(0, Math.min(1, ((x + 0.5 - start.x) * dx + (z + 0.5 - start.z) * dz) / length));
        const distance = Math.hypot(x + 0.5 - start.x - t * dx, z + 0.5 - start.z - t * dz);
        if (distance <= 5) mask[z * size + x] = mask[z * size + x]! | ROAD_RESERVED;
        if (distance <= preserveRadius) mask[z * size + x] = mask[z * size + x]! | ROAD_GRADE;
        if (distance <= 1) mask[z * size + x] = mask[z * size + x]! | ROAD_CENTER;
      }
  }
  return mask;
}

/** Multi-source breadth-first search gives each dry column its closest safe road connection. */
function roadConnections(
  blocked: Uint8Array,
  roads: Uint8Array,
  size: number,
  maximumDistance = Number.POSITIVE_INFINITY,
): { parents: Int32Array; distances: Int32Array } {
  const parents = new Int32Array(size * size).fill(-1);
  const distances = new Int32Array(size * size).fill(-1);
  const queue = new Int32Array(size * size);
  let tail = 0;
  for (let index = 0; index < roads.length; index += 1)
    if (roads[index]! & ROAD_CENTER && !blocked[index]) {
      distances[index] = 0;
      queue[tail++] = index;
    }
  for (let head = 0; head < tail; head += 1) {
    const index = queue[head]!,
      x = index % size,
      z = Math.floor(index / size);
    if (distances[index]! >= maximumDistance) continue;
    for (const next of [
      x > 0 ? index - 1 : -1,
      x < size - 1 ? index + 1 : -1,
      z > 0 ? index - size : -1,
      z < size - 1 ? index + size : -1,
    ]) {
      if (next < 0 || blocked[next] || distances[next] !== -1) continue;
      parents[next] = index;
      distances[next] = distances[index]! + 1;
      queue[tail++] = next;
    }
  }
  return { parents, distances };
}

function summedReservations(blocked: Uint8Array, roads: Uint8Array, size: number): Int32Array {
  const stride = size + 1,
    sums = new Int32Array(stride * stride);
  for (let z = 0; z < size; z += 1) {
    let row = 0;
    for (let x = 0; x < size; x += 1) {
      row += blocked[z * size + x] || roads[z * size + x] ? 1 : 0;
      sums[(z + 1) * stride + x + 1] = sums[z * stride + x + 1]! + row;
    }
  }
  return sums;
}

function reserved(sums: Int32Array, bounds: InstallationBounds, size: number): boolean {
  const stride = size + 1;
  const l = bounds.minX - 3,
    r = bounds.maxX + 3,
    t = bounds.minZ - 3,
    b = bounds.maxZ + 3;
  return sums[b * stride + r]! - sums[t * stride + r]! - sums[b * stride + l]! + sums[t * stride + l]! > 0;
}

function planSitePair(
  seed: number,
  blocked: Uint8Array,
  roads: Uint8Array,
  size: number,
): readonly PlannedSite[] {
  const sectors = size === LEGACY_BATTLEFIELD_SIZE ? undefined : largePlacementSectors(seed, size);
  for (const airfieldTemplate of [AIRFIELD, COMPACT_AIRFIELD]) {
    const tried: InstallationBounds[] = [];
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const airfield = chooseSite(seed, airfieldTemplate, blocked, roads, size, tried, sectors?.[0]);
      if (!airfield) break;
      const reserved = blocked.slice();
      markBounds(reserved, airfield.bounds, MARGIN, size);
      for (const point of airfield.accessRoad) markBounds(reserved, pointBounds(point), MARGIN, size);
      const base =
        chooseSite(seed, BASE, reserved, roads, size, [], sectors?.[1]) ??
        chooseSite(seed, COMPACT_BASE, reserved, roads, size, [], sectors?.[1]);
      if (base) return [airfield, base];
      tried.push(airfield.bounds);
    }
  }
  throw new Error(`Unable to reserve two dry military installations with road access for seed ${seed}.`);
}

function chooseSite(
  seed: number,
  template: SiteTemplate,
  blocked: Uint8Array,
  roads: Uint8Array,
  size: number,
  avoided: readonly InstallationBounds[] = [],
  sector?: PlacementSector,
): PlannedSite | undefined {
  const { parents, distances } = roadConnections(
    blocked,
    roads,
    size,
    size === LEGACY_BATTLEFIELD_SIZE ? Number.POSITIVE_INFINITY : 96,
  );
  const sums = summedReservations(blocked, roads, size);
  let best: PlannedSite | undefined;
  for (const rotation of [0, 1, 2, 3] as const) {
    const width = rotation % 2 === 0 ? template.width : template.depth;
    const depth = rotation % 2 === 0 ? template.depth : template.width;
    const minimumX = Math.max(8, sector?.minX ?? 8);
    const maximumX = Math.min(size - 8, sector?.maxX ?? size - 8);
    const minimumZ = Math.max(8, sector?.minZ ?? 8);
    const maximumZ = Math.min(size - 8, sector?.maxZ ?? size - 8);
    for (let z = minimumZ; z + depth <= maximumZ; z += 2)
      for (let x = minimumX; x + width <= maximumX; x += 2) {
        const bounds = { minX: x, maxX: x + width, minZ: z, maxZ: z + depth };
        if (
          reserved(sums, bounds, size) ||
          avoided.some(
            (prior) =>
              Math.hypot(
                (prior.minX + prior.maxX - bounds.minX - bounds.maxX) / 2,
                (prior.minZ + prior.maxZ - bounds.minZ - bounds.maxZ) / 2,
              ) < 24,
          )
        )
          continue;
        const site = { template, bounds, rotation };
        const gate = transformPoint(site, { x: template.gateX + 0.5, z: template.depth + 0.5 });
        let index = Math.floor(gate.z) * size + Math.floor(gate.x);
        const distance = distances[index]!;
        if (distance < 0) continue;
        const score =
          distance +
          coordinateNoise(
            seed ^ (template.kind === 'airfield' ? 0x567c_129b : 0x9fe0_a372),
            x + rotation * size,
            z,
          ) *
            12;
        if (best && score >= best.score) continue;
        const accessRoad: Point[] = [];
        while (index >= 0) {
          const point = { x: (index % size) + 0.5, z: Math.floor(index / size) + 0.5 };
          if (
            point.x >= bounds.minX &&
            point.x < bounds.maxX &&
            point.z >= bounds.minZ &&
            point.z < bounds.maxZ
          )
            break;
          accessRoad.push(point);
          index = parents[index]!;
        }
        if (index !== -1 || accessRoad.length < 2) continue;
        best = { ...site, accessRoad, score };
      }
  }
  return best;
}

function largePlacementSectors(seed: number, size: number): readonly [PlacementSector, PlacementSector] {
  const split = size / 2;
  const airfieldFirst = coordinateNoise(seed ^ 0x31c8_670d, 0, 0) < 0.5;
  const near: PlacementSector = { minX: 8, maxX: size - 8, minZ: 8, maxZ: split - 12 };
  const far: PlacementSector = { minX: 8, maxX: size - 8, minZ: split + 12, maxZ: size - 8 };
  return airfieldFirst ? [near, far] : [far, near];
}

function transformPoint(site: Pick<PlannedSite, 'template' | 'bounds' | 'rotation'>, point: Point): Point {
  const { width, depth } = site.template;
  const { minX, minZ } = site.bounds;
  switch (site.rotation) {
    case 0:
      return { x: minX + point.x, z: minZ + point.z };
    case 1:
      return { x: minX + depth - point.z, z: minZ + point.x };
    case 2:
      return { x: minX + width - point.x, z: minZ + depth - point.z };
    case 3:
      return { x: minX + point.z, z: minZ + width - point.x };
  }
}

function transformBounds(site: PlannedSite, bounds: InstallationBounds): InstallationBounds {
  const a = transformPoint(site, { x: bounds.minX, z: bounds.minZ });
  const b = transformPoint(site, { x: bounds.maxX, z: bounds.maxZ });
  return {
    minX: Math.min(a.x, b.x),
    maxX: Math.max(a.x, b.x),
    minZ: Math.min(a.z, b.z),
    maxZ: Math.max(a.z, b.z),
  };
}

function localPoint(site: PlannedSite, x: number, z: number): Point {
  const dx = x - site.bounds.minX,
    dz = z - site.bounds.minZ;
  switch (site.rotation) {
    case 0:
      return { x: dx, z: dz };
    case 1:
      return { x: dz, z: site.template.depth - dx };
    case 2:
      return { x: site.template.width - dx, z: site.template.depth - dz };
    case 3:
      return { x: site.template.width - dz, z: dx };
  }
}

function surfaceMaterial(template: SiteTemplate, { x, z }: Point): number {
  const { kind, width, depth, gateX } = template;
  if (kind === 'airfield') {
    if (x >= 4 && x < width - 4 && z >= 4 && z < 14) {
      const edge = z < 4.5 || z >= 13.5;
      const center = z >= 8.75 && z < 9.25 && Math.floor(x / 4) % 2 === 0;
      const threshold = (x < 8 || x >= width - 8) && z >= 5 && z < 13 && Math.floor(z) % 2 === 0;
      return edge || center || threshold ? WHITE : ASPHALT;
    }
    if (x >= 6 && x < 12 && z >= 14 && z < depth) return x >= 8.5 && x < 9 ? YELLOW : ASPHALT;
    if (x >= 4 && x < width - 18 && z >= 19 && z < depth - 2) return z >= 24 && z < 24.5 ? YELLOW : CONCRETE;
    if (x >= width - 17 && z >= 15 && z < depth - 1) return CONCRETE;
  } else {
    if (x >= gateX - 3 && x < gateX + 3) return x >= gateX - 0.25 && x < gateX + 0.25 ? YELLOW : ASPHALT;
    if (z >= 11 && z < 15) return ASPHALT;
    if (z >= 24 && z < 28) return ASPHALT;
  }
  return kind === 'base' ? CONCRETE : GROUND;
}

function gradeSite(world: VoxelWorld, site: PlannedSite, existingRoads: Uint8Array, size: number): number {
  const scale = 1 / world.voxelSize;
  const { bounds } = site;
  const center = world.getColumnSurfaceHeight(
    Math.floor(((bounds.minX + bounds.maxX) * scale) / 2),
    Math.floor(((bounds.minZ + bounds.maxZ) * scale) / 2),
  );
  const elevation = Math.max(4, Math.min(12, Math.round((center ?? 6 * scale) / scale)));
  const firstGrade = site.accessRoad.findIndex(({ x, z }) =>
    Boolean(existingRoads[Math.floor(z) * size + Math.floor(x)]! & ROAD_GRADE),
  );
  const edgeIndex = firstGrade < 0 ? site.accessRoad.length - 1 : firstGrade;
  const join = site.accessRoad[edgeIndex]!;
  const roadHeight =
    (world.getColumnSurfaceHeight(Math.floor(join.x * scale), Math.floor(join.z * scale)) ??
      elevation * scale) / scale;
  const roadCells = new Map<number, { height: number; distance: number }>();
  for (const [index, point] of site.accessRoad.entries()) {
    const progress = Math.min(1, index / Math.max(1, edgeIndex));
    const height = Math.round((elevation + (roadHeight - elevation) * progress) * scale);
    for (let z = Math.floor(point.z - 2); z <= Math.floor(point.z + 2); z += 1)
      for (let x = Math.floor(point.x - 2); x <= Math.floor(point.x + 2); x += 1) {
        const distance = Math.hypot(x + 0.5 - point.x, z + 0.5 - point.z);
        if (distance > 2.25) continue;
        const key = z * size + x;
        const previous = roadCells.get(key);
        if (!previous || distance < previous.distance) roadCells.set(key, { height, distance });
      }
  }
  // Grade the apron and its three-unit shoulders, retaining the existing road junction elevation.
  for (let z = (bounds.minZ - 3) * scale; z < (bounds.maxZ + 3) * scale; z += 1) {
    const edits: VoxelEdit[] = [];
    for (let x = (bounds.minX - 3) * scale; x < (bounds.maxX + 3) * scale; x += 1) {
      const wx = (x + 0.5) / scale,
        wz = (z + 0.5) / scale;
      const distance = Math.max(bounds.minX - wx, wx - bounds.maxX, bounds.minZ - wz, wz - bounds.maxZ, 0);
      const original = world.getColumnSurfaceHeight(x, z) ?? elevation * scale;
      const height = Math.round(
        elevation * scale + (original - elevation * scale) * Math.min(1, distance / 3),
      );
      gradeColumn(
        world,
        edits,
        x,
        z,
        height,
        distance === 0 ? surfaceMaterial(site.template, localPoint(site, wx, wz)) : GROUND,
      );
    }
    world.applyEdits(edits);
  }
  const roadEdits: VoxelEdit[] = [];
  for (const [key, { height }] of roadCells) {
    // Grade the ordinary road shoulder into the junction. Preserve the road centerline and the full patrol support corridor.
    const wx = key % size,
      wz = Math.floor(key / size);
    if (wx >= bounds.minX && wx < bounds.maxX && wz >= bounds.minZ && wz < bounds.maxZ) continue;
    for (let z = wz * scale; z < (wz + 1) * scale; z += 1)
      for (let x = wx * scale; x < (wx + 1) * scale; x += 1)
        gradeColumn(
          world,
          roadEdits,
          x,
          z,
          existingRoads[key]! & ROAD_GRADE ? (world.getColumnSurfaceHeight(x, z) ?? height) : height,
          ASPHALT,
        );
  }
  world.applyEdits(roadEdits);
  return elevation;
}

function battlefieldSize(sortie: GeneratedSortie): number {
  const { x, z } = sortie.mission.worldSize;
  if (x !== z || !Number.isSafeInteger(x)) {
    throw new RangeError('Military installations require an integer square battlefield.');
  }
  return x;
}

function gradeColumn(
  world: VoxelWorld,
  edits: VoxelEdit[],
  x: number,
  z: number,
  height: number,
  materialId: number,
): void {
  const original = world.getColumnSurfaceHeight(x, z) ?? 0;
  for (let y = Math.min(original, height - 1); y < Math.max(original, height); y += 1) {
    edits.push({
      coordinate: { x, y, z },
      materialId: y >= height ? 0 : y === height - 1 ? materialId : GROUND,
    });
  }
}
