import { describe, expect, it } from 'vitest';

import {
  AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION,
  CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  CARGO_DESERT_FINE_GENERATOR_VERSION,
  CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  CARGO_FOREST_FINE_GENERATOR_VERSION,
  LARGE_DESERT_FINE_GENERATOR_VERSION,
  addAirfieldResponse,
  generateSortie,
  isAirfieldResponseGenerator,
  isExpandedGenerator,
  isForestGenerator,
  type GeneratedSortie,
} from '../src/index.js';
import { isAirfieldPatrolRouteClear } from '../src/airfield-response.js';

const VERSION_PAIRS = [
  [AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION, CARGO_DESERT_FINE_GENERATOR_VERSION],
  [AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION, CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION],
  [AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION, CARGO_FOREST_FINE_GENERATOR_VERSION],
  [AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION, CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION],
] as const;

describe('airfield response generation', () => {
  it('registers four exact expanded identities without changing biome classification', () => {
    expect(VERSION_PAIRS.map(([version]) => version)).toEqual(['1.53.0', '1.54.0', '1.55.0', '1.56.0']);
    for (const [version] of VERSION_PAIRS) {
      expect(isAirfieldResponseGenerator(version)).toBe(true);
      expect(isExpandedGenerator(version)).toBe(true);
    }
    expect(isForestGenerator(AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
    expect(isForestGenerator(AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isAirfieldResponseGenerator(CARGO_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
    expect(isAirfieldResponseGenerator(LARGE_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
  });

  it.each(VERSION_PAIRS)(
    'stages the existing aircraft at its defended installation in %s',
    (version, cargoVersion) => {
      const base = generateSortie(42, cargoVersion);
      const sortie = generateSortie(42, version);
      const response = sortie.combat.airfieldResponse;
      expect(response).toBeDefined();
      if (!response) throw new Error('Expected generated airfield response.');
      const airfield = sortie.installations?.find(({ kind }) => kind === 'airfield');
      const aircraft = sortie.combat.threats?.find(({ id }) => id === response.aircraftId);
      const originalAircraft = base.combat.threats?.find(({ id }) => id === response.aircraftId);
      expect(response).toMatchObject({
        aircraftId: 'helicopter-patrol',
        installationId: airfield?.id,
        launchPad: { radius: 3 },
        launchDelayTicks: 360,
      });
      expect(response.triggerTargetIds).toHaveLength(3);
      expect(new Set(response.triggerTargetIds).size).toBe(3);
      const objective = sortie.mission.objectives.find(({ id }) => id === 'neutralize-airfield-defenses');
      expect(response.triggerTargetIds).toEqual(
        objective?.type === 'destroy' ? objective.targetIds : undefined,
      );
      expect(
        response.triggerTargetIds.every(
          (id) => !sortie.combat.threats?.find(({ id: actorId }) => actorId === id)?.aerial,
        ),
      ).toBe(true);
      expect(aircraft?.position).toEqual({
        ...response.launchPad.position,
        y: response.launchPad.position.y + 1.1,
      });
      expect(aircraft?.aerial?.waypoints[0]).toEqual({
        x: response.launchPad.position.x,
        z: response.launchPad.position.z,
      });
      expect(aircraft?.aerial?.waypoints).toHaveLength(4);
      for (const waypoint of aircraft?.aerial?.waypoints ?? []) {
        expect(waypoint.x - 2).toBeGreaterThanOrEqual(airfield?.bounds.minX ?? Number.POSITIVE_INFINITY);
        expect(waypoint.x + 2).toBeLessThanOrEqual(airfield?.bounds.maxX ?? Number.NEGATIVE_INFINITY);
        expect(waypoint.z - 2).toBeGreaterThanOrEqual(airfield?.bounds.minZ ?? Number.POSITIVE_INFINITY);
        expect(waypoint.z + 2).toBeLessThanOrEqual(airfield?.bounds.maxZ ?? Number.NEGATIVE_INFINITY);
      }
      expect(sortie.landmarks.find(({ id }) => id === aircraft?.id)?.position).toEqual(aircraft?.position);
      expect({ ...aircraft, position: originalAircraft?.position, aerial: originalAircraft?.aerial }).toEqual(
        originalAircraft,
      );
      assertDryFlatSupport(sortie, response.launchPad.position, response.launchPad.radius);
      assertReservedClearance(
        sortie,
        response.aircraftId,
        response.launchPad.position,
        response.launchPad.radius,
      );
      expectUnchangedAllocation(base, sortie);
    },
    180_000,
  );

  it('finds bounded safe airfield responses frequently across actual generated seeds', () => {
    let responses = 0;
    for (const seed of [0, 1, 2, 5, 8, 11, 42, 67]) {
      const sortie = generateSortie(seed, AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION);
      if (sortie.combat.airfieldResponse) responses += 1;
    }
    expect(responses).toBe(8);
  }, 300_000);

  it('rejects a diagonal voxel corner overlapped by the authoritative collision AABB', () => {
    const cargo = generateSortie(42, CARGO_DESERT_FINE_GENERATOR_VERSION);
    const staged = addAirfieldResponse(cargo);
    const response = staged.combat.airfieldResponse;
    const airfield = staged.installations?.find(({ kind }) => kind === 'airfield');
    const aircraft = staged.combat.threats?.find(({ id }) => id === response?.aircraftId);
    if (!response || !airfield || !aircraft?.aerial) throw new Error('Expected staged aircraft fixture.');
    const [origin, , corner] = aircraft.aerial.waypoints;
    if (!origin || !corner) throw new Error('Expected rectangular airfield patrol.');
    const voxelSize = staged.world.voxelSize;
    const offset = voxelSize === 0.5 ? 1.75 : 1.875;
    const center = {
      x: corner.x + Math.sign(corner.x - origin.x) * offset,
      z: corner.z + Math.sign(corner.z - origin.z) * offset,
    };
    expect(Math.hypot(center.x - corner.x, center.z - corner.z)).toBeGreaterThan(2);
    staged.world.applyEdits([
      {
        coordinate: {
          x: Math.floor(center.x / voxelSize),
          y: Math.round(response.launchPad.position.y / voxelSize),
          z: Math.floor(center.z / voxelSize),
        },
        materialId: 4,
      },
    ]);
    expect(isAirfieldPatrolRouteClear(staged, airfield, aircraft.aerial.waypoints)).toBe(false);
  }, 120_000);

  it('repeats response metadata, aircraft placement, route and all authoritative allocation', () => {
    const first = generateSortie(0xffff_ffff, AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION);
    const second = generateSortie(0xffff_ffff, AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION);
    expect(second.mission).toEqual(first.mission);
    expect(second.combat).toEqual(first.combat);
    expect(second.landmarks).toEqual(first.landmarks);
    expect(second.structures).toEqual(first.structures);
    expect(second.world.getStats()).toEqual(first.world.getStats());
  }, 180_000);

  it('preserves the complete ordinary aircraft behavior when no pad route fits', () => {
    const cargo = generateSortie(42, CARGO_DESERT_FINE_GENERATOR_VERSION);
    const constrained: GeneratedSortie = {
      ...cargo,
      installations: cargo.installations?.map((installation) =>
        installation.kind === 'airfield'
          ? {
              ...installation,
              bounds: {
                minX: installation.position.x - 2,
                maxX: installation.position.x + 2,
                minZ: installation.position.z - 2,
                maxZ: installation.position.z + 2,
              },
            }
          : installation,
      ),
    };
    expect(addAirfieldResponse(constrained)).toBe(constrained);
    expect(constrained.combat.airfieldResponse).toBeUndefined();
  }, 120_000);
});

function assertDryFlatSupport(
  sortie: GeneratedSortie,
  position: Readonly<{ x: number; y: number; z: number }>,
  radius: number,
): void {
  const scale = 1 / sortie.world.voxelSize;
  for (
    let z = Math.floor((position.z - radius) * scale);
    z < Math.ceil((position.z + radius) * scale);
    z += 1
  ) {
    for (
      let x = Math.floor((position.x - radius) * scale);
      x < Math.ceil((position.x + radius) * scale);
      x += 1
    ) {
      const sampleX = (x + 0.5) / scale;
      const sampleZ = (z + 0.5) / scale;
      if (Math.hypot(sampleX - position.x, sampleZ - position.z) > radius) continue;
      expect(sortie.world.getColumnSurfaceHeight(x, z)).toBe(position.y * scale);
      expect([20, 21, 24]).toContain(sortie.world.getVoxel(x, position.y * scale - 1, z));
      expect(
        sortie.waterBodies?.some((body) =>
          body.spans.some(
            (span) =>
              body.level > position.y &&
              sampleZ >= span.z &&
              sampleZ < span.z + 1 &&
              sampleX >= span.minX &&
              sampleX < span.maxX,
          ),
        ),
      ).not.toBe(true);
    }
  }
}

function expectUnchangedAllocation(base: GeneratedSortie, sortie: GeneratedSortie): void {
  expect(sortie.world.getStats()).toEqual(base.world.getStats());
  expect(sortie.structures).toEqual(base.structures);
  expect(sortie.combat.threats).toHaveLength(base.combat.threats?.length ?? 0);
  expect(sortie.combat.supplies).toEqual(base.combat.supplies);
  expect(sortie.combat.explosives).toEqual(base.combat.explosives);
  expect(sortie.combat.roadRoutes).toEqual(base.combat.roadRoutes);
  expect(sortie.combat.cargoDrops).toEqual(base.combat.cargoDrops);
  expect(sortie.equipment).toEqual(base.equipment);
  expect(sortie.waterBodies).toEqual(base.waterBodies);
  expect(sortie.installations).toEqual(base.installations);
}

function assertReservedClearance(
  sortie: GeneratedSortie,
  aircraftId: string,
  position: Readonly<{ x: number; z: number }>,
  radius: number,
): void {
  const circles = [
    ...sortie.landmarks
      .filter(({ kind }) => kind === 'objective')
      .map(({ position, radius }) => ({ position, radius })),
    ...(sortie.combat.threats ?? [])
      .filter(({ id }) => id !== aircraftId)
      .map(({ position, radius, groundFootprintRadius }) => ({
        position,
        radius: groundFootprintRadius ?? radius,
      })),
    ...(sortie.combat.supplies ?? []).map(({ position, radius }) => ({ position, radius })),
    ...(sortie.combat.explosives ?? []).map(({ position }) => ({ position, radius: 6.5 })),
  ];
  for (const reserved of circles) {
    expect(
      Math.hypot(position.x - reserved.position.x, position.z - reserved.position.z),
    ).toBeGreaterThanOrEqual(radius + reserved.radius + 1);
  }
  for (const route of sortie.combat.roadRoutes ?? []) {
    for (let index = 0; index < route.waypoints.length - 1; index += 1) {
      expect(
        distanceToSegment(position, route.waypoints[index]!, route.waypoints[index + 1]!),
      ).toBeGreaterThanOrEqual(radius + route.footprintRadius + 1);
    }
  }
}

function distanceToSegment(
  point: Readonly<{ x: number; z: number }>,
  start: Readonly<{ x: number; z: number }>,
  end: Readonly<{ x: number; z: number }>,
): number {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const squared = dx * dx + dz * dz;
  const ratio =
    squared === 0
      ? 0
      : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / squared));
  return Math.hypot(point.x - start.x - dx * ratio, point.z - start.z - dz * ratio);
}
