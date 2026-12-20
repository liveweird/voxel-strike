export interface InfrastructurePoint {
  readonly x: number;
  readonly z: number;
}

export interface ExpandedInfrastructureAnchors {
  readonly spawn?: InfrastructurePoint;
  readonly service?: InfrastructurePoint;
  readonly forwardSupply?: InfrastructurePoint;
  readonly wall?: InfrastructurePoint;
  readonly bunker?: InfrastructurePoint;
  readonly deepSupply?: InfrastructurePoint;
  readonly warehouse?: InfrastructurePoint;
  readonly objective?: InfrastructurePoint;
  readonly tower?: InfrastructurePoint;
  readonly extraction?: InfrastructurePoint;
  readonly patrolAccess?: InfrastructurePoint;
}

export function expandedRoadRoutes(
  anchors: ExpandedInfrastructureAnchors,
): readonly (readonly InfrastructurePoint[])[] {
  const warehouseApproach =
    anchors.warehouse && anchors.deepSupply
      ? cardinalApproach(anchors.warehouse, anchors.deepSupply, 20)
      : undefined;
  return [
    definedRoute(anchors.spawn, anchors.service, anchors.forwardSupply, anchors.wall, anchors.bunker),
    definedRoute(anchors.wall, anchors.deepSupply, warehouseApproach, anchors.warehouse),
    definedRoute(anchors.wall, anchors.objective, anchors.tower, anchors.extraction),
    definedRoute(anchors.tower, anchors.patrolAccess),
  ].filter((route) => route.length > 1);
}

export function expandedRoadSegments(
  anchors: ExpandedInfrastructureAnchors,
): readonly (readonly [InfrastructurePoint, InfrastructurePoint])[] {
  return expandedRoadRoutes(anchors).flatMap((route) =>
    route.slice(0, -1).map((start, index) => [start, route[index + 1]!] as const),
  );
}

function definedRoute(
  ...points: readonly (InfrastructurePoint | undefined)[]
): readonly InfrastructurePoint[] {
  return points.filter((point): point is InfrastructurePoint => point !== undefined);
}

function cardinalApproach(
  target: InfrastructurePoint,
  from: InfrastructurePoint,
  distance: number,
): InfrastructurePoint {
  const dx = from.x - target.x;
  const dz = from.z - target.z;
  return Math.abs(dx) >= Math.abs(dz)
    ? { x: target.x + Math.sign(dx || 1) * distance, z: target.z }
    : { x: target.x, z: target.z + Math.sign(dz || 1) * distance };
}
