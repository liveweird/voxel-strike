import type { FlightSnapshot, ThreatSnapshot, VehicleHitBoxes, WorldVector2 } from '@voxel-strike/contracts';
import type { CombatConfig, CombatEnvironment } from '@voxel-strike/simulation';
import { previewCannonAim } from './aim-feedback';

const MAX_ASSIST_DISTANCE = 36;
const MIN_ALIGNMENT = Math.cos(Math.PI / 10);

/**
 * The right stick gives a horizontal aim heading. Select a nearby, clear aerial
 * target inside a narrow cone so the player can also aim vertically. The caller
 * records the selected world point in its ordinary sortie-input command.
 */
export function selectAirAimTarget(
  environment: Pick<CombatEnvironment, 'surfaceHeight' | 'traceTerrain'>,
  flight: Pick<FlightSnapshot, 'position' | 'aimRadians'>,
  threats: readonly ThreatSnapshot[],
  aerialIds: ReadonlySet<string>,
  aim: Readonly<WorldVector2>,
  config: Readonly<CombatConfig>,
  playerHitBoxes?: VehicleHitBoxes,
): ThreatSnapshot | undefined {
  const aimLength = Math.hypot(aim.x, aim.z);
  if (!config.aerial || !Number.isFinite(aimLength) || aimLength === 0) return undefined;
  const candidates = [];
  for (const threat of threats) {
    if (threat.armor <= 0 || !aerialIds.has(threat.id)) continue;
    const dx = threat.position.x - flight.position.x;
    const dz = threat.position.z - flight.position.z;
    const horizontalDistance = Math.hypot(dx, dz);
    const distance = Math.hypot(horizontalDistance, threat.position.y - flight.position.y);
    if (horizontalDistance === 0 || distance > MAX_ASSIST_DISTANCE) continue;
    const alignment = (dx * aim.x + dz * aim.z) / (horizontalDistance * aimLength);
    if (alignment < MIN_ALIGNMENT) continue;
    candidates.push({ threat, alignment, distance });
  }
  candidates.sort(
    (a, b) => b.alignment - a.alignment || a.distance - b.distance || a.threat.id.localeCompare(b.threat.id),
  );
  return candidates.find(({ threat }) => {
    // Accepting the candidate also turns the chin gun toward its horizontal bearing.
    const heading = Math.atan2(threat.position.x - flight.position.x, threat.position.z - flight.position.z);
    const pose =
      playerHitBoxes && config.playerMuzzles
        ? { ...playerHitBoxes, swivelYaw: heading - playerHitBoxes.yaw }
        : playerHitBoxes;
    return (
      previewCannonAim(environment, { flight, threats, playerHitBoxes: pose }, threat.id, config) === 'clear'
    );
  })?.threat;
}
