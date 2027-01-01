import type { WorldVector3 } from '@voxel-strike/contracts';
import type { GroundEquipmentId } from '@voxel-strike/generation';

interface GroundMuzzleLayout {
  readonly pivot: Readonly<WorldVector3>;
  readonly points: readonly Readonly<WorldVector3>[];
}

const rootPivot = { x: 0, y: 0, z: 0 };

/** Shipped GLB pivot and ordered muzzle markers in neutral, ground-relative world units. */
export const GROUND_MUZZLE_LAYOUTS: Readonly<Record<GroundEquipmentId, GroundMuzzleLayout>> = {
  'uaz-469': {
    pivot: { x: 0, y: 0.867, z: -0.289 },
    points: [{ x: 0, y: 1.1305, z: 0.527 }],
  },
  'btr-80': {
    pivot: { x: 0, y: 0.91, z: 0.04 },
    points: [{ x: 0, y: 1.13, z: 1.05 }],
  },
  igla: {
    pivot: rootPivot,
    points: [{ x: 0.1476, y: 0.902, z: 0.5084 }],
  },
  strela: {
    pivot: rootPivot,
    points: [{ x: 0.1476, y: 0.902, z: 0.4182 }],
  },
  'mortar-team': {
    pivot: rootPivot,
    points: [{ x: 0, y: 0.91, z: 0.45 }],
  },
  'bmp-2': {
    pivot: { x: 0, y: 0.82, z: -0.08 },
    points: [{ x: 0, y: 1.05, z: 1.25 }],
  },
  't-72': {
    pivot: { x: 0, y: 0.8, z: -0.08 },
    points: [{ x: 0, y: 0.96, z: 1.9165 }],
  },
  't-80': {
    pivot: { x: 0, y: 0.81, z: -0.1 },
    points: [{ x: 0, y: 0.98, z: 1.8715 }],
  },
  'zsu-23-4': {
    pivot: { x: 0, y: 0.8, z: -0.04 },
    points: [
      { x: -0.16, y: 1, z: 1.22 },
      { x: 0.16, y: 1, z: 1.22 },
      { x: -0.16, y: 1.14, z: 1.22 },
      { x: 0.16, y: 1.14, z: 1.22 },
    ],
  },
  '2k22-tunguska-m': {
    pivot: { x: 0, y: 0.82, z: -0.04 },
    points: [
      { x: -0.43, y: 0.95, z: 1.25 },
      { x: 0.43, y: 0.95, z: 1.25 },
      { x: -0.43, y: 1.09, z: 1.25 },
      { x: 0.43, y: 1.09, z: 1.25 },
    ],
  },
  '9k33-osa': {
    pivot: { x: 0, y: 1.12, z: -0.45 },
    points: [
      { x: -0.43, y: 1.43, z: 0.18 },
      { x: 0.43, y: 1.43, z: 0.18 },
      { x: -0.568, y: 1.43, z: 0.18 },
      { x: 0.568, y: 1.43, z: 0.18 },
      { x: -0.292, y: 1.43, z: 0.18 },
      { x: 0.292, y: 1.43, z: 0.18 },
    ],
  },
  '9k37-buk': {
    pivot: { x: 0, y: 0.82, z: -0.1 },
    points: [
      { x: -0.15, y: 2.149, z: 0.932073561267 },
      { x: 0.15, y: 2.149, z: 0.932073561267 },
      { x: -0.45, y: 2.149, z: 0.932073561267 },
      { x: 0.45, y: 2.149, z: 0.932073561267 },
    ],
  },
  's-300ps': {
    pivot: { x: 0, y: 0, z: -0.97075 },
    points: [
      { x: -0.2343, y: 2.8215, z: -1.20505 },
      { x: 0.2343, y: 2.8215, z: -1.20505 },
      { x: -0.2343, y: 2.8215, z: -0.73645 },
      { x: 0.2343, y: 2.8215, z: -0.73645 },
    ],
  },
  'scud-b': {
    pivot: { x: 0, y: 0.792, z: -0.528 },
    points: [{ x: 0, y: 2.983886441649, z: 1.723838356526 }],
  },
  'bm-21-grad': {
    pivot: { x: 0, y: 0.86, z: -0.48 },
    points: [{ x: -0.067, y: 1.740286559924, z: 0.163812506701 }],
  },
};
