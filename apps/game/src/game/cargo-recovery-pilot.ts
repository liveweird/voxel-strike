import { CONTRACT_FORMAT_VERSION, type SortieCommand, type WorldVector3 } from '@voxel-strike/contracts';
import { findWeaponImpact, weaponAimPoint } from '@voxel-strike/simulation';
import type { SortieRuntime } from './sortie-replay.js';
import { resolveSortieRules } from './sortie-rules.js';

const IDLE: SortieCommand['input'] = {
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

function step(runtime: SortieRuntime, input: SortieCommand['input'] = IDLE) {
  return runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.snapshot.combat.flight.playerId,
    input,
  });
}

function distance(a: WorldVector3, b: WorldVector3) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
function direction(from: WorldVector3, to: WorldVector3, scale = 1) {
  const length = distance(from, to);
  return length > 0
    ? { x: ((to.x - from.x) / length) * scale, z: ((to.z - from.z) / length) * scale }
    : { x: 0, z: 0 };
}

function cargo(runtime: SortieRuntime) {
  const id = runtime.generated.combat.cargoDrops?.[0]?.supplyId;
  return runtime.snapshot.combat.supplies.find((supply) => supply.id === id);
}
function carrier(runtime: SortieRuntime) {
  const id = runtime.generated.combat.cargoDrops?.[0]?.carrierId;
  const found = runtime.snapshot.combat.threats.find((threat) => threat.id === id);
  if (!found) throw new Error('Cargo recovery pilot requires an authored carrier.');
  return found;
}

export function engageCargoCarrier(runtime: SortieRuntime, maxSteps: number) {
  for (
    let tick = 0;
    tick < maxSteps && runtime.snapshot.status === 'active' && carrier(runtime).armor > 0;
    tick += 1
  ) {
    const position = runtime.snapshot.combat.flight.position;
    const threat = carrier(runtime);
    const target = threat.position;
    const aimPoint = weaponAimPoint(threat);
    const separation = distance(position, target);
    step(runtime, {
      ...IDLE,
      flight: {
        ...IDLE.flight,
        move:
          separation > 24
            ? direction(position, target)
            : separation < 12
              ? direction(target, position)
              : { x: 0, z: 0 },
        aim: direction(position, aimPoint),
        firePrimary: separation < 42,
      },
      aimPoint,
    });
  }
}

export function approachCargoCache(runtime: SortieRuntime, maxSteps: number) {
  for (
    let tick = 0;
    tick < maxSteps && runtime.snapshot.status === 'active' && cargo(runtime) && !cargo(runtime)?.collected;
    tick += 1
  ) {
    const position = runtime.snapshot.combat.flight.position;
    const target = cargo(runtime)!.position;
    const separation = distance(position, target);
    step(runtime, {
      ...IDLE,
      flight: {
        ...IDLE.flight,
        move: direction(position, target, separation < 15 ? Math.min(1, separation / 4) : 1),
        hover: separation < 15,
        interact: separation < 15,
      },
    });
  }
}

export function destroyCargoSupport(runtime: SortieRuntime) {
  const available = cargo(runtime);
  if (!available) throw new Error('Expected recoverable convoy cargo.');
  const target = {
    ...available.position,
    y: (runtime.terrain.surfaceHeight(available.position.x, available.position.z) ?? 0) - 0.25,
  };
  let visible = false;
  for (let tick = 0; tick < 240 && !visible && runtime.snapshot.status === 'active'; tick += 1) {
    const position = runtime.snapshot.combat.flight.position;
    const origin = {
      ...position,
      y: position.y + resolveSortieRules(runtime.descriptor).combat.muzzleOffsetY,
    };
    const separation = distance(position, target);
    const impact = findWeaponImpact(runtime.terrain, origin, target, runtime.snapshot.combat.threats);
    visible =
      separation > 10 && separation < 42 && impact?.kind === 'terrain' && distance(impact.point, target) < 1;
    if (!visible)
      step(runtime, {
        ...IDLE,
        flight: {
          ...IDLE.flight,
          move: separation > 15 ? direction(position, target) : direction(target, position),
        },
      });
  }
  if (!visible) throw new Error('No visible cargo support reached with ordinary flight.');
  const position = runtime.snapshot.combat.flight.position;
  step(runtime, {
    ...IDLE,
    flight: { ...IDLE.flight, aim: direction(position, target), fireSecondary: true },
    aimPoint: target,
  });
  for (let tick = 0; tick < 120 && cargo(runtime); tick += 1) step(runtime);
}
