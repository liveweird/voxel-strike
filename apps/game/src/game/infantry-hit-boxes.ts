import type { VehicleHitBoxes } from '@voxel-strike/contracts';
import type { ShoulderFiredSoldierVariant } from './models/shoulder-fired-soldier.js';
import { box } from './vehicle-hit-boxes.js';

// Neutral GLB coordinates measured from the ground between the boots.
// The torso is the aim point. Both hands and the tube turn with the soldier.
export function infantryHitBoxes(id: ShoulderFiredSoldierVariant, height: number): VehicleHitBoxes {
  const igla = id === 'igla';
  return {
    height,
    yaw: 0,
    pitch: 0,
    swivelYaw: 0,
    pivot: { x: 0, y: 0, z: 0 },
    boxes: [
      box([0, 0.665, 0.02], [0.18, 0.19, 0.145]),
      box([0, 0.43, 0.02], [0.225, 0.12, 0.13]),
      box([-0.15, 0.17, 0.05], [0.085, 0.17, 0.105]),
      box([0.165, 0.17, -0.005], [0.09, 0.17, 0.095]),
      box([0, 0.89, 0.018], [0.09, 0.07, 0.1]),
      box([0, 0.99, -0.005], [0.112, 0.07, 0.12]),
      // Shoulders, elbows and hands.
      box([0.19, 0.72, 0.01], [0.115, 0.16, 0.15]),
      box([-0.13, 0.71, 0.145], [0.085, 0.14, 0.15]),
      box([-0.01, 0.68, 0.29], [0.155, 0.115, 0.095]),
      box([0.205, 0.7, 0.16], [0.085, 0.13, 0.105]),
      box([0.14, 0.77, igla ? 0.35 : 0.32], [0.065, 0.06, 0.05]),
      // Tube, enlarged end, sights and grip.
      igla
        ? box([0.148, 0.902, 0.01], [0.052, 0.053, 0.46])
        : box([0.148, 0.902, 0.09], [0.053, 0.055, 0.335]),
      igla
        ? box([0.148, 0.902, 0.46], [0.065, 0.065, 0.055])
        : box([0.148, 0.902, -0.274], [0.077, 0.077, 0.055]),
      igla
        ? box([0.148, 0.97, 0.18], [0.035, 0.038, 0.052])
        : box([0.148, 0.97, 0.193], [0.027, 0.035, 0.145]),
      igla ? box([0.148, 0.79, 0.295], [0.04, 0.075, 0.14]) : box([0.148, 0.79, 0.23], [0.04, 0.075, 0.15]),
    ],
  };
}
