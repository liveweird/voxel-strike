import { type SortieCommand, type WorldVector3 } from '@voxel-strike/contracts';
import {
  EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
} from '@voxel-strike/generation';
import { isObjectiveAvailable } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot';
import { createSortieRuntimeFromDescriptor, restoreSortie, type SortieRuntime } from './sortie-replay';
import { latestSortieDescriptor } from './sortie-rules';

const OFFSET = 2.1;

function horizontalDistance(left: WorldVector3, right: WorldVector3): number {
  return Math.hypot(left.x - right.x, left.z - right.z);
}

function hoverToward(position: WorldVector3, target: WorldVector3) {
  const distance = horizontalDistance(position, target);
  const scale = Math.min(1, distance / 2);
  return distance > 0
    ? { x: ((target.x - position.x) / distance) * scale, z: ((target.z - position.z) / distance) * scale }
    : { x: 0, z: 0 };
}

interface PickupMeasurement {
  readonly type: 'rescue' | 'retrieve';
  readonly offsets: number[];
  readonly clearances: number[];
}

describe('wide pickup pads with ordinary off-center hover inputs', () => {
  it.each([
    [WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION, '1.20.0'],
    [EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION, '1.22.0'],
    [EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION, '1.23.0'],
    [EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION, '1.24.0'],
    [EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION, '1.25.0'],
  ] as const)(
    'rescues and retrieves from a 2.1-unit offset with generator %s',
    (generatorVersion, rulesVersion) => {
      const runtime = createSortieRuntimeFromDescriptor(
        latestSortieDescriptor(42, 'relaxed', generatorVersion),
      );
      expect(runtime.descriptor.rulesVersion).toBe(rulesVersion);
      const pickups = runtime.generated.mission.objectives.filter(
        (objective) => objective.type === 'rescue' || objective.type === 'retrieve',
      );
      expect(pickups).toHaveLength(2);
      for (const pickup of pickups) {
        const landmark = runtime.generated.landmarks.find(({ objectiveId }) => objectiveId === pickup.id);
        expect(landmark?.radius).toBe(9.25);
      }
      const measurements = new Map<string, PickupMeasurement>();
      let activePickup: (typeof pickups)[number] | undefined;
      const pilot: SortieRuntime = {
        descriptor: runtime.descriptor,
        generated: runtime.generated,
        terrain: runtime.terrain,
        get snapshot() {
          return runtime.snapshot;
        },
        get removedVoxels() {
          return runtime.removedVoxels;
        },
        getClearance: () => runtime.getClearance(),
        getAirfieldResponse: () => runtime.getAirfieldResponse(),
        getSave: (savedAt) => runtime.getSave(savedAt),
        step(command) {
          const snapshot = runtime.snapshot;
          const position = snapshot.combat.flight.position;
          if (!activePickup && command.input.flight.hover && command.input.flight.interact) {
            activePickup = pickups
              .filter(
                (pickup) =>
                  isObjectiveAvailable(pickup, snapshot.objectives) &&
                  snapshot.objectives.find(({ id }) => id === pickup.id)?.status !== 'complete' &&
                  horizontalDistance(position, pickup.pickupPosition) <= 15,
              )
              .sort(
                (left, right) =>
                  horizontalDistance(position, left.pickupPosition) -
                  horizontalDistance(position, right.pickupPosition),
              )[0];
            if (activePickup)
              measurements.set(activePickup.id, { type: activePickup.type, offsets: [], clearances: [] });
          }
          if (!activePickup) return runtime.step(command);
          const pickup = activePickup;
          const offset =
            pickup.type === 'rescue'
              ? { x: OFFSET, z: 0 }
              : { x: OFFSET / Math.SQRT2, z: OFFSET / Math.SQRT2 };
          const target = {
            ...pickup.pickupPosition,
            x: pickup.pickupPosition.x + offset.x,
            z: pickup.pickupPosition.z + offset.z,
          };
          const actualOffset = horizontalDistance(position, pickup.pickupPosition);
          const shouldInteract =
            horizontalDistance(position, target) < 0.3 && actualOffset >= 1.7 && actualOffset <= 2.5;
          const adjusted: SortieCommand = {
            ...command,
            input: {
              flight: {
                ...command.input.flight,
                move: hoverToward(position, target),
                hover: true,
                firePrimary: false,
                fireSecondary: false,
                interact: shouldInteract,
              },
              aimPoint: null,
            },
          };
          const before = snapshot.objectives.find(({ id }) => id === pickup.id)!;
          const frame = runtime.step(adjusted);
          const after = frame.snapshot.objectives.find(({ id }) => id === pickup.id)!;
          if (after.interactionTicks > before.interactionTicks || after.status === 'complete') {
            const measurement = measurements.get(pickup.id)!;
            measurement.offsets.push(
              horizontalDistance(frame.snapshot.combat.flight.position, pickup.pickupPosition),
            );
            measurement.clearances.push(runtime.getClearance());
          }
          if (after.status === 'complete') activePickup = undefined;
          return frame;
        },
      };
      const { metrics } = flyReferenceSortie(pilot);
      expect(runtime.snapshot.status, JSON.stringify(metrics)).toBe('succeeded');
      expect(measurements.size).toBe(2);
      for (const measurement of measurements.values()) {
        expect(measurement.offsets.length).toBeGreaterThan(0);
        expect(Math.min(...measurement.offsets)).toBeGreaterThanOrEqual(1.7);
        expect(Math.max(...measurement.offsets)).toBeLessThanOrEqual(2.5);
        expect(Math.max(...measurement.clearances)).toBeLessThanOrEqual(4.5);
      }
      const restored = restoreSortie(runtime.getSave('2026-12-22T00:00:00.000Z'));
      expect(restored.snapshot).toEqual(runtime.snapshot);
      expect(restored.removedVoxels).toBe(runtime.removedVoxels);
      expect(restored.generated.world.getStats()).toEqual(runtime.generated.world.getStats());
      expect(restored.getAirfieldResponse()).toEqual(runtime.getAirfieldResponse());
    },
    240_000,
  );
});
