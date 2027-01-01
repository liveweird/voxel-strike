import { Constants } from '@babylonjs/core/Engines/constants.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { VehicleHitBox } from '@voxel-strike/contracts';

import { helicopterHitBoxes } from './game/helicopter-hit-boxes';
import { infantryHitBoxes, mortarHitBoxes } from './game/infantry-hit-boxes';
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
      return mortarHitBoxes(0).boxes;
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

export function createHitVolumeOverlay(root: TransformNode, boxes: readonly Vector3[][]): TransformNode {
  const lines = boxes.flatMap(boxEdges);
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

export function createMuzzleMarkers(root: TransformNode, muzzles: readonly TransformNode[]): TransformNode[] {
  // Outline the amber strokes on pale paint and canister lids in the same draw call.
  const lines: Vector3[][] = [];
  const colors: Color4[][] = [];
  const outline = Color4.FromHexString('#201b10ff');
  const amber = Color4.FromHexString('#ffbd48ff');
  for (const offset of [-0.15, 0.15, -0.05, 0.05, 0]) {
    const color = Math.abs(offset) > 0.1 ? outline : amber;
    const ring = Array.from({ length: 33 }, (_, i) => {
      const angle = (i * Math.PI) / 16;
      return new Vector3(Math.cos(angle), Math.sin(angle), 0).scaleInPlace(1 + offset);
    });
    for (const line of [
      ring,
      [new Vector3(-0.55, offset, 0), new Vector3(0.55, offset, 0)],
      [new Vector3(offset, -0.55, 0), new Vector3(offset, 0.55, 0)],
    ]) {
      lines.push(line);
      colors.push(line.map(() => color));
    }
  }
  return muzzles.map((muzzle) => {
    const marker = CreateLineSystem(
      'muzzle-marker',
      { lines, colors, useVertexAlpha: true },
      root.getScene(),
    );
    // Sample the neutral pose once. Keeping the billboard under the viewer root
    // avoids inheriting a barrel's pitch or non-uniform mesh scale.
    marker.parent = root;
    muzzle.computeWorldMatrix(true);
    marker.setAbsolutePosition(muzzle.getAbsolutePosition());
    marker.billboardMode = TransformNode.BILLBOARDMODE_ALL;
    marker.isPickable = false;
    marker.alphaIndex = 1;
    marker.material!.depthFunction = Constants.ALWAYS;
    marker.material!.disableDepthWrite = true;
    return marker;
  });
}
