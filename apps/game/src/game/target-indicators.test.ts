import type { SortieEvent } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import {
  cargoPresentationStatus,
  targetMarkerShouldBeVisible,
  ThreatHealthBarPolicy,
} from './target-indicators.js';

function damageEvent(
  targetId: string,
  overrides: Partial<Extract<SortieEvent, { type: 'damage-applied' }>> = {},
): Extract<SortieEvent, { type: 'damage-applied' }> {
  return {
    formatVersion: '1.0.0',
    tick: 7,
    sequence: 0,
    eventId: `${targetId}-hit`,
    type: 'damage-applied',
    targetId,
    amount: 12,
    armorRemaining: 48,
    ...overrides,
  };
}

describe('enemy health bar visibility policy', () => {
  it('reveals only the damaged target, holds, and then fades it away', () => {
    const policy = new ThreatHealthBarPolicy();

    expect(policy.opacity('ground-threat', 10)).toBe(0);
    policy.consumeEvents([damageEvent('ground-threat')], 10);

    expect(policy.opacity('ground-threat', 12.5)).toBe(1);
    expect(policy.opacity('air-threat', 12.5)).toBe(0);
    expect(policy.opacity('ground-threat', 13.25)).toBeCloseTo(0.5);
    expect(policy.opacity('ground-threat', 14)).toBe(0);
  });

  it('refreshes the hold after another hit and ignores zero damage', () => {
    const policy = new ThreatHealthBarPolicy();
    policy.consumeEvents([damageEvent('air-threat')], 2);
    policy.consumeEvents([damageEvent('air-threat', { eventId: 'zero', amount: 0 })], 5);
    expect(policy.opacity('air-threat', 5)).toBeCloseTo(2 / 3);

    policy.consumeEvents([damageEvent('air-threat', { eventId: 'second-hit' })], 5);
    expect(policy.opacity('air-threat', 7.5)).toBe(1);
  });

  it('hides depleted and destroyed targets immediately', () => {
    const policy = new ThreatHealthBarPolicy();
    policy.consumeEvents([damageEvent('ground-threat')], 1);
    policy.consumeEvents([damageEvent('ground-threat', { armorRemaining: 0 })], 2);
    expect(policy.opacity('ground-threat', 2)).toBe(0);

    policy.consumeEvents([damageEvent('air-threat')], 3);
    policy.consumeEvents(
      [
        {
          formatVersion: '1.0.0',
          tick: 8,
          sequence: 1,
          eventId: 'air-destroyed',
          type: 'actor-destroyed',
          targetId: 'air-threat',
        },
      ],
      3,
    );
    expect(policy.opacity('air-threat', 3)).toBe(0);
  });

  it('clears presentation state for restart or restoration', () => {
    const policy = new ThreatHealthBarPolicy();
    policy.consumeEvents([damageEvent('ground-threat')], 4);
    policy.reset();
    expect(policy.opacity('ground-threat', 4)).toBe(0);
  });
});

describe('convoy cargo presentation status', () => {
  const cargo = {
    id: 'supply-convoy-cargo',
    position: { x: 10, y: 2, z: 12 },
    radius: 5,
    collected: false,
    interactionTicks: 0,
  };

  it('distinguishes carrying, available, collected and lost from authoritative state', () => {
    expect(cargoPresentationStatus(45, cargo.id, [])).toBe('carrying');
    expect(cargoPresentationStatus(0, cargo.id, [cargo])).toBe('available');
    expect(cargoPresentationStatus(0, cargo.id, [{ ...cargo, collected: true }])).toBe('collected');
    expect(cargoPresentationStatus(0, cargo.id, [])).toBe('lost');
  });

  it('keeps only terminal cargo cues visible after destruction', () => {
    expect(targetMarkerShouldBeVisible(45, 'carrying')).toBe(true);
    expect(targetMarkerShouldBeVisible(0, 'available')).toBe(true);
    expect(targetMarkerShouldBeVisible(0, 'collected')).toBe(true);
    expect(targetMarkerShouldBeVisible(0, 'lost')).toBe(true);
    expect(targetMarkerShouldBeVisible(0)).toBe(false);
  });
});
