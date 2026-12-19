import { DEFAULT_COMBAT_CONFIG, DEFAULT_FLIGHT_CONFIG, type CombatConfig } from '@voxel-strike/simulation';

export const SORTIE_COMBAT_CONFIG: Readonly<CombatConfig> = Object.freeze({
  ...DEFAULT_COMBAT_CONFIG,
  flight: Object.freeze({
    ...DEFAULT_FLIGHT_CONFIG,
    normalClearance: 9,
    hoverClearance: 3.25,
    footprintRadius: 3.75,
    boundaryMargin: 1,
  }),
});
