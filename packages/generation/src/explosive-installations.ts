import {
  CONTRACT_FORMAT_VERSION,
  type ExplosiveKind,
  type MaterialDefinition,
  type VoxelCoordinate,
  type WorldVector3,
} from '@voxel-strike/contracts';
import type { ExplosiveDefinition } from '@voxel-strike/simulation';
import type { StructureDefinition, VoxelEdit } from '@voxel-strike/voxels';

import {
  INSTALLATION_ASPHALT,
  INSTALLATION_RUNWAY_MARKING,
  INSTALLATION_SAFETY_MARKING,
} from './installation-modules.js';
import { coordinateNoise } from './random.js';
import type { GeneratedInstallation, GeneratedSortie } from './types.js';

export const EXPLOSIVE_FUEL_CLADDING = 25;
export const EXPLOSIVE_HAZARD_MARKING = 26;
export const EXPLOSIVE_AMMUNITION_CLADDING = 27;

const METAL = 4;
const PROP_SIZE = 3;
const PAIR_MINIMUM_DISTANCE = 4;
const PAIR_MAXIMUM_DISTANCE = 5;
const PLACEMENT_SALT = 0x681b_39d7;
const FORBIDDEN_SURFACES = new Set([
  INSTALLATION_ASPHALT,
  INSTALLATION_RUNWAY_MARKING,
  INSTALLATION_SAFETY_MARKING,
]);

export const EXPLOSIVE_INSTALLATION_MATERIALS: readonly MaterialDefinition[] = Object.freeze([
  material(EXPLOSIVE_FUEL_CLADDING, 'fuel-tank-cladding', 0.26, 0.58, 0.21, 0.12),
  material(EXPLOSIVE_HAZARD_MARKING, 'explosive-hazard-marking', 0.16, 0.82, 0.5, 0.08),
  material(EXPLOSIVE_AMMUNITION_CLADDING, 'ammunition-store-cladding', 0.3, 0.27, 0.34, 0.18),
]);

export interface ExplosivePropPlan {
  readonly definition: StructureDefinition;
  readonly edits: readonly VoxelEdit[];
  readonly explosive: ExplosiveDefinition;
}

export interface ExplosivePropInput {
  readonly id: string;
  readonly kind: ExplosiveKind;
  /** Physical minimum footprint corner; y is the finished ground surface. */
  readonly origin: Readonly<WorldVector3>;
  readonly voxelSize: 0.5 | 0.25;
}

interface Candidate {
  readonly x: number;
  readonly z: number;
  readonly rank: number;
}

interface HorizontalBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** World-space clearance that explosive props must leave unobstructed. */
export interface ExplosiveProtectedFootprint {
  readonly position: Readonly<Pick<WorldVector3, 'x' | 'z'>>;
  readonly radius: number;
}

/** Plans one compact, face-connected explosive prop without mutating the world. */
export function planExplosiveInstallationProp(input: ExplosivePropInput): ExplosivePropPlan {
  const scale = 1 / input.voxelSize;
  const origin = {
    x: alignedCell(input.origin.x, scale, 'Explosive prop x origin'),
    y: alignedCell(input.origin.y, scale, 'Explosive prop y origin'),
    z: alignedCell(input.origin.z, scale, 'Explosive prop z origin'),
  };
  const builder = new PropBuilder();
  if (input.kind === 'fuel-tank') buildFuelTank(builder, scale);
  else buildAmmunitionStore(builder, scale);

  const cells = [...builder.cells.values()]
    .map(({ coordinate, materialId }) => ({
      coordinate: {
        x: coordinate.x + origin.x,
        y: coordinate.y + origin.y,
        z: coordinate.z + origin.z,
      },
      materialId,
    }))
    .sort(({ coordinate: left }, { coordinate: right }) => compareCoordinates(left, right));
  if (cells.length === 0 || cells.length > 4_096) {
    throw new RangeError(`Explosive prop ${input.id} exceeds its 4096-cell budget.`);
  }
  return {
    definition: { id: input.id, cells: cells.map(({ coordinate }) => coordinate) },
    edits: cells,
    explosive: {
      id: input.id,
      kind: input.kind,
      position: {
        x: input.origin.x + PROP_SIZE / 2,
        y: input.origin.y + (input.kind === 'fuel-tank' ? 1.5 : 1.375),
        z: input.origin.z + PROP_SIZE / 2,
      },
    },
  };
}

/** Adds two nearby explosive props to each finalized military installation. */
export function addExplosiveInstallations(
  sortie: GeneratedSortie,
  protectedFootprints: readonly ExplosiveProtectedFootprint[] = [],
): GeneratedSortie {
  if (!sortie.installations || sortie.installations.length !== 2) {
    throw new RangeError('Explosive props require the two finalized military installations.');
  }
  resolvePalette(sortie);
  const structures = [...sortie.structures];
  const explosives: ExplosiveDefinition[] = [];
  const installations: GeneratedInstallation[] = [];

  for (const [siteIndex, installation] of sortie.installations.entries()) {
    const kinds: readonly [ExplosiveKind, ExplosiveKind] =
      installation.kind === 'airfield' ? ['fuel-tank', 'fuel-tank'] : ['fuel-tank', 'ammunition-store'];
    const candidates = collectCandidates(sortie, installation, siteIndex, protectedFootprints);
    const pair = choosePair(candidates);
    if (!pair) {
      throw new Error(`Unable to place nearby explosive props at ${installation.id}.`);
    }
    const plans = pair.map((candidate, index) =>
      planExplosiveInstallationProp({
        id: `${installation.id}-${kinds[index]}-${index + 1}`,
        kind: kinds[index]!,
        origin: { x: candidate.x, y: installation.position.y, z: candidate.z },
        voxelSize: sortie.world.voxelSize as 0.5 | 0.25,
      }),
    );
    for (const plan of plans) {
      if (
        plan.definition.cells.some(
          (coordinate) => sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z) !== 0,
        )
      ) {
        throw new Error(`Explosive prop ${plan.definition.id} overlaps another structure.`);
      }
      sortie.world.applyEdits(plan.edits);
      structures.push(plan.definition);
      explosives.push(plan.explosive);
    }
    installations.push({
      ...installation,
      structureIds: [...installation.structureIds, ...plans.map(({ definition }) => definition.id)],
    });
  }

  return {
    ...sortie,
    structures,
    installations,
    combat: { ...sortie.combat, explosives },
  };
}

function collectCandidates(
  sortie: GeneratedSortie,
  installation: GeneratedInstallation,
  siteIndex: number,
  protectedFootprints: readonly ExplosiveProtectedFootprint[],
): readonly Candidate[] {
  const candidates: Candidate[] = [];
  const { bounds } = installation;
  const moduleBounds = installation.structureIds.map((id) => {
    const structure = sortie.structures.find((candidate) => candidate.id === id);
    if (!structure) throw new RangeError(`Installation metadata references missing structure ${id}.`);
    return horizontalBounds(sortie, structure);
  });
  const protectedActors = actorFootprints(sortie);
  for (let z = Math.ceil(bounds.minZ + 2); z + PROP_SIZE <= bounds.maxZ - 2; z += 1) {
    for (let x = Math.ceil(bounds.minX + 2); x + PROP_SIZE <= bounds.maxX - 2; x += 1) {
      if (!isClearCandidate(sortie, installation, moduleBounds, protectedActors, protectedFootprints, x, z))
        continue;
      candidates.push({
        x,
        z,
        rank: coordinateNoise(sortie.mission.seed ^ PLACEMENT_SALT ^ (siteIndex * 0x9e37), x, z),
      });
    }
  }
  return candidates.sort((left, right) => left.rank - right.rank || left.z - right.z || left.x - right.x);
}

function isClearCandidate(
  sortie: GeneratedSortie,
  installation: GeneratedInstallation,
  moduleBounds: readonly HorizontalBounds[],
  protectedActors: readonly Readonly<{ position: Readonly<WorldVector3>; radius: number }>[],
  protectedFootprints: readonly ExplosiveProtectedFootprint[],
  x: number,
  z: number,
): boolean {
  if (
    moduleBounds.some(
      (bounds) =>
        bounds.minX < x + PROP_SIZE + 0.5 &&
        bounds.maxX > x - 0.5 &&
        bounds.minZ < z + PROP_SIZE + 0.5 &&
        bounds.maxZ > z - 0.5,
    )
  )
    return false;
  const scale = 1 / sortie.world.voxelSize;
  const groundY = installation.position.y * scale;
  for (let worldZ = z - 1; worldZ < z + PROP_SIZE + 1; worldZ += sortie.world.voxelSize) {
    for (let worldX = x - 1; worldX < x + PROP_SIZE + 1; worldX += sortie.world.voxelSize) {
      const cellX = Math.floor(worldX * scale),
        cellZ = Math.floor(worldZ * scale);
      if (sortie.world.getColumnSurfaceHeight(cellX, cellZ) !== groundY) return false;
      const surface = sortie.world.getVoxel(cellX, groundY - 1, cellZ);
      if (FORBIDDEN_SURFACES.has(surface)) return false;
    }
  }
  for (const body of sortie.waterBodies ?? []) {
    if (
      body.spans.some(
        (span) => span.z < z + PROP_SIZE && span.z + 1 > z && span.minX < x + PROP_SIZE && span.maxX > x,
      )
    )
      return false;
  }
  if (
    protectedFootprints.some(({ position, radius }) => {
      const closestX = Math.max(x, Math.min(position.x, x + PROP_SIZE));
      const closestZ = Math.max(z, Math.min(position.z, z + PROP_SIZE));
      return Math.hypot(position.x - closestX, position.z - closestZ) < radius;
    })
  )
    return false;
  return !protectedActors.some(({ position, radius }) => {
    const closestX = Math.max(x, Math.min(position.x, x + PROP_SIZE));
    const closestZ = Math.max(z, Math.min(position.z, z + PROP_SIZE));
    return Math.hypot(position.x - closestX, position.z - closestZ) < radius + 1;
  });
}

function horizontalBounds(sortie: GeneratedSortie, structure: StructureDefinition): HorizontalBounds {
  const first = structure.cells[0];
  if (!first) throw new RangeError(`Installation structure ${structure.id} is empty.`);
  let minX = first.x,
    maxX = first.x,
    minZ = first.z,
    maxZ = first.z;
  for (const cell of structure.cells.slice(1)) {
    minX = Math.min(minX, cell.x);
    maxX = Math.max(maxX, cell.x);
    minZ = Math.min(minZ, cell.z);
    maxZ = Math.max(maxZ, cell.z);
  }
  return {
    minX: minX * sortie.world.voxelSize,
    maxX: (maxX + 1) * sortie.world.voxelSize,
    minZ: minZ * sortie.world.voxelSize,
    maxZ: (maxZ + 1) * sortie.world.voxelSize,
  };
}

function actorFootprints(
  sortie: GeneratedSortie,
): readonly Readonly<{ position: Readonly<WorldVector3>; radius: number }>[] {
  const byId = new Map(
    sortie.landmarks.map(({ id, position, radius }) => [id, { position, radius }] as const),
  );
  for (const threat of sortie.combat.threats ?? []) {
    byId.set(threat.id, {
      position: threat.position,
      radius: threat.groundFootprintRadius ?? threat.radius,
    });
  }
  for (const supply of sortie.combat.supplies ?? []) {
    byId.set(supply.id, { position: supply.position, radius: supply.radius });
  }
  return [...byId.values()];
}

function choosePair(candidates: readonly Candidate[]): readonly [Candidate, Candidate] | undefined {
  const byCoordinate = new Map(candidates.map((candidate) => [`${candidate.x},${candidate.z}`, candidate]));
  const mutableOffsets: Array<{ x: number; z: number }> = [];
  for (let z = -PAIR_MAXIMUM_DISTANCE; z <= PAIR_MAXIMUM_DISTANCE; z += 1)
    for (let x = -PAIR_MAXIMUM_DISTANCE; x <= PAIR_MAXIMUM_DISTANCE; x += 1) {
      const distance = Math.hypot(x, z);
      if (distance >= PAIR_MINIMUM_DISTANCE && distance <= PAIR_MAXIMUM_DISTANCE) {
        mutableOffsets.push({ x, z });
      }
    }
  mutableOffsets.sort((left, right) => left.z - right.z || left.x - right.x);
  for (const first of candidates) {
    const neighbors = mutableOffsets
      .map(({ x, z }) => byCoordinate.get(`${first.x + x},${first.z + z}`))
      .filter((candidate): candidate is Candidate => candidate !== undefined)
      .sort((left, right) => left.rank - right.rank || left.z - right.z || left.x - right.x);
    const second = neighbors[0];
    if (second) return [first, second];
  }
  return undefined;
}

function buildFuelTank(builder: PropBuilder, scale: number): void {
  const width = units(PROP_SIZE, scale),
    height = units(3, scale),
    center = width / 2,
    radius = width / 2;
  for (let y = 0; y < height; y += 1) {
    const capInset = y === height - 1 ? scale * 0.35 : 0;
    const effectiveRadius = radius - capInset;
    for (let z = 0; z < width; z += 1)
      for (let x = 0; x < width; x += 1) {
        if (Math.hypot(x + 0.5 - center, z + 0.5 - center) > effectiveRadius) continue;
        const stripe = y >= Math.floor(height / 2) && y < Math.floor(height / 2) + Math.max(1, scale / 2);
        builder.set(x, y, z, stripe ? EXPLOSIVE_HAZARD_MARKING : EXPLOSIVE_FUEL_CLADDING);
      }
  }
  const hatch = Math.max(1, Math.floor(scale / 2));
  builder.box(
    Math.floor((width - hatch) / 2),
    height,
    Math.floor((width - hatch) / 2),
    hatch,
    hatch,
    hatch,
    METAL,
  );
}

function buildAmmunitionStore(builder: PropBuilder, scale: number): void {
  const width = units(PROP_SIZE, scale),
    wallHeight = units(2, scale),
    roofHeight = Math.max(1, Math.round(0.75 * scale)),
    marking = Math.max(1, Math.floor(scale / 2));
  builder.box(0, 0, 0, width, wallHeight, width, EXPLOSIVE_AMMUNITION_CLADDING);
  builder.box(0, 0, 0, marking, units(1, scale), marking, EXPLOSIVE_HAZARD_MARKING);
  builder.box(width - marking, 0, 0, marking, units(1, scale), marking, EXPLOSIVE_HAZARD_MARKING);
  for (let y = 0; y < roofHeight; y += 1) {
    const inset = Math.min(Math.floor(y / Math.max(1, scale / 4)), Math.floor(width / 2) - 1);
    builder.box(inset, wallHeight + y, 0, width - inset * 2, 1, width, METAL);
  }
}

class PropBuilder {
  readonly cells = new Map<string, VoxelEdit>();

  set(x: number, y: number, z: number, materialId: number): void {
    const coordinate = { x, y, z };
    this.cells.set(coordinateKey(coordinate), { coordinate, materialId });
  }

  box(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    materialId: number,
  ): void {
    for (let dz = 0; dz < depth; dz += 1)
      for (let dy = 0; dy < height; dy += 1)
        for (let dx = 0; dx < width; dx += 1) this.set(x + dx, y + dy, z + dz, materialId);
  }
}

function resolvePalette(sortie: GeneratedSortie): void {
  for (const material of EXPLOSIVE_INSTALLATION_MATERIALS) {
    if (sortie.world.getMaterial(material.id)?.key !== material.key) {
      throw new RangeError(`Explosive installation palette lacks material ${material.id}.`);
    }
  }
}

function material(
  id: number,
  key: string,
  blastResistance: number,
  r: number,
  g: number,
  b: number,
): MaterialDefinition {
  return Object.freeze({
    formatVersion: CONTRACT_FORMAT_VERSION,
    id,
    key,
    solid: true,
    blastResistance,
    color: Object.freeze({ r, g, b, a: 1 }),
  });
}

function alignedCell(value: number, scale: number, label: string): number {
  const cell = value * scale;
  if (!Number.isSafeInteger(cell)) throw new RangeError(`${label} must align to the voxel grid.`);
  return cell;
}

function units(value: number, scale: number): number {
  const result = value * scale;
  if (!Number.isSafeInteger(result))
    throw new RangeError('Explosive prop size must align to the voxel grid.');
  return result;
}

function coordinateKey({ x, y, z }: Readonly<VoxelCoordinate>): string {
  return `${x},${y},${z}`;
}

function compareCoordinates(left: Readonly<VoxelCoordinate>, right: Readonly<VoxelCoordinate>): number {
  return left.z - right.z || left.y - right.y || left.x - right.x;
}
