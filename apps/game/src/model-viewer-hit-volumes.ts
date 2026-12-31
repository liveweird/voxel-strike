import { Constants } from '@babylonjs/core/Engines/constants.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { VehicleHitBox } from '@voxel-strike/contracts';

import { helicopterHitBoxes } from './game/helicopter-hit-boxes';
import { infantryHitBoxes } from './game/infantry-hit-boxes';
import { vehicleHitBoxes } from './game/vehicle-hit-boxes';
import type { ViewerModelId } from './model-viewer-models';

// The viewer uses the neutral rig. Its origin is already at ground level or the aircraft's flight position.
function viewerBoxes(id: ViewerModelId): readonly VehicleHitBox[] {
  switch (id) {
    case 'apache':
    case 'mi-24':
    case 'mi-28':
    case 'ka-50':
      return helicopterHitBoxes(id).boxes;
    case 'igla':
    case 'strela':
      return infantryHitBoxes(id, 0).boxes;
    case 'mortar-team':
      return [];
    default:
      return vehicleHitBoxes(id, 0).boxes;
  }
}

export function hitVolumeCorners(id: ViewerModelId): Vector3[][] {
  return viewerBoxes(id).map(({ center, halfExtents, pitch = 0 }) => {
    const rotation = Matrix.RotationX(pitch);
    return Array.from({ length: 8 }, (_, index) => {
      const offset = new Vector3(
        index & 1 ? halfExtents.x : -halfExtents.x,
        index & 2 ? halfExtents.y : -halfExtents.y,
        index & 4 ? halfExtents.z : -halfExtents.z,
      );
      return Vector3.TransformCoordinates(offset, rotation).addInPlaceFromFloats(
        center.x,
        center.y,
        center.z,
      );
    });
  });
}

function boxEdges(corners: readonly Vector3[]): Vector3[][] {
  // Each edge connects corners that differ on just one axis.
  const lines: Vector3[][] = [];
  for (const [index, corner] of corners.entries()) {
    for (const axis of [1, 2, 4]) {
      if (!(index & axis)) lines.push([corner, corners[index | axis]]);
    }
  }
  return lines;
}

export function createHitVolumeOverlay(
  root: TransformNode,
  boxes: readonly Vector3[][],
): TransformNode | undefined {
  const lines = boxes.flatMap(boxEdges);
  if (!lines.length) return undefined;
  const scene = root.getScene();
  const overlay = new TransformNode('hit-volumes', scene);
  overlay.parent = root;
  // Batch all boxes together, fading the edges behind opaque parts of the miniature.
  for (const hidden of [false, true]) {
    const mesh = CreateLineSystem(
      hidden ? 'hidden-edges' : 'visible-edges',
      { lines, useVertexAlpha: true },
      scene,
    );
    mesh.parent = overlay;
    mesh.isPickable = false;
    mesh.color = Color3.FromHexString('#69f2db');
    mesh.alpha = hidden ? 0.26 : 1;
    mesh.material!.disableDepthWrite = true;
    mesh.material!.depthFunction = hidden ? Constants.GREATER : Constants.LEQUAL;
  }
  return overlay;
}
