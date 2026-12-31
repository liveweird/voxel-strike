import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { airframeDetails } from './airframe.js';

/** Small raised fittings that share the existing airframe material batches. */
export function aircraftFittings(scene: Scene) {
  const { box, round } = airframeDetails(scene);

  function accessPanel(
    trim: Mesh[],
    fasteners: Mesh[],
    side: number,
    x: number,
    y: number,
    z: number,
    height: number,
    length: number,
    yaw = 0,
  ): void {
    const plate = box(0.026, height, length, side * x, y, z);
    plate.rotation.y = side * yaw;
    trim.push(plate);
    for (const offset of [-0.36, 0.36]) {
      const alongPanel = length * offset;
      const latch = box(
        0.015,
        height * 0.28,
        0.032,
        side * (x + 0.015 + alongPanel * Math.sin(yaw)),
        y,
        z + alongPanel * Math.cos(yaw),
      );
      latch.rotation.y = side * yaw;
      fasteners.push(latch);
    }
  }

  function wheelFasteners(
    parts: Mesh[],
    side: number,
    x: number,
    y: number,
    z: number,
    radius: number,
    diameter: number,
  ): void {
    for (let index = 0; index < 4; index++) {
      const angle = (index * Math.PI) / 2 + Math.PI / 4;
      parts.push(
        round(diameter, 0.02, side * x, y + radius * Math.cos(angle), z + radius * Math.sin(angle), 'x'),
      );
    }
  }

  return { accessPanel, wheelFasteners };
}
