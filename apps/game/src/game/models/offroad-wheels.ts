import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { airframeDetails } from './airframe.js';
import type { BuildContext } from './ground-equipment.js';
import type { Assembly } from './tracked-parts.js';

const sides = [-1, 1] as const;

export function addOffroadWheels(
  { scene, materials }: BuildContext,
  assemble: Assembly,
  axles: readonly number[],
  scale = 1,
): void {
  const { box, round } = airframeDetails(scene);
  const hubs: Mesh[] = [],
    fittings: Mesh[] = [];
  const radius = 0.28125;
  // Build in the original wheel's coordinate system and scale before merging.
  const resize = (piece: Mesh) => {
    piece.position.scaleInPlace(scale);
    piece.scaling.setAll(scale);
    return piece;
  };
  for (const [index, station] of axles.entries()) {
    const z = station / scale;
    fittings.push(round(0.116, 1.02, 0, radius, z, 'x'));
    for (const side of sides) {
      const x = side * 0.536;
      const tire = offroadTire(scene, x, radius, z);
      assemble(`wheel-${side}-${index + 1}`, materials.dark, tire.map(resize));
      hubs.push(
        round(0.318, 0.038, side * 0.647, radius, z, 'x'),
        round(0.112, 0.045, side * 0.681, radius, z, 'x'),
      );
      fittings.push(round(0.257, 0.023, side * 0.663, radius, z, 'x'));
      for (let j = 0; j < 8; j++) {
        const angle = (j * Math.PI) / 4;
        hubs.push(
          box(
            0.023,
            0.024,
            0.024,
            side * 0.683,
            radius + 0.101 * Math.cos(angle),
            z + 0.101 * Math.sin(angle),
          ),
        );
      }
    }
  }
  assemble('hubs', materials.olive, hubs.map(resize));
  assemble('axles', materials.steel ?? materials.dark, fittings.map(resize));
}

export function offroadTire(scene: Scene, x: number, y: number, z: number): Mesh[] {
  const { box, round } = airframeDetails(scene);
  const tire = [round(0.539, 0.22, x, y, z, 'x')];
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8;
    // Avoid a tiny tilt from sin(pi) on the tread touching the ground.
    const radial = i === 8 ? new Quaternion(1, 0, 0, 0) : Quaternion.RotationAxis(Vector3.Right(), angle);
    for (const edge of sides) {
      const block = box(
        0.116,
        0.03125,
        0.065,
        x + edge * 0.055,
        y + 0.265625 * Math.cos(angle),
        z + 0.265625 * Math.sin(angle),
      );
      block.rotationQuaternion = radial.multiply(Quaternion.RotationAxis(Vector3.Up(), edge * 0.32));
      tire.push(block);
    }
  }
  return tire;
}
