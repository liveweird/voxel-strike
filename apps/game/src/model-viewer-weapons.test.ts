import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { Scene } from '@babylonjs/core/scene.js';
import { expect, it } from 'vitest';

import { GROUND_MUZZLE_LAYOUTS } from './game/models/ground-muzzle-layout';
import {
  apacheCannonOffset,
  apacheMissileLaunchOffsets,
  apacheRocketLaunchOffsets,
  enemyCannonOffsets,
  enemyMissileLaunchOffsets,
  enemyRocketLaunchOffsets,
} from './game/models/helicopter-launches';
import { glbBytes } from './game/sortie-model-test-helpers';
import { loadViewerAsset, VIEWER_MODELS, type ViewerModelId, type ViewerWeapon } from './model-viewer-models';

const expectedKinds: Readonly<Record<ViewerModelId, readonly ViewerWeapon['kind'][]>> = {
  apache: ['gun', 'rocket', 'missile'],
  'mi-24': ['gun', 'rocket', 'missile'],
  'mi-28': ['gun', 'rocket', 'missile'],
  'ka-50': ['gun', 'rocket', 'missile'],
  'uaz-469': ['gun'],
  'btr-80': ['gun'],
  igla: ['missile'],
  strela: ['missile'],
  'mortar-team': ['mortar'],
  'bmp-2': ['gun', 'missile'],
  't-72': ['shell', 'gun'],
  't-80': ['shell', 'gun'],
  'zsu-23-4': ['gun'],
  '2k22-tunguska-m': ['gun', 'missile'],
  '9k33-osa': ['missile'],
  '9k37-buk': ['missile'],
  's-300ps': ['missile'],
  'scud-b': ['missile'],
  'bm-21-grad': ['rocket'],
};

const elevated: Partial<Record<ViewerModelId, number>> = {
  'mortar-team': Math.atan2(0.91 - 0.04, 0.45 - 0.05),
  '9k33-osa': 0.105,
  '9k37-buk': 0.405,
  's-300ps': Math.PI / 2,
  'scud-b': 0.516,
  'bm-21-grad': 0.15,
};

it.each(VIEWER_MODELS)('keeps the original $id rig points in firing order', async ({ id }) => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const asset = await loadViewerAsset(scene, id, await glbBytes(id));
    const { weapons, muzzles } = asset.instantiate();
    expect(weapons.map(({ kind }) => kind)).toEqual(expectedKinds[id]);
    expect(weapons.map(({ elevation }) => elevation)).toEqual(
      expectedKinds[id].map((_, index) => expect.closeTo(index === 0 ? (elevated[id] ?? 0) : 0, 5)),
    );
    expect(muzzles).toEqual(weapons.flatMap((weapon) => weapon.muzzles));
    const expected = expectedRig(id);
    for (const [index, points] of expected.entries()) {
      const weapon = weapons[index]!;
      for (const [pointIndex, point] of points.entries()) {
        expect(weapon.muzzles[pointIndex]!.getAbsolutePosition().asArray()).toEqual([
          expect.closeTo(point.x, 4),
          expect.closeTo(point.y, 4),
          expect.closeTo(point.z, 4),
        ]);
      }
    }
    asset.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it.each([
  { id: 'bm-21-grad', meshSuffix: '-multi-tube-rack', mount: 0, count: 40, radius: 0.056, label: 'Rockets' },
  {
    id: '2k22-tunguska-m',
    meshSuffix: '-fittings',
    mount: 1,
    count: 8,
    radius: 0.145 / 2,
    label: 'Missiles',
  },
  { id: 'bmp-2', meshSuffix: '-launcher', mount: 1, count: 1, radius: 0.098 / 2, label: 'Missile' },
  { id: 't-72', meshSuffix: '-bores', mount: 1, count: 1, radius: 0.032 / 2, label: 'Machine gun' },
  { id: 't-80', meshSuffix: '-flaps', mount: 1, count: 1, radius: 0.029 / 2, label: 'Machine gun' },
] as const)('aligns the $id preview mounts with the visible tube lips', async (entry) => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const asset = await loadViewerAsset(scene, entry.id, await glbBytes(entry.id));
    const { root, weapons } = asset.instantiate();
    const { elevation, label, muzzles } = weapons[entry.mount]!;
    expect(label).toBe(entry.label);
    const mesh = root.getChildMeshes().find(({ name }) => name.endsWith(entry.meshSuffix));
    expect(mesh).toBeDefined();
    const vertices = worldVertices(mesh!);
    const axis = new Vector3(0, Math.sin(elevation), Math.cos(elevation));
    expect(muzzles).toHaveLength(entry.count);
    const positions = muzzles.map((muzzle) => muzzle.getAbsolutePosition());
    for (const [index, point] of positions.entries()) {
      // The visible rim has vertices in the muzzle plane at the authored radius all the way around.
      const onRim = vertices.filter((vertex) => {
        const offset = vertex.subtract(point);
        return (
          Math.abs(Vector3.Dot(axis, offset)) < 0.0001 && Math.abs(offset.length() - entry.radius) < 0.0001
        );
      });
      expect(onRim.length).toBeGreaterThanOrEqual(8);
      expect(onRim.some((vertex) => vertex.x > point.x + entry.radius * 0.9)).toBe(true);
      expect(onRim.some((vertex) => vertex.x < point.x - entry.radius * 0.9)).toBe(true);
      expect(positions.filter((other) => point.equalsWithEpsilon(other))).toHaveLength(1);
      if (entry.count > 1) expect(Math.sign(point.x)).toBe(index % 2 === 0 ? -1 : 1);
    }
    if (entry.id === 'bm-21-grad') {
      const radii = [0, 8, 16, 24, 32].map((index) => Math.abs(positions[index]!.x));
      expect(radii).toEqual([...radii].sort((a, b) => a - b));
    }
    root.dispose();
    expect(muzzles.every((muzzle) => muzzle.isDisposed())).toBe(true);
    asset.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

function expectedRig(id: ViewerModelId) {
  switch (id) {
    case 'apache':
      return [[apacheCannonOffset], apacheRocketLaunchOffsets, apacheMissileLaunchOffsets];
    case 'mi-24':
    case 'mi-28':
    case 'ka-50':
      return [[enemyCannonOffsets[id]], enemyRocketLaunchOffsets[id], enemyMissileLaunchOffsets[id]];
    default:
      return [GROUND_MUZZLE_LAYOUTS[id].points];
  }
}

function worldVertices(mesh: AbstractMesh): Vector3[] {
  const positions = mesh.getVerticesData('position')!;
  const matrix = mesh.computeWorldMatrix(true);
  const vertices: Vector3[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    vertices.push(Vector3.TransformCoordinates(Vector3.FromArray(positions, i), matrix));
  }
  return vertices;
}
