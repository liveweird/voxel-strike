import { describe, expect, it } from 'vitest';

import {
  DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  generateSortie,
  isDefenseObjectivesGenerator,
} from '../src/index.js';

describe('timed defense objectives', () => {
  it('authors a bounded named defense on the reference seed without changing the prior version', () => {
    expect(DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION).toBe('1.72.0');
    expect(isDefenseObjectivesGenerator(DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION)).toBe(true);

    const previous = generateSortie(41, RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const sortie = generateSortie(41, DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const objective = sortie.mission.objectives.find(({ type }) => type === 'defend');
    const defense = sortie.combat.defense;

    expect(previous.combat.defense).toBeUndefined();
    expect(previous.mission.objectives.some(({ type }) => type === 'defend')).toBe(false);
    expect(sortie.mission.source).toMatchObject({ generatorVersion: '1.72.0' });
    expect(sortie.mission.id).toBe('desert-sortie-v172-00000029');
    expect(objective).toMatchObject({
      id: 'defend-allied-relay-cedar',
      label: 'Protect Allied Relay Cedar',
      targetId: 'allied-relay-cedar',
    });
    expect(defense).toMatchObject({
      targetId: 'allied-relay-cedar',
      targetHealth: 100,
      durationTicks: 1_800,
      activationRadius: 10,
    });
    expect(sortie.fieldObjective).toBeUndefined();
    expect(defense?.waves).toHaveLength(3);
    expect(defense?.waves.map(({ offsetTicks }) => offsetTicks)).toEqual([0, 600, 1_200]);
    expect(defense?.waves.flatMap(({ threatIds }) => threatIds)).toHaveLength(6);
    expect(
      defense?.waves.every(({ threatIds }) =>
        threatIds.every((id) => sortie.combat.threats?.some((threat) => threat.id === id)),
      ),
    ).toBe(true);
    expect(
      Math.hypot(
        defense!.position.x - sortie.mission.spawnPosition.x,
        defense!.position.z - sortie.mission.spawnPosition.z,
      ),
    ).toBeGreaterThanOrEqual(12);
  });

  it('retains the existing assignment when deployment is inside hostile clearance', () => {
    const sortie = generateSortie(1, DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    expect(sortie.combat.defense).toBeUndefined();
    expect(sortie.fieldObjective).toBeDefined();
    expect(sortie.mission.objectives.some(({ type }) => type === 'defend')).toBe(false);
  });

  it.each([0, 1, 8, 9, 0x7fff_ffff, 0x8000_0000, 0xffff_ffff])(
    'generates boundary seed %i deterministically within the actor budget',
    (seed) => {
      const first = generateSortie(seed, DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
      const second = generateSortie(seed, DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
      expect(second.mission).toEqual(first.mission);
      expect(second.combat).toEqual(first.combat);
      expect(first.combat.threats?.length ?? 0).toBeLessThanOrEqual(32);
      if ((seed & 7) === 1 && first.combat.defense) {
        expect(first.combat.defense.waves.length).toBeLessThanOrEqual(3);
        expect(first.combat.defense.waves.flatMap(({ threatIds }) => threatIds).length).toBeLessThanOrEqual(
          6,
        );
      }
    },
    120_000,
  );
});
