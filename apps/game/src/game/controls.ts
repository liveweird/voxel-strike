import type { FlightInput, WorldVector2 } from '@voxel-strike/contracts';
import {
  DEFAULT_CONTROLLER_DEADZONE_PERCENT,
  type ControllerDeadzonePreferences,
  type ControllerDiagnostics,
} from './controller-preferences';

const GAMEPAD_DEADZONE = DEFAULT_CONTROLLER_DEADZONE_PERCENT / 100;
const GAMEPAD_START_BUTTON = 9;
const GAMEPAD_WEAPON_CYCLE_BUTTON = 12;
const GAMEPLAY_GAMEPAD_BUTTONS = [0, 1, 2, 4, 6, 7] as const;
const ACTIVE_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'Space',
  'KeyE',
  'KeyC',
  'Escape',
  'KeyP',
  'KeyR',
]);

export interface CameraBasis {
  right: WorldVector2;
  forward: WorldVector2;
}

export interface FlightControlCallbacks {
  onPause: () => void;
  onRestart: () => void;
  onControllerLost: () => void;
  supportsWeaponCycle?: () => boolean;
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

/** A keyboard action pulse remains pending until exactly one simulation tick consumes it. */
export class ActionPressTracker {
  #down = false;
  #pending = false;

  press(repeat = false): void {
    if (repeat || this.#down) return;
    this.#down = true;
    this.#pending = true;
  }

  release(): void {
    this.#down = false;
  }

  consume(): true | undefined {
    if (!this.#pending) return undefined;
    this.#pending = false;
    return true;
  }

  clear(): void {
    this.#down = false;
    this.#pending = false;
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
  readonly #countermeasureKey = new ActionPressTracker();
  readonly #weaponCycle = new ActionPressTracker();
  readonly #gamepadWeaponCycle = new ActionPressTracker();
  readonly #diagnosticListeners = new Set<(diagnostics: ControllerDiagnostics) => void>();
  #pointerPosition: { x: number; y: number } | undefined;
  #aimSource: 'pointer' | 'gamepad' | 'none' = 'none';
  #lastAimDevice: 'pointer' | 'gamepad' | undefined;
  #moveDeadzone = GAMEPAD_DEADZONE;
  #aimDeadzone = GAMEPAD_DEADZONE;
  #activeGameplayGamepad: string | undefined;
  #controllerLossPending = false;
  #diagnostics: ControllerDiagnostics = {
    connected: false,
    moveMagnitude: 0,
    aimMagnitude: 0,
    lossPending: false,
  };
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
    canvas.addEventListener('pointerenter', this.#onPointerMove);
    canvas.addEventListener('pointerleave', this.#onPointerLeave);
    canvas.addEventListener('contextmenu', this.#onContextMenu);
    canvas.addEventListener('blur', this.#onCanvasBlur);
  }

  get pointerPosition(): { x: number; y: number } | undefined {
    return this.#pointerPosition ? { ...this.#pointerPosition } : undefined;
  }

  get aimSource(): 'pointer' | 'gamepad' | 'none' {
    return this.#aimSource;
  }

  setControllerDeadzones(preferences: ControllerDeadzonePreferences): void {
    this.#moveDeadzone = preferences.movePercent / 100;
    this.#aimDeadzone = preferences.aimPercent / 100;
  }

  subscribeControllerDiagnostics(
    listener: (diagnostics: ControllerDiagnostics) => void,
    signal: AbortSignal,
  ): void {
    if (signal.aborted) return;
    this.#diagnosticListeners.add(listener);
    listener(this.#diagnostics);
    signal.addEventListener('abort', () => this.#diagnosticListeners.delete(listener), { once: true });
  }

  /** Clear the disconnect explanation only after the player explicitly resumes. */
  acknowledgeControllerLoss(): void {
    if (!this.#controllerLossPending) return;
    this.#controllerLossPending = false;
    this.#publishDiagnostics({ ...this.#diagnostics, lossPending: false });
  }

  /** Begin a fresh flight without carrying controller ownership or a prior loss notice. */
  resetControllerActivity(): void {
    this.#activeGameplayGamepad = undefined;
    this.#controllerLossPending = false;
    this.#gamepadActions.reset();
    this.#publishDiagnostics({ ...this.#diagnostics, lossPending: false });
  }

  sample(basis: CameraBasis, pointerAim?: WorldVector2, preserveAimDevice = false): FlightInput {
    const keyboardMove = normalizeVector({
      x: Number(this.#keys.has('KeyD')) - Number(this.#keys.has('KeyA')),
      z: Number(this.#keys.has('KeyW')) - Number(this.#keys.has('KeyS')),
    });
    const gamepad =
      document.visibilityState === 'visible' && document.hasFocus()
        ? selectPreferredGamepad(getStandardGamepads(), this.#activeGameplayGamepad)
        : undefined;
    const gamepadMove = gamepad
      ? applyRadialDeadzone({ x: gamepad.axes[0] ?? 0, z: -(gamepad.axes[1] ?? 0) }, this.#moveDeadzone)
      : { x: 0, z: 0 };
    const localMove = normalizeVector({
      x: keyboardMove.x + gamepadMove.x,
      z: keyboardMove.z + gamepadMove.z,
    });
    const suppressGamepadButtons = this.#gamepadActions.suppressGameplayButtons;

    const stickAim = gamepad
      ? cameraRelativeVector(
          applyRadialDeadzone({ x: gamepad.axes[2] ?? 0, z: -(gamepad.axes[3] ?? 0) }, this.#aimDeadzone),
          basis,
        )
      : { x: 0, z: 0 };
    let aim = stickAim;
    this.#aimSource = stickAim.x !== 0 || stickAim.z !== 0 ? 'gamepad' : 'none';
    if (this.#aimSource === 'gamepad') this.#lastAimDevice = 'gamepad';
    if (preserveAimDevice && this.#lastAimDevice === 'gamepad') this.#aimSource = 'gamepad';
    if (this.#aimSource === 'none' && pointerAim) {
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

  /** Consume the next edge-triggered countermeasure request at the fixed-tick boundary. */
  consumeCountermeasure(): true | undefined {
    return this.#countermeasureKey.consume();
  }

  /** Consume a single cycle request at the fixed-tick boundary even if both devices request one. */
  consumeWeaponCycle(): boolean {
    const keyboard = this.#weaponCycle.consume();
    const gamepad = this.#gamepadWeaponCycle.consume();
    return keyboard === true || gamepad === true;
  }

  /** Poll once per rendered frame, including while simulation is paused. */
  pollGamepadActions(): void {
    if (this.#disposed || document.visibilityState !== 'visible' || !document.hasFocus()) {
      this.#gamepadActions.disarmPause();
      return;
    }
    const gamepads = getStandardGamepads();
    if (
      this.#activeGameplayGamepad !== undefined &&
      !gamepads.some((gamepad) => gamepadIdentity(gamepad) === this.#activeGameplayGamepad)
    ) {
      this.#activeGameplayGamepad = undefined;
      this.#controllerLossPending = true;
      this.#gamepadActions.poll(undefined);
      this.#gamepadWeaponCycle.clear();
      this.#callbacks.onControllerLost();
      this.#publishDiagnostics({
        connected: false,
        moveMagnitude: 0,
        aimMagnitude: 0,
        lossPending: true,
      });
      return;
    }
    const gamepad = selectPreferredGamepad(gamepads, this.#activeGameplayGamepad);
    const moveMagnitude = gamepad ? Math.min(1, Math.hypot(gamepad.axes[0] ?? 0, gamepad.axes[1] ?? 0)) : 0;
    const aimMagnitude = gamepad ? Math.min(1, Math.hypot(gamepad.axes[2] ?? 0, gamepad.axes[3] ?? 0)) : 0;
    this.#publishDiagnostics({
      connected: gamepad !== undefined,
      moveMagnitude,
      aimMagnitude,
      lossPending: this.#controllerLossPending,
    });
    const weaponCyclePressed =
      this.#callbacks.supportsWeaponCycle?.() === true &&
      isGamepadButtonDown(gamepad, GAMEPAD_WEAPON_CYCLE_BUTTON);
    const gameplayPressed =
      weaponCyclePressed || GAMEPLAY_GAMEPAD_BUTTONS.some((index) => isGamepadButtonDown(gamepad, index));
    const pausePressed = isGamepadButtonDown(gamepad, GAMEPAD_START_BUTTON);
    const pauseRequested = this.#gamepadActions.poll(
      gamepad
        ? {
            id: gamepad.id,
            index: gamepad.index,
            mapping: gamepad.mapping,
            pausePressed,
            gameplayPressed,
          }
        : undefined,
    );
    if (!weaponCyclePressed) this.#gamepadWeaponCycle.release();
    else if (!this.#gamepadActions.suppressGameplayButtons) this.#gamepadWeaponCycle.press();
    if (
      gamepad &&
      (moveMagnitude > this.#moveDeadzone ||
        aimMagnitude > this.#aimDeadzone ||
        (gameplayPressed && !this.#gamepadActions.suppressGameplayButtons) ||
        pauseRequested)
    ) {
      this.#activeGameplayGamepad = gamepadIdentity(gamepad);
    }
    if (pauseRequested) this.#callbacks.onPause();
  }

  clear(): void {
    this.#keys.clear();
    this.#mouseButtons.clear();
    this.#pointerPosition = undefined;
    this.#aimSource = 'none';
    this.#lastAimDevice = undefined;
    this.#gamepadActions.disarmPause();
    this.#countermeasureKey.clear();
    this.#weaponCycle.clear();
    this.#gamepadWeaponCycle.clear();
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
    this.#canvas.removeEventListener('pointerenter', this.#onPointerMove);
    this.#canvas.removeEventListener('pointerleave', this.#onPointerLeave);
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
    const cycle = event.code === 'KeyV' && this.#callbacks.supportsWeaponCycle?.() === true;
    if (document.activeElement !== this.#canvas || (!cycle && !ACTIVE_KEYS.has(event.code))) return;
    if (
      (cycle || event.code === 'KeyC') &&
      (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
    ) {
      return;
    }
    event.preventDefault();

    if (cycle) {
      this.#weaponCycle.press(event.repeat);
      return;
    }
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
    if (event.code === 'KeyC') {
      this.#countermeasureKey.press(event.repeat);
      return;
    }
    this.#keys.add(event.code);
  };

  readonly #onKeyUp = (event: KeyboardEvent): void => {
    if (event.code === 'KeyV') {
      this.#weaponCycle.release();
      return;
    }
    if (event.code === 'KeyC') {
      this.#countermeasureKey.release();
      if (document.activeElement === this.#canvas) event.preventDefault();
      return;
    }
    if (!this.#keys.delete(event.code)) return;
    event.preventDefault();
  };

  readonly #onPointerDown = (event: PointerEvent): void => {
    if (document.elementFromPoint(event.clientX, event.clientY) !== this.#canvas) {
      this.#clearPointerInput();
      return;
    }
    this.#canvas.focus({ preventScroll: true });
    this.#mouseButtons.add(event.button);
    this.#updatePointerPosition(event);
    event.preventDefault();
  };

  readonly #onPointerMove = (event: PointerEvent): void => {
    // Pointer capture can keep routing a held drag to the canvas without firing pointerleave.
    if (document.elementFromPoint(event.clientX, event.clientY) !== this.#canvas) {
      this.#clearPointerInput();
      return;
    }
    this.#updatePointerPosition(event);
  };

  readonly #onPointerLeave = (): void => {
    this.#clearPointerInput();
  };

  readonly #onPointerUp = (event: PointerEvent): void => {
    this.#mouseButtons.delete(event.button);
  };

  readonly #onPointerCancel = (): void => {
    this.#clearPointerInput();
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
    this.#lastAimDevice = 'pointer';
  }

  #clearPointerInput(): void {
    this.#mouseButtons.clear();
    this.#pointerPosition = undefined;
    this.#aimSource = 'none';
  }

  #publishDiagnostics(diagnostics: ControllerDiagnostics): void {
    if (
      diagnostics.connected === this.#diagnostics.connected &&
      diagnostics.moveMagnitude === this.#diagnostics.moveMagnitude &&
      diagnostics.aimMagnitude === this.#diagnostics.aimMagnitude &&
      diagnostics.lossPending === this.#diagnostics.lossPending
    ) {
      return;
    }
    this.#diagnostics = diagnostics;
    for (const listener of this.#diagnosticListeners) listener(diagnostics);
  }
}

function normalizeVector(input: WorldVector2): WorldVector2 {
  const magnitude = Math.hypot(input.x, input.z);
  if (magnitude === 0 || magnitude <= 1) return { x: input.x, z: input.z };
  return { x: input.x / magnitude, z: input.z / magnitude };
}

function getStandardGamepads(): Gamepad[] {
  if (typeof navigator.getGamepads !== 'function') return [];
  try {
    return [...navigator.getGamepads()].filter(
      (gamepad): gamepad is Gamepad => gamepad?.connected === true && gamepad.mapping === 'standard',
    );
  } catch {
    return [];
  }
}

/** Use the first connected standard-layout controller for both actions and flight input. */
export function selectActiveStandardGamepad(gamepads: readonly (Gamepad | null)[]): Gamepad | undefined {
  return gamepads.find((gamepad) => gamepad?.connected && gamepad.mapping === 'standard') ?? undefined;
}

function gamepadIdentity(state: Pick<GamepadActionState, 'index' | 'id' | 'mapping'>): string {
  return `${state.index}\0${state.id}\0${state.mapping}`;
}

function selectPreferredGamepad(
  gamepads: readonly Gamepad[],
  preferredIdentity: string | undefined,
): Gamepad | undefined {
  return gamepads.find((gamepad) => gamepadIdentity(gamepad) === preferredIdentity) ?? gamepads[0];
}

function isGamepadButtonDown(gamepad: Gamepad | undefined, index: number): boolean {
  const button = gamepad?.buttons[index];
  return button?.pressed === true || (button?.value ?? 0) > 0.5;
}
