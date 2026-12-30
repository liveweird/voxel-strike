import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { airframeDetails } from './airframe.js';
import type { BuildContext } from './enemy-helicopters.js';

/** Group fixed fittings by finish, keeping the moving parts on their own pivots. */
export function helicopterDetails(context: BuildContext, prefix: string) {
  const { body, materials, scene, solid } = context;
  const { box, round } = airframeDetails(scene);

  const olive: Mesh[] = [];
  const dark: Mesh[] = [];
  const metal: Mesh[] = [];
  const accents: Mesh[] = [];
  function batch(name: string, parts: Mesh[], material: StandardMaterial, parent = body): void {
    const mesh = Mesh.MergeMeshes(parts, true);
    if (!mesh) throw new Error(`Could not assemble ${prefix}-${name}`);
    mesh.name = `${prefix}-${name}`;
    solid(mesh, material, parent);
  }

  // Common rocket pods and four-tube racks carried by the Havoc and Black Shark.
  function wingStores(side: number): void {
    const podX = side * 0.971;
    olive.push(box(0.158, 0.17, 0.313, podX, -0.014, -0.149));
    const pod = solid(round(0.32, 0.827, podX, -0.233, -0.146), materials.rotor);
    pod.name = `${prefix}-weapon-pod-${side}`;
    olive.push(round(0.333, 0.047, podX, -0.233, 0.26), round(0.333, 0.043, podX, -0.233, -0.527));
    dark.push(round(0.067, 0.022, podX, -0.233, 0.291));
    for (let tube = 0; tube < 8; tube++) {
      const angle = (Math.PI * tube) / 4;
      dark.push(round(0.057, 0.022, podX + Math.cos(angle) * 0.103, -0.233 + Math.sin(angle) * 0.103, 0.291));
    }
    olive.push(box(0.204, 0.141, 0.297, side * 1.371, -0.035, -0.165));
    // Each saddle wraps both rows of tubes and connects them to the pylon.
    for (const z of [-0.268, -0.04]) metal.push(box(0.246, 0.218, 0.044, side * 1.374, -0.202, z));
    for (const offset of [1.307, 1.44]) {
      for (const y of [-0.156, -0.278]) {
        dark.push(round(0.117, 0.82, side * offset, y, -0.115));
        olive.push(round(0.119, 0.055, side * offset, y, 0.241));
        accents.push(round(0.082, 0.047, side * offset, y, 0.304));
      }
    }
  }

  // Both Mil helicopters use the same five-blade main rotor and tail rotor radius.
  function rotorTips(mainRotor: TransformNode, tailRotor: TransformNode, tailBlades: 3 | 4): void {
    const mainTips = Array.from({ length: 5 }, (_, index) => {
      const angle = (index * 2 * Math.PI) / 5;
      const tip = box(0.106, 0.047, 0.187, 2.003 * Math.cos(angle), 0, -2.003 * Math.sin(angle));
      tip.rotation.y = angle;
      return tip;
    });
    const tailTips = Array.from({ length: tailBlades }, (_, index) => {
      const angle = (index * 2 * Math.PI) / tailBlades;
      const tip = box(0.076, 0.064, 0.076, 0, 0.364 * Math.cos(angle), 0.364 * Math.sin(angle));
      tip.rotation.x = angle;
      return tip;
    });
    batch('main-tips', mainTips, materials.sand, mainRotor);
    batch('tail-tips', tailTips, materials.sand, tailRotor);
  }

  return { box, round, batch, rotorTips, wingStores, olive, dark, metal, accents };
}
