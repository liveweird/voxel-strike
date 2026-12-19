export const RENDER_SCALE_PERCENTAGES = [100, 75, 50] as const;
export type RenderScalePercentage = (typeof RENDER_SCALE_PERCENTAGES)[number];

const PREFERENCE_KEY = 'voxel-strike-render-scale-v1';
const DEFAULT_RENDER_SCALE: RenderScalePercentage = 100;

export interface RenderScaleEngine {
  setHardwareScalingLevel(level: number): void;
}

interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isRenderScalePercentage(value: unknown): value is RenderScalePercentage {
  return RENDER_SCALE_PERCENTAGES.some((percentage) => percentage === value);
}

export function readRenderScalePreference(
  storage: PreferenceStorage | undefined = browserStorage(),
): RenderScalePercentage {
  if (!storage) return DEFAULT_RENDER_SCALE;
  try {
    const stored = Number(storage.getItem(PREFERENCE_KEY));
    return isRenderScalePercentage(stored) ? stored : DEFAULT_RENDER_SCALE;
  } catch {
    return DEFAULT_RENDER_SCALE;
  }
}

export function writeRenderScalePreference(
  percentage: RenderScalePercentage,
  storage: PreferenceStorage | undefined = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(PREFERENCE_KEY, String(percentage));
  } catch {
    // Display preferences remain optional when browser storage is unavailable.
  }
}

/** Babylon uses the inverse hardware level, so 50% resolution maps to level 2. */
export function applyRenderScale(engine: RenderScaleEngine, percentage: RenderScalePercentage): void {
  engine.setHardwareScalingLevel(100 / percentage);
}

/**
 * Babylon picking accepts CSS pointer coordinates and applies the engine's hardware scale internally.
 * Keeping this boundary explicit prevents callers from scaling the pointer twice.
 */
export function pointerCoordinatesForPicking(pointer: Readonly<{ x: number; y: number }>): {
  x: number;
  y: number;
} {
  return { x: pointer.x, y: pointer.y };
}

export function connectRenderScaleControl(
  engine: RenderScaleEngine,
  select: HTMLSelectElement,
  onApplied: () => void,
  signal: AbortSignal,
  storage: PreferenceStorage | undefined = browserStorage(),
): RenderScalePercentage {
  const initial = readRenderScalePreference(storage);
  select.value = String(initial);
  applyRenderScale(engine, initial);
  select.addEventListener(
    'change',
    () => {
      const selected = Number(select.value);
      const percentage = isRenderScalePercentage(selected) ? selected : DEFAULT_RENDER_SCALE;
      select.value = String(percentage);
      applyRenderScale(engine, percentage);
      writeRenderScalePreference(percentage, storage);
      onApplied();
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
