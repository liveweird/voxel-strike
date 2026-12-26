import type { SortieInput } from './types.generated.js';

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

  if (!flightEqual || left.deployCountermeasure !== right.deployCountermeasure) {
    return false;
  }

  if (left.aimPoint === null || right.aimPoint === null) {
    return left.aimPoint === right.aimPoint;
  }

  return (
    left.aimPoint.x === right.aimPoint.x &&
    left.aimPoint.y === right.aimPoint.y &&
    left.aimPoint.z === right.aimPoint.z
  );
}
