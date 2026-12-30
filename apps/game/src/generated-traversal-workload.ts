import type { WorldVector3 } from '@voxel-strike/contracts';

export const GENERATED_TRAVERSAL_WORKLOAD = 'expanded-terrain-traversal-v1';
export const GENERATED_LARGE_TRAVERSAL_WORKLOAD = 'large-terrain-traversal-v1';
export const GENERATED_1024_TRAVERSAL_WORKLOAD = 'desert-scale-1024-terrain-traversal-v1';

export function traversalWorkloadId(physicalSize: number): string {
  if (physicalSize === 256) return GENERATED_TRAVERSAL_WORKLOAD;
  if (physicalSize === 512) return GENERATED_LARGE_TRAVERSAL_WORKLOAD;
  if (physicalSize === 1024) return GENERATED_1024_TRAVERSAL_WORKLOAD;
  throw new RangeError(`Unsupported generated traversal extent ${physicalSize}.`);
}
export const GENERATED_TRAVERSAL_SEED = 8;
export const GENERATED_TRAVERSAL_STEP = 0.4;
/** Limits the camera sample count in the stress runs. */
export const GENERATED_TRAVERSAL_MINIMUM_STEP = 0.05;
export const GENERATED_TRAVERSAL_VIEW_HEIGHT = 44;
export const GENERATED_TRAVERSAL_BLAST_RADIUS = 5.5;
export const GENERATED_TRAVERSAL_BLAST_STRENGTH = 1;

export interface TraversalPhase {
  readonly id: string;
  readonly positions: readonly Readonly<WorldVector3>[];
  readonly blast?: Readonly<WorldVector3>;
}

/** Includes movement from the preceding phase's endpoint to the first recorded sample. */
export function summarizeGeneratedTraversalPath(phases: readonly TraversalPhase[]) {
  let previous: Readonly<WorldVector3> | undefined;
  return phases.map(({ id, positions, blast }) => {
    let distance = 0;
    for (const position of positions) {
      if (previous)
        distance += Math.hypot(position.x - previous.x, position.y - previous.y, position.z - previous.z);
      previous = position;
    }
    return { id, frameCount: positions.length, from: positions[0], to: positions.at(-1), blast, distance };
  });
}

/** Fixed camera samples isolate construction cost from display refresh rate. */
export function createGeneratedTraversalPhases(
  airfield: Readonly<WorldVector3>,
  base: Readonly<WorldVector3>,
  physicalSize = 256,
  step = GENERATED_TRAVERSAL_STEP,
): readonly TraversalPhase[] {
  traversalWorkloadId(physicalSize);
  if (!Number.isFinite(step) || step < GENERATED_TRAVERSAL_MINIMUM_STEP) {
    throw new RangeError(`Generated traversal step must be at least ${GENERATED_TRAVERSAL_MINIMUM_STEP}.`);
  }
  const start = { x: 24, y: 17, z: 24 };
  const end = { x: physicalSize - 24, y: 17, z: physicalSize - 24 };
  const hold = (position: Readonly<WorldVector3>, frames: number) =>
    Array.from({ length: frames }, () => position);
  const center = (position: Readonly<WorldVector3>) => ({ ...position, y: position.y + 9 });
  return [
    { id: 'warmup', positions: hold(start, 60) },
    { id: 'diagonal', positions: travel(start, end, step) },
    { id: 'airfield-approach', positions: travel(end, center(airfield), step) },
    { id: 'cold-first-blast', positions: hold(center(airfield), 90), blast: airfield },
    { id: 'travel-with-debris', positions: travel(center(airfield), center(base), step) },
    { id: 'second-blast', positions: hold(center(base), 90), blast: base },
    { id: 'return-with-remote-debris', positions: travel(center(base), center(airfield), step) },
    { id: 'settling', positions: hold(center(airfield), 90) },
  ];
}

function travel(
  from: Readonly<WorldVector3>,
  to: Readonly<WorldVector3>,
  step: number,
): readonly Readonly<WorldVector3>[] {
  const count = Math.max(1, Math.ceil(Math.max(Math.abs(to.x - from.x), Math.abs(to.z - from.z)) / step));
  return Array.from({ length: count }, (_, index) => {
    const t = (index + 1) / count;
    return {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
      z: from.z + (to.z - from.z) * t,
    };
  });
}
