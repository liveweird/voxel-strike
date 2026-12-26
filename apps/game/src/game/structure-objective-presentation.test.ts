import { describe, expect, it } from 'vitest';

import { structureObjectiveProgressText } from './sortie-hud.js';

describe('structure objective HUD progress', () => {
  it('shows removal percentage while pending and a disabled terminal state', () => {
    expect(
      structureObjectiveProgressText({
        status: 'pending',
        completedCount: 18,
        requiredCount: 36,
      }),
    ).toBe('50%');
    expect(
      structureObjectiveProgressText({
        status: 'complete',
        completedCount: 36,
        requiredCount: 36,
      }),
    ).toBe('Disabled');
  });
});
