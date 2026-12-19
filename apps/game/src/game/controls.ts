import type { FlightInput, WorldVector2 } from '@voxel-strike/contracts';

const GAMEPAD_DEADZONE = 0.18;
const ACTIVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyE', 'Escape', 'KeyP', 'KeyR']);

export interface CameraBasis {
  right: WorldVector2;
  forward: WorldVector2;
}

export interface FlightControlCallbacks {
  onPause: () => void;
  onRestart: () => void;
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
    const gamepad = getActiveGamepad();
    const gamepadMove = gamepad
      ? applyRadialDeadzone({ x: gamepad.axes[0] ?? 0, z: -(gamepad.axes[1] ?? 0) })
      : { x: 0, z: 0 };
    const localMove = normalizeVector({
      x: keyboardMove.x + gamepadMove.x,
      z: keyboardMove.z + gamepadMove.z,
    });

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
      hover: this.#keys.has('Space') || isGamepadButtonDown(gamepad, 4),
      firePrimary:
        this.#mouseButtons.has(0) || isGamepadButtonDown(gamepad, 7) || isGamepadButtonDown(gamepad, 0),
      fireSecondary:
        this.#mouseButtons.has(2) || isGamepadButtonDown(gamepad, 6) || isGamepadButtonDown(gamepad, 1),
      interact: this.#keys.has('KeyE') || isGamepadButtonDown(gamepad, 2),
    };
  }

  clear(): void {
    this.#keys.clear();
    this.#mouseButtons.clear();
    this.#pointerPosition = undefined;
    this.#aimSource = 'none';
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.clear();

    window.removeEventListener('keydown', this.#onKeyDown);
    window.removeEventListener('keyup', this.#onKeyUp);
    window.removeEventListener('pointerup', this.#onPointerUp);
    window.removeEventListener('pointercancel', this.#onPointerCancel);
    window.removeEventListener('blur', this.#onWindowBlur);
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

function getActiveGamepad(): Gamepad | undefined {
  if (typeof navigator.getGamepads !== 'function') return undefined;
  return [...navigator.getGamepads()].find((gamepad) => gamepad?.connected) ?? undefined;
}

function isGamepadButtonDown(gamepad: Gamepad | undefined, index: number): boolean {
  const button = gamepad?.buttons[index];
  return button?.pressed === true || (button?.value ?? 0) > 0.5;
}
