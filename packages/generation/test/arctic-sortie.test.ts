import { validateContract } from '@voxel-strike/contracts';
import {
  StructureSupport,
  applyBlast,
  type StructureDefinition,
  type VoxelWorld,
} from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  ARCTIC_EXTRA_FINE_GENERATOR_VERSION,
  ARCTIC_FINE_GENERATOR_VERSION,
  GENERATOR_ID,
  generateSortie,
  type GeneratedSortie,
  isArcticGenerator,
  isExpandedGenerator,
  isForestGenerator,
} from '../src/index.js';
import { canonicalHash, generatorSignature } from './generator-signature.test-helper.js';

const SEED = 8;
const PROFILE_CASES = [
  [ARCTIC_FINE_GENERATOR_VERSION, 0.5, 'v173'],
  [ARCTIC_EXTRA_FINE_GENERATOR_VERSION, 0.25, 'v174'],
] as const;

describe('versioned compact Arctic tundra', () => {
  it.each(PROFILE_CASES)(
    'makes supported, irregular snowy groves and destructible terrain in %s',
    (version, voxelSize, suffix) => {
      const arctic = generateSortie(SEED, version);

      expect(isArcticGenerator(version)).toBe(true);
      expect(isForestGenerator(version)).toBe(false);
      expect(isExpandedGenerator(version)).toBe(false);
      expect(arctic.world.voxelSize).toBe(voxelSize);
      expect(arctic.mission).toMatchObject({
        id: `arctic-sortie-${suffix}-00000008`,
        biome: 'arctic',
        source: { type: 'seeded', generatorId: GENERATOR_ID, generatorVersion: version },
        worldSize: { x: 128, y: 32, z: 128 },
      });
      expect(validateContract('MissionDefinition', arctic.mission)).toBe(true);

      const conifers = arctic.structures.filter(({ id }) => id.startsWith('arctic-grove-'));
      const roots = expectIrregularSnowyGroves(arctic, conifers);
      const signature = generatorSignature(arctic, 'crosswind');
      expect({
        ...signature,
        materialsHash: canonicalHash(arctic.materials),
        conifers: conifers.length,
        firstRoots: roots.slice(0, 7).map(({ x, z }) => `${x * voxelSize},${z * voxelSize}`),
      }).toMatchSnapshot();
      expectRootSeverance(arctic, conifers[0]!, roots[0]!);

      const snow = arctic.materials.find(({ key }) => key === 'packed-snow')!;
      const rock = arctic.materials.find(({ key }) => key === 'tundra-rock')!;
      expect(snow.solid).toBe(true);
      const snowDepth = 2 / voxelSize;
      const { x, z, top } = findSnowOverRock(arctic.world, snow.id, rock.id, snowDepth);
      const result = applyBlast(arctic.world, {
        center: { x: (x + 0.5) * voxelSize, y: (top - snowDepth / 2) * voxelSize, z: (z + 0.5) * voxelSize },
        radius: 2,
        strength: 0.65,
      });
      expect(result.removedVoxels.length).toBeGreaterThan(0);
      expect(result.removedVoxels.every(({ materialId }) => materialId === snow.id)).toBe(true);
      expect(arctic.world.getColumnSurfaceHeight(x, z)).toBe(top - snowDepth);
      expect(arctic.world.getVoxel(x, top - snowDepth - 1, z)).toBe(rock.id);
    },
    120_000,
  );
});

function expectIrregularSnowyGroves(sortie: GeneratedSortie, trees: readonly StructureDefinition[]) {
  const { world } = sortie;
  const snow = sortie.materials.find(({ key }) => key === 'arctic-canopy-snow')!;
  const foliage = sortie.materials.find(({ key }) => key === 'arctic-conifer-foliage')!;
  const wood = sortie.materials.find(({ key }) => key === 'arctic-conifer-wood')!;
  const heights = new Set<number>();
  const widths = new Set<number>();
  const groveCounts = new Map<string, number>();
  expect(trees.length).toBeGreaterThanOrEqual(28);
  expect(trees.length).toBeLessThanOrEqual(60);
  const roots = trees.map(({ id, cells }) => {
    const root = cells.reduce((lowest, cell) => (cell.y < lowest.y ? cell : lowest));
    const y = cells.map((cell) => cell.y);
    const x = cells.map((cell) => cell.x);
    const z = cells.map((cell) => cell.z);
    heights.add(Math.max(...y) - root.y);
    widths.add(Math.max(...x) - Math.min(...x));
    widths.add(Math.max(...z) - Math.min(...z));
    const grove = id.split('-conifer-')[0]!;
    groveCounts.set(grove, (groveCounts.get(grove) ?? 0) + 1);
    const materials = new Set(cells.map((cell) => world.getVoxel(cell.x, cell.y, cell.z)));
    expect(materials).toEqual(new Set([wood.id, foliage.id, snow.id]));
    expect(world.getVoxel(root.x, root.y, root.z)).toBe(wood.id);
    expect(world.isSolidMaterial(world.getVoxel(root.x, root.y - 1, root.z))).toBe(true);
    expect(
      sortie.landmarks.every(
        ({ position, radius }) =>
          Math.hypot(
            (root.x + 0.5) * world.voxelSize - position.x,
            (root.z + 0.5) * world.voxelSize - position.z,
          ) > radius,
      ),
    ).toBe(true);
    return root;
  });
  expect(heights.size).toBeGreaterThanOrEqual(3);
  expect(widths.size).toBeGreaterThanOrEqual(3);
  expect([...groveCounts.values()].filter((count) => count >= 5).length).toBeGreaterThanOrEqual(4);
  const gaps = roots.map(({ x, z }, index) =>
    Math.min(
      ...roots
        .filter((_, otherIndex) => otherIndex !== index)
        .map((other) => Math.hypot(x - other.x, z - other.z) * world.voxelSize),
    ),
  );
  expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(1);
  return roots;
}

function expectRootSeverance(
  sortie: GeneratedSortie,
  tree: StructureDefinition,
  root: StructureDefinition['cells'][number],
): void {
  const { world } = sortie;
  const scale = world.voxelSize;
  const support = new StructureSupport(world, sortie.structures, { maxCellsPerStructure: 65_536 });
  const blast = applyBlast(world, {
    center: { x: (root.x + 0.5) * scale, y: (root.y + 0.5) * scale, z: (root.z + 0.5) * scale },
    radius: 1.25,
    strength: 1,
  });
  const collapsed = support.collapseAffected(blast.removedVoxels);
  expect(collapsed.fragments.some(({ sourceStructureId }) => sourceStructureId === tree.id)).toBe(true);
  expect(support.getRemainingVoxelCount(tree.id)).toBe(0);
}

function findSnowOverRock(
  world: VoxelWorld,
  snow: number,
  rock: number,
  depth: number,
): { x: number; z: number; top: number } {
  for (let z = depth; z < world.dimensions.z - depth; z += 1) {
    for (let x = depth; x < world.dimensions.x - depth; x += 1) {
      const top = world.getColumnSurfaceHeight(x, z);
      if (top === undefined || world.getVoxel(x, top - depth - 1, z) !== rock) continue;
      const surfaceLayer = Array.from({ length: depth }, (_, offset) =>
        world.getVoxel(x, top - 1 - offset, z),
      );
      if (surfaceLayer.every((material) => material === snow)) return { x, z, top };
    }
  }
  throw new Error('Expected to find a two-unit layer of packed snow over rock.');
}
