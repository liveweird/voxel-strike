import { validateContract, type CombatEvent, type DefenseSnapshot } from '@voxel-strike/contracts';

import type {
  CombatEnvironment,
  CombatState,
  DefenseDefinition,
  MutableDefense,
  MutableThreat,
  ThreatDefinition,
} from './types.js';

const MAX_WAVES = 3;
const MAX_PURSUERS = 6;
const MAX_PURSUERS_PER_WAVE = 2;
const BREACH_DAMAGE = 25;
const BREACH_DISTANCE = 2;

type EventPayload = CombatEvent extends infer Event
  ? Event extends CombatEvent
    ? Omit<Event, 'formatVersion' | 'tick' | 'sequence' | 'eventId'>
    : never
  : never;
type EventEmitter = (event: EventPayload, formatVersion?: '1.0.0' | '2.0.0') => void;

export function validateDefense(
  definition: Readonly<DefenseDefinition> | undefined,
  threats: readonly ThreatDefinition[],
  environment: CombatEnvironment,
  maximumDistance: number,
  maximumTicks: number,
): void {
  if (!definition) return;
  if (!validateContract('StableId', definition.targetId)) {
    throw new RangeError('Defense target id is invalid.');
  }
  const { position } = definition;
  if (
    ![position.x, position.y, position.z].every(Number.isFinite) ||
    Math.abs(position.x) > maximumDistance ||
    Math.abs(position.y) > maximumDistance ||
    Math.abs(position.z) > maximumDistance ||
    position.x < environment.bounds.minX ||
    position.x > environment.bounds.maxX ||
    position.z < environment.bounds.minZ ||
    position.z > environment.bounds.maxZ
  ) {
    throw new RangeError('Defense target position must be finite and inside the flight bounds.');
  }
  const surface = environment.surfaceHeight(position.x, position.z);
  const water = environment.waterLevel?.(position.x, position.z);
  if (surface === undefined || surface < (water ?? -Infinity) || surface !== position.y) {
    throw new RangeError('Defense target must have exact dry ground support.');
  }
  if (
    !Number.isSafeInteger(definition.targetHealth) ||
    definition.targetHealth <= 0 ||
    definition.targetHealth > 1_000_000
  ) {
    throw new RangeError('Defense target health must be a positive bounded safe integer.');
  }
  if (
    !Number.isSafeInteger(definition.durationTicks) ||
    definition.durationTicks <= 0 ||
    definition.durationTicks > maximumTicks
  ) {
    throw new RangeError('Defense duration must be a positive bounded safe integer.');
  }
  if (
    !Number.isFinite(definition.activationRadius) ||
    definition.activationRadius <= 0 ||
    definition.activationRadius > 256
  ) {
    throw new RangeError('Defense activation radius must be finite and in (0, 256].');
  }
  if (definition.waves.length === 0 || definition.waves.length > MAX_WAVES) {
    throw new RangeError(`Defense requires one through ${MAX_WAVES} waves.`);
  }
  const threatById = new Map(threats.map((threat) => [threat.id, threat]));
  const assigned = new Set<string>();
  let previousOffset = -1;
  for (const wave of definition.waves) {
    if (
      !Number.isSafeInteger(wave.offsetTicks) ||
      wave.offsetTicks < 0 ||
      wave.offsetTicks >= definition.durationTicks ||
      wave.offsetTicks <= previousOffset
    ) {
      throw new RangeError(
        'Defense wave offsets must be distinct, increasing and inside the defense window.',
      );
    }
    previousOffset = wave.offsetTicks;
    if (wave.threatIds.length === 0 || wave.threatIds.length > MAX_PURSUERS_PER_WAVE) {
      throw new RangeError(`Defense waves require one through ${MAX_PURSUERS_PER_WAVE} pursuers.`);
    }
    for (const id of wave.threatIds) {
      if (assigned.has(id)) throw new RangeError(`Defense pursuer ${id} is assigned more than once.`);
      assigned.add(id);
      const threat = threatById.get(id);
      if (
        !threat ||
        threat.aerial ||
        threat.roadTravel ||
        !threat.patrol ||
        threat.attackProfile !== 'passive'
      ) {
        throw new RangeError(`Defense pursuer ${id} must identify a passive ground patrol threat.`);
      }
      const destination = threat.patrol.waypoints.at(-1);
      if (!destination || destination.x !== position.x || destination.z !== position.z) {
        throw new RangeError(`Defense pursuer ${id} patrol must end at the allied target.`);
      }
    }
  }
  if (assigned.size > MAX_PURSUERS) {
    throw new RangeError(`Defense supports at most ${MAX_PURSUERS} pursuers.`);
  }
}

export function createDefense(
  definition: Readonly<DefenseDefinition> | undefined,
  threats: readonly MutableThreat[],
): MutableDefense | undefined {
  if (!definition) return undefined;
  const initialArmor: Record<string, number> = {};
  for (const id of definition.waves.flatMap(({ threatIds }) => threatIds)) {
    const threat = threats.find((candidate) => candidate.id === id)!;
    initialArmor[id] = threat.armor;
    threat.armor = 0;
    threat.defensePhase = 'waiting';
  }
  return {
    definition: structuredClone(definition),
    phase: 'ready',
    targetHealth: definition.targetHealth,
    startedAtTick: null,
    wavesArrived: 0,
    initialArmor,
  };
}

export function beginDefenseTick(state: CombatState, tick: number): void {
  const defense = state.defense;
  if (!defense || defense.phase === 'held' || defense.phase === 'lost') return;
  if (defense.phase === 'ready') {
    const player = state.flight.position;
    const target = defense.definition.position;
    if (Math.hypot(player.x - target.x, player.z - target.z) > defense.definition.activationRadius) return;
    defense.phase = 'active';
    defense.startedAtTick = tick;
  }
  const elapsed = tick - defense.startedAtTick!;
  while (
    defense.wavesArrived < defense.definition.waves.length &&
    defense.definition.waves[defense.wavesArrived]!.offsetTicks <= elapsed
  ) {
    const wave = defense.definition.waves[defense.wavesArrived]!;
    for (const id of wave.threatIds) {
      const threat = state.threats.find((candidate) => candidate.id === id)!;
      threat.armor = defense.initialArmor[id]!;
      threat.defensePhase = 'active';
    }
    defense.wavesArrived += 1;
  }
}

/** Resolves every breach before expiry so loss wins on the exact expiry tick. */
export function finishDefenseTick(state: CombatState, tick: number, emit: EventEmitter): void {
  const defense = state.defense;
  if (!defense || defense.phase !== 'active') return;
  const target = defense.definition.position;
  const active = state.threats
    .filter(({ defensePhase, armor }) => defensePhase === 'active' && armor > 0)
    .sort((left, right) => left.id.localeCompare(right.id));
  for (const threat of active) {
    if (Math.hypot(threat.position.x - target.x, threat.position.z - target.z) > BREACH_DISTANCE) continue;
    defense.targetHealth = Math.max(0, defense.targetHealth - BREACH_DAMAGE);
    threat.armor = 0;
    threat.defensePhase = 'retired';
    emit({ type: 'actor-destroyed', targetId: threat.id });
  }
  const elapsed = tick - defense.startedAtTick!;
  if (defense.targetHealth === 0) defense.phase = 'lost';
  else if (elapsed >= defense.definition.durationTicks) defense.phase = 'held';
  if (defense.phase === 'held' || defense.phase === 'lost') {
    for (const threat of state.threats) {
      if (threat.defensePhase === 'active') threat.defensePhase = 'retired';
    }
  }
}

export function snapshotDefense(
  defense: Readonly<MutableDefense> | undefined,
  tick: number,
): DefenseSnapshot | undefined {
  if (!defense) return undefined;
  const elapsed = defense.startedAtTick === null ? 0 : tick - defense.startedAtTick;
  const nextWave = defense.definition.waves[defense.wavesArrived];
  return {
    targetId: defense.definition.targetId,
    targetPosition: { ...defense.definition.position },
    targetHealth: defense.targetHealth,
    maximumTargetHealth: defense.definition.targetHealth,
    ticksRemaining:
      defense.phase === 'ready'
        ? defense.definition.durationTicks
        : Math.max(0, defense.definition.durationTicks - elapsed),
    nextWaveTicks:
      nextWave === undefined || defense.phase === 'held' || defense.phase === 'lost'
        ? null
        : Math.max(0, nextWave.offsetTicks - elapsed),
    wavesArrived: defense.wavesArrived,
    totalWaves: defense.definition.waves.length,
    phase: defense.phase,
  };
}
