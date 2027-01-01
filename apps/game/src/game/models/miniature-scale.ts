import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { helicopterMiniatureScale } from './helicopter-launches.js';

// Author in each model's original coordinates. Apply once, before exporting the GLB.
const scale = {
  ...helicopterMiniatureScale,
  'uaz-469': 0.85,
  igla: 0.82,
  strela: 0.82,
  's-300ps': 1.1,
  'scud-b': 1.1,
} as const;

/** Keep animated pivots in scene units. A mesh passes its scale on to any attached anchors. */
export function sizeMiniature(root: TransformNode, variant: keyof typeof scale): number {
  const factor = scale[variant];
  function resizeChildren(parent: TransformNode): void {
    for (const child of parent.getChildTransformNodes(true)) {
      child.position.scaleInPlace(factor);
      if (child instanceof Mesh) child.scaling.scaleInPlace(factor);
      else resizeChildren(child);
    }
  }
  resizeChildren(root);
  return factor;
}
