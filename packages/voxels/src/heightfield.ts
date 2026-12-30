import type { ChunkSize, MaterialId, TerrainHeightfield } from './types.js';

export const TERRAIN_HEIGHTFIELD_NO_CAP = 0x40;
const HEIGHT_MASK = 0x3f;
const HEADER_BYTES = 3;
const BASE_MATERIAL = 0;
const CAP_MATERIAL = 1;
const CAP_DEPTH = 2;

function validateColumnHeight(column: number, maximumHeight: number): number {
  const height = column & HEIGHT_MASK;
  if (column > (HEIGHT_MASK | TERRAIN_HEIGHTFIELD_NO_CAP) || height < 1 || height > maximumHeight) {
    throw new RangeError('Invalid voxel heightfield column.');
  }
  return height;
}

/** The page header is base material, cap material, cap depth. Column bytes follow in x + size * z order. */
export function encodeTerrainHeightfield(
  { baseMaterialId, capMaterialId, capDepth, columns }: TerrainHeightfield,
  size: ChunkSize,
  worldHeight: number,
  validMaterials: Uint8Array,
): { data: Uint8Array; occupiedVoxels: number; maximumHeight: number } {
  if (validMaterials[baseMaterialId] !== 1 || validMaterials[capMaterialId] !== 1) {
    throw new RangeError('Voxel heightfield uses an unknown material id.');
  }
  if (!Number.isInteger(capDepth) || capDepth < 1 || capDepth >= size) {
    throw new RangeError('Invalid voxel heightfield cap depth.');
  }
  if (columns.length !== size ** 2) throw new RangeError('Invalid voxel heightfield column count.');
  const maximumColumnHeight = Math.min(worldHeight, size - 1);
  let occupiedVoxels = 0;
  let maximumHeight = 0;
  for (const column of columns) {
    const height = validateColumnHeight(column, maximumColumnHeight);
    occupiedVoxels += height;
    maximumHeight = Math.max(maximumHeight, height);
  }
  const data = new Uint8Array(HEADER_BYTES + columns.length);
  data[BASE_MATERIAL] = baseMaterialId;
  data[CAP_MATERIAL] = capMaterialId;
  data[CAP_DEPTH] = capDepth;
  data.set(columns, HEADER_BYTES);
  return { data, occupiedVoxels, maximumHeight };
}

function baseHeight(column: number, height: number, capDepth: number): number {
  return (column & TERRAIN_HEIGHTFIELD_NO_CAP) !== 0 ? height : Math.max(0, height - capDepth);
}

export function materializeTerrainHeightfield(data: Uint8Array, size: ChunkSize): Uint8Array {
  if (data.length !== HEADER_BYTES + size ** 2)
    throw new RangeError('Invalid voxel heightfield page length.');
  const materials = new Uint8Array(size ** 3);
  const base = data[BASE_MATERIAL];
  const cap = data[CAP_MATERIAL];
  const capDepth = data[CAP_DEPTH];
  if (base === 0 || cap === 0 || capDepth === 0 || capDepth >= size) {
    throw new RangeError('Invalid voxel heightfield page header.');
  }
  for (let z = 0; z < size; z += 1) {
    for (let x = 0; x < size; x += 1) {
      const column = data[HEADER_BYTES + x + size * z];
      const height = validateColumnHeight(column, size - 1);
      const baseTop = baseHeight(column, height, capDepth);
      let index = x + size ** 2 * z;
      for (let y = 0; y < baseTop; y += 1, index += size) materials[index] = base;
      for (let y = baseTop; y < height; y += 1, index += size) materials[index] = cap;
    }
  }
  return materials;
}

export function readHeightfieldVoxel(data: Uint8Array, size: ChunkSize, index: number): MaterialId {
  const x = index % size;
  const y = Math.floor(index / size) % size;
  const z = Math.floor(index / size ** 2);
  const column = data[HEADER_BYTES + x + size * z];
  const height = column & HEIGHT_MASK;
  if (y >= height) return 0;
  return y < baseHeight(column, height, data[CAP_DEPTH]) ? data[BASE_MATERIAL] : data[CAP_MATERIAL];
}

export function sampleHeightfieldSurface(
  data: Uint8Array,
  columnIndex: number,
  maximumLocalY: number,
  solidMaterials: Uint8Array,
): { height: number; materialId: MaterialId } | undefined {
  const column = data[HEADER_BYTES + columnIndex];
  const height = column & HEIGHT_MASK;
  const top = Math.min(height, maximumLocalY + 1);
  const baseTop = baseHeight(column, height, data[CAP_DEPTH]);
  const cap = data[CAP_MATERIAL];
  const base = data[BASE_MATERIAL];
  if (top > baseTop && solidMaterials[cap] === 1) return { height: top, materialId: cap };
  if (baseTop > 0 && solidMaterials[base] === 1) return { height: Math.min(baseTop, top), materialId: base };
  return undefined;
}
