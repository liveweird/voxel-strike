export const CAMERA_FRAMINGS = ['close', 'standard', 'wide'] as const;
export type CameraFraming = (typeof CAMERA_FRAMINGS)[number];

export const DEFAULT_CAMERA_FRAMING: CameraFraming = 'standard';

const PREFERENCE_KEY = 'voxel-strike-camera-framing-v1';
const HEIGHT_MULTIPLIERS: Readonly<Record<CameraFraming, number>> = Object.freeze({
  close: 0.8,
  standard: 1,
  wide: 1.25,
});

interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isCameraFraming(value: unknown): value is CameraFraming {
  return CAMERA_FRAMINGS.some((framing) => framing === value);
}

export function cameraViewHeight(baseHeight: number, framing: CameraFraming): number {
  return baseHeight * HEIGHT_MULTIPLIERS[framing];
}

export function readCameraFramingPreference(
  storage: PreferenceStorage | undefined = browserStorage(),
): CameraFraming {
  if (!storage) return DEFAULT_CAMERA_FRAMING;
  try {
    const stored = storage.getItem(PREFERENCE_KEY);
    return isCameraFraming(stored) ? stored : DEFAULT_CAMERA_FRAMING;
  } catch {
    return DEFAULT_CAMERA_FRAMING;
  }
}

export function writeCameraFramingPreference(
  framing: CameraFraming,
  storage: PreferenceStorage | undefined = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(PREFERENCE_KEY, framing);
  } catch {
    // Display preferences remain optional when browser storage is unavailable.
  }
}

export function connectCameraFramingControl(
  select: HTMLSelectElement,
  onApplied: (framing: CameraFraming) => void,
  signal: AbortSignal,
  storage: PreferenceStorage | undefined = browserStorage(),
): CameraFraming {
  const initial = readCameraFramingPreference(storage);
  select.value = initial;
  select.addEventListener(
    'change',
    () => {
      const framing = isCameraFraming(select.value) ? select.value : DEFAULT_CAMERA_FRAMING;
      select.value = framing;
      writeCameraFramingPreference(framing, storage);
      onApplied(framing);
    },
    { signal },
  );
  return initial;
}

function browserStorage(): PreferenceStorage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
