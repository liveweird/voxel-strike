import type { FlightSnapshot, ThreatSnapshot, VehicleHitBoxes, WorldVector3 } from '@voxel-strike/contracts';
import {
  addScaled,
  findWeaponImpact,
  resolveAimDirection,
  weaponAimPoint,
  cannonOrigin,
  type CombatConfig,
  type CombatEnvironment,
} from '@voxel-strike/simulation';

export type CannonAimFeedback = 'clear' | 'cover' | 'out-of-range';

type CannonPreviewSnapshot = Readonly<{
  flight: Pick<FlightSnapshot, 'position' | 'aimRadians'>;
  playerHitBoxes?: VehicleHitBoxes;
  threats: readonly Pick<ThreatSnapshot, 'id' | 'position' | 'radius' | 'armor' | 'weaponHitBoxes'>[];
}>;

type CannonPreviewConfig = Readonly<{
  cannon: Pick<CombatConfig['cannon'], 'range'>;
  defaultAimDistance: CombatConfig['defaultAimDistance'];
  muzzleOffsetY: CombatConfig['muzzleOffsetY'];
  playerMuzzles?: CombatConfig['playerMuzzles'];
}>;

/** Current cannon line geometry. Movement and later terrain edits can change the next shot. */
export function previewCannonAim(
  environment: Pick<CombatEnvironment, 'surfaceHeight' | 'traceTerrain'>,
  snapshot: CannonPreviewSnapshot,
  selectedThreatId: string,
  config: CannonPreviewConfig,
  pointerContact?: Readonly<WorldVector3> | null,
): CannonAimFeedback | undefined {
  const selected = snapshot.threats.find(({ id, armor }) => id === selectedThreatId && armor > 0);
  if (!selected) return undefined;

  const origin = cannonOrigin(snapshot.flight.position, snapshot.playerHitBoxes, config);
  const direction = resolveAimDirection(
    environment,
    origin,
    selected.weaponHitBoxes && pointerContact ? pointerContact : weaponAimPoint(selected),
    snapshot.flight.aimRadians,
    config.defaultAimDistance,
  );
  const end = addScaled(origin, direction, config.cannon.range);
  const impact = findWeaponImpact(environment, origin, end, snapshot.threats);
  if (!impact) return 'out-of-range';
  return impact.kind === 'threat' && impact.threatId === selectedThreatId ? 'clear' : 'cover';
}
