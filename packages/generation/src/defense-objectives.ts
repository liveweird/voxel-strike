import type { DefendObjective, MissionObjective, WorldVector3 } from '@voxel-strike/contracts';
import type { DefenseDefinition, ThreatDefinition } from '@voxel-strike/simulation';
import { surfaceHeight } from '@voxel-strike/voxels';

import type { GeneratedSortie } from './types.js';

const TARGET_ID = 'allied-relay-cedar';
const OBJECTIVE_ID = 'defend-allied-relay-cedar';
const PURSUER_RADIUS = 0.65;
const WAVE_OFFSETS = [0, 600, 1_200] as const;
const WAVE_DISTANCES = [12, 16, 20] as const;
const DIRECTIONS = Object.freeze([
  Object.freeze({ x: 1, z: 0 }),
  Object.freeze({ x: 0, z: 1 }),
  Object.freeze({ x: -1, z: 0 }),
  Object.freeze({ x: 0, z: -1 }),
]);

interface DefensePlacement {
  readonly target: Readonly<WorldVector3>;
  readonly spawns: readonly Readonly<WorldVector3>[];
}

/** Replaces the seeded field assignment with a finite three-wave allied-target defense. */
export function addDefenseObjective(sortie: GeneratedSortie): GeneratedSortie {
  const placement = findDefensePlacement(sortie);
  if (!placement) return sortie;

  const threats: ThreatDefinition[] = placement.spawns.map((position, index) => {
    const wave = Math.floor(index / 2) + 1;
    const member = index % 2 === 0 ? 'alpha' : 'bravo';
    return {
      id: `defense-wave-${wave}-${member}`,
      position,
      radius: PURSUER_RADIUS,
      armor: 36,
      protectionClass: 'unarmored',
      attackProfile: 'passive',
      groundFootprintRadius: 0.7,
      patrol: {
        kind: 'scout-loop',
        waypoints: [
          { x: position.x, z: position.z },
          { x: placement.target.x, z: placement.target.z },
        ],
        speedPerTick: 0.05,
      },
    };
  });
  const waves: DefenseDefinition['waves'] = WAVE_OFFSETS.map((offsetTicks, index) => ({
    offsetTicks,
    threatIds: threats.slice(index * 2, index * 2 + 2).map(({ id }) => id),
  }));
  const defense: DefenseDefinition = {
    targetId: TARGET_ID,
    position: placement.target,
    targetHealth: 100,
    durationTicks: 1_800,
    activationRadius: 10,
    waves,
  };
  const objective: DefendObjective = {
    id: OBJECTIVE_ID,
    type: 'defend',
    label: 'Protect Allied Relay Cedar',
    targetId: TARGET_ID,
    targetPosition: placement.target,
  };
  const replacedObjectiveId =
    sortie.fieldObjective?.objectiveId ??
    sortie.mission.objectives.find(({ type }) => type === 'destroy-structure')?.id;
  const objectives = sortie.mission.objectives.filter(({ id }) => id !== replacedObjectiveId);
  const firstObjective = objectives[0];
  if (!firstObjective) throw new Error('Timed defense requires the retained installation operations.');
  const { fieldObjective: replacedFieldObjective, ...withoutFieldObjective } = sortie;
  void replacedFieldObjective;
  return {
    ...withoutFieldObjective,
    mission: {
      ...sortie.mission,
      objectives: [firstObjective, ...objectives.slice(1), objective] satisfies [
        MissionObjective,
        ...MissionObjective[],
      ],
    },
    combat: { ...sortie.combat, threats: [...(sortie.combat.threats ?? []), ...threats], defense },
    landmarks: [
      ...sortie.landmarks,
      {
        id: TARGET_ID,
        kind: 'objective',
        objectiveId: OBJECTIVE_ID,
        position: placement.target,
        radius: 2,
      },
      ...threats.map(({ id, position, radius }) => ({ id, kind: 'threat' as const, position, radius })),
    ],
  };
}

function findDefensePlacement(sortie: GeneratedSortie): DefensePlacement | undefined {
  const spawn = sortie.mission.spawnPosition;
  if (!hasHostileClearance(sortie, spawn)) return undefined;
  const targetOffsets = [
    { x: 12, z: 0 },
    { x: 0, z: 12 },
    { x: -12, z: 0 },
    { x: 0, z: -12 },
    { x: 18, z: 0 },
    { x: 0, z: 18 },
    { x: -18, z: 0 },
    { x: 0, z: -18 },
  ];
  for (const offset of targetOffsets) {
    const x = Math.round(spawn.x + offset.x) + 0.5;
    const z = Math.round(spawn.z + offset.z) + 0.5;
    const support = supportedPoint(sortie, x, z);
    if (support === undefined) continue;
    for (const direction of DIRECTIONS) {
      const perpendicular = { x: -direction.z, z: direction.x };
      const spawns = WAVE_DISTANCES.flatMap((distance) =>
        [-1.5, 1.5].map((lateral) => ({
          x: x + direction.x * distance + perpendicular.x * lateral,
          z: z + direction.z * distance + perpendicular.z * lateral,
        })),
      );
      if (!laneIsSupported(sortie, { x, z }, direction, support) || hasReservedOverlap(sortie, { x, z })) {
        continue;
      }
      if (!hasHostileClearance(sortie, { x, y: support, z })) continue;
      if (spawns.some((point) => hasReservedOverlap(sortie, point))) continue;
      return {
        target: Object.freeze({ x, y: support, z }),
        spawns: spawns.map((point) => Object.freeze({ x: point.x, y: support + PURSUER_RADIUS, z: point.z })),
      };
    }
  }
  return undefined;
}

function laneIsSupported(
  sortie: GeneratedSortie,
  target: Readonly<{ x: number; z: number }>,
  direction: Readonly<{ x: number; z: number }>,
  support: number,
): boolean {
  const end = {
    x: target.x + direction.x * WAVE_DISTANCES.at(-1)!,
    z: target.z + direction.z * WAVE_DISTANCES.at(-1)!,
  };
  const cellSize = sortie.world.voxelSize;
  const minCellX = Math.floor((Math.min(target.x, end.x) - 2.25) / cellSize);
  const maxCellX = Math.ceil((Math.max(target.x, end.x) + 2.25) / cellSize);
  const minCellZ = Math.floor((Math.min(target.z, end.z) - 2.25) / cellSize);
  const maxCellZ = Math.ceil((Math.max(target.z, end.z) + 2.25) / cellSize);
  for (let cellZ = minCellZ; cellZ < maxCellZ; cellZ += 1) {
    for (let cellX = minCellX; cellX < maxCellX; cellX += 1) {
      const height = supportedPoint(sortie, (cellX + 0.5) * cellSize, (cellZ + 0.5) * cellSize);
      if (height === undefined || Math.abs(height - support) > 0.25) return false;
    }
  }
  return true;
}

function hasHostileClearance(sortie: GeneratedSortie, point: Readonly<WorldVector3>): boolean {
  return (sortie.combat.threats ?? []).every(
    ({ position, attackProfile }) =>
      attackProfile === 'passive' || Math.hypot(point.x - position.x, point.z - position.z) >= 60,
  );
}

function supportedPoint(sortie: GeneratedSortie, x: number, z: number): number | undefined {
  if (x < 1 || z < 1 || x >= sortie.mission.worldSize.x - 1 || z >= sortie.mission.worldSize.z - 1) {
    return undefined;
  }
  const support = surfaceHeight(sortie.world, x, z);
  if (support === undefined) return undefined;
  const water = sortie.waterBodies?.find((body) =>
    body.spans.some((span) => span.z <= z && span.z + 1 > z && span.minX <= x && span.maxX > x),
  );
  return water !== undefined && support < water.level ? undefined : support;
}

function hasReservedOverlap(sortie: GeneratedSortie, point: Readonly<{ x: number; z: number }>): boolean {
  return [
    ...sortie.landmarks.filter(({ kind }) => kind !== 'spawn'),
    ...(sortie.combat.threats ?? []),
    ...(sortie.combat.supplies ?? []),
  ].some(({ position, radius }) => Math.hypot(point.x - position.x, point.z - position.z) < radius + 3);
}
