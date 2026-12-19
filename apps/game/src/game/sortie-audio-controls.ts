import type { SortieAudio } from './sortie-audio';

const PREFERENCES_KEY = 'voxel-strike-audio-v1';

interface AudioPreferences {
  muted: boolean;
  volume: number;
}

const DEFAULT_PREFERENCES: Readonly<AudioPreferences> = { muted: false, volume: 0.65 };

function readPreferences(): AudioPreferences {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? 'null');
    if (
      typeof stored === 'object' &&
      stored !== null &&
      'muted' in stored &&
      'volume' in stored &&
      typeof stored.muted === 'boolean' &&
      typeof stored.volume === 'number' &&
      Number.isFinite(stored.volume) &&
      stored.volume >= 0 &&
      stored.volume <= 1
    ) {
      return { muted: stored.muted, volume: stored.volume };
    }
  } catch {
    // Audio remains usable when browser preferences are unavailable.
  }
  return { ...DEFAULT_PREFERENCES };
}

/** Local audio preferences and trusted-gesture activation, independent of sortie persistence. */
export function connectAudioControls(
  audio: SortieAudio,
  canvas: HTMLCanvasElement,
  toggle: HTMLButtonElement,
  volume: HTMLInputElement,
  signal: AbortSignal,
): void {
  const preferences = readPreferences();
  audio.setVolume(preferences.volume);
  audio.setMuted(preferences.muted);

  function update(): void {
    toggle.textContent = audio.muted ? 'Sound off' : 'Sound on';
    toggle.setAttribute('aria-pressed', String(!audio.muted));
    toggle.dataset.audioStatus = audio.muted ? 'muted' : audio.isUnlocked ? 'running' : 'locked';
    toggle.title = audio.muted
      ? 'Enable game sound'
      : audio.isUnlocked
        ? 'Mute game sound'
        : 'Sound starts with a flight input';
    volume.value = String(Math.round(audio.volume * 100));
  }

  function persist(): void {
    try {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ muted: audio.muted, volume: audio.volume }));
    } catch {
      // Preferences are optional and cannot prevent flight or saving.
    }
  }

  function unlock(): void {
    if (signal.aborted || audio.muted || audio.isUnlocked) return;
    void audio
      .unlock()
      .then(() => {
        if (!signal.aborted) update();
      })
      .catch(() => {
        if (!signal.aborted) {
          toggle.dataset.audioStatus = 'unavailable';
          toggle.title = 'Sound could not start. Try another flight input.';
        }
      });
  }

  canvas.addEventListener('pointerdown', unlock, { signal });
  canvas.addEventListener('keydown', unlock, { signal });
  toggle.addEventListener(
    'click',
    () => {
      audio.setMuted(!audio.muted);
      persist();
      update();
      unlock();
    },
    { signal },
  );
  volume.addEventListener(
    'input',
    () => {
      audio.setVolume(volume.valueAsNumber / 100);
      persist();
      update();
    },
    { signal },
  );
  update();
}
