import type { SortieInput, WorldVector3 } from './types.generated.js';

/** Value equality used to construct and validate canonical run-length encoded replay input. */
export function areSortieInputsEqual(left: SortieInput, right: SortieInput): boolean {
  const flightEqual =
    left.flight.move.x === right.flight.move.x &&
    left.flight.move.z === right.flight.move.z &&
    left.flight.aim.x === right.flight.aim.x &&
    left.flight.aim.z === right.flight.aim.z &&
    left.flight.hover === right.flight.hover &&
    left.flight.firePrimary === right.flight.firePrimary &&
    left.flight.fireSecondary === right.flight.fireSecondary &&
    left.flight.interact === right.flight.interact;

  return (
    flightEqual &&
    left.deployCountermeasure === right.deployCountermeasure &&
    left.missileMode === right.missileMode &&
    samePoint(left.aimPoint, right.aimPoint) &&
    samePoint(left.missileAimPoint, right.missileAimPoint)
  );
}

function samePoint(left: WorldVector3 | null | undefined, right: WorldVector3 | null | undefined): boolean {
  if (!left || !right) return left === right;
  return left.x === right.x && left.y === right.y && left.z === right.z;
}
