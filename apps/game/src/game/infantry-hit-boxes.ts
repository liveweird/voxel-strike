import type { VehicleHitBoxes } from '@voxel-strike/contracts';
import { MORTAR_LAYOUT } from './models/mortar-layout.js';
import type { ShoulderFiredSoldierVariant } from './models/shoulder-fired-soldier.js';
import { box } from './vehicle-hit-boxes.js';

// The sloping bipod legs narrow toward the tube. Split them into
// three height bands so a shot can pass through the opening below the joint.
function mortarSide(side: -1 | 1, bipodZ: number) {
  return [
    box([side * 0.32, 0.095, bipodZ], [0.105, 0.096, 0.03]),
    box([side * 0.2, 0.28, bipodZ], [0.11, 0.1, 0.03]),
    box([side * 0.08, 0.47, bipodZ], [0.105, 0.095, 0.03]),
    box([side * 0.48, 0.77, -0.19], [0.112, 0.112, 0.112]),
    box([side * 0.48, 0.46, -0.22], [0.165, 0.202, 0.142]),
    box([side * 0.39, 0.14, -0.22], [0.081, 0.13, 0.047]),
    box([side * 0.57, 0.14, -0.22], [0.081, 0.13, 0.047]),
  ] as const;
}

// Both placements share the same ground-relative GLB. Aim at the tube first.
export function mortarHitBoxes(height: number, profile: 'original' | 'aligned' = 'aligned'): VehicleHitBoxes {
  const { tube, bipod } = MORTAR_LAYOUT;
  // Rules 1.41 recorded the rearward tilt and the original support positions.
  const bipodZ = profile === 'original' ? 0.05 : bipod.z;
  const radius = tube.radius + 0.002;
  return {
    height,
    yaw: 0,
    pitch: 0,
    swivelYaw: 0,
    pivot: { x: 0, y: 0, z: 0 },
    boxes: [
      profile === 'original'
        ? box([0, 0.48, 0.22], [0.062, 0.478, 0.062], false, -0.5)
        : box([0, tube.y, tube.z], [radius, tube.length / 2 + 0.003, radius], false, tube.pitch),
      box([0, 0.04, 0.05], [0.292, 0.032, 0.278]),
      ...mortarSide(-1, bipodZ),
      ...mortarSide(1, bipodZ),
    ],
  };
}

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
