import type { SortieAudio } from './sortie-audio';

const PREFERENCES_KEY = 'voxel-strike-audio-v1';

interface AudioPreferences {
  muted: boolean;
  volume: number;
}

const DEFAULT_PREFERENCES: Readonly<AudioPreferences> = { muted: false, volume: 0.65 };
const ACTIVATION_TIMEOUT_MS = 1_500;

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
  mute: HTMLInputElement,
  signal: AbortSignal,
): void {
  const preferences = readPreferences();
  audio.setVolume(preferences.volume);
  audio.setMuted(preferences.muted);
  let activation: 'idle' | 'pending' | 'failed' = 'idle';
  let activationAttempt = 0;
  let activationTimeout: ReturnType<typeof setTimeout> | undefined;

  function update(): void {
    if (audio.muted) {
      toggle.textContent = 'Sound off';
      toggle.setAttribute('aria-pressed', 'false');
      toggle.dataset.audioStatus = 'muted';
      toggle.title = 'Enable game sound';
    } else if (audio.isUnlocked) {
      activation = 'idle';
      toggle.textContent = 'Sound on';
      toggle.setAttribute('aria-pressed', 'true');
      toggle.dataset.audioStatus = 'running';
      toggle.title = 'Mute game sound';
    } else {
      toggle.removeAttribute('aria-pressed');
      if (activation === 'pending') {
        toggle.textContent = 'Starting sound';
        toggle.dataset.audioStatus = 'starting';
        toggle.title = 'Waiting for the browser to start game sound';
      } else if (activation === 'failed') {
        toggle.textContent = 'Retry sound';
        toggle.dataset.audioStatus = 'unavailable';
        toggle.title = 'Sound could not start. Select Retry sound or use another flight input.';
      } else {
        toggle.textContent = 'Start sound';
        toggle.dataset.audioStatus = 'locked';
        toggle.title = 'Select Start sound or use a flight input to enable game sound';
      }
    }
    toggle.setAttribute('aria-label', toggle.textContent ?? 'Sound');
    volume.value = String(Math.round(audio.volume * 100));
    mute.checked = audio.muted;
  }

  function persist(): void {
    try {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ muted: audio.muted, volume: audio.volume }));
    } catch {
      // Preferences are optional and cannot prevent flight or saving.
    }
  }

  function unlock(): void {
    if (signal.aborted || audio.muted || audio.isUnlocked || activation === 'pending') return;
    const attempt = ++activationAttempt;
    activation = 'pending';
    update();
    activationTimeout = setTimeout(() => {
      if (signal.aborted || attempt !== activationAttempt || activation !== 'pending') return;
      activation = 'failed';
      update();
    }, ACTIVATION_TIMEOUT_MS);
    void audio
      .unlock()
      .then(() => {
        if (signal.aborted || attempt !== activationAttempt) return;
        clearTimeout(activationTimeout);
        activationTimeout = undefined;
        activation = audio.isUnlocked ? 'idle' : 'failed';
        update();
      })
      .catch(() => {
        if (signal.aborted || attempt !== activationAttempt) return;
        clearTimeout(activationTimeout);
        activationTimeout = undefined;
        activation = 'failed';
        update();
      });
  }

  canvas.addEventListener('pointerdown', unlock, { signal });
  canvas.addEventListener('keydown', unlock, { signal });
  signal.addEventListener(
    'abort',
    () => {
      activationAttempt += 1;
      clearTimeout(activationTimeout);
      activationTimeout = undefined;
    },
    { once: true },
  );
  toggle.addEventListener(
    'click',
    () => {
      if (!audio.muted && !audio.isUnlocked) {
        unlock();
        return;
      }
      audio.setMuted(!audio.muted);
      persist();
      update();
      if (!audio.muted) unlock();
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
  mute.addEventListener(
    'change',
    () => {
      audio.setMuted(mute.checked);
      persist();
      update();
      if (!audio.muted) unlock();
    },
    { signal },
  );
  update();
}
