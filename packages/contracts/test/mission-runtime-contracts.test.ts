import { describe, expect, it } from 'vitest';

import combatEvent from '../examples/combat-event-weapon-fired.json';
import objectiveCompleted from '../examples/objective-completed.json';
import objectiveProgress from '../examples/objective-progress.json';
import sortieCompleted from '../examples/sortie-completed.json';
import sortieSnapshot from '../examples/sortie-snapshot.json';
import { assertContract, validateContract } from '../src/validation.js';

describe('mission runtime contract examples', () => {
  it('accepts objective progress', () => {
    expect(validateContract('ObjectiveProgress', objectiveProgress)).toBe(true);
  });

  it('accepts an active sortie snapshot', () => {
    expect(validateContract('SortieSnapshot', sortieSnapshot)).toBe(true);
  });

  it('accepts sortie completion as a standalone event', () => {
    expect(validateContract('SortieCompleted', sortieCompleted)).toBe(true);
  });

  it.each([combatEvent, objectiveCompleted, sortieCompleted])(
    'accepts SortieEvent variant $type',
    (event) => {
      expect(validateContract('SortieEvent', event)).toBe(true);
    },
  );

  it('accepts success only after every objective and extraction are complete', () => {
    const succeededSnapshot = {
      ...sortieSnapshot,
      objectives: sortieSnapshot.objectives.map((objective) => ({
        ...objective,
        status: 'complete',
        completedCount: objective.requiredCount,
        interactionTicks: objective.requiredInteractionTicks,
      })),
      status: 'succeeded',
      extractionTicks: sortieSnapshot.requiredExtractionTicks,
    };

    expect(validateContract('SortieSnapshot', succeededSnapshot)).toBe(true);
  });

  it('accepts a failed sortie with matching failed combat state', () => {
    expect(
      validateContract('SortieSnapshot', {
        ...sortieSnapshot,
        combat: {
          ...sortieSnapshot.combat,
          status: 'failed',
          failureReason: 'armor-depleted',
        },
        status: 'failed',
      }),
    ).toBe(true);
  });
});

describe('objective progress semantics', () => {
  it('requires a positive completion target', () => {
    expect(validateContract('ObjectiveProgress', { ...objectiveProgress, requiredCount: 0 })).toBe(false);
  });

  it('rejects completed and interaction progress above their required counts', () => {
    expect(
      validateContract('ObjectiveProgress', {
        ...objectiveProgress,
        completedCount: objectiveProgress.requiredCount + 1,
      }),
    ).toBe(false);
    expect(
      validateContract('ObjectiveProgress', {
        ...objectiveProgress,
        interactionTicks: objectiveProgress.requiredInteractionTicks + 1,
      }),
    ).toBe(false);
  });

  it('requires complete status exactly when completedCount reaches requiredCount', () => {
    expect(
      validateContract('ObjectiveProgress', {
        ...objectiveProgress,
        status: 'complete',
        completedCount: objectiveProgress.requiredCount - 1,
      }),
    ).toBe(false);
    expect(
      validateContract('ObjectiveProgress', {
        ...objectiveProgress,
        status: 'pending',
        completedCount: objectiveProgress.requiredCount,
      }),
    ).toBe(false);
  });

  it('requires destroy progress to have no interaction timer', () => {
    const destroyProgress = {
      id: 'disable-radar',
      type: 'destroy',
      status: 'pending',
      completedCount: 0,
      requiredCount: 2,
      interactionTicks: 1,
      requiredInteractionTicks: 0,
    };

    expect(validateContract('ObjectiveProgress', destroyProgress)).toBe(false);
    expect(() => assertContract('ObjectiveProgress', destroyProgress)).toThrow(/interactionTicks/);
  });

  it('only permits scan state on scan progress', () => {
    expect(
      validateContract('ObjectiveProgress', {
        id: 'disable-radar',
        type: 'destroy',
        status: 'pending',
        completedCount: 0,
        requiredCount: 1,
        interactionTicks: 0,
        requiredInteractionTicks: 0,
        scanState: 'ready',
      }),
    ).toBe(false);
  });

  it.each([
    ['captured before the exact duration', 'captured', 'complete', 1, 1],
    ['scanning without progress', 'scanning', 'pending', 0, 0],
    ['scanning at the completion duration', 'scanning', 'pending', 2, 0],
    ['ready at the completion duration', 'ready', 'pending', 2, 0],
    ['lost with retained progress', 'lost', 'pending', 1, 0],
  ] as const)(
    'rejects scan progress that is %s',
    (_label, scanState, status, interactionTicks, completedCount) => {
      expect(
        validateContract('ObjectiveProgress', {
          id: 'observe-radar',
          type: 'scan',
          status,
          completedCount,
          requiredCount: 1,
          interactionTicks,
          requiredInteractionTicks: 2,
          scanState,
        }),
      ).toBe(false);
    },
  );

  it('accepts clamped destroy-structure progress without interaction time', () => {
    expect(
      validateContract('ObjectiveProgress', {
        id: 'demolish-bridge',
        type: 'destroy-structure',
        status: 'pending',
        completedCount: 12,
        requiredCount: 40,
        interactionTicks: 0,
        requiredInteractionTicks: 0,
      }),
    ).toBe(true);
    expect(
      validateContract('ObjectiveProgress', {
        id: 'demolish-bridge',
        type: 'destroy-structure',
        status: 'pending',
        completedCount: 12,
        requiredCount: 40,
        interactionTicks: 1,
        requiredInteractionTicks: 1,
      }),
    ).toBe(false);
  });

  it.each(['out-of-range', 'unframed', 'obstructed', 'unstable', 'ready'] as const)(
    'allows %s scans to retain unfinished progress',
    (scanState) => {
      expect(
        validateContract('ObjectiveProgress', {
          id: 'observe-radar',
          type: 'scan',
          status: 'pending',
          completedCount: 0,
          requiredCount: 1,
          interactionTicks: 1,
          requiredInteractionTicks: 2,
          scanState,
        }),
      ).toBe(true);
    },
  );

  it.each(['rescue', 'retrieve'] as const)(
    'requires %s progress to represent one interactive target',
    (type) => {
      expect(
        validateContract('ObjectiveProgress', {
          ...objectiveProgress,
          type,
          requiredCount: 2,
        }),
      ).toBe(false);
      expect(
        validateContract('ObjectiveProgress', {
          ...objectiveProgress,
          type,
          requiredInteractionTicks: 0,
          interactionTicks: 0,
        }),
      ).toBe(false);
    },
  );

  it('requires interactive completion to match its required hover duration', () => {
    expect(
      validateContract('ObjectiveProgress', {
        ...objectiveProgress,
        status: 'complete',
        completedCount: 1,
        interactionTicks: 0,
      }),
    ).toBe(false);
    expect(
      validateContract('ObjectiveProgress', {
        ...objectiveProgress,
        interactionTicks: objectiveProgress.requiredInteractionTicks,
      }),
    ).toBe(false);
    expect(validateContract('SortieSnapshot', { ...sortieSnapshot, extractionTicks: 1 })).toBe(false);
  });
});

describe('sortie snapshot semantics', () => {
  it('requires a positive extraction duration', () => {
    expect(
      validateContract('SortieSnapshot', {
        ...sortieSnapshot,
        requiredExtractionTicks: 0,
      }),
    ).toBe(false);
  });

  it('rejects duplicate objective identities', () => {
    const invalidSnapshot = {
      ...sortieSnapshot,
      objectives: [...sortieSnapshot.objectives, sortieSnapshot.objectives[0]],
    };

    expect(validateContract('SortieSnapshot', invalidSnapshot)).toBe(false);
    expect(() => assertContract('SortieSnapshot', invalidSnapshot)).toThrow(/duplicate objective/);
  });

  it('rejects extraction progress above its requirement', () => {
    expect(
      validateContract('SortieSnapshot', {
        ...sortieSnapshot,
        extractionTicks: sortieSnapshot.requiredExtractionTicks + 1,
      }),
    ).toBe(false);
  });

  it('rejects success before every objective and extraction are complete', () => {
    expect(validateContract('SortieSnapshot', { ...sortieSnapshot, status: 'succeeded' })).toBe(false);
  });

  it('requires succeeded status once every objective and extraction are complete', () => {
    const invalidSnapshot = {
      ...sortieSnapshot,
      objectives: sortieSnapshot.objectives.map((objective) => ({
        ...objective,
        status: 'complete',
        completedCount: objective.requiredCount,
      })),
      status: 'active',
      extractionTicks: sortieSnapshot.requiredExtractionTicks,
    };

    expect(validateContract('SortieSnapshot', invalidSnapshot)).toBe(false);
  });

  it('requires failed combat exactly when the sortie has failed', () => {
    expect(validateContract('SortieSnapshot', { ...sortieSnapshot, status: 'failed' })).toBe(false);
    expect(
      validateContract('SortieSnapshot', {
        ...sortieSnapshot,
        combat: {
          ...sortieSnapshot.combat,
          status: 'failed',
          failureReason: 'armor-depleted',
        },
      }),
    ).toBe(false);
  });
});
