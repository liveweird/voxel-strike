import {
  CONTRACT_FORMAT_VERSION,
  type ExplosiveSnapshot,
  type FlightInput,
  type SortieCommand,
  type SortieInput,
} from '@voxel-strike/contracts';

import type { SortieRuntime } from './sortie-replay.js';

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

export interface ExplosiveChainPilotStep {
  readonly input: SortieInput;
  readonly frame: ReturnType<SortieRuntime['step']>;
}

export interface ExplosiveIgnitionResult {
  readonly ignitedId: string;
  readonly partnerId?: string;
  readonly steps: number;
}

/** Approaches and ignites a generated prop using only normal deterministic sortie commands. */
export function igniteNearestExplosive(
  runtime: SortieRuntime,
  onStep?: (step: ExplosiveChainPilotStep) => void,
  maximumTicks = 1_800,
): ExplosiveIgnitionResult {
  if (!Number.isSafeInteger(maximumTicks) || maximumTicks <= 0) {
    throw new RangeError('Explosive-chain pilot tick limit must be a positive safe integer.');
  }
  const definitions = runtime.generated.combat.explosives;
  if (!definitions || definitions.length === 0) throw new RangeError('Sortie has no explosive structures.');
  const spawn = runtime.snapshot.combat.flight.position;
  const target = [...definitions].sort(
    (left, right) => horizontalDistance(left.position, spawn) - horizontalDistance(right.position, spawn),
  )[0]!;

  for (let steps = 1; steps <= maximumTicks; steps += 1) {
    const position = runtime.snapshot.combat.flight.position;
    const dx = target.position.x - position.x;
    const dz = target.position.z - position.z;
    const distance = Math.hypot(dx, dz);
    const move = distance > 55 ? { x: dx / distance, z: dz / distance } : { x: 0, z: 0 };
    const input: SortieInput = {
      flight: {
        ...IDLE,
        move,
        firePrimary: distance <= 65,
        fireSecondary: distance <= 100,
      },
      aimPoint: target.position,
    };
    const frame = runtime.step(command(runtime, input));
    onStep?.({ input, frame });
    const ignited = explosiveSnapshots(runtime).find(({ status }) => status === 'burning');
    if (ignited) {
      const definition = definitions.find(({ id }) => id === ignited.id)!;
      const partner = definitions
        .filter(({ id }) => id !== ignited.id)
        .sort(
          (left, right) =>
            horizontalDistance(left.position, definition.position) -
            horizontalDistance(right.position, definition.position),
        )[0];
      return { ignitedId: ignited.id, ...(partner ? { partnerId: partner.id } : {}), steps };
    }
    if (runtime.snapshot.status !== 'active') break;
  }
  throw new Error(`Failed to ignite a generated explosive within ${maximumTicks} ticks.`);
}

function command(runtime: SortieRuntime, input: SortieInput): SortieCommand {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.generated.combat.playerId,
    input,
  };
}

function explosiveSnapshots(runtime: SortieRuntime): readonly ExplosiveSnapshot[] {
  const combat = runtime.snapshot.combat;
  if (!('explosives' in combat)) throw new RangeError('Sortie does not expose explosive combat state.');
  return combat.explosives;
}

function horizontalDistance(
  left: Readonly<{ x: number; z: number }>,
  right: Readonly<{ x: number; z: number }>,
): number {
  return Math.hypot(left.x - right.x, left.z - right.z);
}
