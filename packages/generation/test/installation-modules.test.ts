import {
  CONTRACT_FORMAT_VERSION,
  type MaterialDefinition,
  type VoxelCoordinate,
} from '@voxel-strike/contracts';
import { StructureSupport, VoxelWorld, applyBlast } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  INSTALLATION_MATERIALS,
  installationModuleSize,
  planInstallationModule,
  type InstallationModuleKind,
  type InstallationQuarterTurns,
} from '../src/installation-modules.js';

const KINDS: readonly InstallationModuleKind[] = [
  'hangar',
  'barracks',
  'command',
  'radar',
  'depot',
  'watchtower',
  'hardened-shelter',
  'fence',
  'guard-hut',
  'road-barrier',
];

const BASE_MATERIALS: readonly MaterialDefinition[] = [
  material(1, 'ground'),
  material(2, 'stone'),
  material(3, 'weathered-concrete'),
  material(4, 'painted-metal'),
];

describe('installation module planning', () => {
  it.each([0.5, 0.25] as const)('builds bounded rooted modules at %f-unit voxels', (voxelSize) => {
    const origin = { x: 4, y: 2, z: 5 };
    const scale = 1 / voxelSize;
    for (const kind of KINDS) {
      for (const quarterTurns of [0, 1, 2, 3] as const) {
        const plan = planInstallationModule({
          id: `${kind}-${quarterTurns}`,
          kind,
          origin,
          quarterTurns,
          voxelSize,
        });
        const expected = installationModuleSize(kind, quarterTurns);
        const bounds = boundsOf(plan.definition.cells);
        expect(bounds.min.x).toBeGreaterThanOrEqual(origin.x * scale);
        expect(bounds.min.y).toBe(origin.y * scale);
        expect(bounds.min.z).toBeGreaterThanOrEqual(origin.z * scale);
        expect(bounds.max.x).toBeLessThan(origin.x * scale + expected.x * scale);
        expect(bounds.max.y).toBeLessThan(origin.y * scale + expected.y * scale);
        expect(bounds.max.z).toBeLessThan(origin.z * scale + expected.z * scale);
        expect(plan.definition.cells.length).toBeLessThanOrEqual(voxelSize === 0.25 ? 65_536 : 16_384);
        expect(plan.edits.map(({ coordinate }) => coordinate)).toEqual(plan.definition.cells);
        expect(new Set(plan.definition.cells.map(key)).size).toBe(plan.definition.cells.length);
        expect(plan.definition.cells).toEqual([...plan.definition.cells].sort(compareCoordinates));
        assertEveryCellReachesFoundation(plan.definition.cells, origin.y * scale, `${kind}/${quarterTurns}`);
      }
    }
  });

  it('rotates rectangular footprints while retaining their architecture', () => {
    expect(installationModuleSize('hangar', 0)).toEqual({ x: 12, z: 10, y: 6 });
    expect(installationModuleSize('hangar', 1)).toEqual({ x: 10, z: 12, y: 6 });
    const signatures = [0, 1, 2, 3].map((quarterTurns) =>
      planInstallationModule({
        id: `hangar-${quarterTurns}`,
        kind: 'hangar',
        origin: { x: 0, y: 0, z: 0 },
        quarterTurns: quarterTurns as InstallationQuarterTurns,
        voxelSize: 0.5,
      }).definition.cells.map(key),
    );
    expect(signatures[0]).not.toEqual(signatures[1]);
    expect(signatures[0]).not.toEqual(signatures[2]);
    expect(signatures[1]).not.toEqual(signatures[3]);
  });

  it('publishes the checkpoint module dimensions in every orientation', () => {
    expect(installationModuleSize('guard-hut', 0)).toEqual({ x: 4, z: 4, y: 3.5 });
    expect(installationModuleSize('guard-hut', 1)).toEqual({ x: 4, z: 4, y: 3.5 });
    expect(installationModuleSize('road-barrier', 0)).toEqual({ x: 4, z: 1, y: 1.5 });
    expect(installationModuleSize('road-barrier', 1)).toEqual({ x: 1, z: 4, y: 1.5 });
    expect(installationModuleSize('road-barrier', 2)).toEqual({ x: 4, z: 1, y: 1.5 });
    expect(installationModuleSize('road-barrier', 3)).toEqual({ x: 1, z: 4, y: 1.5 });
  });

  it.each([0.5, 0.25] as const)(
    'keeps the guard-hut doorway open and gives it two connected glazed windows at %f-unit voxels',
    (voxelSize) => {
      const scale = 1 / voxelSize;
      const plan = planInstallationModule({
        id: 'checkpoint-hut',
        kind: 'guard-hut',
        origin: { x: 0, y: 0, z: 0 },
        quarterTurns: 0,
        voxelSize,
      });
      const width = 4 * scale;
      const doorWidth = 1 * scale;
      const doorStart = Math.floor((width - doorWidth) / 2);
      const occupied = new Map(plan.edits.map((edit) => [key(edit.coordinate), edit.materialId]));
      for (let y = 0; y < 2 * scale; y += 1) {
        for (let x = doorStart; x < doorStart + doorWidth; x += 1) {
          expect(occupied.has(key({ x, y, z: 0 }))).toBe(false);
        }
      }
      const windowZ = Math.floor((4 * scale - 1 * scale) / 2);
      const windowY = 1 * scale;
      expect(occupied.get(key({ x: 0, y: windowY, z: windowZ }))).toBe(23);
      expect(occupied.get(key({ x: width - scale / 2, y: windowY, z: windowZ }))).toBe(23);
    },
  );

  it.each([0.5, 0.25] as const)(
    'builds a rooted concrete road barrier with repeated safety markings at %f-unit voxels',
    (voxelSize) => {
      const plan = planInstallationModule({
        id: 'checkpoint-barrier',
        kind: 'road-barrier',
        origin: { x: 0, y: 0, z: 0 },
        quarterTurns: 0,
        voxelSize,
      });
      expect(plan.edits.some(({ materialId }) => materialId === 3)).toBe(true);
      expect(plan.edits.filter(({ materialId }) => materialId === 24).length).toBeGreaterThanOrEqual(
        2 / voxelSize,
      );
      const base = plan.definition.cells.filter(({ y }) => y === 0);
      expect(new Set(base.map(({ x }) => x)).size).toBe(4 / voxelSize);
      expect(new Set(base.map(({ z }) => z)).size).toBe(1 / voxelSize);
    },
  );

  it.each([
    ['guard-hut', 0.5, 240],
    ['guard-hut', 0.25, 1_600],
    ['road-barrier', 0.5, 40],
    ['road-barrier', 0.25, 300],
  ] as const)('keeps %s at %f-unit voxels within its dedicated %i-cell budget', (kind, voxelSize, budget) => {
    const plan = planInstallationModule({
      id: `${kind}-budget`,
      kind,
      origin: { x: 0, y: 0, z: 0 },
      quarterTurns: 0,
      voxelSize,
    });
    expect(plan.definition.cells.length).toBeGreaterThan(0);
    expect(plan.definition.cells.length).toBeLessThanOrEqual(budget);
  });

  it('publishes a unique solid material palette for airfield and building details', () => {
    expect(INSTALLATION_MATERIALS.map(({ id }) => id)).toEqual([20, 21, 22, 23, 24]);
    expect(new Set(INSTALLATION_MATERIALS.map(({ key }) => key)).size).toBe(5);
    expect(INSTALLATION_MATERIALS.every(({ solid }) => solid)).toBe(true);
    expect(
      INSTALLATION_MATERIALS.every(({ formatVersion }) => formatVersion === CONTRACT_FORMAT_VERSION),
    ).toBe(true);
  });

  it('keeps blast damage authoritative', () => {
    const voxelSize = 0.5;
    const origin = { x: 4, y: 2, z: 4 };
    const plan = planInstallationModule({
      id: 'blast-hangar',
      kind: 'hangar',
      origin,
      quarterTurns: 0,
      voxelSize,
    });
    const world = createWorld(voxelSize);
    const groundY = origin.y / voxelSize - 1;
    world.applyEdits([...foundation(plan.definition.cells, groundY), ...plan.edits]);
    const support = new StructureSupport(world, [plan.definition]);
    const bounds = boundsOf(plan.definition.cells);
    const target = plan.definition.cells.find(
      ({ x, y, z }) =>
        y === bounds.max.y && x === Math.floor((bounds.min.x + bounds.max.x) / 2) && z > bounds.min.z,
    );
    if (target === undefined) throw new Error('Hangar roof target is missing.');

    const blast = applyBlast(world, {
      center: {
        x: (target.x + 0.5) * voxelSize,
        y: (target.y + 0.5) * voxelSize,
        z: (target.z + 0.5) * voxelSize,
      },
      radius: 1.5,
      strength: 1,
    });
    const collapse = support.collapseAffected(blast.removedVoxels);

    expect(blast.removedVoxels.some(({ coordinate }) => key(coordinate) === key(target))).toBe(true);
    expect(world.getVoxel(target.x, target.y, target.z)).toBe(0);
    expect(collapse.pendingStructureIds).toEqual([]);
    expect(support.getRemainingVoxelCount(plan.definition.id)).toBeLessThan(plan.definition.cells.length);
  });

  it.each([0.5, 0.25] as const)(
    'collapses a watchtower after severing every foundation leg at %f-unit voxels',
    (voxelSize) => {
      const origin = { x: 4, y: 2, z: 5 };
      const plan = planInstallationModule({
        id: 'severed-watchtower',
        kind: 'watchtower',
        origin,
        quarterTurns: 0,
        voxelSize,
      });
      const world = createWorld(voxelSize);
      const baseY = origin.y / voxelSize;
      world.applyEdits([...foundation(plan.definition.cells, baseY - 1), ...plan.edits]);
      const support = new StructureSupport(world, [plan.definition]);
      const roots = plan.edits.filter(({ coordinate }) => coordinate.y === baseY);
      expect(roots.length).toBeGreaterThan(0);
      world.applyEdits(roots.map(({ coordinate }) => ({ coordinate, materialId: 0 })));
      const collapse = support.collapseAffected(roots);
      expect(collapse.fragments.length).toBeGreaterThan(0);
      expect(collapse.removedVoxels.length).toBe(plan.definition.cells.length - roots.length);
      expect(support.getRemainingVoxelCount(plan.definition.id)).toBe(0);
    },
  );

  it.each([
    ['guard-hut', 0.5],
    ['guard-hut', 0.25],
    ['road-barrier', 0.5],
    ['road-barrier', 0.25],
  ] as const)('collapses a %s after its local foundation is removed at %f-unit voxels', (kind, voxelSize) => {
    const origin = { x: 4, y: 2, z: 5 };
    const plan = planInstallationModule({
      id: `unsupported-${kind}`,
      kind,
      origin,
      quarterTurns: 0,
      voxelSize,
    });
    const world = createWorld(voxelSize);
    const baseY = origin.y / voxelSize;
    world.applyEdits([...foundation(plan.definition.cells, baseY - 1), ...plan.edits]);
    const support = new StructureSupport(world, [plan.definition]);
    const roots = plan.edits.filter(({ coordinate }) => coordinate.y === baseY);
    expect(roots.length).toBeGreaterThan(0);

    world.applyEdits(roots.map(({ coordinate }) => ({ coordinate, materialId: 0 })));
    const collapse = support.collapseAffected(roots);

    expect(collapse.fragments.length).toBeGreaterThan(0);
    expect(collapse.removedVoxels.length).toBe(plan.definition.cells.length - roots.length);
    expect(support.getRemainingVoxelCount(plan.definition.id)).toBe(0);
  });

  it('rejects origins that do not align with the requested voxel grid', () => {
    expect(() =>
      planInstallationModule({
        id: 'misaligned-hangar',
        kind: 'hangar',
        origin: { x: 0.1, y: 0, z: 0 },
        quarterTurns: 0,
        voxelSize: 0.5,
      }),
    ).toThrow(/align/);
  });
});

function createWorld(voxelSize: 0.5 | 0.25): VoxelWorld {
  return new VoxelWorld({
    dimensions: { x: 128, y: 64, z: 128 },
    chunkSize: 16,
    voxelSize,
    materials: [...BASE_MATERIALS, ...INSTALLATION_MATERIALS],
  });
}

function foundation(cells: readonly Readonly<VoxelCoordinate>[], y: number) {
  const columns = new Set(cells.filter((cell) => cell.y === y + 1).map(({ x, z }) => `${x},${z}`));
  return [...columns].map((column) => {
    const [x, z] = column.split(',').map(Number) as [number, number];
    return { coordinate: { x, y, z }, materialId: 1 };
  });
}

function assertEveryCellReachesFoundation(
  cells: readonly Readonly<VoxelCoordinate>[],
  foundationY: number,
  label: string,
): void {
  const remaining = new Set(cells.map(key));
  const connected = cells.filter(({ y }) => y === foundationY);
  for (const cell of connected) remaining.delete(key(cell));
  for (let index = 0; index < connected.length; index += 1) {
    for (const neighbor of neighbors(connected[index]!)) {
      if (!remaining.delete(key(neighbor))) continue;
      connected.push(neighbor);
    }
  }
  expect(connected.length).toBeGreaterThan(0);
  expect(remaining.size, label).toBe(0);
}

function neighbors({ x, y, z }: Readonly<VoxelCoordinate>): VoxelCoordinate[] {
  return [
    { x: x - 1, y, z },
    { x: x + 1, y, z },
    { x, y: y - 1, z },
    { x, y: y + 1, z },
    { x, y, z: z - 1 },
    { x, y, z: z + 1 },
  ];
}

function boundsOf(cells: readonly Readonly<VoxelCoordinate>[]) {
  const x = cells.map((cell) => cell.x);
  const y = cells.map((cell) => cell.y);
  const z = cells.map((cell) => cell.z);
  return {
    min: { x: Math.min(...x), y: Math.min(...y), z: Math.min(...z) },
    max: { x: Math.max(...x), y: Math.max(...y), z: Math.max(...z) },
  };
}

function compareCoordinates(left: Readonly<VoxelCoordinate>, right: Readonly<VoxelCoordinate>): number {
  return left.z - right.z || left.y - right.y || left.x - right.x;
}

function key({ x, y, z }: Readonly<VoxelCoordinate>): string {
  return `${x},${y},${z}`;
}

function material(id: number, key: string): MaterialDefinition {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    id,
    key,
    solid: true,
    blastResistance: 0.5,
    color: { r: 0.5, g: 0.5, b: 0.5, a: 1 },
  };
}
