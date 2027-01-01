import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { airframeDetails } from './airframe.js';
import type { BuildContext } from './ground-equipment.js';
import { type Assembly, trackBelt } from './tracked-parts.js';

// The lower run spans six wheel stations. The smaller idler is at the bow and the teeth are aft.
const climb = [
  [0.867, 0],
  [0.966, 0.023],
  [1.248, 0.145],
  [1.325, 0.216],
  [1.358, 0.313],
  [1.341, 0.411],
  [1.283, 0.487],
  [1.177, 0.533],
] as const;

export function addTankRunningGear(
  { scene, materials }: BuildContext,
  assemble: Assembly,
  wheel: 'spoked' | 'dished',
): void {
  const { box, round } = airframeDetails(scene);
  const rims: Mesh[] = [];
  const runningGear: Mesh[] = [];
  const axleHeight = 0.334;
  for (const side of [-1, 1]) {
    const x = side * 0.664;
    assemble(`track-${side}`, materials.steel ?? materials.dark, trackBelt(scene, x, 0.296, climb));
    runningGear.push(box(0.096, 0.194, 2.38, side * 0.531, 0.305, 0));
    for (let i = 0; i < 6; i++) {
      const z = (i - 2.5) * 0.343;
      const y = 0.213;
      assemble(`road-wheel-${side}-${i + 1}`, materials.dark, [round(0.332, 0.216, x, y, z, 'x')]);
      rims.push(round(0.276, 0.039, side * 0.77, y, z, 'x'), round(0.093, 0.069, side * 0.794, y, z, 'x'));
      if (wheel === 'dished') {
        // Leave a narrow shadow line between the solid recessed face and the outer rim.
        runningGear.push(round(0.236, 0.012, side * 0.791, y, z, 'x'));
        rims.push(round(0.209, 0.016, side * 0.794, y, z, 'x'));
        for (const dy of [-0.052, 0.052])
          for (const dz of [-0.052, 0.052])
            runningGear.push(box(0.015, 0.015, 0.015, side * 0.802, y + dy, z + dz));
        continue;
      }
      // Recess the dark wheel face between the olive rim and the raised radial ribs.
      runningGear.push(round(0.231, 0.011, side * 0.791, y, z, 'x'));
      for (let j = 0; j < 4; j++) {
        const spoke = box(0.022, 0.032, 0.253, side * 0.797, y, z);
        spoke.rotation.x = (j * Math.PI) / 4;
        rims.push(spoke);
      }
    }
    for (const z of [-1.156, 1.156]) {
      runningGear.push(round(0.304, 0.215, x, axleHeight, z, 'x'));
      rims.push(
        round(z > 0 ? 0.245 : 0.26, 0.049, side * 0.772, axleHeight, z, 'x'),
        round(0.108, 0.058, side * 0.795, axleHeight, z, 'x'),
      );
      for (let j = 0; j < 8; j++) {
        const angle = (j * Math.PI) / 4;
        runningGear.push(
          box(
            0.023,
            0.023,
            0.023,
            side * 0.799,
            axleHeight + 0.084 * Math.cos(angle),
            z + 0.084 * Math.sin(angle),
          ),
        );
      }
    }
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const tooth = box(
        0.049,
        0.047,
        0.044,
        side * 0.772,
        axleHeight + 0.138 * Math.cos(a),
        -1.156 + 0.138 * Math.sin(a),
      );
      tooth.rotation.x = a;
      rims.push(tooth);
    }
  }
  assemble('wheel-hubs', materials.olive, rims);
  assemble('running-gear', materials.dark, runningGear);
}

const MUZZLE_BORE_LENGTH = 0.011;
const MUZZLE_BORE_CENTER_BACKSET = 0.004;

export function tankGunTrim(
  { scene }: BuildContext,
  armor: Mesh[],
  recesses: Mesh[],
  bore: number,
  reach: number,
): void {
  const { round } = airframeDetails(scene);
  // Retaining bands and the fume extractor follow the same straight axis as the muzzle.
  for (const z of [0.715, 0.977, 1.283, 1.689]) armor.push(round(0.116, 0.038, 0, bore, z));
  armor.push(round(0.16, 0.244, 0, bore, 1.49), round(0.121, 0.11, 0, bore, reach - 0.06));
  recesses.push(round(0.073, MUZZLE_BORE_LENGTH, 0, bore, reach - MUZZLE_BORE_CENTER_BACKSET));
}

export function addTankGun(
  { scene, prefix, swivel, materials }: BuildContext,
  assemble: Assembly,
  bore: number,
  reach: number,
): TransformNode {
  const { round } = airframeDetails(scene);
  const start = 0.474;
  assemble(
    'main-gun-barrel',
    materials.olive,
    [round(0.095, reach - start, 0, bore, (start + reach) / 2)],
    swivel,
  );
  const anchor = new TransformNode(`${prefix}-main-gun-muzzle`, scene);
  anchor.parent = swivel;
  anchor.position.set(0, bore, reach - MUZZLE_BORE_CENTER_BACKSET + MUZZLE_BORE_LENGTH / 2);
  return anchor;
}
