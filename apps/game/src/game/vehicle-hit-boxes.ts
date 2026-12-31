import type { VehicleHitBox, VehicleHitBoxes } from '@voxel-strike/contracts';
import type { GroundEquipmentId } from '@voxel-strike/generation';

type Vehicle = Exclude<GroundEquipmentId, 'igla' | 'strela' | 'mortar-team'>;
type Point = [number, number, number];

// Coordinates in the deployed GLB's neutral pose. Extents are half sizes along X, Y, Z.
export function box([x, y, z]: Point, [dx, dy, dz]: Point, swivel = false, pitch = 0): VehicleHitBox {
  return {
    center: { x, y, z },
    halfExtents: { x: dx, y: dy, z: dz },
    ...(swivel ? { swivel } : {}),
    ...(pitch ? { pitch } : {}),
  };
}

function turret(center: Point, halfExtents: Point, pitch = 0): VehicleHitBox {
  return box(center, halfExtents, true, pitch);
}

// The first box is always the hull. Swivel parts rotate together around the actual asset pivot.
const shapes: Record<Vehicle, { pivot: Point; boxes: VehicleHitBoxes['boxes'] }> = {
  'uaz-469': {
    pivot: [0, 0.867, -0.289],
    boxes: [
      box([0, 0.39, -0.04], [0.49, 0.4, 0.93]),
      box([0, 0.875, 0.085], [0.38, 0.165, 0.22]),
      box([0, 0.63, -0.84], [0.23, 0.23, 0.11]),
      turret([0, 0.924, -0.39], [0.18, 0.45, 0.19]),
      turret([0, 1.14, 0.095], [0.09, 0.09, 0.45]),
      turret([0.11, 1.12, -0.22], [0.07, 0.07, 0.095]),
    ],
  },
  'btr-80': {
    pivot: [0, 0.91, 0.04],
    boxes: [
      box([0, 0.48, -0.01], [0.61, 0.49, 1.18]),
      turret([0, 1.055, 0.04], [0.315, 0.19, 0.32]),
      turret([0, 1.13, 0.675], [0.09, 0.085, 0.39]),
    ],
  },
  'bmp-2': {
    pivot: [0, 0.82, -0.08],
    boxes: [
      box([0, 0.45, 0.02], [0.67, 0.46, 1.36]),
      turret([0, 1.02, -0.06], [0.49, 0.21, 0.485]),
      turret([-0.12, 1.2, 0.04], [0.09, 0.115, 0.2]),
      turret([0, 1.05, 0.805], [0.065, 0.07, 0.46]),
    ],
  },
  't-72': {
    pivot: [0, 0.8, -0.08],
    boxes: [
      box([0, 0.43, 0.015], [0.86, 0.44, 1.4]),
      turret([0, 1, -0.07], [0.66, 0.23, 0.68]),
      turret([0, 1.32, 0.02], [0.38, 0.15, 0.32]),
      turret([0, 0.96, 1.23], [0.095, 0.095, 0.7]),
    ],
  },
  't-80': {
    pivot: [0, 0.81, -0.1],
    boxes: [
      box([0, 0.43, 0.025], [0.89, 0.44, 1.435]),
      turret([0, 1.01, -0.09], [0.705, 0.245, 0.705]),
      turret([0, 1.345, 0.02], [0.37, 0.155, 0.32]),
      turret([0, 0.98, 1.21], [0.095, 0.1, 0.68]),
    ],
  },
  'zsu-23-4': {
    pivot: [0, 0.8, -0.04],
    boxes: [
      box([0, 0.43, 0], [0.89, 0.44, 1.42]),
      turret([0, 1.105, -0.14], [0.655, 0.35, 0.72]),
      turret([0, 1.07, 0.84], [0.23, 0.14, 0.395]),
      turret([0.18, 1.72, -0.34], [0.33, 0.365, 0.21]),
    ],
  },
  '2k22-tunguska-m': {
    pivot: [0, 0.82, -0.04],
    boxes: [
      box([0, 0.425, 0.01], [0.88, 0.435, 1.425]),
      turret([0, 1.09, -0.12], [0.59, 0.335, 0.805]),
      turret([-0.76, 1.09, -0.05], [0.25, 0.22, 0.585]),
      turret([0.76, 1.09, -0.05], [0.25, 0.22, 0.585]),
      turret([-0.43, 1.02, 0.86], [0.055, 0.125, 0.405]),
      turret([0.43, 1.02, 0.86], [0.055, 0.125, 0.405]),
      turret([0, 1.65, -0.55], [0.52, 0.305, 0.18]),
    ],
  },
  '9k33-osa': {
    pivot: [0, 1.12, -0.45],
    boxes: [
      box([0, 0.54, 0.015], [0.715, 0.55, 1.565]),
      turret([0, 1.295, -0.365], [0.655, 0.24, 0.57]),
      turret([0, 1.62, -0.435], [0.535, 0.18, 0.5]),
      turret([0, 1.96, -0.48], [0.555, 0.24, 0.14]),
    ],
  },
  '9k37-buk': {
    pivot: [0, 0.82, -0.1],
    boxes: [
      box([0, 0.38, 0], [0.92, 0.39, 1.43]),
      turret([0, 1.04, -0.025], [0.56, 0.3, 0.75]),
      turret([0, 1.68, 0.125], [0.62, 0.27, 0.94], -0.405),
      turret([0, 1.16, -0.35], [0.62, 0.21, 0.115]),
    ],
  },
  's-300ps': {
    pivot: [0, 0, -0.9707],
    boxes: [
      box([0, 0.355, 0.035], [0.69, 0.365, 1.7]),
      box([0, 0.9, 0.305], [0.59, 0.29, 0.45]),
      box([0.095, 0.71, 1.165], [0.69, 0.405, 0.45]),
      turret([0, 0.88, -0.97], [0.59, 0.19, 0.53]),
      turret([0, 1.87, -0.97], [0.47, 0.97, 0.47]),
    ],
  },
  'scud-b': {
    pivot: [0, 0.792, -0.528],
    boxes: [
      box([0, 0.46, 0.035], [0.69, 0.48, 1.7]),
      box([0, 0.8, 1.2], [0.8, 0.41, 0.445]),
      turret([0, 1.16, -0.68], [0.25, 0.48, 0.55]),
      turret([0, 2.067, 0.095], [0.285, 0.295, 1.88], -0.516),
      turret([0, 1.67, -0.09], [0.25, 0.16, 1.28], -0.516),
    ],
  },
  'bm-21-grad': {
    pivot: [0, 0.86, -0.48],
    boxes: [
      box([0, 0.455, 0.025], [0.715, 0.465, 1.535]),
      box([0, 0.945, 0.835], [0.705, 0.26, 0.645]),
      box([0.23, 0.84, 0.05], [0.295, 0.29, 0.135]),
      turret([0, 1, -0.775], [0.42, 0.235, 0.425]),
      turret([0, 1.425, -0.615], [0.645, 0.295, 0.835], -0.15),
    ],
  },
};

export function vehicleHitBoxes(id: Vehicle, height: number): VehicleHitBoxes {
  const {
    pivot: [x, y, z],
    boxes,
  } = shapes[id];
  return { height, pivot: { x, y, z }, boxes: structuredClone(boxes), yaw: 0, pitch: 0, swivelYaw: 0 };
}
