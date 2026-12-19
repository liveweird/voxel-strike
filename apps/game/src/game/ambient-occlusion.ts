import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline.js';

const PREFERENCE_KEY = 'voxel-strike-ambient-occlusion-v1';
export const AMBIENT_OCCLUSION_CONFIG = Object.freeze({
  ssaoRatio: 0.5,
  blurRatio: 0.5,
  samples: 12,
  bilateralSamples: 8,
  radius: 1.25,
  totalStrength: 0.9,
  maxZ: 150,
  textureSamples: 1,
});

export type AmbientOcclusionMode = 'on' | 'off' | 'unavailable';

interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** An explicit link override supports repeatable on/off comparisons without changing the saved preference. */
export function readAmbientOcclusionPreference(search: string, storage?: PreferenceStorage): boolean {
  const override = new URLSearchParams(search).get('ao');
  if (override === '0' || override === '1') return override === '1';
  try {
    return storage?.getItem(PREFERENCE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export interface AmbientOcclusion {
  readonly mode: AmbientOcclusionMode;
  readonly requested: boolean;
  dispose(): void;
}

/** One scene-owned postprocess. The scene's prepass is released when its sole consumer is disabled. */
export function connectAmbientOcclusion(
  scene: Scene,
  camera: Camera,
  control: HTMLInputElement,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  search = window.location.search,
  storage = browserStorage(),
): AmbientOcclusion {
  let pipeline: SSAO2RenderingPipeline | undefined;
  let ownsPrepass = false;
  let requested = readAmbientOcclusionPreference(search, storage);
  let available = SSAO2RenderingPipeline.IsSupported;

  function release(): void {
    pipeline?.dispose();
    pipeline = undefined;
    if (ownsPrepass) scene.disablePrePassRenderer();
    ownsPrepass = false;
  }

  function apply(): void {
    if (requested && available && !pipeline) {
      ownsPrepass = !scene.prePassRenderer;
      try {
        pipeline = new SSAO2RenderingPipeline(
          'diorama-ambient',
          scene,
          {
            ssaoRatio: AMBIENT_OCCLUSION_CONFIG.ssaoRatio,
            blurRatio: AMBIENT_OCCLUSION_CONFIG.blurRatio,
          },
          [camera],
        );
        if (!scene.prePassRenderer) throw new Error('Ambient occlusion prepass unavailable.');
        pipeline.samples = AMBIENT_OCCLUSION_CONFIG.samples;
        pipeline.bilateralSamples = AMBIENT_OCCLUSION_CONFIG.bilateralSamples;
        pipeline.radius = AMBIENT_OCCLUSION_CONFIG.radius;
        pipeline.totalStrength = AMBIENT_OCCLUSION_CONFIG.totalStrength;
        pipeline.maxZ = AMBIENT_OCCLUSION_CONFIG.maxZ;
        pipeline.textureSamples = AMBIENT_OCCLUSION_CONFIG.textureSamples;
      } catch {
        release();
        available = false;
      }
    } else if (!requested) {
      release();
    }
    control.checked = pipeline !== undefined;
    control.disabled = !available;
    control.title = available
      ? 'Adds contact and ambient shading'
      : 'Ambient occlusion unavailable on this renderer';
    canvas.dataset.ambientOcclusion = mode();
  }

  function mode(): AmbientOcclusionMode {
    return available ? (pipeline ? 'on' : 'off') : 'unavailable';
  }

  apply();
  control.addEventListener(
    'change',
    () => {
      requested = control.checked;
      apply();
      try {
        storage?.setItem(PREFERENCE_KEY, requested ? 'on' : 'off');
      } catch {
        // Display preferences are optional when browser storage is unavailable.
      }
    },
    { signal },
  );

  return {
    get mode() {
      return mode();
    },
    get requested() {
      return requested;
    },
    dispose: release,
  };
}

function browserStorage(): PreferenceStorage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
