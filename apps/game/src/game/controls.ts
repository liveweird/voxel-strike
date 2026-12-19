import type { FlightInput, WorldVector2 } from '@voxel-strike/contracts';

const GAMEPAD_DEADZONE = 0.18;
const GAMEPAD_START_BUTTON = 9;
const GAMEPLAY_GAMEPAD_BUTTONS = [0, 1, 2, 4, 6, 7] as const;
const ACTIVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyE', 'Escape', 'KeyP', 'KeyR']);

export interface CameraBasis {
  right: WorldVector2;
  forward: WorldVector2;
}

export interface FlightControlCallbacks {
  onPause: () => void;
  onRestart: () => void;
}

export interface GamepadActionState {
  readonly id: string;
  readonly index: number;
  readonly mapping: Gamepad['mapping'];
  readonly pausePressed: boolean;
  readonly gameplayPressed: boolean;
}

/**
 * Edge detector for actions polled from the render loop. A newly observed controller
 * must report Start released before it can pause, and gameplay buttons held across a
 * pause remain suppressed until they are released.
 */
export class GamepadActionTracker {
  #activeIdentity: string | undefined;
  #pauseDown = false;
  #pauseArmed = false;
  #suppressGameplayButtons = false;

  get suppressGameplayButtons(): boolean {
    return this.#suppressGameplayButtons;
  }

  poll(state: GamepadActionState | undefined): boolean {
    if (state === undefined) {
      this.reset();
      return false;
    }

    const identity = gamepadIdentity(state);
    if (identity !== this.#activeIdentity) {
      this.#activeIdentity = identity;
      this.#pauseDown = state.pausePressed;
      this.#pauseArmed = !state.pausePressed;
      this.#suppressGameplayButtons = state.gameplayPressed;
      return false;
    }

    if (!state.gameplayPressed) this.#suppressGameplayButtons = false;
    const pauseRequested =
      state.mapping === 'standard' && state.pausePressed && !this.#pauseDown && this.#pauseArmed;
    if (!state.pausePressed) this.#pauseArmed = true;
    this.#pauseDown = state.pausePressed;
    if (pauseRequested) this.#suppressGameplayButtons = true;
    return pauseRequested;
  }

  reset(): void {
    this.#activeIdentity = undefined;
    this.#pauseDown = false;
    this.#pauseArmed = false;
    this.#suppressGameplayButtons = false;
  }

  /** Require a fresh release without dropping the held-action safety latch. */
  disarmPause(): void {
    this.#activeIdentity = undefined;
    this.#pauseDown = false;
    this.#pauseArmed = false;
  }
}

/** Preserve keyboard navigation and native shortcuts inside paused form controls. */
export function isFormControlTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  );
}

/** Converts a camera-local X/Z input into a normalized world-space X/Z vector. */
export function cameraRelativeVector(input: WorldVector2, basis: CameraBasis): WorldVector2 {
  return normalizeVector({
    x: basis.right.x * input.x + basis.forward.x * input.z,
    z: basis.right.z * input.x + basis.forward.z * input.z,
  });
}

/** Applies a radial deadzone while preserving the stick direction and full output range. */
export function applyRadialDeadzone(input: WorldVector2, deadzone = GAMEPAD_DEADZONE): WorldVector2 {
  const clampedDeadzone = Math.min(Math.max(deadzone, 0), 0.99);
  const magnitude = Math.hypot(input.x, input.z);
  if (magnitude <= clampedDeadzone || magnitude === 0) return { x: 0, z: 0 };

  const scaledMagnitude = Math.min(1, (magnitude - clampedDeadzone) / (1 - clampedDeadzone));
  const directionScale = scaledMagnitude / magnitude;
  return { x: input.x * directionScale, z: input.z * directionScale };
}

/**
 * Browser input adapter for flight controls. Call `sample` at the simulation input boundary.
 * The canvas receives keyboard focus on pointer down; global browser shortcuts are untouched
 * while the canvas is not focused. `pointerAim`, when supplied, is already in world space.
 */
export class FlightControls {
  readonly #canvas: HTMLCanvasElement;
  readonly #callbacks: FlightControlCallbacks;
  readonly #keys = new Set<string>();
  readonly #mouseButtons = new Set<number>();
  readonly #previousTabIndex: string | null;
  readonly #previousTouchAction: string;
  readonly #gamepadActions = new GamepadActionTracker();
  #pointerPosition: { x: number; y: number } | undefined;
  #aimSource: 'pointer' | 'gamepad' | 'none' = 'none';
  #disposed = false;

  constructor(canvas: HTMLCanvasElement, callbacks: FlightControlCallbacks) {
    this.#canvas = canvas;
    this.#callbacks = callbacks;
    this.#previousTabIndex = canvas.getAttribute('tabindex');
    this.#previousTouchAction = canvas.style.touchAction;
    canvas.tabIndex = 0;
    canvas.style.touchAction = 'none';

    window.addEventListener('keydown', this.#onKeyDown);
    window.addEventListener('keyup', this.#onKeyUp);
    window.addEventListener('pointerup', this.#onPointerUp);
    window.addEventListener('pointercancel', this.#onPointerCancel);
    window.addEventListener('blur', this.#onWindowBlur);
    window.addEventListener('gamepadconnected', this.#onGamepadChange);
    window.addEventListener('gamepaddisconnected', this.#onGamepadChange);
    document.addEventListener('visibilitychange', this.#onVisibilityChange);
    canvas.addEventListener('pointerdown', this.#onPointerDown);
    canvas.addEventListener('pointermove', this.#onPointerMove);
    canvas.addEventListener('contextmenu', this.#onContextMenu);
    canvas.addEventListener('blur', this.#onCanvasBlur);
  }

  get pointerPosition(): { x: number; y: number } | undefined {
    return this.#pointerPosition ? { ...this.#pointerPosition } : undefined;
  }

  get aimSource(): 'pointer' | 'gamepad' | 'none' {
    return this.#aimSource;
  }

  sample(basis: CameraBasis, pointerAim?: WorldVector2): FlightInput {
    const keyboardMove = normalizeVector({
      x: Number(this.#keys.has('KeyD')) - Number(this.#keys.has('KeyA')),
      z: Number(this.#keys.has('KeyW')) - Number(this.#keys.has('KeyS')),
    });
    const gamepad =
      document.visibilityState === 'visible' && document.hasFocus() ? getActiveStandardGamepad() : undefined;
    const gamepadMove = gamepad
      ? applyRadialDeadzone({ x: gamepad.axes[0] ?? 0, z: -(gamepad.axes[1] ?? 0) })
      : { x: 0, z: 0 };
    const localMove = normalizeVector({
      x: keyboardMove.x + gamepadMove.x,
      z: keyboardMove.z + gamepadMove.z,
    });
    const suppressGamepadButtons = this.#gamepadActions.suppressGameplayButtons;

    const stickAim = gamepad
      ? cameraRelativeVector(
          applyRadialDeadzone({ x: gamepad.axes[2] ?? 0, z: -(gamepad.axes[3] ?? 0) }),
          basis,
        )
      : { x: 0, z: 0 };
    let aim = stickAim;
    this.#aimSource = stickAim.x !== 0 || stickAim.z !== 0 ? 'gamepad' : 'none';
    if (stickAim.x === 0 && stickAim.z === 0 && pointerAim) {
      aim = normalizeVector(pointerAim);
      this.#aimSource = 'pointer';
    }

    return {
      move: cameraRelativeVector(localMove, basis),
      aim,
      hover: this.#keys.has('Space') || (!suppressGamepadButtons && isGamepadButtonDown(gamepad, 4)),
      firePrimary:
        this.#mouseButtons.has(0) ||
        (!suppressGamepadButtons && (isGamepadButtonDown(gamepad, 7) || isGamepadButtonDown(gamepad, 0))),
      fireSecondary:
        this.#mouseButtons.has(2) ||
        (!suppressGamepadButtons && (isGamepadButtonDown(gamepad, 6) || isGamepadButtonDown(gamepad, 1))),
      interact: this.#keys.has('KeyE') || (!suppressGamepadButtons && isGamepadButtonDown(gamepad, 2)),
    };
  }

  /** Poll once per rendered frame, including while simulation is paused. */
  pollGamepadActions(): void {
    if (this.#disposed || document.visibilityState !== 'visible' || !document.hasFocus()) {
      this.#gamepadActions.disarmPause();
      return;
    }
    const gamepad = getActiveStandardGamepad();
    const pauseRequested = this.#gamepadActions.poll(
      gamepad
        ? {
            id: gamepad.id,
            index: gamepad.index,
            mapping: gamepad.mapping,
            pausePressed: isGamepadButtonDown(gamepad, GAMEPAD_START_BUTTON),
            gameplayPressed: GAMEPLAY_GAMEPAD_BUTTONS.some((index) => isGamepadButtonDown(gamepad, index)),
          }
        : undefined,
    );
    if (pauseRequested) this.#callbacks.onPause();
  }

  clear(): void {
    this.#keys.clear();
    this.#mouseButtons.clear();
    this.#pointerPosition = undefined;
    this.#aimSource = 'none';
    this.#gamepadActions.disarmPause();
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.clear();
    this.#gamepadActions.reset();

    window.removeEventListener('keydown', this.#onKeyDown);
    window.removeEventListener('keyup', this.#onKeyUp);
    window.removeEventListener('pointerup', this.#onPointerUp);
    window.removeEventListener('pointercancel', this.#onPointerCancel);
    window.removeEventListener('blur', this.#onWindowBlur);
    window.removeEventListener('gamepadconnected', this.#onGamepadChange);
    window.removeEventListener('gamepaddisconnected', this.#onGamepadChange);
    document.removeEventListener('visibilitychange', this.#onVisibilityChange);
    this.#canvas.removeEventListener('pointerdown', this.#onPointerDown);
    this.#canvas.removeEventListener('pointermove', this.#onPointerMove);
    this.#canvas.removeEventListener('contextmenu', this.#onContextMenu);
    this.#canvas.removeEventListener('blur', this.#onCanvasBlur);
    if (this.#previousTabIndex === null) {
      this.#canvas.removeAttribute('tabindex');
    } else {
      this.#canvas.setAttribute('tabindex', this.#previousTabIndex);
    }
    this.#canvas.style.touchAction = this.#previousTouchAction;
  }

  readonly #onKeyDown = (event: KeyboardEvent): void => {
    if (document.activeElement !== this.#canvas || !ACTIVE_KEYS.has(event.code)) return;
    event.preventDefault();

    if (event.code === 'Escape' || event.code === 'KeyP') {
      if (!event.repeat) this.#callbacks.onPause();
      this.clear();
      return;
    }
    if (event.code === 'KeyR') {
      if (!event.repeat) this.#callbacks.onRestart();
      this.clear();
      return;
    }
    this.#keys.add(event.code);
  };

  readonly #onKeyUp = (event: KeyboardEvent): void => {
    if (!this.#keys.delete(event.code)) return;
    event.preventDefault();
  };

  readonly #onPointerDown = (event: PointerEvent): void => {
    this.#canvas.focus({ preventScroll: true });
    this.#mouseButtons.add(event.button);
    this.#updatePointerPosition(event);
    event.preventDefault();
  };

  readonly #onPointerMove = (event: PointerEvent): void => {
    this.#updatePointerPosition(event);
  };

  readonly #onPointerUp = (event: PointerEvent): void => {
    this.#mouseButtons.delete(event.button);
  };

  readonly #onPointerCancel = (): void => {
    this.#mouseButtons.clear();
  };

  readonly #onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  readonly #onCanvasBlur = (): void => {
    this.clear();
  };

  readonly #onGamepadChange = (): void => {
    // Replacement controllers can reuse the same index and model ID between polls.
    this.#gamepadActions.disarmPause();
  };

  readonly #onWindowBlur = (): void => {
    this.clear();
  };

  readonly #onVisibilityChange = (): void => {
    if (document.visibilityState !== 'visible') this.clear();
  };

  #updatePointerPosition(event: PointerEvent): void {
    const bounds = this.#canvas.getBoundingClientRect();
    this.#pointerPosition = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }
}

function normalizeVector(input: WorldVector2): WorldVector2 {
  const magnitude = Math.hypot(input.x, input.z);
  if (magnitude === 0 || magnitude <= 1) return { x: input.x, z: input.z };
  return { x: input.x / magnitude, z: input.z / magnitude };
}

function getActiveStandardGamepad(): Gamepad | undefined {
  if (typeof navigator.getGamepads !== 'function') return undefined;
  return selectActiveStandardGamepad([...navigator.getGamepads()]);
}

/** Use the first connected standard-layout controller for both actions and flight input. */
export function selectActiveStandardGamepad(gamepads: readonly (Gamepad | null)[]): Gamepad | undefined {
  return gamepads.find((gamepad) => gamepad?.connected && gamepad.mapping === 'standard') ?? undefined;
}

function gamepadIdentity(state: GamepadActionState): string {
  return `${state.index}\0${state.id}\0${state.mapping}`;
}

function isGamepadButtonDown(gamepad: Gamepad | undefined, index: number): boolean {
  const button = gamepad?.buttons[index];
  return button?.pressed === true || (button?.value ?? 0) > 0.5;
}
