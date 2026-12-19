import type { CombatConfig, MissionConfig } from '@voxel-strike/simulation';

import { legacySortieDescriptor, resolveSortieRules } from './sortie-rules.js';

const legacyRules = resolveSortieRules(legacySortieDescriptor(0));

/** Published v0.5 combat configuration retained for existing consumers and legacy replays. */
export const SORTIE_COMBAT_CONFIG: Readonly<CombatConfig> = legacyRules.combat;

/** Published v0.5 mission configuration, now explicit so simulation defaults cannot drift replays. */
export const SORTIE_MISSION_CONFIG: Readonly<MissionConfig> = legacyRules.mission;
