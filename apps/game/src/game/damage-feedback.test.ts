import type { SortieEvent } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { DamageFeedbackPolicy, PlayerDamageFeedback } from './damage-feedback.js';

const PLAYER_ID = 'pilot-one';

function damageEvent(
  overrides: Partial<Extract<SortieEvent, { type: 'damage-applied' }>> = {},
): Extract<SortieEvent, { type: 'damage-applied' }> {
  return {
    formatVersion: '1.0.0',
    tick: 7,
    sequence: 0,
    eventId: 'player-hit',
    type: 'damage-applied',
    targetId: PLAYER_ID,
    amount: 12,
    armorRemaining: 88,
    ...overrides,
  };
}

describe('player damage feedback policy', () => {
  it('reacts only to positive authoritative damage for the player', () => {
    const feedback = new DamageFeedbackPolicy();

    feedback.consumeEvents(
      [
        damageEvent({ eventId: 'enemy-hit', targetId: 'turret-one', amount: 40 }),
        damageEvent({ eventId: 'zero-hit', amount: 0 }),
        damageEvent({ eventId: 'player-hit', amount: 12 }),
      ],
      PLAYER_ID,
    );

    expect(feedback.intensity).toBeCloseTo(0.24);
  });

  it('accumulates rapid hits without exceeding the presentation cap', () => {
    const feedback = new DamageFeedbackPolicy();

    feedback.consumeEvents(
      Array.from({ length: 10 }, (_, index) =>
        damageEvent({ eventId: `hit-${index}`, sequence: index, amount: 100 }),
      ),
      PLAYER_ID,
    );

    expect(feedback.intensity).toBe(0.72);
  });

  it('decays only during active play, clears for terminal states, and can reset explicitly', () => {
    const feedback = new DamageFeedbackPolicy();
    feedback.consumeEvents([damageEvent({ amount: 20 })], PLAYER_ID);

    feedback.advance(0.25, 'paused');
    expect(feedback.intensity).toBeCloseTo(0.4);

    feedback.advance(0.25, 'active');
    expect(feedback.intensity).toBeCloseTo(0.25);

    feedback.advance(0.25, 'terminal');
    expect(feedback.intensity).toBe(0);

    feedback.consumeEvents([damageEvent({ amount: 20 })], PLAYER_ID);
    feedback.reset();
    expect(feedback.intensity).toBe(0);
  });

  it('ignores invalid or non-positive frame deltas', () => {
    const feedback = new DamageFeedbackPolicy();
    feedback.consumeEvents([damageEvent({ amount: 20 })], PLAYER_ID);

    feedback.advance(Number.NaN, 'active');
    feedback.advance(Number.POSITIVE_INFINITY, 'active');
    feedback.advance(-1, 'active');

    expect(feedback.intensity).toBeCloseTo(0.4);
  });
});

describe('player damage feedback adapter', () => {
  it('limits opacity for reduced motion and clears terminal feedback', () => {
    const element = { style: { opacity: '' } } as HTMLElement;
    const feedback = new PlayerDamageFeedback(element, () => true);
    feedback.consumeEvents([damageEvent({ amount: 100 }), damageEvent({ amount: 100 })], PLAYER_ID);
    expect(Number(element.style.opacity)).toBeCloseTo(0.38);
    feedback.update(0.2, 'paused');
    expect(Number(element.style.opacity)).toBeCloseTo(0.38);
    feedback.update(0, 'terminal');
    expect(Number(element.style.opacity)).toBe(0);
  });
});
