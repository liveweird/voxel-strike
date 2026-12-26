import { RIDGE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { createSortieRuntimeFromDescriptor, type SortiePresentation } from './sortie-replay';
import {
  fieldObjectivePresentation,
  selectWaypoint,
  structureObjectivePresentation,
} from './waypoint-presentation';

describe('mission waypoint presentation', () => {
  it('navigates to a named voxel structure until its removal threshold is complete', () => {
    const generated = structurePresentation();
    const pending = structureSnapshot('pending', 18);

    expect(selectWaypoint(generated, pending)).toEqual({
      id: 'relay-tower-7',
      kind: 'objective',
      name: 'Disable command post',
      position: { x: 62, y: 4, z: 37 },
    });
    expect(structureObjectivePresentation(generated, pending)).toMatchObject({
      status: 'pending',
      completedCount: 18,
      requiredCount: 36,
    });

    expect(selectWaypoint(generated, structureSnapshot('complete', 36))).toMatchObject({
      id: 'extraction',
      name: 'Extraction',
    });
  });

  it('identifies the passive required strategic launcher and preserves its equipment name', () => {
    const runtime = createSortieRuntimeFromDescriptor({
      saveFormatVersion: '2.0.0',
      seed: 67,
      generatorId: 'desert-sortie-generator',
      generatorVersion: '1.12.0',
      rulesVersion: '1.7.0',
      difficulty: 'standard',
    });
    const { generated, snapshot: initial } = runtime;
    if (initial.formatVersion !== '1.0.0') throw new Error('Expected a published legacy combat snapshot');
    const launcher = generated.combat.threats?.find((threat) => threat.attackProfile === 'passive');
    expect(launcher).toBeDefined();
    const destroy = generated.mission.objectives.find(({ type }) => type === 'destroy');
    if (!launcher || destroy?.type !== 'destroy') throw new Error('Expected strategic launcher objective');
    const snapshot = {
      ...initial,
      combat: {
        ...initial.combat,
        threats: initial.combat.threats.map((threat) => ({
          ...threat,
          armor: destroy.targetIds.includes(threat.id) && threat.id !== launcher.id ? 0 : threat.armor,
        })),
      },
    };
    expect(selectWaypoint(generated, snapshot)).toMatchObject({
      id: launcher.id,
      kind: 'launcher',
      name: 'Scud-B',
      position: launcher.position,
    });
  });

  it('distinguishes required defenses, field objective and extraction from optional threats', () => {
    const runtime = createSortieRuntimeFromDescriptor({
      saveFormatVersion: '2.0.0',
      seed: 43,
      generatorId: 'desert-sortie-generator',
      generatorVersion: RIDGE_GENERATOR_VERSION,
      rulesVersion: '1.2.0',
      difficulty: 'standard',
    });
    const { generated, snapshot: initial } = runtime;
    if (initial.formatVersion !== '1.0.0') throw new Error('Expected a published legacy combat snapshot');
    const destroy = generated.mission.objectives.find(({ type }) => type === 'destroy');
    const field = generated.mission.objectives.find(({ type }) => type !== 'destroy');
    if (destroy?.type !== 'destroy' || field?.type === 'destroy' || field === undefined) {
      throw new Error('Expected destroy and field objectives');
    }

    const first = selectWaypoint(generated, initial);
    expect(first).toMatchObject({ kind: 'air-defense' });
    expect(destroy.targetIds).toContain(first.id);
    expect(first.id).not.toBe('patrol-scout');

    const afterFirst = {
      ...initial,
      combat: {
        ...initial.combat,
        threats: initial.combat.threats.map((threat) => ({
          ...threat,
          armor: threat.id === first.id ? 0 : threat.armor,
        })),
      },
    };
    const second = selectWaypoint(generated, afterFirst);
    expect(second).toMatchObject({ kind: 'air-defense' });
    expect(destroy.targetIds).toContain(second.id);
    expect(second.id).not.toBe(first.id);

    const afterDefense = {
      ...initial,
      combat: {
        ...initial.combat,
        threats: initial.combat.threats.map((threat) => ({
          ...threat,
          armor: destroy.targetIds.includes(threat.id) ? 0 : threat.armor,
        })),
      },
      objectives: initial.objectives.map((objective) => ({
        ...objective,
        status: objective.id === destroy.id ? ('complete' as const) : objective.status,
      })),
    };
    expect(selectWaypoint(generated, afterDefense)).toMatchObject({
      id: field.id,
      kind: 'objective',
    });

    const afterField = {
      ...afterDefense,
      objectives: afterDefense.objectives.map((objective) => ({
        ...objective,
        status: objective.id === field.id ? ('complete' as const) : objective.status,
      })),
    };
    expect(selectWaypoint(generated, afterField)).toMatchObject({
      id: 'extraction',
      kind: 'extraction',
      position: generated.mission.extractionPosition,
    });
  });
});

describe('assigned field-objective waypoints', () => {
  it('names the assigned aircraft and follows its current authoritative position', () => {
    const generated = assignedPresentation('aircraft');
    const snapshot = assignedSnapshot([
      { id: 'wing-two', position: { x: 74, y: 12, z: 70 }, armor: 40 },
      { id: 'wing-one', position: { x: 24, y: 12, z: 20 }, armor: 40 },
    ]);

    expect(selectWaypoint(generated, snapshot)).toEqual({
      id: 'wing-one',
      kind: 'air-defense',
      name: 'Hostile Mi-28 Havoc',
      position: { x: 24, y: 12, z: 20 },
    });
    expect(fieldObjectivePresentation(generated, snapshot)?.liveTargets).toHaveLength(2);
  });

  it('identifies a live convoy member by model and clears assignment emphasis after completion', () => {
    const generated = assignedPresentation('convoy', {
      'wing-one': 'btr-80',
      'wing-two': 'uaz-469',
    });
    const active = assignedSnapshot([
      { id: 'wing-two', position: { x: 70, y: 2, z: 68 }, armor: 30 },
      { id: 'wing-one', position: { x: 18, y: 2, z: 16 }, armor: 30 },
    ]);

    expect(selectWaypoint(generated, active)).toMatchObject({
      id: 'wing-one',
      name: 'Convoy · BTR-80',
      position: { x: 18, y: 2, z: 16 },
    });

    const complete = {
      ...active,
      objectives: active.objectives.map((objective) => ({ ...objective, status: 'complete' as const })),
      combat: {
        ...active.combat,
        threats: active.combat.threats.map((threat) => ({ ...threat, armor: 0 })),
      },
    };
    expect(selectWaypoint(generated, complete as Parameters<typeof selectWaypoint>[1])).toMatchObject({
      id: 'extraction',
      name: 'Extraction',
    });
  });
});

function assignedPresentation(
  kind: 'aircraft' | 'convoy',
  equipment?: Readonly<Record<string, 'btr-80' | 'uaz-469'>>,
): SortiePresentation {
  return {
    mission: {
      seed: 1,
      worldSize: { x: 100, y: 20, z: 100 },
      extractionPosition: { x: 5, y: 2, z: 5 },
      objectives: [
        {
          id: 'assigned-destroy',
          type: 'destroy',
          targetIds: ['wing-one', 'wing-two'],
          requiredCount: 2,
          label: 'Destroy assigned flight',
        },
      ],
    },
    combat: {
      threats: [
        { id: 'wing-one', aerial: {} },
        { id: 'wing-two', aerial: {} },
      ],
    },
    equipment,
    fieldObjective: { objectiveId: 'assigned-destroy', kind },
  } as unknown as SortiePresentation;
}

function assignedSnapshot(
  threats: readonly {
    readonly id: string;
    readonly position: { readonly x: number; readonly y: number; readonly z: number };
    readonly armor: number;
  }[],
): Parameters<typeof selectWaypoint>[1] {
  return {
    objectives: [
      {
        id: 'assigned-destroy',
        type: 'destroy',
        status: 'pending',
        completedCount: 0,
        requiredCount: 2,
      },
    ],
    combat: {
      flight: { position: { x: 20, y: 10, z: 20 } },
      threats,
      supplies: [],
    },
  } as unknown as Parameters<typeof selectWaypoint>[1];
}

it('guides operations toward the nearest available site and never selects a locked pickup', () => {
  const runtime = createSortieRuntimeFromDescriptor({
    saveFormatVersion: '2.0.0',
    seed: 42,
    generatorId: 'desert-sortie-generator',
    generatorVersion: '1.40.0',
    rulesVersion: '1.13.0',
    difficulty: 'standard',
  });
  const { generated, snapshot: initial } = runtime;
  if (initial.formatVersion !== '3.0.0') throw new Error('Expected explosive sortie snapshot');
  const pickup = generated.mission.objectives.find(({ type }) => type === 'retrieve');
  if (pickup?.type !== 'retrieve') throw new Error('Expected base intelligence pickup');
  const defense = generated.mission.objectives.find(({ id }) => pickup.prerequisiteIds?.includes(id));
  if (defense?.type !== 'destroy') throw new Error('Expected base defense prerequisite');
  const target = initial.combat.threats.find(({ id }) => defense.targetIds.includes(id));
  if (!target) throw new Error('Expected base defender');
  const atBase = {
    ...initial,
    combat: {
      ...initial.combat,
      flight: { ...initial.combat.flight, position: target.position },
    },
  };
  expect(selectWaypoint(generated, atBase).id).toBe(target.id);
  expect(selectWaypoint(generated, atBase).id).not.toBe(pickup.id);
  const cleared = {
    ...atBase,
    combat: {
      ...atBase.combat,
      flight: { ...atBase.combat.flight, position: pickup.pickupPosition },
      threats: atBase.combat.threats.map((threat) => ({
        ...threat,
        armor: defense.targetIds.includes(threat.id) ? 0 : threat.armor,
      })),
    },
    objectives: atBase.objectives.map((objective) => ({
      ...objective,
      status: objective.id === defense.id ? ('complete' as const) : objective.status,
    })),
  };
  expect(selectWaypoint(generated, cleared)).toMatchObject({
    id: pickup.id,
    kind: 'objective',
    name: pickup.label,
    position: pickup.pickupPosition,
  });
}, 30_000);

function structurePresentation(): SortiePresentation {
  return {
    mission: {
      seed: 1,
      worldSize: { x: 100, y: 20, z: 100 },
      extractionPosition: { x: 5, y: 2, z: 5 },
      objectives: [
        {
          id: 'destroy-relay',
          type: 'destroy-structure',
          label: 'Disable command post',
          structureId: 'relay-tower-7',
          targetKind: 'communications-post',
          targetPosition: { x: 62, y: 4, z: 37 },
          initialVoxelCount: 48,
          requiredRemovedVoxels: 36,
        },
      ],
    },
    combat: { threats: [] },
  } as unknown as SortiePresentation;
}

function structureSnapshot(
  status: 'pending' | 'complete',
  completedCount: number,
): Parameters<typeof selectWaypoint>[1] {
  return {
    objectives: [
      {
        id: 'destroy-relay',
        type: 'destroy-structure',
        status,
        completedCount,
        requiredCount: 36,
        interactionTicks: 0,
        requiredInteractionTicks: 0,
      },
    ],
    combat: {
      flight: { position: { x: 20, y: 10, z: 20 } },
      threats: [],
      supplies: [],
    },
  } as unknown as Parameters<typeof selectWaypoint>[1];
}
