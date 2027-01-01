import type { VehicleHitBoxes } from '@voxel-strike/contracts';
import type { GeneratedSortie, GroundEquipmentId } from '@voxel-strike/generation';
import { infantryHitBoxes, mortarHitBoxes } from './infantry-hit-boxes.js';
import { vehicleHitBoxes } from './vehicle-hit-boxes.js';

// Rules 1.37. The sphere stays at the authored aim point. Convoys also pitch on slopes.
export interface GroundHitVolume {
  readonly radius: number;
  readonly convoyRadius?: number;
}

export type GroundHitVolumes = Readonly<Record<Exclude<GroundEquipmentId, 'mortar-team'>, GroundHitVolume>>;

export const GROUND_HIT_VOLUMES: GroundHitVolumes = {
  'uaz-469': { radius: 1.25, convoyRadius: 1.47 },
  'btr-80': { radius: 1.6, convoyRadius: 1.84 },
  'bmp-2': { radius: 1.82, convoyRadius: 2.13 },
  't-72': { radius: 2.19 },
  't-80': { radius: 2.18 },
  igla: { radius: 0.68 },
  strela: { radius: 0.61 },
  'zsu-23-4': { radius: 1.99 },
  '2k22-tunguska-m': { radius: 1.99 },
  '9k33-osa': { radius: 1.93 },
  '9k37-buk': { radius: 2.05 },
  's-300ps': { radius: 2.24 },
  'scud-b': { radius: 2.24 },
  'bm-21-grad': { radius: 2.02 },
};

/** Apply weapon geometry after generation without moving actors or resizing their support footprints. */
export function applyModelHitVolumes(
  generated: GeneratedSortie,
  aircraftRadius: number | undefined,
  ground: GroundHitVolumes | undefined,
  compoundGroundHits = false,
  aircraftHitBoxes?: Readonly<VehicleHitBoxes>,
  compoundInfantryHits = false,
  mortarHitProfile?: 'original' | 'aligned',
): GeneratedSortie {
  const originalThreats = generated.combat.threats;
  if (!originalThreats || (aircraftRadius === undefined && !aircraftHitBoxes && !ground)) return generated;
  const radii = new Map<string, number>();
  const threats = originalThreats.map((threat) => {
    if (threat.aerial) {
      const radius = aircraftRadius ?? threat.radius;
      if (radius !== threat.radius) radii.set(threat.id, radius);
      if (aircraftHitBoxes) return { ...threat, radius, weaponHitBoxes: aircraftHitBoxes };
      return radius === threat.radius ? threat : { ...threat, radius };
    }
    const equipment = generated.equipment?.[threat.id];
    if (!ground || !equipment) return threat;
    if (equipment === 'mortar-team') {
      return mortarHitProfile
        ? { ...threat, weaponHitBoxes: mortarHitBoxes(threat.radius, mortarHitProfile), aimsAtRoot: true }
        : threat;
    }
    const volume = ground[equipment];
    const weaponHitRadius = threat.roadTravel ? (volume.convoyRadius ?? volume.radius) : volume.radius;
    radii.set(threat.id, weaponHitRadius);
    if (equipment === 'igla' || equipment === 'strela') {
      if (compoundInfantryHits) {
        return {
          ...threat,
          weaponHitRadius,
          weaponHitBoxes: infantryHitBoxes(equipment, threat.radius),
          aimsAtRoot: true,
        };
      }
    } else if (compoundGroundHits) {
      return { ...threat, weaponHitRadius, weaponHitBoxes: vehicleHitBoxes(equipment, threat.radius) };
    }
    return { ...threat, weaponHitRadius };
  });
  if (!radii.size && threats.every((threat, index) => threat === originalThreats[index])) return generated;
  return {
    ...generated,
    combat: { ...generated.combat, threats },
    landmarks: generated.landmarks.map((landmark) => {
      const radius = landmark.kind === 'threat' ? radii.get(landmark.id) : undefined;
      return radius === undefined ? landmark : { ...landmark, radius };
    }),
  };
}
