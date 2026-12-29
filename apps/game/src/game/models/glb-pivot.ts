import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

/** Preserve an imported pose under a game-controlled pivot in scene axes. */
export function wrapAssetPivot(source: TransformNode, parent: TransformNode): TransformNode {
  const pivot = new TransformNode(source.name, parent.getScene());
  source.name += '-asset';
  pivot.parent = parent;
  pivot.position.copyFrom(
    Vector3.TransformCoordinates(
      source.getAbsolutePosition(),
      parent.computeWorldMatrix(true).clone().invert(),
    ),
  );
  source.setParent(pivot, true);
  return pivot;
}
