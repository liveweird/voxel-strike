import { CONTRACT_FORMAT_VERSION, type FlightInput, type SortieCommand } from '@voxel-strike/contracts';

import { createSortieRuntimeFromDescriptor, type SortieRuntime } from './sortie-replay';
import { latestSortieDescriptor } from './sortie-rules';

/** A normal command replay that leaves the aircraft just outside an occupied warehouse wall. */
export function createWarehouseImpactApproach(generatorVersion: '1.6.0' | '1.7.0') {
  const runtime = createSortieRuntimeFromDescriptor(latestSortieDescriptor(43, 'relaxed', generatorVersion));
  const wall = structureWall(runtime, 'warehouse-hammer');
  const approach = { x: wall.centerX, z: wall.maxZ + 4 };
  approachInLowHover(runtime, approach);
  const hoverTowardWall = { ...flightInput({ x: 0, z: -1 }), hover: true };
  for (let index = 0; index < 60; index += 1) {
    if (runtime.snapshot.combat.flight.position.z <= wall.maxZ + 3.6) break;
    step(runtime, hoverTowardWall);
  }
  if (runtime.snapshot.combat.flight.position.z > wall.maxZ + 3.6) {
    throw new Error('Warehouse approach did not reach the collision run-up.');
  }
  return { runtime, wall };
}

export function run(runtime: SortieRuntime, count: number, input: FlightInput): void {
  for (let index = 0; index < count; index += 1) {
    step(runtime, input);
  }
}

export function step(runtime: SortieRuntime, input: FlightInput): ReturnType<SortieRuntime['step']> {
  const combat = runtime.snapshot.combat;
  const command: SortieCommand = {
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: combat.tick + 1,
    playerId: combat.flight.playerId,
    input: { flight: input, aimPoint: null },
  };
  return runtime.step(command);
}

function approachInLowHover(runtime: SortieRuntime, target: Readonly<{ x: number; z: number }>): void {
  navigateInLowHover(runtime, { x: target.x + 8, z: target.z + 6 });
  navigateInLowHover(runtime, target);
  run(runtime, 90, { ...flightInput({ x: 0, z: 0 }), hover: true });
  const flight = runtime.snapshot.combat.flight;
  const distance = Math.hypot(flight.position.x - target.x, flight.position.z - target.z);
  if (distance >= 0.35 || Math.hypot(flight.velocity.x, flight.velocity.z) !== 0 || !flight.hoverActive) {
    throw new Error('Warehouse hover approach did not settle.');
  }
}

function navigateInLowHover(runtime: SortieRuntime, target: Readonly<{ x: number; z: number }>): void {
  for (let index = 0; index < 1_800; index += 1) {
    const position = runtime.snapshot.combat.flight.position;
    const distance = Math.hypot(target.x - position.x, target.z - position.z);
    if (distance < 0.2) break;
    const divisor = Math.max(1, distance);
    step(runtime, {
      ...flightInput({
        x: (target.x - position.x) / divisor,
        z: (target.z - position.z) / divisor,
      }),
      hover: true,
    });
  }
}

function structureWall(runtime: SortieRuntime, structureId: string): { centerX: number; maxZ: number } {
  const shelter = runtime.generated.structures.find(({ id }) => id === structureId);
  if (!shelter) throw new Error(`Generated sortie is missing ${structureId}.`);
  const voxelSize = runtime.generated.world.voxelSize;
  const minX = Math.min(...shelter.cells.map(({ x }) => x)) * voxelSize;
  const maxX = (Math.max(...shelter.cells.map(({ x }) => x)) + 1) * voxelSize;
  const maxZ = (Math.max(...shelter.cells.map(({ z }) => z)) + 1) * voxelSize;
  return { centerX: (minX + maxX) / 2, maxZ };
}

export function flightInput(move: Readonly<{ x: number; z: number }>): FlightInput {
  return {
    move: { ...move },
    aim: { ...move },
    hover: false,
    firePrimary: false,
    fireSecondary: false,
    interact: false,
  };
}
