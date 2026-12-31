import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import { expect, it } from 'vitest';

import type { GroundHitVolumes } from './model-hit-volumes.js';
import { loadApacheAsset } from './models/apache-asset.js';
import { glbBytes, loadTestGroundModel } from './sortie-model-test-helpers.js';
import { currentSortieDescriptor, resolveSortieRules } from './sortie-rules.js';

const rules = resolveSortieRules(currentSortieDescriptor(42));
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
  'covers %s at the authored aim height with its weapon turned and on supported road grades',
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

it('covers the Apache turret, wheel and fin across pitch and bank without sizing to the blades', async () => {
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
