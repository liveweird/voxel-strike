import { describe, expect, it } from 'vitest';
import {
  GamepadActionTracker,
  CountermeasureKeyTracker,
  applyRadialDeadzone,
  cameraRelativeVector,
  selectActiveStandardGamepad,
  type GamepadActionState,
} from './controls';

describe('CountermeasureKeyTracker', () => {
  it('emits one pulse per fresh press and ignores held-key repeats', () => {
    const tracker = new CountermeasureKeyTracker();

    tracker.press();
    tracker.press(true);
    expect(tracker.consume()).toBe(true);
    expect(tracker.consume()).toBeUndefined();
    tracker.press();
    expect(tracker.consume()).toBeUndefined();
    tracker.release();
    tracker.press();
    expect(tracker.consume()).toBe(true);
  });

  it('drops a pending pulse when interaction state is cleared', () => {
    const tracker = new CountermeasureKeyTracker();

    tracker.press();
    tracker.clear();
    expect(tracker.consume()).toBeUndefined();
    tracker.press();
    expect(tracker.consume()).toBe(true);
  });
});

describe('cameraRelativeVector', () => {
  it('maps local movement through the camera basis', () => {
    const result = cameraRelativeVector(
      { x: 0.25, z: 0.75 },
      { right: { x: 0, z: -1 }, forward: { x: 1, z: 0 } },
    );

    expect(result.x).toBeCloseTo(0.75);
    expect(result.z).toBeCloseTo(-0.25);
  });

  it('normalizes diagonal input after conversion', () => {
    const result = cameraRelativeVector({ x: 1, z: 1 }, { right: { x: 1, z: 0 }, forward: { x: 0, z: 1 } });

    expect(Math.hypot(result.x, result.z)).toBeCloseTo(1);
    expect(result.x).toBeCloseTo(Math.SQRT1_2);
    expect(result.z).toBeCloseTo(Math.SQRT1_2);
  });
});

describe('applyRadialDeadzone', () => {
  it('removes input at and inside the deadzone', () => {
    expect(applyRadialDeadzone({ x: 0.1, z: 0.1 }, 0.2)).toEqual({ x: 0, z: 0 });
    expect(applyRadialDeadzone({ x: 0.2, z: 0 }, 0.2)).toEqual({ x: 0, z: 0 });
  });

  it('rescales the remaining radial range without changing direction', () => {
    const result = applyRadialDeadzone({ x: 0.6, z: 0.8 }, 0.2);

    expect(result.x).toBeCloseTo(0.6);
    expect(result.z).toBeCloseTo(0.8);
    expect(Math.hypot(result.x, result.z)).toBeCloseTo(1);
  });

  it('smoothly scales partial stick input', () => {
    const result = applyRadialDeadzone({ x: 0.6, z: 0 }, 0.2);

    expect(result.x).toBeCloseTo(0.5);
    expect(result.z).toBe(0);
  });
});

const released = {
  id: 'standard-pad',
  index: 0,
  mapping: 'standard',
  pausePressed: false,
  gameplayPressed: false,
} as const satisfies GamepadActionState;

describe('GamepadActionTracker', () => {
  it('emits one pause request per Start press after observing a release', () => {
    const tracker = new GamepadActionTracker();

    expect(tracker.poll(released)).toBe(false);
    expect(tracker.poll({ ...released, pausePressed: true })).toBe(true);
    expect(tracker.poll({ ...released, pausePressed: true })).toBe(false);
    expect(tracker.poll(released)).toBe(false);
    expect(tracker.poll({ ...released, pausePressed: true })).toBe(true);
  });

  it('does not act on Start held while a controller connects', () => {
    const tracker = new GamepadActionTracker();
    const held = { ...released, pausePressed: true };

    expect(tracker.poll(held)).toBe(false);
    expect(tracker.poll(held)).toBe(false);
    expect(tracker.poll(released)).toBe(false);
    expect(tracker.poll(held)).toBe(true);
  });

  it('requires a new edge after disconnecting and reconnecting', () => {
    const tracker = new GamepadActionTracker();

    tracker.poll(released);
    expect(tracker.poll({ ...released, pausePressed: true })).toBe(true);
    expect(tracker.poll(undefined)).toBe(false);
    expect(tracker.poll({ ...released, pausePressed: true })).toBe(false);
    expect(tracker.poll(released)).toBe(false);
    expect(tracker.poll({ ...released, pausePressed: true })).toBe(true);
  });

  it('requires release after clear disarms an already armed controller', () => {
    const tracker = new GamepadActionTracker();

    tracker.poll(released);
    tracker.disarmPause();
    expect(tracker.poll({ ...released, pausePressed: true })).toBe(false);
    expect(tracker.poll({ ...released, pausePressed: true })).toBe(false);
    expect(tracker.poll(released)).toBe(false);
    expect(tracker.poll({ ...released, pausePressed: true })).toBe(true);
  });

  it('keeps held gameplay buttons suppressed when pause arming is cleared', () => {
    const tracker = new GamepadActionTracker();

    tracker.poll(released);
    expect(tracker.poll({ ...released, pausePressed: true, gameplayPressed: true })).toBe(true);
    tracker.disarmPause();
    expect(tracker.suppressGameplayButtons).toBe(true);
    expect(tracker.poll({ ...released, pausePressed: true, gameplayPressed: true })).toBe(false);
    expect(tracker.suppressGameplayButtons).toBe(true);
    tracker.poll(released);
    expect(tracker.suppressGameplayButtons).toBe(false);
  });

  it('treats a different controller at the same browser index as newly connected', () => {
    const tracker = new GamepadActionTracker();

    tracker.poll(released);
    expect(tracker.poll({ ...released, pausePressed: true })).toBe(true);
    const replacement = { ...released, id: 'replacement-pad', pausePressed: true };
    expect(tracker.poll(replacement)).toBe(false);
    expect(tracker.poll({ ...replacement, pausePressed: false })).toBe(false);
    expect(tracker.poll(replacement)).toBe(true);
  });

  it('ignores a nonstandard controller action mapping', () => {
    const tracker = new GamepadActionTracker();
    const nonstandard = {
      ...released,
      mapping: '' as Gamepad['mapping'],
    } satisfies GamepadActionState;

    expect(tracker.poll(nonstandard)).toBe(false);
    expect(tracker.poll({ ...nonstandard, pausePressed: true })).toBe(false);
  });

  it('suppresses held gameplay buttons across a pause until release', () => {
    const tracker = new GamepadActionTracker();

    tracker.poll(released);
    expect(tracker.poll({ ...released, pausePressed: true, gameplayPressed: true })).toBe(true);
    expect(tracker.suppressGameplayButtons).toBe(true);
    expect(tracker.poll({ ...released, gameplayPressed: true })).toBe(false);
    expect(tracker.suppressGameplayButtons).toBe(true);
    expect(tracker.poll(released)).toBe(false);
    expect(tracker.suppressGameplayButtons).toBe(false);
  });

  it('also suppresses buttons held when a controller first appears', () => {
    const tracker = new GamepadActionTracker();

    expect(tracker.poll({ ...released, gameplayPressed: true })).toBe(false);
    expect(tracker.suppressGameplayButtons).toBe(true);
    tracker.poll(released);
    expect(tracker.suppressGameplayButtons).toBe(false);
  });
});

function gamepad(id: string, index: number, mapping: Gamepad['mapping'], connected = true): Gamepad {
  return { id, index, mapping, connected } as Gamepad;
}

describe('selectActiveStandardGamepad', () => {
  it('selects the first connected standard controller from a mixed list', () => {
    const first = gamepad('first-standard', 2, 'standard');
    const second = gamepad('second-standard', 3, 'standard');

    expect(
      selectActiveStandardGamepad([
        gamepad('disconnected', 0, 'standard', false),
        gamepad('unmapped', 1, '' as Gamepad['mapping']),
        first,
        second,
      ]),
    ).toBe(first);
  });

  it('returns undefined without a connected standard controller', () => {
    expect(
      selectActiveStandardGamepad([
        null,
        gamepad('disconnected', 0, 'standard', false),
        gamepad('unmapped', 1, '' as Gamepad['mapping']),
      ]),
    ).toBeUndefined();
  });
});
