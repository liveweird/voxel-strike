import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import {
  CONTRACT_FORMAT_VERSION,
  assertContract,
  type SortieInput,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { generateSortie } from '@voxel-strike/generation';
import { findWeaponImpact, modelPointToWorld, weaponAimPoint } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';

import { enemyHelicopterVariant } from './enemy-aircraft.js';
import { applyModelHitVolumes } from './model-hit-volumes.js';
import { loadApacheAsset } from './models/apache-asset.js';
import { enemyMissileLaunchOffsets, enemyRocketLaunchOffsets } from './models/helicopter-launches.js';
import { glbBytes } from './sortie-model-test-helpers.js';
import { createSortieRuntimeFromDescriptor, restoreSortie, type SortieRuntime } from './sortie-replay.js';
import {
  COMPOUND_AIRCRAFT_HIT_SORTIE_RULES_VERSION,
  COMPOUND_GROUND_HIT_SORTIE_RULES_VERSION,
  COMPOUND_INFANTRY_HIT_SORTIE_RULES_VERSION,
  COMPOUND_MORTAR_HIT_SORTIE_RULES_VERSION,
  MODEL_HIT_SORTIE_RULES_VERSION,
  currentSortieDescriptor,
  resolveSortieRules,
} from './sortie-rules.js';

const SAVE_TIME = '2026-12-29T12:00:00Z';
const IDLE: SortieInput = {
  flight: {
    move: { x: 0, z: 0 },
    aim: { x: 0, z: 0 },
    hover: false,
    firePrimary: false,
    fireSecondary: false,
    interact: false,
  },
  aimPoint: null,
};

function step(runtime: SortieRuntime, input: SortieInput) {
  return runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.snapshot.combat.flight.playerId,
    input,
  });
}

function moveToward(runtime: SortieRuntime, position: WorldVector3) {
  const origin = runtime.snapshot.combat.flight.position;
  const dx = position.x - origin.x;
  const dz = position.z - origin.z;
  const scale = 1 / Math.max(1, Math.hypot(dx, dz));
  return { x: dx * scale, z: dz * scale };
}

function targeting(runtime: SortieRuntime) {
  const { combat } = runtime.snapshot;
  if (combat.formatVersion !== '3.0.0' || !combat.missileTargeting) {
    throw new Error('Expected the current missile rules.');
  }
  return combat.missileTargeting;
}

describe('seeded missile replays', () => {
  it('resumes at the opposite Apache pod and fires from the moving GLB while slewing the gun', async () => {
    const runtime = createSortieRuntimeFromDescriptor(currentSortieDescriptor(42, 'relaxed'));
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadApacheAsset(scene, await glbBytes('apache'));
      const model = asset.instantiate();
      const input = {
        ...IDLE,
        flight: {
          ...IDLE.flight,
          firePrimary: true,
          fireSecondary: true,
          move: { x: 0.4, z: 0.7 },
          aim: { x: 1, z: 0 },
        },
      };
      let restored: SortieRuntime | undefined;
      let rockets = 0;
      let cannon = 0;
      for (let tick = 0; tick < 120 && rockets < 3; tick++) {
        const frame = step(runtime, input);
        if (restored) expect(step(restored, input)).toEqual(frame);
        const { combat } = frame.snapshot;
        if (combat.formatVersion !== '3.0.0' || !combat.playerHitBoxes)
          throw new Error('Missing Apache pose');
        const { position } = combat.flight;
        const pose = combat.playerHitBoxes;
        model.root.position.set(position.x, position.y, position.z);
        model.root.rotation.y = pose.yaw;
        model.attitude.rotation.set(pose.pitch, 0, pose.bank!);
        model.turret.rotation.y = pose.swivelYaw;
        for (const event of frame.events) {
          if (event.type !== 'weapon-fired' || event.shooterId !== combat.flight.playerId) continue;
          const marker = event.weapon === 'cannon' ? model.cannonMuzzle : model.rocketLaunches[rockets++]!;
          marker.computeWorldMatrix(true);
          const point = marker.getAbsolutePosition();
          for (const axis of ['x', 'y', 'z'] as const) expect(event.origin[axis]).toBeCloseTo(point[axis], 4);
          if (event.weapon === 'cannon') cannon++;
          else
            expect(combat.projectiles.find((p) => p.id === event.projectileId)?.position).toEqual(
              event.origin,
            );
        }
        if (!restored && rockets === 1) restored = restoreSortie(runtime.getSave(SAVE_TIME));
      }
      expect(rockets).toBe(3);
      expect(cannon).toBeGreaterThan(1);
      model.dispose();
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it.each([
    { seed: 42, aircraft: 'Hind', radius: 2.43 },
    { seed: 43, aircraft: 'Havoc', radius: 2.42 },
    { seed: 44, aircraft: 'Ka-50', radius: 2.25 },
  ])('restores $aircraft hit detection under rules 1.36 and 1.35', ({ seed, radius }) => {
    const descriptor = { ...currentSortieDescriptor(seed), rulesVersion: '1.36.0' as const };
    const runtime = createSortieRuntimeFromDescriptor(descriptor);
    const previous = createSortieRuntimeFromDescriptor({ ...descriptor, rulesVersion: '1.35.0' });
    const aircraft = runtime.generated.combat.threats!.find((threat) => threat.aerial)!;
    expect(aircraft.radius).toBe(radius);
    expect(runtime.generated.landmarks.find(({ id }) => id === aircraft.id)?.radius).toBe(radius);
    expect(runtime.generated.combat.threats!.filter((threat) => !threat.aerial)).toEqual(
      previous.generated.combat.threats!.filter((threat) => !threat.aerial),
    );

    for (const sortie of [runtime, previous]) {
      step(sortie, IDLE);
      const restored = restoreSortie(sortie.getSave(SAVE_TIME));
      expect(restored.snapshot).toEqual(sortie.snapshot);
      const { threats } = restored.snapshot.combat;
      const target = threats.find(({ id }) => id === aircraft.id)!;
      const expected = sortie === runtime ? radius : 2.25;
      expect(target.radius).toBe(expected);
      const { x, y, z } = target.position;
      const trace = (height: number, offset: number) =>
        findWeaponImpact(
          restored.terrain,
          { x: x - 1, y: y + height, z: z - offset },
          { x: x + 1, y: y + height, z: z - offset },
          threats,
        );
      // Probe at the upper fin's radial distance, then just outside the deployed sphere.
      if (expected > 2.25) expect(trace(0.9, 2.23)).toMatchObject({ kind: 'threat', threatId: target.id });
      else expect(trace(0.9, 2.23)).toBeUndefined();
      expect(trace(0, expected + 0.001)).toBeUndefined();
    }
  });

  it('updates ground and Ka-50 weapon targets without moving units or changing earlier sorties', () => {
    const descriptor = {
      ...currentSortieDescriptor(44),
      rulesVersion: MODEL_HIT_SORTIE_RULES_VERSION,
    } as const;
    const current = createSortieRuntimeFromDescriptor(descriptor);
    const previous = createSortieRuntimeFromDescriptor({ ...descriptor, rulesVersion: '1.36.0' });
    const ground = current.generated.combat.threats!.filter((threat) => !threat.aerial);
    expect(ground.length).toBeGreaterThan(0);
    for (const { weaponHitRadius, ...definition } of ground) {
      expect(previous.generated.combat.threats).toContainEqual(definition);
      expect(weaponHitRadius).toBeGreaterThan(definition.radius);
      expect(current.generated.landmarks.find(({ id }) => id === definition.id)?.radius).toBe(
        weaponHitRadius,
      );
      expect(current.snapshot.combat.threats.find(({ id }) => id === definition.id)?.radius).toBe(
        weaponHitRadius,
      );
    }
    for (const sortie of [current, previous]) {
      step(sortie, IDLE);
      const restored = restoreSortie(sortie.getSave(SAVE_TIME));
      expect(restored.snapshot).toEqual(sortie.snapshot);
      const ka50 = restored.snapshot.combat.threats.find(({ id }) => id === 'helicopter-patrol')!;
      expect(ka50.radius).toBe(sortie === current ? 2.41 : 2.25);
      expect(step(restored, IDLE)).toEqual(step(sortie, IDLE));
    }
  });

  it('restores versioned hit geometry without changing ground placement or ammunition', () => {
    const descriptor = {
      ...currentSortieDescriptor(43),
      rulesVersion: COMPOUND_GROUND_HIT_SORTIE_RULES_VERSION,
    } as const;
    const compound = createSortieRuntimeFromDescriptor(descriptor);
    const sphere = createSortieRuntimeFromDescriptor({
      ...descriptor,
      rulesVersion: MODEL_HIT_SORTIE_RULES_VERSION,
    });
    const ground = compound.generated.combat.threats!.filter((threat) => !threat.aerial);
    expect(ground.some(({ weaponHitBoxes }) => weaponHitBoxes?.boxes.length)).toBe(true);
    for (const threat of ground) {
      expect(sphere.generated.combat.threats).toContainEqual({ ...threat, weaponHitBoxes: undefined });
    }
    for (const runtime of [compound, sphere]) {
      step(runtime, IDLE);
      const save = runtime.getSave(SAVE_TIME);
      assertContract('SortieSave', save);
      const restored = restoreSortie(save);
      expect(restored.descriptor).toEqual(runtime.descriptor);
      expect(restored.generated.combat.threats).toEqual(runtime.generated.combat.threats);
      expect(restored.snapshot).toEqual(runtime.snapshot);
      assertContract('SortieSnapshot', restored.snapshot);
      const tank = restored.snapshot.combat.threats.find(({ id }) => id === 'patrol-scout')!;
      expect(restored.generated.equipment?.[tank.id]).toBe('t-72');
      const { x, y, z } = tank.position;
      const aboveTurret = y + 0.82 * tank.radius;
      const impact = findWeaponImpact(
        { traceTerrain: () => undefined },
        { x: x - 0.1, y: aboveTurret, z },
        { x: x + 0.1, y: aboveTurret, z },
        [tank],
      );
      if (runtime === compound) expect(impact).toBeUndefined();
      else expect(impact).toMatchObject({ kind: 'threat', threatId: tank.id });
      expect(step(restored, IDLE)).toEqual(step(runtime, IDLE));
    }
    expect(compound.snapshot.combat.resources).toEqual(sphere.snapshot.combat.resources);
  });

  it.each([
    { seed: 42, aircraft: 'Hind', radius: 2.43 },
    { seed: 43, aircraft: 'Havoc', radius: 2.42 },
    { seed: 44, aircraft: 'Ka-50', radius: 2.41 },
  ])('restores the moving $aircraft under compound and historical rules', ({ seed, radius }) => {
    const descriptor = {
      ...currentSortieDescriptor(seed),
      rulesVersion: COMPOUND_AIRCRAFT_HIT_SORTIE_RULES_VERSION,
    } as const;
    const compound = createSortieRuntimeFromDescriptor(descriptor);
    const sphere = createSortieRuntimeFromDescriptor({
      ...descriptor,
      rulesVersion: COMPOUND_GROUND_HIT_SORTIE_RULES_VERSION,
    });
    const aircraftId = 'helicopter-patrol';
    const airframe = compound.generated.combat.threats!.find(({ id }) => id === aircraftId)!;
    expect(airframe.weaponHitBoxes?.boxes.length).toBeGreaterThan(1);
    expect(compound.generated.landmarks.find(({ id }) => id === aircraftId)?.radius).toBe(radius);
    expect(compound.generated.combat.threats!.filter(({ aerial }) => !aerial)).toEqual(
      sphere.generated.combat.threats!.filter(({ aerial }) => !aerial),
    );

    for (const runtime of [compound, sphere]) {
      for (let tick = 0; tick < 30; tick++) step(runtime, IDLE);
      const save = runtime.getSave(SAVE_TIME);
      assertContract('SortieSave', save);
      const restored = restoreSortie(save);
      expect(restored.descriptor).toEqual(runtime.descriptor);
      expect(restored.snapshot).toEqual(runtime.snapshot);
      assertContract('SortieSnapshot', restored.snapshot);
      const aircraft = restored.snapshot.combat.threats.find(({ id }) => id === aircraftId)!;
      expect(aircraft.radius).toBe(radius);
      expect(aircraft.position).not.toEqual(airframe.position);
      const enabled = runtime === compound;
      if (enabled) expect(aircraft.weaponHitBoxes?.boxes).toEqual(airframe.weaponHitBoxes?.boxes);
      else expect(aircraft.weaponHitBoxes).toBeUndefined();
      const trace = (point: WorldVector3) =>
        findWeaponImpact(
          { traceTerrain: () => undefined },
          { ...point, x: point.x - 0.1 },
          { ...point, x: point.x + 0.1 },
          [aircraft],
        );
      expect(trace(weaponAimPoint(aircraft))).toMatchObject({ kind: 'threat', threatId: aircraftId });
      const clearAir = trace({ ...aircraft.position, y: aircraft.position.y + radius * 0.9 });
      if (enabled) expect(clearAir).toBeUndefined();
      else expect(clearAir).toMatchObject({ kind: 'threat', threatId: aircraftId });
      expect(step(restored, IDLE)).toEqual(step(runtime, IDLE));
    }
  });

  it('attaches helicopter boxes when the generated radius needs no override', () => {
    const { descriptor, aircraftHitBoxes } = resolveSortieRules({
      ...currentSortieDescriptor(42),
      rulesVersion: COMPOUND_AIRCRAFT_HIT_SORTIE_RULES_VERSION,
    });
    const generated = generateSortie(descriptor.seed, descriptor.generatorVersion);
    const aircraft = generated.combat.threats!.find(({ aerial }) => aerial)!;
    const updated = applyModelHitVolumes(generated, aircraft.radius, undefined, false, aircraftHitBoxes);
    expect(aircraftHitBoxes).toBeDefined();
    expect(updated.combat.threats).toContainEqual({ ...aircraft, weaponHitBoxes: aircraftHitBoxes });
    expect(updated.landmarks).toEqual(generated.landmarks);
  });

  it.each([
    { seed: 0, equipment: 'igla', radius: 0.68 },
    { seed: 1, equipment: 'strela', radius: 0.61 },
  ])('restores versioned hit detection for $equipment', ({ seed, equipment, radius }) => {
    const descriptor = {
      ...currentSortieDescriptor(seed),
      rulesVersion: COMPOUND_INFANTRY_HIT_SORTIE_RULES_VERSION,
    } as const;
    const compound = createSortieRuntimeFromDescriptor(descriptor);
    const sphere = createSortieRuntimeFromDescriptor({
      ...descriptor,
      rulesVersion: COMPOUND_AIRCRAFT_HIT_SORTIE_RULES_VERSION,
    });
    const soldier = compound.generated.combat.threats!.find(
      ({ id }) => compound.generated.equipment?.[id] === equipment,
    )!;
    const { weaponHitBoxes, aimsAtRoot, ...placement } = soldier;
    expect(aimsAtRoot).toBe(true);
    expect(weaponHitBoxes?.height).toBe(placement.radius);
    expect(placement.weaponHitRadius).toBe(radius);
    expect(compound.generated.landmarks).toEqual(sphere.generated.landmarks);
    expect(compound.generated.combat.threats!.filter(({ id }) => id !== soldier.id)).toEqual(
      sphere.generated.combat.threats!.filter(({ id }) => id !== soldier.id),
    );
    expect(sphere.generated.combat.threats).toContainEqual(placement);

    for (const runtime of [compound, sphere]) {
      step(runtime, IDLE);
      const save = runtime.getSave(SAVE_TIME);
      assertContract('SortieSave', save);
      const restored = restoreSortie(save);
      expect(restored.descriptor).toEqual(runtime.descriptor);
      expect(restored.snapshot).toEqual(runtime.snapshot);
      assertContract('SortieSnapshot', restored.snapshot);
      const target = restored.snapshot.combat.threats.find(({ id }) => id === soldier.id)!;
      expect(target.radius).toBe(radius);
      expect(target.position).toEqual(placement.position);
      expect(target.weaponHitBoxes?.boxes).toEqual(runtime === compound ? weaponHitBoxes?.boxes : undefined);
      const trace = (point: WorldVector3) =>
        findWeaponImpact(
          { traceTerrain: () => undefined },
          { ...point, x: point.x - 0.03 },
          { ...point, x: point.x + 0.03 },
          [target],
        );
      expect(trace(weaponAimPoint(target))).toMatchObject({ kind: 'threat', threatId: target.id });
      const clearAir = trace({ ...target.position, x: target.position.x + 0.5 });
      if (runtime === compound) expect(clearAir).toBeUndefined();
      else expect(clearAir).toMatchObject({ kind: 'threat', threatId: target.id });
      expect(step(restored, IDLE)).toEqual(step(runtime, IDLE));
    }
    expect(compound.snapshot.combat.resources).toEqual(sphere.snapshot.combat.resources);
  });

  it.each([
    { seed: 42, generator: '1.20.0', id: 'turret-south', radius: 0.55 },
    { seed: 3, generator: '1.72.0', id: 'field-sector-defender-mortar', radius: 0.65 },
  ] as const)(
    'restores versioned hit detection for $id',
    ({ seed, generator, id, radius }) => {
      const descriptor = currentSortieDescriptor(seed, 'relaxed', generator);
      const aligned = createSortieRuntimeFromDescriptor(descriptor);
      const compound = createSortieRuntimeFromDescriptor({
        ...descriptor,
        rulesVersion: COMPOUND_MORTAR_HIT_SORTIE_RULES_VERSION,
      });
      const sphere = createSortieRuntimeFromDescriptor({
        ...descriptor,
        rulesVersion: COMPOUND_INFANTRY_HIT_SORTIE_RULES_VERSION,
      });
      const mortar = compound.generated.combat.threats!.find((threat) => threat.id === id)!;
      const { weaponHitBoxes, aimsAtRoot, ...placement } = mortar;
      expect(compound.generated.equipment?.[id]).toBe('mortar-team');
      expect(aimsAtRoot).toBe(true);
      expect(weaponHitBoxes?.height).toBe(radius);
      expect(weaponHitBoxes?.boxes).toHaveLength(16);
      expect(sphere.generated.combat.threats).toContainEqual(placement);
      expect(compound.generated.landmarks).toEqual(sphere.generated.landmarks);
      expect(aligned.generated.landmarks).toEqual(sphere.generated.landmarks);

      for (const runtime of [aligned, compound, sphere]) {
        step(runtime, IDLE);
        const save = runtime.getSave(SAVE_TIME);
        assertContract('SortieSave', save);
        const restored = restoreSortie(save);
        expect(restored.descriptor).toEqual(runtime.descriptor);
        expect(restored.snapshot).toEqual(runtime.snapshot);
        assertContract('SortieSnapshot', restored.snapshot);
        const target = restored.snapshot.combat.threats.find((threat) => threat.id === id)!;
        expect(target.radius).toBe(radius);
        expect(target.position).toEqual(placement.position);
        const trace = (point: WorldVector3) =>
          findWeaponImpact(
            { traceTerrain: () => undefined },
            { ...point, x: point.x - 0.02 },
            { ...point, x: point.x + 0.02 },
            [target],
          );
        expect(trace(weaponAimPoint(target))).toMatchObject({ kind: 'threat', threatId: id });
        const overhead = trace({ ...target.position, y: target.position.y + radius * 0.9 });
        if (runtime === sphere) {
          expect(target.weaponHitBoxes).toBeUndefined();
          expect(overhead).toMatchObject({ kind: 'threat', threatId: id });
        } else {
          expect(overhead).toBeUndefined();
          expect(target.weaponHitBoxes?.height).toBe(radius);
          expect(target.weaponHitBoxes?.boxes).toHaveLength(16);
          if (runtime === compound) expect(target.weaponHitBoxes?.boxes).toEqual(weaponHitBoxes?.boxes);
          const yaw = target.weaponHitBoxes!.yaw;
          const localPointOnCenterline = (height: number, forward: number): WorldVector3 => ({
            x: target.position.x + Math.sin(yaw) * forward,
            y: target.position.y - radius + height,
            z: target.position.z + Math.cos(yaw) * forward,
          });
          const originalTubeTop = trace(localPointOnCenterline(0.9, 0));
          const alignedTubeTop = trace(localPointOnCenterline(0.9, 0.445));
          if (runtime === aligned) {
            expect(originalTubeTop).toBeUndefined();
            expect(alignedTubeTop).toMatchObject({ kind: 'threat', threatId: id });
            const aimPoint = localPointOnCenterline(0.475, 0.25);
            expect(weaponAimPoint(target)).toEqual({
              x: expect.closeTo(aimPoint.x, 6),
              y: expect.closeTo(aimPoint.y, 6),
              z: expect.closeTo(aimPoint.z, 6),
            });
          } else {
            expect(originalTubeTop).toMatchObject({ kind: 'threat', threatId: id });
            expect(alignedTubeTop).toBeUndefined();
          }
        }
        expect(step(restored, IDLE)).toEqual(step(runtime, IDLE));
      }

      if (generator === '1.20.0') {
        let target = compound.snapshot.combat.threats.find((threat) => threat.id === id)!;
        while (
          !target.aimingAt &&
          compound.snapshot.status === 'active' &&
          compound.snapshot.combat.tick < 1_200
        ) {
          step(compound, {
            ...IDLE,
            flight: { ...IDLE.flight, move: moveToward(compound, target.position) },
          });
          target = compound.snapshot.combat.threats.find((threat) => threat.id === id)!;
        }
        expect(target.aimingAt).not.toBeNull();
        const aim = target.aimingAt!;
        const yaw = Math.atan2(aim.x - target.position.x, aim.z - target.position.z);
        expect(target.weaponHitBoxes?.yaw).toBeCloseTo(yaw);
        expect(weaponAimPoint(target)).toEqual({
          x: expect.closeTo(target.position.x + Math.sin(yaw) * 0.22, 6),
          y: expect.closeTo(target.position.y - radius + 0.48, 6),
          z: expect.closeTo(target.position.z + Math.cos(yaw) * 0.22, 6),
        });
        const restored = restoreSortie(compound.getSave(SAVE_TIME));
        expect(restored.snapshot).toEqual(compound.snapshot);
        expect(step(restored, IDLE)).toEqual(step(compound, IDLE));
      }
    },
    120_000,
  );

  it.each([
    ['1.34.0', 'rockets'],
    ['1.35.0', 'airToGroundMissiles'],
    ['1.36.0', 'airToGroundMissiles'],
    ['1.37.0', 'airToGroundMissiles'],
    ['1.38.0', 'airToGroundMissiles'],
    ['1.39.0', 'airToGroundMissiles'],
    ['1.40.0', 'airToGroundMissiles'],
    ['1.41.0', 'airToGroundMissiles'],
    ['1.42.0', 'airToGroundMissiles'],
    ['1.43.0', 'airToGroundMissiles'],
  ] as const)(
    'resumes a partial ground lock and spends %s ammunition from %s',
    (rulesVersion, ammunition) => {
      const runtime = createSortieRuntimeFromDescriptor({
        ...currentSortieDescriptor(42, 'relaxed'),
        rulesVersion,
      });
      const aerialIds = new Set(
        runtime.generated.combat.threats?.filter(({ aerial }) => aerial).map(({ id }) => id),
      );
      const nearestGroundThreat = [...runtime.snapshot.combat.threats]
        .filter(({ id, armor }) => armor > 0 && !aerialIds.has(id))
        .sort((left, right) => {
          const { position } = runtime.snapshot.combat.flight;
          const distance = (target: WorldVector3) => Math.hypot(target.x - position.x, target.z - position.z);
          return distance(left.position) - distance(right.position);
        })[0]!;
      let input: SortieInput = IDLE;
      while (targeting(runtime).acquiredTicks < 20 && runtime.snapshot.combat.tick < 600) {
        const target = runtime.snapshot.combat.threats.find(({ id }) => id === nearestGroundThreat.id)!;
        const acquired = targeting(runtime).acquiredTicks > 0;
        input = {
          ...IDLE,
          flight: {
            ...IDLE.flight,
            move: acquired ? IDLE.flight.move : moveToward(runtime, target.position),
          },
          missileMode: 'guided-a2g',
          missileAimPoint: target.position,
        };
        step(runtime, input);
      }
      expect(targeting(runtime)).toMatchObject({ targetId: nearestGroundThreat.id, acquiredTicks: 20 });
      const saved = runtime.getSave(SAVE_TIME);
      assertContract('SortieSave', saved);
      const restored = restoreSortie(saved);
      expect(restored.snapshot).toEqual(runtime.snapshot);
      const initialStocks = runtime.snapshot.combat.resources;
      let launched = false;
      const fire = { ...input, flight: { ...input.flight, fireSecondary: true } };
      for (let tick = 0; tick < targeting(runtime).requiredTicks && !launched; tick += 1) {
        const frame = step(runtime, fire);
        expect(step(restored, fire)).toEqual(frame);
        launched = frame.events.some(
          (event) => event.type === 'weapon-fired' && event.weapon === 'air-to-ground-missile',
        );
      }
      expect(launched).toBe(true);
      expect(runtime.snapshot.combat.resources).toMatchObject({
        [ammunition]: initialStocks[ammunition]! - 1,
        ...(ammunition === 'airToGroundMissiles'
          ? { rockets: initialStocks.rockets, airToAirMissiles: initialStocks.airToAirMissiles }
          : {}),
      });
      expect(runtime.snapshot.combat.projectiles).toContainEqual(
        expect.objectContaining({
          kind: 'air-to-ground-missile',
          ownerId: runtime.snapshot.combat.flight.playerId,
        }),
      );
      expect(restored.getSave(SAVE_TIME)).toEqual(runtime.getSave(SAVE_TIME));
      const inFlight = restoreSortie(runtime.getSave(SAVE_TIME));
      expect(inFlight.snapshot).toEqual(runtime.snapshot);
      expect(step(inFlight, IDLE)).toEqual(step(runtime, IDLE));
      expect(targeting(runtime).targetId).toBeNull();
    },
  );

  it('brings a hostile helicopter to the allied relay and resolves both attack types', () => {
    const runtime = createSortieRuntimeFromDescriptor(currentSortieDescriptor(41, 'relaxed', '1.72.0'));
    const relay = runtime.generated.combat.defense!;
    const raiders = new Set(relay.waves.flatMap(({ threatIds }) => threatIds));
    const launches = new Set<string>();
    const impacts = new Set<string>();
    while (runtime.snapshot.status === 'active' && runtime.snapshot.combat.tick < 2_500 && impacts.size < 2) {
      const { combat } = runtime.snapshot;
      const origin = combat.flight.position;
      const relayDistance = Math.hypot(origin.x - relay.position.x, origin.z - relay.position.z);
      const move = relayDistance > 4 ? moveToward(runtime, relay.position) : IDLE.flight.move;
      const raider = combat.threats.find(
        ({ id, armor, position }) =>
          raiders.has(id) &&
          armor > 0 &&
          Math.hypot(position.x - origin.x, position.y - origin.y, position.z - origin.z) < 30 &&
          !runtime.terrain.traceTerrain(origin, position),
      );
      const frame = step(runtime, {
        aimPoint: raider?.position ?? null,
        flight: { ...IDLE.flight, move, firePrimary: raider !== undefined },
      });
      for (const event of frame.events) {
        if (event.type !== 'weapon-fired' && event.type !== 'impact') continue;
        if (event.weapon !== 'air-to-ground-missile' && event.weapon !== 'air-to-ground-rocket') continue;
        if (event.type === 'weapon-fired') {
          launches.add(event.weapon);
          const { combat } = frame.snapshot;
          const shooter = combat.threats.find((t) => t.id === event.shooterId)!;
          const offsets =
            event.weapon === 'air-to-ground-rocket' ? enemyRocketLaunchOffsets : enemyMissileLaunchOffsets;
          expect(event.origin).toEqual(
            modelPointToWorld(
              shooter.position,
              shooter.weaponHitBoxes!,
              offsets[enemyHelicopterVariant(41)][0]!,
            ),
          );
          expect(combat.projectiles.find((p) => p.id === event.projectileId)?.position).toEqual(event.origin);
          expect(shooter.nextMuzzleIndex).toBe(1);
        } else if (event.targetId === relay.targetId) impacts.add(event.weapon);
      }
    }
    expect([...launches]).toEqual(['air-to-ground-missile', 'air-to-ground-rocket']);
    expect([...impacts]).toEqual([...launches]);
    assertContract('SortieSnapshot', runtime.snapshot);
    expect(restoreSortie(runtime.getSave(SAVE_TIME)).snapshot).toEqual(runtime.snapshot);
  });
});
