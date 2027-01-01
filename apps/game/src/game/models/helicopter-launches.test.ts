import { readFile } from 'node:fs/promises';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { WorldVector3 } from '@voxel-strike/contracts';
import { expect, it } from 'vitest';

import { loadApacheAsset } from './apache-asset.js';
import { loadEnemyHelicopterAsset } from './enemy-helicopter-asset.js';
import {
  apacheCannonOffset,
  apacheMissileLaunchOffsets,
  apacheRocketLaunchOffsets,
  apacheTurretPivot,
  enemyCannonOffsets,
  enemyMissileLaunchOffsets,
  enemyRocketLaunchOffsets,
} from './helicopter-launches.js';

const bytes = (variant: string) => readFile(new URL(`../../assets/models/${variant}.glb`, import.meta.url));

it('exports alternating Apache rocket and missile positions centered on all of their visible caps', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const asset = await loadApacheAsset(scene, await bytes('apache'));
    const model = asset.instantiate();
    expectPosition(model.turret, apacheTurretPivot);
    expectPosition(model.cannonMuzzle, apacheCannonOffset);
    expect(model.rocketLaunches[0]).toBe(model.missileLaunch);
    expectLaunchPairing(
      model.rocketLaunches,
      apacheRocketLaunchOffsets,
      16,
      vertices(scene, 'airframe-hardware'),
    );
    expectLaunchPairing(
      model.missileLaunches,
      apacheMissileLaunchOffsets,
      8,
      vertices(scene, 'airframe-markings'),
    );
    model.dispose();
    asset.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it.each([
  { variant: 'mi-24', label: 'mi24', missiles: 4 },
  { variant: 'mi-28', label: 'mi28', missiles: 8 },
  { variant: 'ka-50', label: 'ka50', missiles: 8 },
] as const)(
  'exports alternating $variant launch positions on the physical pod and rack caps',
  async ({ variant, label, missiles }) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadEnemyHelicopterAsset(scene, variant, await bytes(variant));
      const model = asset.instantiate('rig');
      expectPosition(model.weaponAnchor, enemyCannonOffsets[variant]);
      expectLaunchPairing(
        model.rocketLaunches,
        enemyRocketLaunchOffsets[variant],
        18,
        vertices(scene, `enemy-rig-${label}-fittings`),
      );
      expectLaunchPairing(
        model.missileLaunches,
        enemyMissileLaunchOffsets[variant],
        missiles,
        vertices(scene, `enemy-rig-${label}-markings`),
      );
      model.dispose();
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  },
);

function expectLaunchPairing(
  nodes: readonly TransformNode[],
  offsets: readonly Readonly<WorldVector3>[],
  expectedCount: number,
  capVertices: readonly Vector3[],
): void {
  expect(nodes).toHaveLength(expectedCount);
  const points = nodes.map((node, index) => {
    const position = expectPosition(node, offsets[index]!);
    expect(
      capVertices.some((vertex) => position.equalsWithEpsilon(vertex, 1e-4)),
      node.name,
    ).toBe(true);
    return position;
  });
  for (let index = 0; index < points.length; index += 2) {
    const right = points[index]!;
    const left = points[index + 1]!;
    expect(right.x).toBeGreaterThan(0);
    expect(left.asArray()).toEqual([
      expect.closeTo(-right.x, 5),
      expect.closeTo(right.y, 5),
      expect.closeTo(right.z, 5),
    ]);
    expect(points.slice(0, index).some((point) => right.equalsWithEpsilon(point, 1e-4))).toBe(false);
  }
}

function expectPosition(node: TransformNode, expected: Readonly<WorldVector3>): Vector3 {
  node.computeWorldMatrix(true);
  const position = node.getAbsolutePosition();
  expect(position.asArray(), node.name).toEqual([
    expect.closeTo(expected.x, 5),
    expect.closeTo(expected.y, 5),
    expect.closeTo(expected.z, 5),
  ]);
  return position;
}

function vertices(scene: Scene, name: string): readonly Vector3[] {
  const mesh = scene.getMeshByName(name)!;
  const positions = mesh.getVerticesData('position')!;
  const world = mesh.computeWorldMatrix(true);
  return Array.from({ length: positions.length / 3 }, (_, index) =>
    Vector3.TransformCoordinates(Vector3.FromArray(positions, index * 3), world),
  );
}
