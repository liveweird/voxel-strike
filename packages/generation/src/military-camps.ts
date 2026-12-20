import type { VoxelCoordinate } from '@voxel-strike/contracts';
import type { StructureDefinition, VoxelEdit, VoxelWorld } from '@voxel-strike/voxels';

import type { GeneratedSortie } from './types.js';

const INSTALLATION_IDS = [
  'service-shelter',
  'bunker-redoubt',
  'warehouse-hammer',
  'watchtower-kite',
  'checkpoint-wall',
] as const;

const MAX_FINE_STRUCTURE_CELLS = 16_384;
const MAX_EXTRA_FINE_STRUCTURE_CELLS = 65_536;

interface Bounds {
  readonly min: VoxelCoordinate;
  readonly max: VoxelCoordinate;
}

interface Palette {
  readonly concrete: number;
  readonly metal: number;
}

interface PlannedStructure {
  readonly definition: StructureDefinition;
  readonly materials: ReadonlyMap<string, number>;
}

/**
 * Replaces the five historical block buildings with purpose-built military camp architecture.
 * Call this only from a new generator identity because it edits the authoritative voxel world.
 */
export function rebuildMilitaryInstallations(sortie: GeneratedSortie): GeneratedSortie {
  const scale = cellsPerWorldUnit(sortie.world);
  const palette = resolvePalette(sortie);
  const previous = new Map(sortie.structures.map((structure) => [structure.id, structure]));
  const ownedByInstallations = new Set<string>();
  const ownedByExistingStructures = new Set(
    sortie.structures.flatMap(({ cells }) => cells.map((coordinate) => coordinateKey(coordinate))),
  );

  for (const id of INSTALLATION_IDS) {
    const structure = previous.get(id);
    if (structure === undefined) throw new RangeError(`Cannot rebuild missing installation ${id}.`);
    for (const coordinate of structure.cells) ownedByInstallations.add(coordinateKey(coordinate));
  }

  const rebuiltById = new Map<string, StructureDefinition>();
  const props: StructureDefinition[] = [];
  const plans: PlannedStructure[] = [];
  const record = (plan: PlannedStructure): void => {
    plans.push(plan);
    rebuiltById.set(plan.definition.id, plan.definition);
  };
  for (const id of INSTALLATION_IDS) {
    const structure = previous.get(id)!;
    const bounds = structureBounds(structure);
    switch (id) {
      case 'service-shelter':
        record(buildServiceShelter(bounds, scale, palette));
        break;
      case 'bunker-redoubt': {
        record(buildBunker(bounds, scale, palette));
        const stores = buildBunkerStores(bounds, scale, palette);
        if (stores.definition.cells.length > 0) {
          plans.push(stores);
          props.push(stores.definition);
        }
        break;
      }
      case 'warehouse-hammer': {
        record(buildWarehouse(bounds, scale, palette));
        const warehouseProps = buildWarehouseProps(bounds, scale, palette);
        plans.push(...warehouseProps);
        props.push(...warehouseProps.map(({ definition }) => definition));
        break;
      }
      case 'watchtower-kite':
        record(buildWatchtower(bounds, scale, palette));
        break;
      case 'checkpoint-wall':
        record(buildCheckpoint(bounds, scale, palette));
        break;
    }
  }

  const rebuilt = sortie.structures
    .map((structure) => rebuiltById.get(structure.id) ?? structure)
    .concat(props);
  validateRebuild(sortie.world, rebuilt, ownedByExistingStructures);

  const replacementEdits = plans.flatMap(({ definition, materials }) =>
    definition.cells.map((coordinate) => ({
      coordinate,
      materialId: materials.get(coordinateKey(coordinate))!,
    })),
  );
  const edits: VoxelEdit[] = [
    ...[...ownedByInstallations].map((key) => ({ coordinate: parseCoordinateKey(key), materialId: 0 })),
    ...replacementEdits,
  ];
  sortie.world.applyEdits(edits);
  return { ...sortie, structures: rebuilt };
}

function buildServiceShelter(bounds: Bounds, scale: number, palette: Palette): PlannedStructure {
  const builder = new StructureBuilder('service-shelter', bounds, palette.metal);
  const thickness = halfUnit(scale);
  const wallTop = bounds.min.y + units(2, scale);
  const doorWidth = units(2, scale);
  const doorStart = centeredStart(bounds.min.x, bounds.max.x, doorWidth);

  builder.shell(bounds.min.y, wallTop, thickness, ({ x, y, z }) => {
    const doubleDoor = z < bounds.min.z + thickness && x >= doorStart && x < doorStart + doorWidth;
    return doubleDoor && y < bounds.min.y + units(1.75, scale);
  });
  addGabledRoof(builder, bounds, wallTop, thickness, palette.metal, scale);
  addDoorFrame(
    builder,
    bounds.min.z,
    doorStart,
    doorWidth,
    bounds.min.y,
    wallTop,
    thickness,
    palette.concrete,
  );
  return builder.plan();
}

function buildBunker(bounds: Bounds, scale: number, palette: Palette): PlannedStructure {
  const builder = new StructureBuilder('bunker-redoubt', bounds, palette.concrete);
  const lowerThickness = units(1, scale);
  const inset = halfUnit(scale);
  const upper = insetBounds(bounds, inset);
  const lowerTop = bounds.min.y + units(1, scale);
  const roofY = bounds.min.y + units(2.5, scale);
  const entranceWidth = units(1.5, scale);
  const entranceStart = bounds.min.x + units(1, scale);

  builder.shell(
    bounds.min.y,
    lowerTop,
    lowerThickness,
    ({ x, y, z }) =>
      z < bounds.min.z + lowerThickness &&
      x >= entranceStart &&
      x < entranceStart + entranceWidth &&
      y < bounds.min.y + units(2, scale),
  );
  builder.shell(
    lowerTop,
    roofY,
    halfUnit(scale),
    ({ x, y, z }) => {
      const entrance =
        z < upper.min.z + halfUnit(scale) &&
        x >= entranceStart &&
        x < entranceStart + entranceWidth &&
        y < bounds.min.y + units(2, scale);
      const slitY = y >= bounds.min.y + units(1.25, scale) && y < bounds.min.y + units(1.75, scale);
      const rearSlit =
        z >= upper.max.z - halfUnit(scale) + 1 &&
        x >= centeredStart(upper.min.x, upper.max.x, units(2, scale)) &&
        x < centeredStart(upper.min.x, upper.max.x, units(2, scale)) + units(2, scale);
      const sideSlit =
        x >= upper.max.x - halfUnit(scale) + 1 &&
        z >= centeredStart(upper.min.z, upper.max.z, units(1.5, scale)) &&
        z < centeredStart(upper.min.z, upper.max.z, units(1.5, scale)) + units(1.5, scale);
      return entrance || (slitY && (rearSlit || sideSlit));
    },
    upper,
  );
  builder.slab(upper.min.x, upper.max.x, roofY, upper.min.z, upper.max.z, palette.concrete);
  const ventSize = units(0.75, scale);
  builder.box(
    upper.max.x - units(1.5, scale),
    roofY + 1,
    upper.min.z + units(1, scale),
    ventSize,
    halfUnit(scale),
    ventSize,
    palette.metal,
  );
  return builder.plan();
}

function buildBunkerStores(bounds: Bounds, scale: number, palette: Palette): PlannedStructure {
  const builder = new StructureBuilder('bunker-field-stores', bounds, palette.metal);
  const size = units(0.75, scale);
  const startX = bounds.max.x - units(2.5, scale);
  const startZ = bounds.min.z + units(1.25, scale);
  builder.box(startX, bounds.min.y, startZ, size, size, size, palette.metal);
  builder.box(startX - size - 1, bounds.min.y, startZ, size, size, size, palette.metal);
  return builder.plan();
}

function buildWarehouse(bounds: Bounds, scale: number, palette: Palette): PlannedStructure {
  const builder = new StructureBuilder('warehouse-hammer', bounds, palette.concrete);
  const thickness = halfUnit(scale);
  const wallTop = bounds.min.y + units(3.5, scale);
  const loadingWidth = units(3, scale);
  const loadingStart = centeredStart(bounds.min.x, bounds.max.x, loadingWidth);
  const sideDoorStart = bounds.min.z + units(1, scale);

  builder.shell(bounds.min.y, wallTop, thickness, ({ x, y, z }) => {
    const loadingDoor =
      z < bounds.min.z + thickness &&
      x >= loadingStart &&
      x < loadingStart + loadingWidth &&
      y < bounds.min.y + units(3, scale);
    const personnelDoor =
      x >= bounds.max.x - thickness + 1 &&
      z >= sideDoorStart &&
      z < sideDoorStart + units(1, scale) &&
      y < bounds.min.y + units(2, scale);
    return loadingDoor || personnelDoor;
  });
  addGabledRoof(builder, bounds, wallTop, thickness, palette.metal, scale);
  addDoorFrame(
    builder,
    bounds.min.z,
    loadingStart,
    loadingWidth,
    bounds.min.y,
    wallTop,
    thickness,
    palette.metal,
  );
  return builder.plan();
}

function buildWarehouseProps(bounds: Bounds, scale: number, palette: Palette): PlannedStructure[] {
  const apron = new StructureBuilder('warehouse-loading-platform', bounds, palette.concrete);
  const loadingWidth = units(3, scale);
  apron.box(
    centeredStart(bounds.min.x, bounds.max.x, loadingWidth),
    bounds.min.y,
    bounds.min.z + halfUnit(scale),
    loadingWidth,
    halfUnit(scale),
    units(1.5, scale),
    palette.concrete,
  );

  const cargo = new StructureBuilder('warehouse-cargo-stack', bounds, palette.metal);
  const boxSize = units(1, scale);
  const x = bounds.max.x - units(2.5, scale);
  const z = bounds.max.z - units(2, scale);
  cargo.box(x, bounds.min.y, z, boxSize, boxSize, boxSize, palette.metal);
  cargo.box(x - boxSize - 1, bounds.min.y, z, boxSize, boxSize, boxSize, palette.metal);
  cargo.box(x, bounds.min.y + boxSize, z, boxSize, halfUnit(scale), boxSize, palette.metal);
  return [apron.plan(), cargo.plan()];
}

function buildWatchtower(bounds: Bounds, scale: number, palette: Palette): PlannedStructure {
  const builder = new StructureBuilder('watchtower-kite', bounds, palette.metal);
  const post = halfUnit(scale);
  const platformY = bounds.min.y + units(5.5, scale);
  const cabinTop = platformY + units(2, scale);
  const inset = halfUnit(scale);
  for (const x of [bounds.min.x + inset, bounds.max.x - inset - post + 1]) {
    for (const z of [bounds.min.z + inset, bounds.max.z - inset - post + 1]) {
      builder.box(x, bounds.min.y, z, post, platformY - bounds.min.y, post, palette.metal);
    }
  }
  builder.slab(bounds.min.x, bounds.max.x, platformY, bounds.min.z, bounds.max.z, palette.concrete);
  builder.shell(platformY + 1, cabinTop, post, ({ x, y, z }) => {
    const observationBand = y >= platformY + units(1, scale);
    const centered =
      (x >= bounds.min.x + units(1, scale) && x <= bounds.max.x - units(1, scale)) ||
      (z >= bounds.min.z + units(1, scale) && z <= bounds.max.z - units(1, scale));
    return observationBand && centered;
  });
  builder.slab(bounds.min.x, bounds.max.x, cabinTop, bounds.min.z, bounds.max.z, palette.metal);
  return builder.plan();
}

function buildCheckpoint(bounds: Bounds, scale: number, palette: Palette): PlannedStructure {
  const builder = new StructureBuilder('checkpoint-wall', bounds, palette.concrete);
  const alongX = width(bounds) >= depth(bounds);
  const gateWidth = units(3.5, scale);
  const postSize = halfUnit(scale);
  const height = units(1.5, scale);
  const axisMin = alongX ? bounds.min.x : bounds.min.z;
  const axisMax = alongX ? bounds.max.x : bounds.max.z;
  const gateStart = centeredStart(axisMin, axisMax, gateWidth);
  for (let axis = axisMin; axis <= axisMax; axis += 1) {
    if (axis >= gateStart && axis < gateStart + gateWidth) continue;
    for (let y = bounds.min.y; y < bounds.min.y + height; y += 1) {
      builder.add(
        alongX ? { x: axis, y, z: bounds.min.z } : { x: bounds.min.x, y, z: axis },
        palette.concrete,
      );
    }
  }
  for (const axis of [gateStart - postSize, gateStart + gateWidth]) {
    builder.box(
      alongX ? axis : bounds.min.x,
      bounds.min.y,
      alongX ? bounds.min.z : axis,
      alongX ? postSize : width(bounds),
      units(2.5, scale),
      alongX ? depth(bounds) : postSize,
      palette.metal,
    );
  }
  return builder.plan();
}

function addGabledRoof(
  builder: StructureBuilder,
  bounds: Bounds,
  wallTop: number,
  thickness: number,
  materialId: number,
  scale: number,
): void {
  const riseLimit = units(1.5, scale);
  for (let z = bounds.min.z; z <= bounds.max.z; z += 1) {
    const rise = Math.min(riseLimit, Math.floor(Math.min(z - bounds.min.z, bounds.max.z - z) / 2));
    const y = wallTop + rise;
    for (let x = bounds.min.x; x <= bounds.max.x; x += 1) {
      for (let layer = 0; layer < thickness; layer += 1) builder.add({ x, y: y + layer, z }, materialId);
    }
    for (const x of [bounds.min.x, bounds.max.x]) {
      for (let fillY = wallTop; fillY < y; fillY += 1) builder.add({ x, y: fillY, z }, materialId);
    }
  }
}

function addDoorFrame(
  builder: StructureBuilder,
  frontZ: number,
  doorStart: number,
  doorWidth: number,
  baseY: number,
  topY: number,
  thickness: number,
  materialId: number,
): void {
  for (const x of [doorStart - thickness, doorStart + doorWidth]) {
    builder.box(x, baseY, frontZ, thickness, topY - baseY, thickness, materialId);
  }
  builder.box(doorStart, topY - thickness, frontZ, doorWidth, thickness, thickness, materialId);
}

class StructureBuilder {
  readonly #cells = new Map<string, VoxelCoordinate>();
  readonly #materials = new Map<string, number>();

  constructor(
    readonly id: string,
    readonly bounds: Bounds,
    readonly defaultMaterial: number,
  ) {}

  add(coordinate: VoxelCoordinate, materialId = this.defaultMaterial): void {
    if (!inside(coordinate, this.bounds)) return;
    const key = coordinateKey(coordinate);
    this.#cells.set(key, coordinate);
    this.#materials.set(key, materialId);
  }

  box(
    x: number,
    y: number,
    z: number,
    sizeX: number,
    sizeY: number,
    sizeZ: number,
    materialId = this.defaultMaterial,
  ): void {
    for (let dz = 0; dz < sizeZ; dz += 1) {
      for (let dy = 0; dy < sizeY; dy += 1) {
        for (let dx = 0; dx < sizeX; dx += 1) this.add({ x: x + dx, y: y + dy, z: z + dz }, materialId);
      }
    }
  }

  shell(
    minY: number,
    maxYExclusive: number,
    thickness: number,
    opening: (coordinate: VoxelCoordinate) => boolean,
    horizontalBounds = this.bounds,
  ): void {
    for (let z = horizontalBounds.min.z; z <= horizontalBounds.max.z; z += 1) {
      for (let y = minY; y < maxYExclusive; y += 1) {
        for (let x = horizontalBounds.min.x; x <= horizontalBounds.max.x; x += 1) {
          const perimeter =
            x < horizontalBounds.min.x + thickness ||
            x > horizontalBounds.max.x - thickness ||
            z < horizontalBounds.min.z + thickness ||
            z > horizontalBounds.max.z - thickness;
          const coordinate = { x, y, z };
          if (perimeter && !opening(coordinate)) this.add(coordinate);
        }
      }
    }
  }

  slab(minX: number, maxX: number, y: number, minZ: number, maxZ: number, materialId: number): void {
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) this.add({ x, y, z }, materialId);
    }
  }

  plan(): PlannedStructure {
    return {
      definition: {
        id: this.id,
        cells: [...this.#cells.values()].sort(compareCoordinates),
      },
      materials: this.#materials,
    };
  }
}

function validateRebuild(
  world: VoxelWorld,
  structures: readonly StructureDefinition[],
  replaceableCells: ReadonlySet<string>,
): void {
  const ownerByCell = new Map<string, string>();
  const maxCells = world.voxelSize === 0.25 ? MAX_EXTRA_FINE_STRUCTURE_CELLS : MAX_FINE_STRUCTURE_CELLS;
  for (const structure of structures) {
    if (structure.cells.length === 0) throw new RangeError(`Rebuilt structure ${structure.id} is empty.`);
    if (structure.cells.length > maxCells)
      throw new RangeError(`Rebuilt structure ${structure.id} is too large.`);
    for (const coordinate of structure.cells) {
      if (!insideWorld(coordinate, world))
        throw new RangeError(`Rebuilt structure ${structure.id} exceeds the world.`);
      const key = coordinateKey(coordinate);
      const owner = ownerByCell.get(key);
      if (owner !== undefined)
        throw new RangeError(`Rebuilt structures ${owner} and ${structure.id} overlap at ${key}.`);
      ownerByCell.set(key, structure.id);
      if (!replaceableCells.has(key) && world.getVoxel(coordinate.x, coordinate.y, coordinate.z) !== 0) {
        throw new RangeError(`Rebuilt structure ${structure.id} would overwrite voxel ${key}.`);
      }
    }
  }
}

function resolvePalette(sortie: GeneratedSortie): Palette {
  const concrete = sortie.materials.find(({ key }) => key === 'weathered-concrete')?.id;
  const metal = sortie.materials.find(({ key }) => key === 'painted-metal')?.id;
  if (concrete === undefined || metal === undefined) {
    throw new RangeError('Military installations require concrete and metal materials.');
  }
  return { concrete, metal };
}

function structureBounds(structure: StructureDefinition): Bounds {
  const first = structure.cells[0];
  if (first === undefined) throw new RangeError(`Structure ${structure.id} is empty.`);
  const min = { ...first };
  const max = { ...first };
  for (const coordinate of structure.cells.slice(1)) {
    min.x = Math.min(min.x, coordinate.x);
    min.y = Math.min(min.y, coordinate.y);
    min.z = Math.min(min.z, coordinate.z);
    max.x = Math.max(max.x, coordinate.x);
    max.y = Math.max(max.y, coordinate.y);
    max.z = Math.max(max.z, coordinate.z);
  }
  return { min, max };
}

function cellsPerWorldUnit(world: VoxelWorld): number {
  if (world.voxelSize !== 0.5 && world.voxelSize !== 0.25) {
    throw new RangeError('Military installation detail requires Fine or Extra fine voxels.');
  }
  return 1 / world.voxelSize;
}

function units(value: number, scale: number): number {
  return Math.max(1, Math.round(value * scale));
}

function halfUnit(scale: number): number {
  return Math.max(1, Math.round(scale / 2));
}

function insetBounds(bounds: Bounds, amount: number): Bounds {
  return {
    min: { x: bounds.min.x + amount, y: bounds.min.y, z: bounds.min.z + amount },
    max: { x: bounds.max.x - amount, y: bounds.max.y, z: bounds.max.z - amount },
  };
}

function centeredStart(minimum: number, maximum: number, size: number): number {
  return Math.floor((minimum + maximum - size + 1) / 2);
}

function width(bounds: Bounds): number {
  return bounds.max.x - bounds.min.x + 1;
}

function depth(bounds: Bounds): number {
  return bounds.max.z - bounds.min.z + 1;
}

function inside(coordinate: VoxelCoordinate, bounds: Bounds): boolean {
  return (
    coordinate.x >= bounds.min.x &&
    coordinate.x <= bounds.max.x &&
    coordinate.y >= bounds.min.y &&
    coordinate.y <= bounds.max.y &&
    coordinate.z >= bounds.min.z &&
    coordinate.z <= bounds.max.z
  );
}

function insideWorld(coordinate: VoxelCoordinate, world: VoxelWorld): boolean {
  return (
    coordinate.x >= 0 &&
    coordinate.x < world.dimensions.x &&
    coordinate.y >= 0 &&
    coordinate.y < world.dimensions.y &&
    coordinate.z >= 0 &&
    coordinate.z < world.dimensions.z
  );
}

function coordinateKey({ x, y, z }: Readonly<VoxelCoordinate>): string {
  return `${x},${y},${z}`;
}

function parseCoordinateKey(key: string): VoxelCoordinate {
  const [x, y, z] = key.split(',').map(Number);
  if (x === undefined || y === undefined || z === undefined)
    throw new Error(`Invalid coordinate key ${key}.`);
  return { x, y, z };
}

function compareCoordinates(left: VoxelCoordinate, right: VoxelCoordinate): number {
  return left.z - right.z || left.y - right.y || left.x - right.x;
}
