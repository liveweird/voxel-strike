import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { GroundEquipmentId } from '@voxel-strike/generation';
import { expect, it } from 'vitest';

import { GROUND_EQUIPMENT_PRESENTATION } from '../equipment-presentation';
import { glbBytes } from '../sortie-model-test-helpers';
import { loadGroundModelAsset } from './ground-model-asset';
import type { GroundModel } from './ground-model-asset';
import { GROUND_MUZZLE_LAYOUTS } from './ground-muzzle-layout';

it.each(Object.keys(GROUND_EQUIPMENT_PRESENTATION) as GroundEquipmentId[])(
  'loads %s from the shipped GLB and clones its rigid geometry independently',
  async (id) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadGroundModelAsset(scene, id, await glbBytes(id));
      try {
        const first = asset.instantiate('first');
        const second = asset.instantiate('second');
        expect(first.recolorableParts.length).toBeGreaterThan(0);
        expect(first.opaqueShadowMeshes).toHaveLength(second.opaqueShadowMeshes.length);
        expect(first.opaqueShadowMeshes.every(({ material }) => material instanceof PBRMaterial)).toBe(true);
        for (const model of [first, second]) {
          expect(model.weaponAnchor).toBe(model.weaponAnchors[0]);
          expect(model.weaponAnchors.every((anchor) => anchor.isDescendantOf(model.swivel))).toBe(true);
        }

        first.root.position.x = 5;
        scene.incrementRenderId();
        first.weaponAnchor.computeWorldMatrix(true);
        expect(
          first.weaponAnchor.getAbsolutePosition().x - second.weaponAnchor.getAbsolutePosition().x,
        ).toBeCloseTo(5);
        first.root.dispose();
        expect(first.opaqueShadowMeshes.every((mesh) => mesh.isDisposed())).toBe(true);
        expect(second.opaqueShadowMeshes.every((mesh) => !mesh.isDisposed())).toBe(true);
        expectMuzzleLayout(second, id);
        second.root.dispose();
      } finally {
        asset.dispose();
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  },
);

it.each([
  { variant: 'igla', muzzleReach: 0.5084 },
  { variant: 'strela', muzzleReach: 0.4182 },
] as const)(
  'turns the whole shipped $variant figure with grounded boots and an aligned muzzle',
  async ({ variant, muzzleReach }) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadGroundModelAsset(scene, variant, await glbBytes(variant));
      try {
        const model = asset.instantiate(variant);
        expect(model.swivel).toBe(model.root);
        const left = part(model, `missile-soldier-boot-${variant}--1`);
        const right = part(model, `missile-soldier-boot-${variant}-1`);
        expect(bounds(left).minimumWorld.y).toBeCloseTo(0, 4);
        expect(bounds(right).minimumWorld.y).toBeCloseTo(0, 4);
        expect(bounds(left).maximumWorld.x).toBeLessThan(bounds(right).minimumWorld.x);

        const muzzleAtRest = muzzle(model).clone();
        expect(muzzleAtRest.asArray()).toEqual([
          expect.closeTo(0.1476, 4),
          expect.closeTo(0.902, 4),
          expect.closeTo(muzzleReach, 4),
        ]);
        const launcher = part(model, `missile-soldier-launcher-${variant}`);
        const frontCap = part(model, `missile-soldier-${variant}-front-${variant}`);
        for (const mesh of [launcher, frontCap]) {
          const box = bounds(mesh);
          expect(box.centerWorld.x, mesh.name).toBeCloseTo(muzzleAtRest.x, 4);
          expect(box.centerWorld.y, mesh.name).toBeCloseTo(muzzleAtRest.y, 4);
          if (mesh === frontCap) expect(box.maximumWorld.z).toBeCloseTo(muzzleAtRest.z, 4);
          else expect(box.maximumWorld.z).toBeGreaterThan(bounds(frontCap).minimumWorld.z);
        }

        if (variant === 'strela') {
          const rearBell = part(model, 'missile-soldier-strela-rear-strela');
          const bellBounds = bounds(rearBell);
          expect(bellBounds.centerWorld.x).toBeCloseTo(muzzleAtRest.x, 4);
          expect(bellBounds.centerWorld.y).toBeCloseTo(muzzleAtRest.y, 4);
          expect(bellBounds.minimumWorld.z).toBeLessThan(bounds(launcher).minimumWorld.z);

          const positions = rearBell.getVerticesData(VertexBuffer.PositionKind) ?? [];
          const world = rearBell.getWorldMatrix();
          let frontRadius = 0;
          let rearRadius = 0;
          for (let index = 0; index < positions.length; index += 3) {
            const vertex = Vector3.TransformCoordinates(
              new Vector3(positions[index]!, positions[index + 1]!, positions[index + 2]!),
              world,
            );
            const radius = Math.hypot(vertex.x - muzzleAtRest.x, vertex.y - muzzleAtRest.y);
            if (Math.abs(vertex.z - bellBounds.maximumWorld.z) < 0.0001) {
              frontRadius = Math.max(frontRadius, radius);
            }
            if (Math.abs(vertex.z - bellBounds.minimumWorld.z) < 0.0001) {
              rearRadius = Math.max(rearRadius, radius);
            }
          }
          expect(frontRadius).toBeGreaterThan(0);
          expect(rearRadius).toBeGreaterThan(frontRadius);
        }

        const centersAtRest = model.opaqueShadowMeshes.map((mesh) => bounds(mesh).centerWorld.clone());
        model.swivel.rotation.y = Math.PI / 2;
        for (const [index, mesh] of model.opaqueShadowMeshes.entries()) {
          expect(mesh.isDescendantOf(model.swivel), mesh.name).toBe(true);
          const atRest = centersAtRest[index]!;
          expect(bounds(mesh).centerWorld.asArray(), mesh.name).toEqual([
            expect.closeTo(atRest.z, 4),
            expect.closeTo(atRest.y, 4),
            expect.closeTo(-atRest.x, 4),
          ]);
        }
        const aimedMuzzle = muzzle(model);
        for (const mesh of [launcher, frontCap]) {
          const box = bounds(mesh);
          if (mesh === frontCap) expect(box.maximumWorld.x).toBeCloseTo(aimedMuzzle.x, 4);
          expect(box.centerWorld.y, mesh.name).toBeCloseTo(aimedMuzzle.y, 4);
          expect(box.centerWorld.z, mesh.name).toBeCloseTo(aimedMuzzle.z, 4);
        }
      } finally {
        asset.dispose();
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  },
);

it('keeps the shipped BTR-80 wheels grounded and its muzzle aligned through turret rotation', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const asset = await loadGroundModelAsset(scene, 'btr-80', await glbBytes('btr-80'));
    try {
      const model = asset.instantiate('btr');
      expect(model.recolorableParts.filter(({ name }) => name.startsWith('scout-wheel-btr-'))).toHaveLength(
        8,
      );
      const pairs = [1, 2, 3, 4].map((axle) => ({
        left: part(model, `scout-wheel-btr--1-${axle}`),
        right: part(model, `scout-wheel-btr-1-${axle}`),
      }));
      const rightBounds = pairs.map(({ left, right }) => {
        const leftBounds = bounds(left);
        const rightBounds = bounds(right);
        expect(leftBounds.maximumWorld.x).toBeLessThan(0);
        expect(leftBounds.minimumWorld.asArray()).toEqual([
          expect.closeTo(-rightBounds.maximumWorld.x, 4),
          expect.closeTo(0, 4),
          expect.closeTo(rightBounds.minimumWorld.z, 4),
        ]);
        expect(leftBounds.maximumWorld.asArray()).toEqual([
          expect.closeTo(-rightBounds.minimumWorld.x, 4),
          expect.closeTo(rightBounds.maximumWorld.y, 4),
          expect.closeTo(rightBounds.maximumWorld.z, 4),
        ]);
        expect(rightBounds.minimumWorld.y).toBeCloseTo(0, 4);
        return rightBounds;
      });
      const gaps = rightBounds
        .slice(1)
        .map((front, index) => front.minimumWorld.z - rightBounds[index]!.maximumWorld.z);
      expect(gaps[0]).toBeGreaterThan(0);
      expect(gaps[2]).toBeGreaterThan(0);
      expect(gaps[1]).toBeGreaterThan(Math.max(gaps[0]!, gaps[2]!));

      const barrel = part(model, 'scout-barrel-btr');
      const fixedParts = [
        part(model, 'scout-hull-btr'),
        ...pairs.flatMap(({ left, right }) => [left, right]),
      ];
      const fixedPoses = fixedParts.map((mesh) => mesh.computeWorldMatrix(true).clone());
      const muzzleAtRest = muzzle(model).clone();
      expect(muzzleAtRest.asArray()).toEqual([
        expect.closeTo(0, 4),
        expect.closeTo(1.13, 4),
        expect.closeTo(1.05, 4),
      ]);
      expect(model.windupPosition?.asArray()).toEqual([
        expect.closeTo(0, 4),
        expect.closeTo(0.22, 4),
        expect.closeTo(0.39, 4),
      ]);
      const barrelAtRest = bounds(barrel);
      expect(barrelAtRest.centerWorld.x).toBeCloseTo(muzzleAtRest.x, 4);
      expect(barrelAtRest.centerWorld.y).toBeCloseTo(muzzleAtRest.y, 4);
      expect(barrelAtRest.maximumWorld.z).toBeCloseTo(muzzleAtRest.z, 4);

      const pivot = model.swivel.getAbsolutePosition().clone();
      model.swivel.rotation.y = Math.PI / 2;
      const aimedMuzzle = muzzle(model);
      expect(aimedMuzzle.asArray()).toEqual([
        expect.closeTo(pivot.x + muzzleAtRest.z - pivot.z, 4),
        expect.closeTo(muzzleAtRest.y, 4),
        expect.closeTo(pivot.z - muzzleAtRest.x + pivot.x, 4),
      ]);
      const aimedBarrel = bounds(barrel);
      expect(aimedBarrel.maximumWorld.x).toBeCloseTo(aimedMuzzle.x, 4);
      expect(aimedBarrel.centerWorld.y).toBeCloseTo(aimedMuzzle.y, 4);
      expect(aimedBarrel.centerWorld.z).toBeCloseTo(aimedMuzzle.z, 4);
      for (const [index, mesh] of fixedParts.entries()) {
        expect(mesh.computeWorldMatrix(true).equals(fixedPoses[index]!), mesh.name).toBe(true);
      }
    } finally {
      asset.dispose();
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it.each([
  {
    variant: 'bmp-2',
    id: 'bmp',
    barrels: [{ name: 'autocannon-barrel', x: 0, y: 1.05 }],
    turretName: 'turret',
    fittingName: 'launcher',
    pivotHeight: 0.82,
    pivotDepth: -0.08,
    barrelReach: 1.25,
  },
  {
    variant: 't-72',
    id: 't72',
    barrels: [{ name: 'main-gun-barrel', x: 0, y: 0.96 }],
    turretName: 'cast-turret',
    fittingName: 'round-mantlet',
    pivotHeight: 0.8,
    pivotDepth: -0.08,
    barrelReach: 1.915,
  },
  {
    variant: 't-80',
    id: 't80',
    barrels: [{ name: 'main-gun-barrel', x: 0, y: 0.98 }],
    turretName: 'angular-turret',
    fittingName: 'front-armor-1',
    pivotHeight: 0.81,
    pivotDepth: -0.1,
    barrelReach: 1.87,
  },
  {
    variant: 'zsu-23-4',
    id: 'shilka',
    barrels: [
      { name: 'autocannon--0.16-0.2-barrel', x: -0.16, y: 1 },
      { name: 'autocannon--0.16-0.34-barrel', x: -0.16, y: 1.14 },
      { name: 'autocannon-0.16-0.2-barrel', x: 0.16, y: 1 },
      { name: 'autocannon-0.16-0.34-barrel', x: 0.16, y: 1.14 },
    ],
    turretName: 'box-turret',
    fittingName: 'folding-radar-dish',
    pivotHeight: 0.8,
    pivotDepth: -0.04,
    barrelReach: 1.22,
  },
  {
    variant: '2k22-tunguska-m',
    id: 'tunguska',
    barrels: [
      { name: 'autocannon--1-0.13-barrel', x: -0.43, y: 0.95 },
      { name: 'autocannon--1-0.27-barrel', x: -0.43, y: 1.09 },
      { name: 'autocannon-1-0.13-barrel', x: 0.43, y: 0.95 },
      { name: 'autocannon-1-0.27-barrel', x: 0.43, y: 1.09 },
    ],
    turretName: 'central-turret',
    fittingName: 'search-radar-dish',
    pivotHeight: 0.82,
    pivotDepth: -0.04,
    barrelReach: 1.25,
  },
] as const)(
  'grounds the shipped $variant tracks and aims its turret independently of its chassis',
  async ({ variant, id, barrels, turretName, fittingName, pivotHeight, pivotDepth, barrelReach }) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadGroundModelAsset(scene, variant, await glbBytes(variant));
      try {
        const model = asset.instantiate(id);
        const prefix = `ground-${id}-${variant}-`;
        const roadWheels = model.recolorableParts.filter(({ name }) =>
          name.startsWith(`${prefix}road-wheel-`),
        );
        expect(roadWheels).toHaveLength(12);
        const tracks = [-1, 1].map((side) => part(model, `${prefix}track-${side}`));
        const wheelPairs = Array.from({ length: 6 }, (_, index) =>
          [-1, 1].map((side) => part(model, `${prefix}road-wheel-${side}-${index + 1}`)),
        );
        for (const [left, right] of [tracks, ...wheelPairs]) {
          expectMirroredBounds(left!, right!);
        }

        const track = bounds(tracks[1]!);
        expect(track.minimumWorld.y).toBeCloseTo(0, 4);
        const wheels = wheelPairs.map((pair) => bounds(pair[1]!));
        const spacing = wheels[1]!.centerWorld.z - wheels[0]!.centerWorld.z;
        for (const [index, wheel] of wheels.entries()) {
          expect(wheel.centerWorld.y).toBeCloseTo(wheels[0]!.centerWorld.y, 4);
          expect(wheel.extendSizeWorld.asArray()).toEqual(
            wheels[0]!.extendSizeWorld.asArray().map((extent) => expect.closeTo(extent, 4)),
          );
          expect(wheel.minimumWorld.y).toBeGreaterThan(0);
          expect(wheel.maximumWorld.y).toBeLessThan(track.maximumWorld.y);
          expect(wheel.minimumWorld.z).toBeGreaterThan(track.minimumWorld.z);
          expect(wheel.maximumWorld.z).toBeLessThan(track.maximumWorld.z);
          if (index > 0) {
            const previous = wheels[index - 1]!;
            expect(wheel.centerWorld.z - previous.centerWorld.z).toBeCloseTo(spacing, 4);
            expect(wheel.minimumWorld.z).toBeGreaterThan(previous.maximumWorld.z);
          }
        }

        const turret = part(model, prefix + turretName);
        const fitting = part(model, prefix + fittingName);
        expect(turret.isDescendantOf(model.swivel)).toBe(true);
        expect(fitting.isDescendantOf(model.swivel)).toBe(true);
        const turretAtRest = turret.computeWorldMatrix(true).clone();
        const fixedParts = [part(model, `${prefix}hull`), ...tracks, ...wheelPairs.flat()];
        const fixedPoses = fixedParts.map((mesh) => mesh.computeWorldMatrix(true).clone());
        const pivot = model.swivel.getAbsolutePosition().clone();
        expect(pivot.asArray()).toEqual([
          expect.closeTo(0, 4),
          expect.closeTo(pivotHeight, 4),
          expect.closeTo(pivotDepth, 4),
        ]);
        const muzzleAtRest = muzzle(model).clone();
        const muzzleNodes = model.swivel.getChildTransformNodes(false, ({ name }) =>
          name.endsWith('-muzzle'),
        );
        expect(muzzleNodes).toHaveLength(barrels.length);
        const tankFace = variant === 't-72' ? 'bores' : variant === 't-80' ? 'flaps' : undefined;
        if (variant === 'zsu-23-4' || variant === '2k22-tunguska-m') {
          expect(
            model.recolorableParts.filter(
              ({ name }) => name.startsWith(`${prefix}autocannon-`) && name.endsWith('-barrel'),
            ),
          ).toHaveLength(4);
        }
        const barrelPoses = barrels.map(({ name, x, y }, index) => {
          const mesh = part(model, prefix + name);
          const anchor = muzzleNodes.find(({ name }) => name === mesh.name.replace(/-barrel$/, '-muzzle'));
          if (!anchor) throw new Error(`The ground GLB muzzle for ${mesh.name} is missing.`);
          if (index === 0) expect(anchor).toBe(model.weaponAnchor);
          expect(mesh.isDescendantOf(model.swivel), mesh.name).toBe(true);
          const atRest = bounds(mesh);
          expect(atRest.centerWorld.x, mesh.name).toBeCloseTo(x, 4);
          expect(atRest.centerWorld.y, mesh.name).toBeCloseTo(y, 4);
          expect(atRest.maximumWorld.z, mesh.name).toBeCloseTo(barrelReach, 4);
          const face = tankFace ? part(model, prefix + tankFace) : mesh;
          const tipVertex = foremostVertex(face);
          const tip = Vector3.TransformCoordinates(tipVertex, face.getWorldMatrix());
          anchor.computeWorldMatrix(true);
          expect(anchor.getAbsolutePosition().asArray(), anchor.name).toEqual([
            expect.closeTo(atRest.centerWorld.x, 4),
            expect.closeTo(atRest.centerWorld.y, 4),
            expect.closeTo(tip.z, 4),
          ]);
          if (variant === 'zsu-23-4' || variant === '2k22-tunguska-m') {
            const diameter = variant === 'zsu-23-4' ? 0.055 : 0.05;
            const rear = variant === 'zsu-23-4' ? 0.2 : 0.07;
            expect(atRest.minimumWorld.z, mesh.name).toBeCloseTo(rear, 4);
            expect(atRest.maximumWorld.x - atRest.minimumWorld.x, mesh.name).toBeCloseTo(diameter, 4);
            expect(atRest.maximumWorld.y - atRest.minimumWorld.y, mesh.name).toBeCloseTo(diameter, 4);
          }
          return { mesh, anchor, face, tipVertex, rear: atRest.minimumWorld.z };
        });
        const fittingAtRest = bounds(fitting).centerWorld.clone();
        if (variant === 't-80') expect(fittingAtRest.z).toBeGreaterThan(pivot.z);
        const aimedFittings = [fitting];
        if (variant === '2k22-tunguska-m') {
          expect(fittingAtRest.x).toBeCloseTo(pivot.x, 4);
          expect(fittingAtRest.y).toBeGreaterThan(bounds(turret).maximumWorld.y);
          expect(fittingAtRest.z).toBeLessThan(pivot.z);
          const leftPod = part(model, `${prefix}missile-pod--1`);
          const rightPod = part(model, `${prefix}missile-pod-1`);
          expectMirroredBounds(leftPod, rightPod);
          expect(leftPod.isDescendantOf(model.swivel)).toBe(true);
          expect(rightPod.isDescendantOf(model.swivel)).toBe(true);
          aimedFittings.push(leftPod, rightPod);
        }
        const fittingsAtRest = aimedFittings.map((mesh) => bounds(mesh).centerWorld.clone());

        model.swivel.rotation.y = Math.PI / 2;
        const aimedMuzzle = muzzle(model);
        expect(aimedMuzzle.asArray()).toEqual([
          expect.closeTo(pivot.x + muzzleAtRest.z - pivot.z, 4),
          expect.closeTo(muzzleAtRest.y, 4),
          expect.closeTo(pivot.z - muzzleAtRest.x + pivot.x, 4),
        ]);
        for (const { mesh, anchor, face, tipVertex, rear } of barrelPoses) {
          const aimedBarrel = bounds(mesh);
          expect(aimedBarrel.maximumWorld.x, mesh.name).toBeCloseTo(pivot.x + barrelReach - pivot.z, 4);
          expect(aimedBarrel.minimumWorld.x, mesh.name).toBeCloseTo(pivot.x + rear - pivot.z, 4);
          const tip = Vector3.TransformCoordinates(tipVertex, face.computeWorldMatrix(true));
          anchor.computeWorldMatrix(true);
          expect(anchor.getAbsolutePosition().asArray(), anchor.name).toEqual([
            expect.closeTo(tip.x, 4),
            expect.closeTo(aimedBarrel.centerWorld.y, 4),
            expect.closeTo(aimedBarrel.centerWorld.z, 4),
          ]);
        }
        expect(turret.computeWorldMatrix(true).equals(turretAtRest)).toBe(false);
        for (const [index, mesh] of aimedFittings.entries()) {
          const atRest = fittingsAtRest[index]!;
          expect(bounds(mesh).centerWorld.asArray(), mesh.name).toEqual([
            expect.closeTo(pivot.x + atRest.z - pivot.z, 4),
            expect.closeTo(atRest.y, 4),
            expect.closeTo(pivot.z - atRest.x + pivot.x, 4),
          ]);
        }
        for (const [index, mesh] of fixedParts.entries()) {
          expect(mesh.computeWorldMatrix(true).equals(fixedPoses[index]!), mesh.name).toBe(true);
        }
      } finally {
        asset.dispose();
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  },
);

it('keeps the shipped Osa symmetric and aims its upper assembly independently of the hull', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const asset = await loadGroundModelAsset(scene, '9k33-osa', await glbBytes('9k33-osa'));
    try {
      const model = asset.instantiate('osa');
      const prefix = 'strategic-osa-9k33-osa-';
      expect(model.recolorableParts.filter(({ name }) => name.startsWith(`${prefix}wheel-`))).toHaveLength(6);
      const wheels = [1, 2, 3].flatMap((axle) => {
        const left = part(model, `${prefix}wheel--1-${axle}`);
        const right = part(model, `${prefix}wheel-1-${axle}`);
        expectMirroredBounds(left, right);
        expect(bounds(right).minimumWorld.y, right.name).toBeCloseTo(0, 4);
        return [left, right];
      });
      const fixedParts = [part(model, `${prefix}boat-hull`), ...wheels];
      const fixedPoses = fixedParts.map((mesh) => mesh.computeWorldMatrix(true).clone());

      const leftBank = part(model, `${prefix}canister-bank--1`);
      const rightBank = part(model, `${prefix}canister-bank-1`);
      expectMirroredBounds(leftBank, rightBank);
      const capPairs = [-0.138, 0, 0.138].map((offset) => {
        const left = part(model, `${prefix}canister-cap--1-${offset}`);
        const right = part(model, `${prefix}canister-cap-1-${-offset}`);
        expectMirroredBounds(left, right);
        return [left, right] as const;
      });
      const trackingRadar = part(model, `${prefix}tracking-radar-dish`);
      const searchRadar = part(model, `${prefix}search-radar`);
      const pivot = model.swivel.getAbsolutePosition().clone();
      expect(pivot.asArray()).toEqual([
        expect.closeTo(0, 4),
        expect.closeTo(1.12, 4),
        expect.closeTo(-0.45, 4),
      ]);
      for (const radar of [trackingRadar, searchRadar]) {
        expect(bounds(radar).centerWorld.x, radar.name).toBeCloseTo(pivot.x, 4);
      }

      const upperParts = [leftBank, rightBank, ...capPairs.flat(), trackingRadar, searchRadar];
      const restCenters = upperParts.map((mesh) => {
        expect(mesh.isDescendantOf(model.swivel), mesh.name).toBe(true);
        return bounds(mesh).centerWorld.clone();
      });
      const localMuzzle = muzzle(model).subtract(pivot);
      expect(localMuzzle.asArray()).toEqual([
        expect.closeTo(-0.43, 4),
        expect.closeTo(0.31, 4),
        expect.closeTo(0.63, 4),
      ]);
      model.swivel.rotation.y = Math.PI / 2;
      const aimedMuzzle = muzzle(model);
      expect(aimedMuzzle.asArray()).toEqual([
        expect.closeTo(pivot.x + localMuzzle.z, 4),
        expect.closeTo(pivot.y + localMuzzle.y, 4),
        expect.closeTo(pivot.z - localMuzzle.x, 4),
      ]);
      const firingCaps = [capPairs[1]!, capPairs[0]!, capPairs[2]!].flat();
      expect(model.weaponAnchors).toHaveLength(firingCaps.length);
      for (const [index, frontCap] of firingCaps.entries()) {
        const anchor = model.weaponAnchors[index]!;
        anchor.computeWorldMatrix(true);
        const capSpaceMuzzle = Vector3.TransformCoordinates(
          anchor.getAbsolutePosition(),
          frontCap.computeWorldMatrix(true).clone().invert(),
        );
        const positions = frontCap.getVerticesData(VertexBuffer.PositionKind) ?? [];
        let closestDistanceSquared = Infinity;
        for (let vertexIndex = 0; vertexIndex < positions.length; vertexIndex += 3) {
          const vertex = Vector3.FromArray(positions, vertexIndex);
          closestDistanceSquared = Math.min(
            closestDistanceSquared,
            Vector3.DistanceSquared(vertex, capSpaceMuzzle),
          );
        }
        expect(closestDistanceSquared, frontCap.name).toBeLessThan(1e-8);
      }

      for (const [index, mesh] of upperParts.entries()) {
        const atRest = restCenters[index]!;
        expect(bounds(mesh).centerWorld.asArray(), mesh.name).toEqual([
          expect.closeTo(pivot.x + atRest.z - pivot.z, 4),
          expect.closeTo(atRest.y, 4),
          expect.closeTo(pivot.z - atRest.x + pivot.x, 4),
        ]);
      }
      for (const [index, mesh] of fixedParts.entries()) {
        expect(mesh.computeWorldMatrix(true).equals(fixedPoses[index]!), mesh.name).toBe(true);
      }
    } finally {
      asset.dispose();
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it('keeps the shipped Buk symmetric and aims its missile tips independently of the hull', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const asset = await loadGroundModelAsset(scene, '9k37-buk', await glbBytes('9k37-buk'));
    try {
      const model = asset.instantiate('buk');
      const prefix = 'strategic-buk-9k37-buk-';
      const leftTrack = part(model, `${prefix}track--1`);
      const rightTrack = part(model, `${prefix}track-1`);
      expectMirroredBounds(leftTrack, rightTrack);
      expect(bounds(rightTrack).minimumWorld.y).toBeCloseTo(0, 4);
      expect(
        model.recolorableParts.filter(({ name }) => name.startsWith(`${prefix}road-wheel-`)),
      ).toHaveLength(12);
      const wheels = [1, 2, 3, 4, 5, 6].flatMap((axle) => {
        const left = part(model, `${prefix}road-wheel--1-${axle}`);
        const right = part(model, `${prefix}road-wheel-1-${axle}`);
        expectMirroredBounds(left, right);
        expect(bounds(right).minimumWorld.y, right.name).toBeGreaterThanOrEqual(-0.0001);
        return [left, right];
      });
      const fixedParts = [part(model, `${prefix}tracked-hull`), leftTrack, rightTrack, ...wheels];
      const fixedPoses = fixedParts.map((mesh) => mesh.computeWorldMatrix(true).clone());

      const pivot = model.swivel.getAbsolutePosition().clone();
      expect(pivot.asArray()).toEqual([
        expect.closeTo(0, 4),
        expect.closeTo(0.82, 4),
        expect.closeTo(-0.1, 4),
      ]);
      const radome = part(model, `${prefix}compact-radar-dish`);
      const rack = part(model, `${prefix}four-missile-rack`);
      for (const mesh of [radome, rack]) {
        expect(mesh.isDescendantOf(model.swivel), mesh.name).toBe(true);
        expect(bounds(mesh).centerWorld.x, mesh.name).toBeCloseTo(pivot.x, 4);
      }
      expect(bounds(radome).centerWorld.z).toBeGreaterThan(pivot.z);

      const missiles = [-0.45, -0.15, 0.15, 0.45].map((x, index) => {
        const body = part(model, `${prefix}missile-${index + 1}-body`);
        const nose = part(model, `${prefix}missile-${index + 1}-nose`);
        expect(body.isDescendantOf(model.swivel), body.name).toBe(true);
        expect(nose.isDescendantOf(model.swivel), nose.name).toBe(true);
        const bodyCenter = bounds(body).centerWorld.clone();
        expect(bodyCenter.x, body.name).toBeCloseTo(x, 4);
        const localTip = foremostVertex(nose);
        const tip = Vector3.TransformCoordinates(localTip, nose.getWorldMatrix());
        expect(tip.x, nose.name).toBeCloseTo(x, 4);
        expect(tip.z, nose.name).toBeGreaterThan(bounds(body).maximumWorld.z);
        return { bodyCenter, nose, localTip, tip };
      });
      const [first, primary] = missiles;
      for (const { bodyCenter, tip, nose } of missiles.slice(1)) {
        expect(bodyCenter.y, nose.name).toBeCloseTo(first!.bodyCenter.y, 4);
        expect(bodyCenter.z, nose.name).toBeCloseTo(first!.bodyCenter.z, 4);
        expect(tip.y, nose.name).toBeCloseTo(first!.tip.y, 4);
        expect(tip.z, nose.name).toBeCloseTo(first!.tip.z, 4);
      }
      const muzzleAtRest = muzzle(model).clone();
      expect(Vector3.Distance(muzzleAtRest, primary!.tip)).toBeLessThan(0.0001);

      model.swivel.rotation.y = Math.PI / 2;
      const aimedMuzzle = muzzle(model);
      expect(aimedMuzzle.asArray()).toEqual([
        expect.closeTo(pivot.x + muzzleAtRest.z - pivot.z, 4),
        expect.closeTo(muzzleAtRest.y, 4),
        expect.closeTo(pivot.z - muzzleAtRest.x + pivot.x, 4),
      ]);
      const firingMissiles = [missiles[1]!, missiles[2]!, missiles[0]!, missiles[3]!];
      expect(model.weaponAnchors).toHaveLength(firingMissiles.length);
      for (const [index, { nose, localTip }] of firingMissiles.entries()) {
        const anchor = model.weaponAnchors[index]!;
        anchor.computeWorldMatrix(true);
        const aimedTip = Vector3.TransformCoordinates(localTip, nose.computeWorldMatrix(true));
        expect(Vector3.Distance(anchor.getAbsolutePosition(), aimedTip), nose.name).toBeLessThan(0.0001);
      }
      for (const [index, mesh] of fixedParts.entries()) {
        expect(mesh.computeWorldMatrix(true).equals(fixedPoses[index]!), mesh.name).toBe(true);
      }
    } finally {
      asset.dispose();
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it('keeps the shipped S-300PS tires grounded and launch anchors aligned through swivel yaw', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const asset = await loadGroundModelAsset(scene, 's-300ps', await glbBytes('s-300ps'));
    try {
      const model = asset.instantiate('s300');
      const prefix = 'strategic-s300-s-300ps-';
      const wheelPoses = expectFourAxleTires(model, prefix).map((wheel) => ({
        wheel,
        atRest: wheel.computeWorldMatrix(true).clone(),
      }));
      const pivot = model.swivel.getAbsolutePosition().clone();
      expect(pivot.x).toBeCloseTo(0, 4);
      expect(pivot.z).toBeLessThan(0);
      for (const piece of ['launch-canister', 'canister-cap']) {
        expect(
          model.recolorableParts.filter(({ name }) => name.startsWith(`${prefix}${piece}-`)),
        ).toHaveLength(4);
      }
      const anchors = model.root.getChildTransformNodes(false, ({ name }) =>
        name.startsWith(`${prefix}canister-tip-`),
      );
      expect(anchors).toHaveLength(4);
      const reference = bounds(part(model, `${prefix}launch-canister--1--1`));
      const offset = pivot.x - reference.centerWorld.x;
      const extents = reference.extendSizeWorld;
      expect(offset).toBeGreaterThan(Math.max(extents.x, extents.z));
      expect(extents.y).toBeGreaterThan(Math.max(extents.x, extents.z));

      const launches = [-1, 1].flatMap((ix) =>
        [-1, 1].map((iz) => {
          const suffix = `${ix}-${iz}`;
          const canister = part(model, `${prefix}launch-canister-${suffix}`);
          const cap = part(model, `${prefix}canister-cap-${suffix}`);
          const anchor = anchors.find(({ name }) => name === `${prefix}canister-tip-${suffix}`);
          if (!anchor) throw new Error(`The S-300PS GLB launch anchor ${suffix} is missing.`);
          for (const node of [canister, cap, anchor]) {
            expect(node.isDescendantOf(model.swivel), node.name).toBe(true);
          }
          const body = bounds(canister);
          expect(body.centerWorld.asArray(), canister.name).toEqual([
            expect.closeTo(pivot.x + ix * offset, 4),
            expect.closeTo(reference.centerWorld.y, 4),
            expect.closeTo(pivot.z + iz * offset, 4),
          ]);
          expect(body.extendSizeWorld.asArray(), canister.name).toEqual(
            extents.asArray().map((extent) => expect.closeTo(extent, 4)),
          );
          const atRest = topCenter(cap);
          expect(atRest.x, cap.name).toBeCloseTo(body.centerWorld.x, 4);
          expect(atRest.y, cap.name).toBeGreaterThan(body.maximumWorld.y);
          expect(atRest.z, cap.name).toBeCloseTo(body.centerWorld.z, 4);
          anchor.computeWorldMatrix(true);
          expect(Vector3.Distance(anchor.getAbsolutePosition(), atRest), anchor.name).toBeLessThan(0.0001);
          return { canister, cap, anchor, atRest };
        }),
      );
      expect(model.weaponAnchor).toBe(launches[0]!.anchor);

      model.swivel.rotation.y = Math.PI / 2;
      for (const { canister, cap, anchor, atRest } of launches) {
        const aimed = topCenter(cap);
        expect(aimed.asArray(), cap.name).toEqual([
          expect.closeTo(pivot.x + atRest.z - pivot.z, 4),
          expect.closeTo(atRest.y, 4),
          expect.closeTo(pivot.z - atRest.x + pivot.x, 4),
        ]);
        const bodyCenter = bounds(canister).centerWorld;
        expect(bodyCenter.x, canister.name).toBeCloseTo(aimed.x, 4);
        expect(bodyCenter.z, canister.name).toBeCloseTo(aimed.z, 4);
        anchor.computeWorldMatrix(true);
        expect(Vector3.Distance(anchor.getAbsolutePosition(), aimed), anchor.name).toBeLessThan(0.0001);
      }
      for (const { wheel, atRest } of wheelPoses) {
        expect(wheel.computeWorldMatrix(true).equals(atRest), wheel.name).toBe(true);
      }
    } finally {
      asset.dispose();
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it('keeps the shipped Scud-B tires grounded and its raised rocket aligned over the split cab', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const asset = await loadGroundModelAsset(scene, 'scud-b', await glbBytes('scud-b'));
    try {
      const model = asset.instantiate('scud');
      const prefix = 'strategic-scud-scud-b-';
      expectFourAxleTires(model, prefix);

      const leftCab = part(model, `${prefix}cab--1`);
      const rightCab = part(model, `${prefix}cab-1`);
      expectMirroredBounds(leftCab, rightCab);
      const leftCabBounds = bounds(leftCab);
      const rightCabBounds = bounds(rightCab);
      expect(rightCabBounds.minimumWorld.x).toBeGreaterThan(0);

      const cradle = part(model, `${prefix}raised-cradle`);
      const body = part(model, `${prefix}single-rocket-body`);
      const nose = part(model, `${prefix}single-rocket-nose`);
      for (const mesh of [cradle, body, nose]) {
        expect(mesh.isDescendantOf(model.swivel), mesh.name).toBe(true);
      }

      const apex = Vector3.TransformCoordinates(foremostVertex(nose), nose.getWorldMatrix());
      const cabCenter = (leftCabBounds.maximumWorld.x + rightCabBounds.minimumWorld.x) / 2;
      expect(apex.x).toBeCloseTo(cabCenter, 4);
      expect(apex.y).toBeGreaterThan(Math.max(leftCabBounds.maximumWorld.y, rightCabBounds.maximumWorld.y));
      expect(apex.z).toBeGreaterThan(bounds(body).maximumWorld.z);
      expect(Vector3.Distance(muzzle(model), apex)).toBeLessThan(0.0001);
    } finally {
      asset.dispose();
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it('keeps the shipped Grad tires grounded and its forty launcher openings aligned', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const asset = await loadGroundModelAsset(scene, 'bm-21-grad', await glbBytes('bm-21-grad'));
    try {
      const model = asset.instantiate('grad');
      const prefix = 'strategic-grad-bm-21-grad-';
      expect(model.recolorableParts.filter(({ name }) => name.startsWith(`${prefix}wheel-`))).toHaveLength(6);
      const [rear, middle, front] = [1, 2, 3].map((axle) => {
        const left = part(model, `${prefix}wheel--1-${axle}`);
        const right = part(model, `${prefix}wheel-1-${axle}`);
        expectMirroredBounds(left, right);
        const box = bounds(right);
        expect(box.minimumWorld.y, right.name).toBeCloseTo(0, 4);
        return box;
      });
      const tandemGap = middle!.minimumWorld.z - rear!.maximumWorld.z;
      expect(tandemGap).toBeGreaterThan(0);
      expect(front!.minimumWorld.z - middle!.maximumWorld.z).toBeGreaterThan(tandemGap);

      const spare = bounds(part(model, `${prefix}spare-tire`));
      const cab = bounds(part(model, `${prefix}cab`));
      expect(spare.minimumWorld.y).toBeGreaterThan(0);
      expect(spare.centerWorld.z).toBeLessThan(cab.minimumWorld.z);

      const rack = part(model, `${prefix}multi-tube-rack`);
      expect(rack.isDescendantOf(model.swivel)).toBe(true);
      const rows = [1, 2, 3, 4].map((row) => {
        const ports = part(model, `${prefix}ports-${row}`);
        expect(ports.isDescendantOf(model.swivel), ports.name).toBe(true);
        const centers = gradPortCenters(ports);
        expect(centers, ports.name).toHaveLength(10);
        expect(bounds(ports).minimumWorld.y, ports.name).toBeGreaterThan(cab.maximumWorld.y);
        for (const center of centers) expect(center.y, ports.name).toBeCloseTo(centers[0]!.y, 4);
        return centers;
      });
      for (const [index, row] of rows.slice(1).entries()) {
        expect(row[0]!.y).toBeGreaterThan(rows[index]![0]!.y);
        expect(row.map(({ x }) => x)).toEqual(rows[0]!.map(({ x }) => expect.closeTo(x, 4)));
      }
      // The upper fifth opening is recessed. Follow its axis out to the plane of the lips.
      const rackWorld = rack.computeWorldMatrix(true);
      const tip = Vector3.TransformCoordinates(rows[3]![4]!, rackWorld.clone().invert());
      tip.z = rack.getBoundingInfo().boundingBox.maximum.z;
      expect(Vector3.Distance(muzzle(model), Vector3.TransformCoordinates(tip, rackWorld))).toBeLessThan(
        0.0001,
      );
    } finally {
      asset.dispose();
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

function gradPortCenters(mesh: GroundModel['recolorableParts'][number]): Vector3[] {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  const indices = mesh.getIndices();
  if (!positions?.length || !indices?.length) throw new Error(`The ground GLB mesh ${mesh.name} is empty.`);
  const world = mesh.computeWorldMatrix(true);
  // The whole pack inclines together. Its front faces share Z in rack space only.
  const vertices = Array.from({ length: positions.length / 3 }, (_, index) =>
    Vector3.FromArray(positions, index * 3),
  );
  const z = Math.max(...vertices.map((vertex) => vertex.z));
  const faceRanges: { minX: number; maxX: number; minY: number; maxY: number }[] = [];
  for (let index = 0; index < indices.length; index += 3) {
    const triangle = [
      vertices[indices[index]!]!,
      vertices[indices[index + 1]!]!,
      vertices[indices[index + 2]!]!,
    ];
    if (triangle.every((vertex) => Math.abs(vertex.z - z) < 0.0001)) {
      const x = triangle.map((vertex) => vertex.x);
      const y = triangle.map((vertex) => vertex.y);
      faceRanges.push({
        minX: Math.min(...x),
        maxX: Math.max(...x),
        minY: Math.min(...y),
        maxY: Math.max(...y),
      });
    }
  }

  // Triangles from a single front disk overlap on X, while neighboring disks leave gaps.
  const openings: typeof faceRanges = [];
  for (const range of faceRanges.sort((a, b) => a.minX - b.minX)) {
    const previous = openings.at(-1);
    if (previous && range.minX <= previous.maxX + 0.0001) {
      previous.maxX = Math.max(previous.maxX, range.maxX);
      previous.minY = Math.min(previous.minY, range.minY);
      previous.maxY = Math.max(previous.maxY, range.maxY);
    } else openings.push(range);
  }
  return openings.map(({ minX, maxX, minY, maxY }) =>
    Vector3.TransformCoordinates(new Vector3((minX + maxX) / 2, (minY + maxY) / 2, z), world),
  );
}

function expectFourAxleTires(model: GroundModel, prefix: string) {
  expect(model.recolorableParts.filter(({ name }) => name.startsWith(`${prefix}wheel-`))).toHaveLength(8);
  const wheelPairs = [1, 2, 3, 4].map((axle) => {
    const left = part(model, `${prefix}wheel--1-${axle}`);
    const right = part(model, `${prefix}wheel-1-${axle}`);
    expectMirroredBounds(left, right);
    expect(bounds(right).minimumWorld.y, right.name).toBeCloseTo(0, 4);
    return [left, right] as const;
  });
  const rightBounds = wheelPairs.map(([, right]) => bounds(right));
  const [rearGap, middleGap, frontGap] = rightBounds
    .slice(1)
    .map((front, index) => front.minimumWorld.z - rightBounds[index]!.maximumWorld.z);
  expect(rearGap).toBeGreaterThan(0);
  expect(frontGap).toBeGreaterThan(0);
  expect(middleGap).toBeGreaterThan(Math.max(rearGap!, frontGap!));
  return wheelPairs.flat();
}

function foremostVertex(mesh: GroundModel['recolorableParts'][number]): Vector3 {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!positions?.length) throw new Error(`The ground GLB mesh ${mesh.name} has no positions.`);
  const world = mesh.computeWorldMatrix(true);
  let tip = Vector3.Zero();
  let maximumZ = -Infinity;
  for (let index = 0; index < positions.length; index += 3) {
    const vertex = new Vector3(positions[index]!, positions[index + 1]!, positions[index + 2]!);
    const { z } = Vector3.TransformCoordinates(vertex, world);
    if (z > maximumZ) {
      maximumZ = z;
      tip = vertex;
    }
  }
  return tip;
}

function part(model: GroundModel, name: string) {
  const mesh = model.recolorableParts.find((mesh) => mesh.name === name);
  if (!mesh) throw new Error(`The ground GLB mesh ${name} is missing.`);
  return mesh;
}

function bounds(mesh: GroundModel['recolorableParts'][number]) {
  mesh.computeWorldMatrix(true);
  return mesh.getBoundingInfo().boundingBox;
}

function topCenter(mesh: GroundModel['recolorableParts'][number]): Vector3 {
  const { centerWorld, maximumWorld } = bounds(mesh);
  return new Vector3(centerWorld.x, maximumWorld.y, centerWorld.z);
}

function expectMirroredBounds(
  left: GroundModel['recolorableParts'][number],
  right: GroundModel['recolorableParts'][number],
) {
  const leftBounds = bounds(left);
  const rightBounds = bounds(right);
  expect(leftBounds.maximumWorld.x, left.name).toBeLessThan(0);
  expect(leftBounds.minimumWorld.asArray(), left.name).toEqual([
    expect.closeTo(-rightBounds.maximumWorld.x, 4),
    expect.closeTo(rightBounds.minimumWorld.y, 4),
    expect.closeTo(rightBounds.minimumWorld.z, 4),
  ]);
  expect(leftBounds.maximumWorld.asArray(), left.name).toEqual([
    expect.closeTo(-rightBounds.minimumWorld.x, 4),
    expect.closeTo(rightBounds.maximumWorld.y, 4),
    expect.closeTo(rightBounds.maximumWorld.z, 4),
  ]);
}

function muzzle(model: GroundModel) {
  model.weaponAnchor.computeWorldMatrix(true);
  return model.weaponAnchor.getAbsolutePosition();
}

function expectMuzzleLayout(model: GroundModel, variant: GroundEquipmentId): void {
  const { root, swivel, weaponAnchors } = model;
  const layout = GROUND_MUZZLE_LAYOUTS[variant];
  const pivot = new Vector3(layout.pivot.x, layout.pivot.y, layout.pivot.z);
  swivel.computeWorldMatrix(true);
  expect(Vector3.Distance(swivel.getAbsolutePosition(), pivot)).toBeLessThan(0.0001);
  expect(weaponAnchors).toHaveLength(layout.points.length);
  const neutral = Vector3.Zero();
  for (const { position, yaw, pitch, swivelYaw } of [
    { position: neutral, yaw: 0, pitch: 0, swivelYaw: 0 },
    { position: new Vector3(15, 2, -11), yaw: 0.6, pitch: 0.25, swivelYaw: Math.PI / 2 },
    { position: new Vector3(-3, 5, 27), yaw: -1.2, pitch: -0.15, swivelYaw: -0.9 },
  ]) {
    root.position.copyFrom(position);
    root.rotation.set(pitch, yaw, 0);
    const aim = swivel === root ? 0 : swivelYaw;
    if (swivel !== root) swivel.rotation.y = aim;
    const aimRotation = Matrix.RotationY(aim);
    const rootRotation = Matrix.RotationX(pitch).multiply(Matrix.RotationY(yaw));
    for (const [index, point] of layout.points.entries()) {
      const muzzleAtRest = new Vector3(point.x, point.y, point.z);
      const aimed = Vector3.TransformCoordinates(muzzleAtRest.subtract(pivot), aimRotation).add(pivot);
      const worldMuzzle = Vector3.TransformCoordinates(aimed, rootRotation).add(position);
      const anchor = weaponAnchors[index]!;
      anchor.computeWorldMatrix(true);
      expect(Vector3.Distance(anchor.getAbsolutePosition(), worldMuzzle), anchor.name).toBeLessThan(0.0001);
    }
  }
}
