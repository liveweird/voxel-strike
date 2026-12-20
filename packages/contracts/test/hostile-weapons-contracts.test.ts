import { describe, expect, it } from 'vitest';

import combatSnapshot from '../examples/combat-snapshot.json';
import sortieSnapshot from '../examples/sortie-snapshot.json';
import weaponFired from '../examples/combat-event-weapon-fired.json';
import impact from '../examples/combat-event-impact.json';
import { HOSTILE_COMBAT_FORMAT_VERSION } from '../src/conventions.js';
import { validateContract } from '../src/validation.js';

const HOSTILE_WEAPONS = [
  'machine-gun',
  'autocannon',
  'tank-shell',
  'manpad',
  'sam',
  'air-to-air-missile',
  'mortar',
] as const;

function hostileShot(kind: (typeof HOSTILE_WEAPONS)[number]) {
  return { ...combatSnapshot.projectiles[0]!, id: 'enemy-round-1', ownerId: 'sam-site-one', kind };
}

describe('versioned hostile weapon payloads', () => {
  it.each(HOSTILE_WEAPONS)('accepts typed %s state and attributed events under their new format', (kind) => {
    const projectile = hostileShot(kind);
    const modernCombat = {
      ...combatSnapshot,
      formatVersion: HOSTILE_COMBAT_FORMAT_VERSION,
      projectiles: [...combatSnapshot.projectiles, projectile],
    };
    const launch = {
      ...weaponFired,
      formatVersion: HOSTILE_COMBAT_FORMAT_VERSION,
      shooterId: projectile.ownerId,
      weapon: kind,
      projectileId: projectile.id,
    };
    const hit = {
      ...impact,
      formatVersion: HOSTILE_COMBAT_FORMAT_VERSION,
      weapon: kind,
      shooterId: projectile.ownerId,
      projectileId: projectile.id,
      targetId: 'local-pilot',
    };
    expect(validateContract('ProjectileSnapshot', projectile)).toBe(true);
    expect(validateContract('CombatSnapshot', modernCombat)).toBe(true);
    expect(
      validateContract('SortieSnapshot', { ...sortieSnapshot, formatVersion: '2.0.0', combat: modernCombat }),
    ).toBe(true);
    expect(validateContract('CombatEvent', launch)).toBe(true);
    expect(validateContract('SortieEvent', hit)).toBe(true);
    expect(validateContract('CombatSnapshot', { ...modernCombat, formatVersion: '1.0.0' })).toBe(false);
    expect(validateContract('SortieSnapshot', { ...sortieSnapshot, combat: modernCombat })).toBe(false);
    expect(validateContract('CombatEvent', { ...launch, formatVersion: '1.0.0' })).toBe(false);
    expect(validateContract('CombatEvent', { ...hit, formatVersion: '1.0.0' })).toBe(false);
    expect(validateContract('CombatEvent', { ...launch, projectileId: null })).toBe(false);
    expect(validateContract('CombatEvent', { ...hit, projectileId: null })).toBe(false);
    expect(validateContract('CombatEvent', { ...hit, shooterId: undefined })).toBe(false);
  });

  it.each([{ projectiles: [] }, { projectiles: combatSnapshot.projectiles }])(
    'accepts a modern snapshot before hostile launch (%#)',
    ({ projectiles }) => {
      const modernCombat = { ...combatSnapshot, formatVersion: HOSTILE_COMBAT_FORMAT_VERSION, projectiles };
      expect(validateContract('CombatSnapshot', modernCombat)).toBe(true);
      expect(
        validateContract('SortieSnapshot', {
          ...sortieSnapshot,
          formatVersion: HOSTILE_COMBAT_FORMAT_VERSION,
          combat: modernCombat,
        }),
      ).toBe(true);
      expect(validateContract('SortieSnapshot', { ...sortieSnapshot, combat: modernCombat })).toBe(false);
    },
  );

  it('retains the published legacy payloads and rejects cross-format or unknown identities', () => {
    expect(validateContract('CombatSnapshot', combatSnapshot)).toBe(true);
    expect(validateContract('SortieSnapshot', sortieSnapshot)).toBe(true);
    expect(validateContract('CombatEvent', weaponFired)).toBe(true);
    expect(validateContract('CombatEvent', impact)).toBe(true);
    expect(validateContract('SortieSnapshot', { ...sortieSnapshot, formatVersion: '2.0.0' })).toBe(false);
    expect(validateContract('CombatEvent', { ...weaponFired, formatVersion: '2.0.0' })).toBe(false);
    expect(validateContract('ProjectileSnapshot', { ...hostileShot('sam'), kind: 'unknown-weapon' })).toBe(
      false,
    );
    expect(validateContract('CombatSnapshot', { ...combatSnapshot, formatVersion: '3.0.0' })).toBe(false);
  });
});
