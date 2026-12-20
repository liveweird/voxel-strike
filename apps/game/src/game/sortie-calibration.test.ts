import {
  CONTRACT_FORMAT_VERSION,
  type Difficulty,
  type FlightInput,
  type HostileWeaponKind,
  type WorldVector3,
} from '@voxel-strike/contracts';
import {
  DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  type SortieGeneratorVersion,
} from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { createSortieRuntimeFromDescriptor, type SortieRuntime } from './sortie-replay.js';
import {
  CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION,
  DIFFICULTIES,
  STABILIZED_COLLISION_SORTIE_RULES_VERSION,
  latestSortieDescriptor,
  resolveSortieRules,
  type SortieRulesVersion,
} from './sortie-rules.js';

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

interface ExposureResult {
  readonly difficulty: Difficulty;
  readonly firstLaunchDelay: number;
  readonly firstHitDamage: number;
  readonly launches: number;
  readonly armorLost: number;
  readonly finalTick: number;
}

const SCENARIOS = [
  [DESERT_DETAIL_FINE_GENERATOR_VERSION, 67, 'sam'],
  [DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION, 67, 'machine-gun'],
] as const satisfies readonly (readonly [SortieGeneratorVersion, number, HostileWeaponKind])[];

describe('v0.30 scripted human-calibration baseline', () => {
  it.each(SCENARIOS)(
    'orders nonfiring pressure for generator %s seed %i %s',
    (generatorVersion, seed, weapon) => {
      const results = DIFFICULTIES.map((difficulty) =>
        measureExposure(generatorVersion, seed, difficulty, weapon),
      );

      expect(results.map(({ difficulty }) => difficulty)).toEqual(DIFFICULTIES);
      expect(results.map(({ finalTick }) => finalTick)).toEqual([720, 720, 720]);
      expect(results[2]!.firstLaunchDelay).toBeLessThan(results[1]!.firstLaunchDelay);
      expect(results[1]!.firstLaunchDelay).toBeLessThan(results[0]!.firstLaunchDelay);
      expect(results[2]!.firstHitDamage).toBeGreaterThan(results[1]!.firstHitDamage);
      expect(results[1]!.firstHitDamage).toBeGreaterThan(results[0]!.firstHitDamage);
      expect(results[2]!.launches).toBeGreaterThanOrEqual(results[1]!.launches);
      expect(results[1]!.launches).toBeGreaterThanOrEqual(results[0]!.launches);
      expect(results[2]!.armorLost).toBeGreaterThan(results[1]!.armorLost);
      expect(results[1]!.armorLost).toBeGreaterThan(results[0]!.armorLost);
    },
    120_000,
  );
});

describe('v0.33 hostile pressure calibration', () => {
  it.each(SCENARIOS)(
    'shortens the first %s launch delay without changing the historical baseline',
    (generatorVersion, seed, weapon) => {
      for (const difficulty of ['standard', 'veteran'] as const) {
        const historical = measureFirstLaunchDelay(
          generatorVersion,
          seed,
          difficulty,
          weapon,
          STABILIZED_COLLISION_SORTIE_RULES_VERSION,
        );
        const calibrated = measureFirstLaunchDelay(
          generatorVersion,
          seed,
          difficulty,
          weapon,
          CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION,
        );
        expect(calibrated).toBeLessThan(historical);
      }
    },
    120_000,
  );
});

function measureExposure(
  generatorVersion: SortieGeneratorVersion,
  seed: number,
  difficulty: Difficulty,
  weapon: HostileWeaponKind,
): ExposureResult {
  const runtime = createSortieRuntimeFromDescriptor({
    ...latestSortieDescriptor(seed, difficulty, generatorVersion),
    rulesVersion: STABILIZED_COLLISION_SORTIE_RULES_VERSION,
  });
  const rules = resolveSortieRules(runtime.descriptor);
  const profile = rules.combat.hostileWeapons?.[weapon];
  const target = runtime.generated.combat.threats?.find((threat) => threat.hostileWeapon === weapon);
  if (!profile || !target) throw new Error(`Missing ${weapon} calibration target for seed ${seed}.`);

  const startingArmor = runtime.snapshot.combat.resources.armor;
  let firstInRangeTick: number | undefined;
  let firstLaunchTick: number | undefined;
  let firstHitDamage: number | undefined;
  let launches = 0;

  for (let elapsed = 0; elapsed < 720 && runtime.snapshot.status === 'active'; elapsed += 1) {
    const liveTarget = runtime.snapshot.combat.threats.find(({ id }) => id === target.id);
    if (!liveTarget) throw new Error(`Missing live ${weapon} calibration target ${target.id}.`);
    const distance = distanceBetween(runtime.snapshot.combat.flight.position, liveTarget.position);
    if (firstInRangeTick === undefined && distance <= profile.detectionRange) {
      firstInRangeTick = runtime.snapshot.combat.tick;
    }
    const frame = step(runtime, approach(runtime, target.position));
    const targetLaunches = frame.events.filter(
      (event) =>
        event.type === 'weapon-fired' &&
        event.formatVersion === '2.0.0' &&
        event.shooterId === target.id &&
        event.weapon === weapon,
    );
    launches += targetLaunches.length;
    if (firstLaunchTick === undefined && targetLaunches.length > 0)
      firstLaunchTick = frame.snapshot.combat.tick;

    const targetHit = frame.events.some(
      (event) =>
        event.type === 'impact' &&
        event.formatVersion === '2.0.0' &&
        event.shooterId === target.id &&
        event.weapon === weapon &&
        event.targetId === frame.snapshot.combat.flight.playerId,
    );
    if (targetHit && firstHitDamage === undefined) {
      const playerDamage = frame.events.reduce(
        (sum, event) =>
          event.type === 'damage-applied' && event.targetId === frame.snapshot.combat.flight.playerId
            ? sum + event.amount
            : sum,
        0,
      );
      firstHitDamage = playerDamage;
    }
  }

  expect(runtime.descriptor.rulesVersion).toBe('1.10.0');
  expect(firstInRangeTick, `${weapon} never entered range on the scripted approach`).toBeDefined();
  expect(firstLaunchTick, `${weapon} never launched`).toBeDefined();
  expect(firstHitDamage, `${weapon} never hit`).toBe(profile.projectileDamage);
  expect(runtime.snapshot.combat.tick).toBe(720);

  return {
    difficulty,
    firstLaunchDelay: firstLaunchTick! - firstInRangeTick!,
    firstHitDamage: firstHitDamage!,
    launches,
    armorLost: startingArmor - runtime.snapshot.combat.resources.armor,
    finalTick: runtime.snapshot.combat.tick,
  };
}

function measureFirstLaunchDelay(
  generatorVersion: SortieGeneratorVersion,
  seed: number,
  difficulty: Extract<Difficulty, 'standard' | 'veteran'>,
  weapon: HostileWeaponKind,
  rulesVersion: SortieRulesVersion,
): number {
  const runtime = createSortieRuntimeFromDescriptor({
    ...latestSortieDescriptor(seed, difficulty, generatorVersion),
    rulesVersion,
  });
  const profile = resolveSortieRules(runtime.descriptor).combat.hostileWeapons?.[weapon];
  const target = runtime.generated.combat.threats?.find((threat) => threat.hostileWeapon === weapon);
  if (!profile || !target) throw new Error(`Missing ${weapon} calibration target for seed ${seed}.`);

  let firstInRangeTick: number | undefined;
  for (let elapsed = 0; elapsed < 360 && runtime.snapshot.status === 'active'; elapsed += 1) {
    const liveTarget = runtime.snapshot.combat.threats.find(({ id }) => id === target.id);
    if (!liveTarget) throw new Error(`Missing live ${weapon} calibration target ${target.id}.`);
    const distance = distanceBetween(runtime.snapshot.combat.flight.position, liveTarget.position);
    if (firstInRangeTick === undefined && distance <= profile.detectionRange) {
      firstInRangeTick = runtime.snapshot.combat.tick;
    }
    const frame = step(runtime, approach(runtime, target.position));
    const launched = frame.events.some(
      (event) =>
        event.type === 'weapon-fired' &&
        event.formatVersion === '2.0.0' &&
        event.shooterId === target.id &&
        event.weapon === weapon,
    );
    if (launched && firstInRangeTick !== undefined) return frame.snapshot.combat.tick - firstInRangeTick;
  }
  throw new Error(`${weapon} never launched under rules ${rulesVersion}.`);
}

function approach(runtime: SortieRuntime, target: Readonly<WorldVector3>): FlightInput {
  const position = runtime.snapshot.combat.flight.position;
  const dx = target.x - position.x;
  const dz = target.z - position.z;
  const distance = Math.hypot(dx, dz);
  return { ...IDLE, move: distance > 25 ? { x: dx / distance, z: dz / distance } : { x: 0, z: 0 } };
}

function distanceBetween(a: Readonly<WorldVector3>, b: Readonly<WorldVector3>): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function step(runtime: SortieRuntime, flight: FlightInput) {
  return runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    playerId: runtime.snapshot.combat.flight.playerId,
    tick: runtime.snapshot.combat.tick + 1,
    input: { flight, aimPoint: null },
  });
}
