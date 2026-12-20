import type { GroundEquipmentId } from '@voxel-strike/generation';

export interface EquipmentPresentation {
  readonly name: string;
  readonly projectileStyle: 'round' | 'missile';
}

/** Authored model IDs describe presentation only. Attack profiles live in simulation. */
export const GROUND_EQUIPMENT_PRESENTATION: Readonly<Record<GroundEquipmentId, EquipmentPresentation>> = {
  'uaz-469': { name: 'UAZ-469', projectileStyle: 'round' },
  'btr-80': { name: 'BTR-80', projectileStyle: 'round' },
  igla: { name: 'Igla infantry', projectileStyle: 'missile' },
  strela: { name: 'Strela infantry', projectileStyle: 'missile' },
  'bmp-2': { name: 'BMP-2', projectileStyle: 'round' },
  't-72': { name: 'T-72', projectileStyle: 'round' },
  't-80': { name: 'T-80', projectileStyle: 'round' },
  'zsu-23-4': { name: 'ZSU-23-4 Shilka', projectileStyle: 'round' },
  '2k22-tunguska-m': { name: 'Tunguska-M', projectileStyle: 'round' },
};
