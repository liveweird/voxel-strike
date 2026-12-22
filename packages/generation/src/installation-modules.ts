import {
  CONTRACT_FORMAT_VERSION,
  type MaterialDefinition,
  type VoxelCoordinate,
} from '@voxel-strike/contracts';
import type { StructureDefinition, VoxelEdit } from '@voxel-strike/voxels';

export type InstallationModuleKind =
  | 'hangar'
  | 'barracks'
  | 'command'
  | 'radar'
  | 'depot'
  | 'watchtower'
  | 'hardened-shelter'
  | 'fence'
  | 'guard-hut'
  | 'road-barrier';

export type InstallationQuarterTurns = 0 | 1 | 2 | 3;

export interface InstallationModulePlan {
  readonly definition: StructureDefinition;
  readonly edits: readonly VoxelEdit[];
}

export interface InstallationModuleInput {
  readonly id: string;
  /** Physical minimum corner of the rotated footprint; y is the finished ground surface. */
  readonly origin: Readonly<{ x: number; y: number; z: number }>;
  readonly kind: InstallationModuleKind;
  readonly quarterTurns: InstallationQuarterTurns;
  readonly voxelSize: 0.5 | 0.25;
}

const CONCRETE = 3;
const METAL = 4;
export const INSTALLATION_ASPHALT = 20;
export const INSTALLATION_RUNWAY_MARKING = 21;
const ROOF_CLADDING = 22;
const GLAZING = 23;
export const INSTALLATION_SAFETY_MARKING = 24;

const MODULE_SIZES: Readonly<Record<InstallationModuleKind, Readonly<{ x: number; y: number; z: number }>>> =
  Object.freeze({
    hangar: Object.freeze({ x: 12, z: 10, y: 6 }),
    barracks: Object.freeze({ x: 10, z: 7, y: 3.5 }),
    command: Object.freeze({ x: 8, z: 8, y: 5 }),
    radar: Object.freeze({ x: 6, z: 6, y: 8 }),
    depot: Object.freeze({ x: 9, z: 8, y: 4.5 }),
    watchtower: Object.freeze({ x: 4, z: 4, y: 8 }),
    'hardened-shelter': Object.freeze({ x: 10, z: 8, y: 4.5 }),
    fence: Object.freeze({ x: 4, z: 1, y: 2 }),
    'guard-hut': Object.freeze({ x: 4, z: 4, y: 3.5 }),
    'road-barrier': Object.freeze({ x: 4, z: 1, y: 1.5 }),
  });

export const INSTALLATION_MATERIALS: readonly MaterialDefinition[] = Object.freeze([
  material(INSTALLATION_ASPHALT, 'airfield-asphalt', 0.42, 0.16, 0.18, 0.19),
  material(INSTALLATION_RUNWAY_MARKING, 'runway-marking', 0.3, 0.82, 0.8, 0.7),
  material(ROOF_CLADDING, 'installation-roof-cladding', 0.62, 0.38, 0.43, 0.36),
  material(GLAZING, 'installation-glazing', 0.24, 0.12, 0.2, 0.25),
  material(INSTALLATION_SAFETY_MARKING, 'installation-safety-marking', 0.2, 0.73, 0.56, 0.16),
]);

export function installationModuleSize(
  kind: InstallationModuleKind,
  quarterTurns: InstallationQuarterTurns,
): Readonly<{ x: number; y: number; z: number }> {
  const size = MODULE_SIZES[kind];
  return quarterTurns % 2 === 0 ? size : Object.freeze({ x: size.z, y: size.y, z: size.x });
}

/** Plans one self-supporting, destructible installation miniature without mutating a world. */
export function planInstallationModule(input: InstallationModuleInput): InstallationModulePlan {
  const scale = 1 / input.voxelSize;
  const origin = {
    x: alignedCell(input.origin.x, scale, 'Installation x origin'),
    y: alignedCell(input.origin.y, scale, 'Installation y origin'),
    z: alignedCell(input.origin.z, scale, 'Installation z origin'),
  };
  const size = MODULE_SIZES[input.kind];
  const dimensions = {
    x: units(size.x, scale),
    y: units(size.y, scale),
    z: units(size.z, scale),
  };
  const builder = new ModuleBuilder();
  buildModule(builder, input.kind, dimensions, scale);

  const cells = [...builder.cells.values()]
    .map(({ coordinate, materialId }) => ({
      coordinate: translate(rotate(coordinate, dimensions, input.quarterTurns), origin),
      materialId,
    }))
    .sort(({ coordinate: left }, { coordinate: right }) => compareCoordinates(left, right));
  const limit = input.voxelSize === 0.25 ? 65_536 : 16_384;
  if (cells.length === 0 || cells.length > limit) {
    throw new RangeError(`Installation module ${input.id} exceeds its ${limit}-cell budget.`);
  }
  return {
    definition: { id: input.id, cells: cells.map(({ coordinate }) => coordinate) },
    edits: cells.map(({ coordinate, materialId }) => ({ coordinate, materialId })),
  };
}

function buildModule(
  builder: ModuleBuilder,
  kind: InstallationModuleKind,
  size: Readonly<VoxelCoordinate>,
  scale: number,
): void {
  switch (kind) {
    case 'hangar':
      buildHangar(builder, size, scale);
      break;
    case 'barracks':
      buildBarracks(builder, size, scale);
      break;
    case 'command':
      buildCommand(builder, size, scale);
      break;
    case 'radar':
      buildRadar(builder, size, scale);
      break;
    case 'depot':
      buildDepot(builder, size, scale);
      break;
    case 'watchtower':
      buildWatchtower(builder, size, scale);
      break;
    case 'hardened-shelter':
      buildHardenedShelter(builder, size, scale);
      break;
    case 'fence':
      buildFence(builder, size, scale);
      break;
    case 'guard-hut':
      buildGuardHut(builder, size, scale);
      break;
    case 'road-barrier':
      buildRoadBarrier(builder, size, scale);
      break;
  }
}

function buildHangar(builder: ModuleBuilder, size: VoxelCoordinate, scale: number): void {
  const wallTop = units(4, scale);
  const thickness = halfUnit(scale);
  const doorWidth = units(6, scale);
  builder.shell(size, wallTop, thickness, ({ x, y, z }) => {
    const doorStart = Math.floor((size.x - doorWidth) / 2);
    return z < thickness && x >= doorStart && x < doorStart + doorWidth && y < units(3.5, scale);
  });
  addGabledRoof(builder, size, wallTop, scale, ROOF_CLADDING);
  const rib = units(2, scale);
  for (let x = rib; x < size.x; x += rib)
    builder.box(x, 0, size.z - thickness, thickness, wallTop, thickness, METAL);
  builder.box(0, 0, 0, thickness, units(1, scale), thickness, INSTALLATION_SAFETY_MARKING);
  builder.box(size.x - thickness, 0, 0, thickness, units(1, scale), thickness, INSTALLATION_SAFETY_MARKING);
}

function buildBarracks(builder: ModuleBuilder, size: VoxelCoordinate, scale: number): void {
  const wallTop = units(2.5, scale);
  const thickness = halfUnit(scale);
  const doorStart = Math.floor(size.x / 2) - units(0.5, scale);
  builder.shell(
    size,
    wallTop,
    thickness,
    ({ x, y, z }) =>
      z < thickness && x >= doorStart && x < doorStart + units(1, scale) && y < units(2, scale),
  );
  addGabledRoof(builder, size, wallTop, scale, ROOF_CLADDING);
  addWindowBand(builder, size, units(1, scale), scale);
}

function buildCommand(builder: ModuleBuilder, size: VoxelCoordinate, scale: number): void {
  const thickness = halfUnit(scale);
  const lowerTop = units(3, scale);
  const upperInset = units(1, scale);
  builder.shell(
    size,
    lowerTop,
    thickness,
    ({ x, y, z }) => z < thickness && x >= units(1, scale) && x < units(2.5, scale) && y < units(2, scale),
  );
  builder.box(0, lowerTop, 0, size.x, thickness, size.z, CONCRETE);
  builder.shell(
    { x: size.x - upperInset * 2, y: size.y, z: size.z - upperInset * 2 },
    size.y - lowerTop - thickness,
    thickness,
    () => false,
    { x: upperInset, y: lowerTop, z: upperInset },
  );
  builder.box(
    upperInset,
    size.y - thickness,
    upperInset,
    size.x - upperInset * 2,
    thickness,
    size.z - upperInset * 2,
    ROOF_CLADDING,
  );
  addWindowBand(builder, size, units(1.25, scale), scale);
}

function buildRadar(builder: ModuleBuilder, size: VoxelCoordinate, scale: number): void {
  const centerX = Math.floor(size.x / 2);
  const centerZ = Math.floor(size.z / 2);
  const plinthHeight = units(1, scale);
  const plinthInset = units(1, scale);
  builder.box(
    plinthInset,
    0,
    plinthInset,
    size.x - plinthInset * 2,
    plinthHeight,
    size.z - plinthInset * 2,
    CONCRETE,
  );
  const mast = halfUnit(scale);
  builder.box(
    centerX - Math.floor(mast / 2),
    plinthHeight,
    centerZ - Math.floor(mast / 2),
    mast,
    units(4.5, scale),
    mast,
    METAL,
  );
  const dishY = units(5.25, scale);
  const dishRadius = units(2, scale);
  for (let y = 0; y < units(2.25, scale); y += 1) {
    const radius = Math.max(thickness(scale), dishRadius - Math.floor(y / 2));
    builder.box(centerX - radius, dishY + y, centerZ, radius * 2 + 1, 1, thickness(scale), ROOF_CLADDING);
  }
  builder.box(
    centerX,
    dishY,
    centerZ,
    thickness(scale),
    units(1, scale),
    thickness(scale),
    INSTALLATION_SAFETY_MARKING,
  );
}

function buildDepot(builder: ModuleBuilder, size: VoxelCoordinate, scale: number): void {
  const thickness = halfUnit(scale);
  const wallTop = units(3.5, scale);
  const doorWidth = units(3, scale);
  builder.shell(size, wallTop, thickness, ({ x, y, z }) => {
    const doorStart = Math.floor((size.x - doorWidth) / 2);
    return z < thickness && x >= doorStart && x < doorStart + doorWidth && y < units(2.5, scale);
  });
  builder.box(0, wallTop, 0, size.x, thickness, size.z, ROOF_CLADDING);
  for (let x = units(1, scale); x < size.x - thickness; x += units(2, scale)) {
    builder.box(x, wallTop, 0, thickness, halfUnit(scale), size.z, METAL);
  }
}

function buildWatchtower(builder: ModuleBuilder, size: VoxelCoordinate, scale: number): void {
  const leg = halfUnit(scale);
  const platformY = units(5, scale);
  for (const x of [0, size.x - leg]) {
    for (const z of [0, size.z - leg]) builder.box(x, 0, z, leg, platformY, leg, METAL);
  }
  builder.box(0, platformY, 0, size.x, thickness(scale), size.z, CONCRETE);
  const cabinInset = halfUnit(scale);
  const cabinTop = units(7, scale);
  builder.shell(
    { x: size.x - cabinInset * 2, y: size.y, z: size.z - cabinInset * 2 },
    cabinTop - platformY,
    thickness(scale),
    () => false,
    { x: cabinInset, y: platformY + thickness(scale), z: cabinInset },
  );
  builder.box(
    cabinInset,
    cabinTop,
    cabinInset,
    size.x - cabinInset * 2,
    thickness(scale),
    size.z - cabinInset * 2,
    ROOF_CLADDING,
  );
  addWindowBand(builder, size, units(6, scale), scale, size.z - cabinInset - thickness(scale));
}

function buildHardenedShelter(builder: ModuleBuilder, size: VoxelCoordinate, scale: number): void {
  const thickness = units(1, scale);
  const doorWidth = units(3, scale);
  const wallTop = units(3, scale);
  builder.shell(size, wallTop, thickness, ({ x, y, z }) => {
    const doorStart = Math.floor((size.x - doorWidth) / 2);
    return z < thickness && x >= doorStart && x < doorStart + doorWidth && y < units(2.5, scale);
  });
  const step = halfUnit(scale);
  for (let inset = 0; inset < units(1.5, scale); inset += step) {
    builder.box(
      inset,
      wallTop + Math.floor(inset / step),
      inset,
      size.x - inset * 2,
      step,
      size.z - inset * 2,
      CONCRETE,
    );
  }
  builder.box(0, 0, 0, thickness, units(1, scale), thickness, INSTALLATION_SAFETY_MARKING);
  builder.box(size.x - thickness, 0, 0, thickness, units(1, scale), thickness, INSTALLATION_SAFETY_MARKING);
}

function buildFence(builder: ModuleBuilder, size: VoxelCoordinate, scale: number): void {
  const post = halfUnit(scale);
  for (const x of [0, size.x - post]) builder.box(x, 0, 0, post, size.y, size.z, METAL);
  for (const y of [halfUnit(scale), size.y - thickness(scale)]) {
    builder.box(0, y, 0, size.x, thickness(scale), thickness(scale), METAL);
  }
}

function buildGuardHut(builder: ModuleBuilder, size: VoxelCoordinate, scale: number): void {
  const wallTop = units(2.5, scale);
  const wallThickness = halfUnit(scale);
  const doorWidth = units(1, scale);
  const doorHeight = units(2, scale);
  const doorStart = Math.floor((size.x - doorWidth) / 2);
  const windowSize = units(1, scale);
  const windowY = units(1, scale);
  const windowZ = Math.floor((size.z - windowSize) / 2);
  builder.shell(size, wallTop, wallThickness, ({ x, y, z }) => {
    const doorway = z < wallThickness && x >= doorStart && x < doorStart + doorWidth && y < doorHeight;
    const sideWindow =
      (x < wallThickness || x >= size.x - wallThickness) &&
      z >= windowZ &&
      z < windowZ + windowSize &&
      y >= windowY &&
      y < windowY + windowSize;
    return doorway || sideWindow;
  });
  for (const x of [0, size.x - wallThickness]) {
    builder.box(x, windowY, windowZ, wallThickness, windowSize, windowSize, GLAZING);
  }
  addGabledRoof(builder, size, wallTop, scale, ROOF_CLADDING);
  builder.box(0, 0, 0, wallThickness, units(0.5, scale), wallThickness, INSTALLATION_SAFETY_MARKING);
  builder.box(
    size.x - wallThickness,
    0,
    0,
    wallThickness,
    units(0.5, scale),
    wallThickness,
    INSTALLATION_SAFETY_MARKING,
  );
}

function buildRoadBarrier(builder: ModuleBuilder, size: VoxelCoordinate, scale: number): void {
  const baseHeight = halfUnit(scale);
  const bodyThickness = halfUnit(scale);
  const bodyZ = Math.floor((size.z - bodyThickness) / 2);
  builder.box(0, 0, 0, size.x, baseHeight, size.z, CONCRETE);
  builder.box(0, baseHeight, bodyZ, size.x, size.y - baseHeight, bodyThickness, CONCRETE);
  const stripeWidth = units(0.5, scale);
  for (let x = 0; x < size.x; x += stripeWidth * 2) {
    builder.box(
      x,
      size.y - thickness(scale),
      bodyZ,
      Math.min(stripeWidth, size.x - x),
      thickness(scale),
      bodyThickness,
      INSTALLATION_SAFETY_MARKING,
    );
  }
}

function addGabledRoof(
  builder: ModuleBuilder,
  size: VoxelCoordinate,
  wallTop: number,
  scale: number,
  materialId: number,
): void {
  const roofThickness = thickness(scale);
  const maximumRise = size.y - wallTop - roofThickness;
  for (let z = 0; z < size.z; z += 1) {
    const normalized = Math.min(z, size.z - z - 1) / Math.max(1, (size.z - 1) / 2);
    const y = wallTop + Math.round(normalized * maximumRise);
    builder.box(0, y, z, size.x, roofThickness, 1, materialId);
    builder.box(0, wallTop, z, roofThickness, Math.max(1, y - wallTop), 1, materialId);
    builder.box(size.x - roofThickness, wallTop, z, roofThickness, Math.max(1, y - wallTop), 1, materialId);
  }
}

function addWindowBand(
  builder: ModuleBuilder,
  size: VoxelCoordinate,
  y: number,
  scale: number,
  z = size.z - thickness(scale),
): void {
  const window = units(1, scale);
  const inset = units(1.5, scale);
  for (let x = inset; x + window < size.x; x += units(2.5, scale)) {
    builder.box(x, y, z, window, window, thickness(scale), GLAZING);
  }
}

class ModuleBuilder {
  readonly cells = new Map<string, { coordinate: VoxelCoordinate; materialId: number }>();

  add(coordinate: VoxelCoordinate, materialId: number): void {
    this.cells.set(key(coordinate), { coordinate, materialId });
  }

  box(
    x: number,
    y: number,
    z: number,
    sizeX: number,
    sizeY: number,
    sizeZ: number,
    materialId: number,
  ): void {
    for (let dz = 0; dz < sizeZ; dz += 1)
      for (let dy = 0; dy < sizeY; dy += 1)
        for (let dx = 0; dx < sizeX; dx += 1) this.add({ x: x + dx, y: y + dy, z: z + dz }, materialId);
  }

  shell(
    size: VoxelCoordinate,
    height: number,
    wallThickness: number,
    opening: (coordinate: VoxelCoordinate) => boolean,
    offset: VoxelCoordinate = { x: 0, y: 0, z: 0 },
  ): void {
    for (let z = 0; z < size.z; z += 1) {
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < size.x; x += 1) {
          const perimeter =
            x < wallThickness ||
            x >= size.x - wallThickness ||
            z < wallThickness ||
            z >= size.z - wallThickness;
          const coordinate = { x: x + offset.x, y: y + offset.y, z: z + offset.z };
          if (perimeter && !opening({ x, y, z })) this.add(coordinate, CONCRETE);
        }
      }
    }
  }
}

function rotate(
  coordinate: VoxelCoordinate,
  size: VoxelCoordinate,
  quarterTurns: InstallationQuarterTurns,
): VoxelCoordinate {
  switch (quarterTurns) {
    case 0:
      return coordinate;
    case 1:
      return { x: size.z - coordinate.z - 1, y: coordinate.y, z: coordinate.x };
    case 2:
      return { x: size.x - coordinate.x - 1, y: coordinate.y, z: size.z - coordinate.z - 1 };
    case 3:
      return { x: coordinate.z, y: coordinate.y, z: size.x - coordinate.x - 1 };
  }
}

function translate(coordinate: VoxelCoordinate, origin: VoxelCoordinate): VoxelCoordinate {
  return { x: coordinate.x + origin.x, y: coordinate.y + origin.y, z: coordinate.z + origin.z };
}

function alignedCell(value: number, scale: number, label: string): number {
  const scaled = value * scale;
  if (!Number.isSafeInteger(scaled)) throw new RangeError(`${label} must align to the voxel grid.`);
  return scaled;
}

function units(value: number, scale: number): number {
  return Math.round(value * scale);
}

function halfUnit(scale: number): number {
  return Math.max(1, Math.round(scale / 2));
}

function thickness(scale: number): number {
  return Math.max(1, Math.round(scale / 4));
}

function key({ x, y, z }: VoxelCoordinate): string {
  return `${x},${y},${z}`;
}

function compareCoordinates(left: VoxelCoordinate, right: VoxelCoordinate): number {
  return left.z - right.z || left.y - right.y || left.x - right.x;
}

function material(
  id: number,
  key: string,
  blastResistance: number,
  r: number,
  g: number,
  b: number,
): Readonly<MaterialDefinition> {
  return Object.freeze({
    formatVersion: CONTRACT_FORMAT_VERSION,
    id,
    key,
    solid: true,
    blastResistance,
    color: Object.freeze({ r, g, b, a: 1 }),
  });
}
