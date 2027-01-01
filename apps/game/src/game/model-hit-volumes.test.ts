import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import { intersectVehicle, weaponAimPoint } from '@voxel-strike/simulation';
import { expect, it } from 'vitest';

import { helicopterHitBoxes } from './helicopter-hit-boxes.js';
import { infantryHitBoxes, mortarHitBoxes } from './infantry-hit-boxes.js';
import type { GroundHitVolumes } from './model-hit-volumes.js';
import { loadApacheAsset } from './models/apache-asset.js';
import { loadEnemyHelicopterAsset } from './models/enemy-helicopter-asset.js';
import { glbBytes, loadTestGroundModel } from './sortie-model-test-helpers.js';
import {
  COMPOUND_GROUND_HIT_SORTIE_RULES_VERSION,
  currentSortieDescriptor,
  resolveSortieRules,
} from './sortie-rules.js';
import { vehicleHitBoxes } from './vehicle-hit-boxes.js';

const rules = resolveSortieRules({
  ...currentSortieDescriptor(42),
  rulesVersion: COMPOUND_GROUND_HIT_SORTIE_RULES_VERSION,
});
const centerHeights = {
  'uaz-469': 1,
  'btr-80': 1.15,
  'bmp-2': 1.4,
  't-72': 1.6,
  't-80': 1.6,
  igla: 0.55,
  strela: 0.55,
  'zsu-23-4': 1.45,
  '2k22-tunguska-m': 1.45,
  '9k33-osa': 1.45,
  '9k37-buk': 1.55,
  's-300ps': 1.65,
  'scud-b': 1.65,
  'bm-21-grad': 1.45,
} satisfies Record<keyof GroundHitVolumes, number>;

function* vertices(root: TransformNode, exclude: readonly TransformNode[] = []) {
  for (const mesh of root.getChildMeshes()) {
    if (exclude.some((pivot) => mesh.isDescendantOf(pivot))) continue;
    const positions = mesh.getVerticesData('position');
    if (!positions) continue;
    const matrix = mesh.computeWorldMatrix(true);
    for (let i = 0; i < positions.length; i += 3) {
      yield Vector3.TransformCoordinates(Vector3.FromArray(positions, i), matrix);
    }
  }
}

it.each(Object.keys(centerHeights) as (keyof GroundHitVolumes)[])(
  'retains the 1.37 sphere for %s at the authored height, including supported road grades',
  async (id) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const { root, swivel } = (await loadTestGroundModel(scene, id)).instantiate('measured');
      const center = new Vector3(0, centerHeights[id], 0);
      const hit = rules.groundHitVolumes![id];
      const pitches = ['uaz-469', 'btr-80', 'bmp-2'].includes(id) ? [0, -0.35, 0.35] : [0];
      let maximum = 0;
      for (const pitch of pitches) {
        root.rotation.x = pitch;
        const passive = id === 'scud-b' || id === 'bm-21-grad';
        for (const yaw of passive ? [0] : [0, Math.PI / 2, Math.PI]) {
          swivel.rotation.y = yaw;
          for (const point of vertices(root)) maximum = Math.max(maximum, Vector3.Distance(center, point));
        }
        if (pitch === 0) expect(hit.radius).toBe(Math.ceil(maximum * 100) / 100);
      }
      if (pitches.length > 1) expect(hit.convoyRadius).toBe(Math.ceil(maximum * 100) / 100);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  },
);

it.each(['igla', 'strela'] as const)(
  'fits the turning %s soldier and launcher while keeping gaps clear',
  async (id) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const { root } = (await loadTestGroundModel(scene, id)).instantiate('fit');
      const pose = infantryHitBoxes(id, centerHeights[id]);
      root.position.set(6, 3, 10);
      const center = { x: 6, y: 3 + pose.height, z: 10 };
      for (const yaw of [0, Math.PI / 2, -2.35, Math.PI]) {
        root.rotation.y = pose.yaw = yaw;
        const matrix = root.computeWorldMatrix(true);
        const world = (x: number, y: number, z: number) =>
          Vector3.TransformCoordinates(new Vector3(x, y, z), matrix);
        let missed = 0;
        for (const p of vertices(root)) {
          if (!intersectVehicle(p, p, center, pose)) missed++;
        }
        expect(missed).toBe(0);
        const aim = weaponAimPoint({ position: center, weaponHitBoxes: pose });
        expect(intersectVehicle(aim, aim, center, pose)).toBeDefined();
        const across = (y: number, z: number) =>
          intersectVehicle(world(-1, y, z), world(1, y, z), center, pose);
        expect(across(0.9, id === 'igla' ? 0.5 : -0.31)).toBeDefined();
        expect(Boolean(across(0.9, 0.46))).toBe(id === 'igla');
        expect(across(0.48, 0.34)).toBeUndefined();
        expect(intersectVehicle(world(0, 0.1, -1), world(0, 0.1, 1), center, pose)).toBeUndefined();
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  },
);

it.each([0.55, 0.65])('fits the rotating mortar crew and tube at placement height %s', async (height) => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const { root, weaponAnchor } = (await loadTestGroundModel(scene, 'mortar-team')).instantiate('fit');
    const tube = root.getChildMeshes().find((mesh) => mesh.name.endsWith('-tube'))!;
    const plate = root.getChildMeshes().find((mesh) => mesh.name.endsWith('-baseplate'))!;
    root.position.set(6, 3, 10);
    const center = { x: 6, y: 3 + height, z: 10 };
    const pose = mortarHitBoxes(height);
    for (const yaw of [0, Math.PI / 2, -2.35, Math.PI]) {
      root.rotation.y = pose.yaw = yaw;
      const matrix = root.computeWorldMatrix(true);
      const world = (x: number, y: number, z: number) =>
        Vector3.TransformCoordinates(new Vector3(x, y, z), matrix);
      const through = (x: number, y: number) =>
        intersectVehicle(world(x, y, -1), world(x, y, 1), center, pose);
      const ends = tube.getBoundingInfo().boundingBox;
      const axis = (y: number) =>
        Vector3.TransformCoordinates(new Vector3(0, y, 0), tube.computeWorldMatrix(true));
      weaponAnchor.computeWorldMatrix(true);
      plate.computeWorldMatrix(true);
      expect(Vector3.Distance(axis(ends.minimum.y), plate.getAbsolutePosition())).toBeLessThan(1e-5);
      expect(Vector3.Distance(axis(ends.maximum.y), weaponAnchor.getAbsolutePosition())).toBeLessThan(1e-5);
      expect(intersectVehicle(world(-0.1, 0.9, 0), world(0.1, 0.9, 0), center, pose)).toBeUndefined();
      expect(intersectVehicle(world(-0.1, 0.9, 0.445), world(0.1, 0.9, 0.445), center, pose)).toBeDefined();
      for (const p of vertices(root)) expect(intersectVehicle(p, p, center, pose)).toBeDefined();
      for (const side of [-1, 1]) {
        expect(through(side * 0.48, 0.77)).toBeDefined();
        expect(through(side * 0.57, 0.12)).toBeDefined();
        expect(through(side * 0.48, 0.12)).toBeUndefined();
        expect(through(side * 0.22, 0.62)).toBeUndefined();
      }
      expect(through(0.13, 0.12)).toBeUndefined();
      expect(through(0, 0.88)).toBeDefined();
      expect(through(0.22, 0.04)).toBeDefined();
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

const vehicles = (Object.keys(centerHeights) as (keyof GroundHitVolumes)[]).filter(
  (id) => id !== 'igla' && id !== 'strela',
);

it.each(vehicles)('fits the live %s GLB through turns and leaves air above its roof clear', async (id) => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const { root, swivel } = (await loadTestGroundModel(scene, id)).instantiate('fit');
    const geometry = vehicleHitBoxes(id, centerHeights[id]);
    const position = { x: 10, y: geometry.height + 4, z: 20 };
    root.position.set(10, 4, 20);
    const moves = Boolean(rules.groundHitVolumes![id].convoyRadius);
    const passive = id === 'scud-b' || id === 'bm-21-grad';
    for (const turn of [0, 1, -1]) {
      geometry.yaw = turn * 0.73;
      geometry.pitch = moves ? turn * 0.35 : 0;
      geometry.swivelYaw = passive ? 0 : turn > 0 ? Math.PI : (turn * Math.PI) / 2;
      root.rotation.set(geometry.pitch, geometry.yaw, 0);
      swivel.rotation.y = geometry.swivelYaw;
      let roof = 0;
      let uncovered = 0;
      for (const p of vertices(root)) {
        roof = Math.max(roof, p.y);
        if (!intersectVehicle(p, p, position, geometry)) uncovered++;
      }
      expect(uncovered).toBe(0);
      const aim = weaponAimPoint({ position, weaponHitBoxes: geometry });
      expect(intersectVehicle(aim, aim, position, geometry)).toBeDefined();
      if (turn === 0) {
        const start = { x: 7, y: roof + 0.25, z: 20 };
        expect(intersectVehicle(start, { ...start, x: 13 }, position, geometry)).toBeUndefined();
      }
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it.each(['apache', 'mi-24', 'mi-28', 'ka-50'] as const)(
  'fits the %s GLB while banked and leaves the space beside the tail clear',
  async (id) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const bytes = await glbBytes(id);
      const asset =
        id === 'apache'
          ? await loadApacheAsset(scene, bytes)
          : await loadEnemyHelicopterAsset(scene, id, bytes);
      const model = asset.instantiate('fit');
      const body = 'attitude' in model ? model.attitude : model.body;
      const rotors = 'mainRotors' in model ? [...model.mainRotors] : [model.mainRotor];
      if (model.tailRotor) rotors.push(model.tailRotor);
      const pose = helicopterHitBoxes(id);
      const center = { x: 11, y: 8, z: 15 };
      model.root.position.copyFromFloats(center.x, center.y, center.z);
      const besideTail = { x: center.x + 0.9, y: center.y - 2, z: center.z - 1.65 };
      expect(intersectVehicle(besideTail, { ...besideTail, y: center.y + 2 }, center, pose)).toBeUndefined();
      for (const turn of [0, 1, -1]) {
        pose.yaw = turn * 2.3;
        pose.bank = turn * 0.3;
        pose.pitch = turn * 0.18;
        model.root.rotation.y = pose.yaw;
        body.rotation.set(pose.pitch, 0, pose.bank);
        if ('turret' in model) {
          pose.swivelYaw = turn > 0 ? Math.PI : (turn * Math.PI) / 2;
          model.turret.rotation.y = pose.swivelYaw;
        }
        let missed = 0;
        for (const point of vertices(model.root, rotors)) {
          if (!intersectVehicle(point, point, center, pose)) missed++;
        }
        expect(missed).toBe(0);
        expect(weaponAimPoint({ position: center, weaponHitBoxes: pose })).toEqual(center);
      }
      model.dispose();
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  },
);

it('retains the 1.38 Apache spheres across pitch and bank without sizing to the blades', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const asset = await loadApacheAsset(scene, await glbBytes('apache'));
    const model = asset.instantiate();
    const { playerCollisionRadius, playerTail } = rules.combat.threat;
    const tail = new Vector3(0, playerTail!.height, -playerTail!.behind);
    let tailReach = 0;
    let bodyReach = 0;
    for (const pitch of [-0.18, 0, 0.18]) {
      for (const bank of [-0.3, -0.0894, 0, 0.0443, 0.3]) {
        model.attitude.rotation.set(pitch, 0, bank);
        for (const point of vertices(model.root, [model.mainRotor, model.tailRotor])) {
          if (point.length() > playerCollisionRadius) {
            tailReach = Math.max(tailReach, Vector3.Distance(point, tail));
          } else bodyReach = Math.max(bodyReach, point.length());
        }
      }
    }
    expect(Math.ceil(bodyReach * 100) / 100).toBe(playerCollisionRadius);
    expect(Math.ceil(tailReach * 100) / 100).toBe(playerTail!.radius);
    model.dispose();
    asset.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
