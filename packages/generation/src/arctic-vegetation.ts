import type { MaterialDefinition, VoxelCoordinate } from '@voxel-strike/contracts';
import type { StructureDefinition, VoxelEdit, VoxelWorld } from '@voxel-strike/voxels';

import {
  addCell,
  coordinateKey,
  createForestSiteCheck,
  material,
  supportedForestEdits,
} from './forest-vegetation.js';
import { SeededRandom } from './random.js';
import type { GeneratedSortie } from './types.js';

const FOLIAGE = 5;
const WOOD = 6;
const CANOPY_SNOW = 7;

export const ARCTIC_CONIFER_MATERIALS: readonly MaterialDefinition[] = Object.freeze([
  material(FOLIAGE, 'arctic-conifer-foliage', 0.08, 0.12, 0.25, 0.21),
  material(WOOD, 'arctic-conifer-wood', 0.2, 0.26, 0.2, 0.16),
  material(CANOPY_SNOW, 'arctic-canopy-snow', 0.05, 0.88, 0.93, 0.98),
]);

interface Point2 {
  readonly x: number;
  readonly z: number;
}

interface Grove extends Point2 {
  readonly spread: number;
}

const CONIFER_PROFILES = [
  { height: 3.75, width: 1.45, crownBase: 0.9, tierHeight: 0.75, elongation: 0.85, wind: 0.2 },
  { height: 5.25, width: 1.45, crownBase: 1.8, tierHeight: 0.9, elongation: 0.72, wind: 0.35 },
  { height: 5.75, width: 1.9, crownBase: 1.25, tierHeight: 1.25, elongation: 0.85, wind: 0.25 },
  { height: 4.5, width: 1.85, crownBase: 1.65, tierHeight: 0.8, elongation: 0.68, wind: 0.5 },
  { height: 6.75, width: 1.7, crownBase: 2.45, tierHeight: 1.1, elongation: 0.8, wind: 0.3 },
] as const;
type ConiferProfile = (typeof CONIFER_PROFILES)[number];

/** Plants local groves and leaves the terrain between them open. */
export function addArcticConifers(sortie: GeneratedSortie): GeneratedSortie {
  const { world } = sortie;
  const random = new SeededRandom((sortie.mission.seed ^ 0x7d2f_58c1) >>> 0);
  const canPlant = createForestSiteCheck(sortie);
  const groveCenters = selectGroveCenters(sortie, random, canPlant);
  const occupied = new Set(sortie.structures.flatMap(({ cells }) => cells.map(coordinateKey)));
  const planted: { anchor: Point2; radius: number }[] = [];
  const structures: StructureDefinition[] = [];
  const edits: VoxelEdit[] = [];

  for (const [groveIndex, grove] of groveCenters.entries()) {
    const target = random.integer(7, 10);
    let count = 0;
    for (let attempt = 0; attempt < 240 && count < target; attempt += 1) {
      const step = world.voxelSize;
      const spread = Math.floor(grove.spread / step);
      const dx = random.integer(-spread, spread) * step;
      const dz = random.integer(-spread, spread) * step;
      if (dx * dx + dz * dz > grove.spread * grove.spread) continue;

      const anchor = { x: grove.x + dx, z: grove.z + dz };
      const profile = CONIFER_PROFILES[random.integer(0, CONIFER_PROFILES.length - 1)]!;
      const radius = profile.width + profile.wind;
      if (
        !canPlant(anchor, radius) ||
        planted.some((tree) => distance(tree.anchor, anchor) < tree.radius + radius + 0.2)
      ) {
        continue;
      }

      const crown = planArcticConifer(world, anchor, profile, random.integer(0, 3));
      if (crown === undefined || crown.some(({ coordinate }) => occupied.has(coordinateKey(coordinate))))
        continue;
      for (const { coordinate } of crown) occupied.add(coordinateKey(coordinate));
      edits.push(...crown);
      planted.push({ anchor, radius });
      structures.push({
        id: `arctic-grove-${groveIndex + 1}-conifer-${count + 1}`,
        cells: crown.map(({ coordinate }) => coordinate),
      });
      count += 1;
    }
  }

  world.applyEdits(edits);
  return { ...sortie, structures: [...sortie.structures, ...structures] };
}

function selectGroveCenters(
  sortie: GeneratedSortie,
  random: SeededRandom,
  canPlant: (point: Point2, radius: number) => boolean,
): readonly Grove[] {
  const { x, z } = sortie.mission.spawnPosition;
  const { x: sizeX, z: sizeZ } = sortie.mission.worldSize;
  const inwardX = x < sizeX / 2 ? 1 : -1;
  const inwardZ = z < sizeZ / 2 ? 1 : -1;
  const centers = [
    { x: x + inwardX * 18, z: z + inwardZ * 7, spread: 11 },
    { x: x + inwardX * 7, z: z + inwardZ * 18, spread: 11 },
  ];
  for (let attempt = 0; attempt < 60 && centers.length < 6; attempt += 1) {
    const center = {
      x: random.integer(14, sizeX - 14),
      z: random.integer(14, sizeZ - 14),
      spread: random.integer(11, 13),
    };
    if (
      canPlant(center, 4) &&
      centers.every((other) => distance(center, other) > center.spread + other.spread + 4)
    )
      centers.push(center);
  }
  return centers;
}

function planArcticConifer(
  world: VoxelWorld,
  anchor: Point2,
  profile: ConiferProfile,
  orientation: number,
): readonly VoxelEdit[] | undefined {
  const scale = 1 / world.voxelSize;
  const x = Math.floor(anchor.x * scale);
  const z = Math.floor(anchor.z * scale);
  const y = world.getColumnSurfaceHeight(x, z);
  if (y === undefined) return undefined;
  const root = { x, y, z };
  const cells = new Map<string, VoxelEdit>();
  const height = Math.round(profile.height * scale);
  const trunkWidth = Math.max(1, Math.round(0.5 * scale));
  for (let dy = 0; dy < height; dy += 1) {
    const width = dy === 0 ? 1 : trunkWidth;
    for (let dz = 0; dz < width; dz += 1) {
      for (let dx = 0; dx < width; dx += 1) {
        addCell(cells, { x: x + dx, y: y + dy, z: z + dz }, WOOD);
      }
    }
  }
  addAsymmetricCrown(cells, root, profile, scale, height, orientation);
  for (const { coordinate, materialId } of [...cells.values()]) {
    if (materialId !== FOLIAGE && coordinate.y !== y + height - 1) continue;
    const above = { ...coordinate, y: coordinate.y + 1 };
    if (!cells.has(coordinateKey(above))) addCell(cells, above, CANOPY_SNOW);
  }
  return supportedForestEdits(world, cells, y, world.voxelSize === 0.5 ? 420 : 3_360);
}

function addAsymmetricCrown(
  cells: Map<string, VoxelEdit>,
  root: VoxelCoordinate,
  profile: ConiferProfile,
  scale: number,
  height: number,
  orientation: number,
): void {
  const crownStart = Math.round(profile.crownBase * scale);
  const tierHeight = Math.max(2, Math.round(profile.tierHeight * scale));
  const swapAxes = (orientation & 1) === 1;
  const wind = (orientation < 2 ? 1 : -1) * profile.wind * scale;
  for (let y = crownStart; y < height; y += 1) {
    const fraction = (y - crownStart) / Math.max(1, height - crownStart - 1);
    const tier = (y - crownStart) % tierHeight;
    const radius = Math.max(0.45, profile.width * scale * (1 - 0.84 * fraction) * (tier === 0 ? 1 : 0.76));
    const offset = Math.max(-radius * 0.65, Math.min(radius * 0.65, wind * (tier === 0 ? 0.4 : 1)));
    const limit = Math.ceil(radius + Math.abs(offset));
    const narrowRadius = Math.max(0.45, radius * profile.elongation);
    for (let z = -limit; z <= limit; z += 1) {
      for (let x = -limit; x <= limit; x += 1) {
        const along = swapAxes ? z : x;
        const across = swapAxes ? x : z;
        if (((along - offset) / radius) ** 2 + (across / narrowRadius) ** 2 <= 1) {
          const coordinate = { x: root.x + x, y: root.y + y, z: root.z + z };
          if (!cells.has(coordinateKey(coordinate))) addCell(cells, coordinate, FOLIAGE);
        }
      }
    }
  }
}

function distance(first: Point2, second: Point2): number {
  return Math.hypot(first.x - second.x, first.z - second.z);
}
