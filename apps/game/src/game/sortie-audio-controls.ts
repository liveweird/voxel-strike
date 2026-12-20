import type { AudioMixGroup, AudioMixLevels, SortieAudio } from './sortie-audio';

const PREFERENCES_KEY = 'voxel-strike-audio-v1';

interface AudioPreferences {
  muted: boolean;
  volume: number;
  mixLevels: AudioMixLevels;
}

export interface AudioMixControlElements {
  readonly rotor: HTMLInputElement;
  readonly combat: HTMLInputElement;
  readonly alerts: HTMLInputElement;
  readonly rotorReading: HTMLOutputElement;
  readonly combatReading: HTMLOutputElement;
  readonly alertsReading: HTMLOutputElement;
}

const DEFAULT_PREFERENCES: Readonly<AudioPreferences> = {
  muted: false,
  volume: 0.65,
  mixLevels: { rotor: 1, combat: 1, alerts: 1 },
};
const ACTIVATION_TIMEOUT_MS = 1_500;

function readPreferences(): AudioPreferences {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? 'null');
    if (typeof stored === 'object' && stored !== null) {
      const record = stored as Record<string, unknown>;
      const levels =
        typeof record.mixLevels === 'object' && record.mixLevels !== null
          ? (record.mixLevels as Record<string, unknown>)
          : {};
      return {
        muted: typeof record.muted === 'boolean' ? record.muted : DEFAULT_PREFERENCES.muted,
        volume: validLevel(record.volume) ?? DEFAULT_PREFERENCES.volume,
        mixLevels: {
          rotor: validLevel(levels.rotor) ?? DEFAULT_PREFERENCES.mixLevels.rotor,
          combat: validLevel(levels.combat) ?? DEFAULT_PREFERENCES.mixLevels.combat,
          alerts: validLevel(levels.alerts) ?? DEFAULT_PREFERENCES.mixLevels.alerts,
        },
      };
    }
  } catch {
    // Audio remains usable when browser preferences are unavailable.
  }
  return { ...DEFAULT_PREFERENCES, mixLevels: { ...DEFAULT_PREFERENCES.mixLevels } };
}

function validLevel(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 ? value : undefined;
}

/** Local audio preferences and trusted-gesture activation, independent of sortie persistence. */
export function connectAudioControls(
  audio: SortieAudio,
  canvas: HTMLCanvasElement,
  toggle: HTMLButtonElement,
  volume: HTMLInputElement,
  mute: HTMLInputElement,
  mix: AudioMixControlElements,
  resumeButton: HTMLButtonElement,
  signal: AbortSignal,
): void {
  const preferences = readPreferences();
  audio.setVolume(preferences.volume);
  audio.setMuted(preferences.muted);
  for (const group of AUDIO_MIX_GROUPS) audio.setMixLevel(group, preferences.mixLevels[group]);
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
    for (const group of AUDIO_MIX_GROUPS) {
      const percent = Math.round(audio.mixLevels[group] * 100);
      mix[group].value = String(percent);
      mix[`${group}Reading`].textContent = `${percent}%`;
    }
  }

  function persist(): void {
    try {
      localStorage.setItem(
        PREFERENCES_KEY,
        JSON.stringify({ muted: audio.muted, volume: audio.volume, mixLevels: audio.mixLevels }),
      );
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
  resumeButton.addEventListener('click', unlock, { signal });
  audio.subscribeState(update, signal);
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
  for (const group of AUDIO_MIX_GROUPS) {
    mix[group].addEventListener(
      'input',
      () => {
        audio.setMixLevel(group, mix[group].valueAsNumber / 100);
        persist();
        update();
      },
      { signal },
    );
  }
  update();
}

const AUDIO_MIX_GROUPS = ['rotor', 'combat', 'alerts'] as const satisfies readonly AudioMixGroup[];
