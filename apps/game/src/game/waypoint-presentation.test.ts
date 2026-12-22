import { RIDGE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { createSortieRuntimeFromDescriptor } from './sortie-replay';
import { selectWaypoint } from './waypoint-presentation';

describe('mission waypoint presentation', () => {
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
