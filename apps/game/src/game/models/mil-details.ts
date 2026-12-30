import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { airframeDetails } from './airframe.js';
import type { BuildContext } from './enemy-helicopters.js';

/** Shared fittings for the Mi-24 and Mi-28, both using the same rotor radii. */
export function milDetails(context: BuildContext, prefix: string) {
  const { body, materials, scene, solid } = context;
  const { box, round } = airframeDetails(scene);

  // Small fittings share a draw call per finish and pivot.
  function batch(name: string, parts: Mesh[], material: StandardMaterial, parent = body): void {
    const mesh = Mesh.MergeMeshes(parts, true);
    if (!mesh) throw new Error(`Could not assemble ${prefix}-${name}`);
    mesh.name = `${prefix}-${name}`;
    solid(mesh, material, parent);
  }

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

  return { box, round, batch, rotorTips };
}
