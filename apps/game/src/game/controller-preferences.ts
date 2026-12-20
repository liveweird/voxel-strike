export const DEFAULT_CONTROLLER_DEADZONE_PERCENT = 18;
export const MIN_CONTROLLER_DEADZONE_PERCENT = 5;
export const MAX_CONTROLLER_DEADZONE_PERCENT = 40;
export const CONTROLLER_PREFERENCES_STORAGE_KEY = 'voxel-strike.controller-preferences.v1';

export interface ControllerDeadzonePreferences {
  readonly movePercent: number;
  readonly aimPercent: number;
}

export interface ControllerDiagnostics {
  readonly connected: boolean;
  readonly moveMagnitude: number;
  readonly aimMagnitude: number;
  readonly lossPending: boolean;
}

export interface ControllerCalibrationTarget {
  setControllerDeadzones(preferences: ControllerDeadzonePreferences): void;
  subscribeControllerDiagnostics(
    listener: (diagnostics: ControllerDiagnostics) => void,
    signal: AbortSignal,
  ): void;
}

export interface ControllerCalibrationElements {
  readonly status: HTMLElement;
  readonly moveDeadzone: HTMLInputElement;
  readonly aimDeadzone: HTMLInputElement;
  readonly moveReading: HTMLOutputElement;
  readonly aimReading: HTMLOutputElement;
}

interface StorageReaderWriter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const DEFAULT_PREFERENCES: ControllerDeadzonePreferences = {
  movePercent: DEFAULT_CONTROLLER_DEADZONE_PERCENT,
  aimPercent: DEFAULT_CONTROLLER_DEADZONE_PERCENT,
};

export function readControllerDeadzonePreferences(
  storage: Pick<StorageReaderWriter, 'getItem'>,
): ControllerDeadzonePreferences {
  try {
    const stored = storage.getItem(CONTROLLER_PREFERENCES_STORAGE_KEY);
    if (stored === null) return DEFAULT_PREFERENCES;
    const parsed: unknown = JSON.parse(stored);
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_PREFERENCES;
    const record = parsed as Record<string, unknown>;
    return {
      movePercent: validDeadzonePercent(record.movePercent) ?? DEFAULT_CONTROLLER_DEADZONE_PERCENT,
      aimPercent: validDeadzonePercent(record.aimPercent) ?? DEFAULT_CONTROLLER_DEADZONE_PERCENT,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function writeControllerDeadzonePreferences(
  storage: Pick<StorageReaderWriter, 'setItem'>,
  preferences: ControllerDeadzonePreferences,
): void {
  storage.setItem(CONTROLLER_PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
}

export function connectControllerCalibration(
  target: ControllerCalibrationTarget,
  elements: ControllerCalibrationElements,
  signal: AbortSignal,
  storage?: StorageReaderWriter,
): void {
  const persistence = storage ?? getLocalStorage();
  let preferences = persistence ? readControllerDeadzonePreferences(persistence) : DEFAULT_PREFERENCES;
  let diagnostics: ControllerDiagnostics = {
    connected: false,
    moveMagnitude: 0,
    aimMagnitude: 0,
    lossPending: false,
  };
  const render = (): void => {
    setText(
      elements.moveReading,
      `${preferences.movePercent}% · stick ${Math.round(diagnostics.moveMagnitude * 100)}%`,
    );
    setText(
      elements.aimReading,
      `${preferences.aimPercent}% · stick ${Math.round(diagnostics.aimMagnitude * 100)}%`,
    );
    const status = diagnostics.lossPending
      ? 'Controller disconnected. Flight paused.'
      : diagnostics.connected
        ? 'Controller connected.'
        : 'No standard controller connected.';
    setText(elements.status, status);
  };
  elements.moveDeadzone.value = String(preferences.movePercent);
  elements.aimDeadzone.value = String(preferences.aimPercent);
  target.setControllerDeadzones(preferences);

  const updatePreference = (): void => {
    const next = {
      movePercent: validDeadzonePercent(Number(elements.moveDeadzone.value)) ?? preferences.movePercent,
      aimPercent: validDeadzonePercent(Number(elements.aimDeadzone.value)) ?? preferences.aimPercent,
    };
    preferences = next;
    elements.moveDeadzone.value = String(next.movePercent);
    elements.aimDeadzone.value = String(next.aimPercent);
    target.setControllerDeadzones(next);
    try {
      if (persistence) writeControllerDeadzonePreferences(persistence, next);
    } catch {
      // Storage can be unavailable in private or locked-down browsing contexts.
    }
    render();
  };
  elements.moveDeadzone.addEventListener('input', updatePreference, { signal });
  elements.aimDeadzone.addEventListener('input', updatePreference, { signal });

  target.subscribeControllerDiagnostics((nextDiagnostics) => {
    diagnostics = nextDiagnostics;
    render();
  }, signal);
}

function validDeadzonePercent(value: unknown): number | undefined {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_CONTROLLER_DEADZONE_PERCENT &&
    value <= MAX_CONTROLLER_DEADZONE_PERCENT
    ? value
    : undefined;
}

function setText(element: HTMLElement, value: string): void {
  if (element.textContent !== value) element.textContent = value;
}

function getLocalStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
