import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { connectAmbientOcclusion, readAmbientOcclusionPreference } from './ambient-occlusion';

const pipelineMock = vi.hoisted(() => ({
  supported: true,
  fail: false,
  create: vi.fn(),
  dispose: vi.fn(),
}));
vi.mock('@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline.js', () => ({
  SSAO2RenderingPipeline: class {
    static get IsSupported() {
      return pipelineMock.supported;
    }
    constructor(_name: string, scene: { prePassRenderer?: object }) {
      pipelineMock.create();
      scene.prePassRenderer ??= {};
      if (pipelineMock.fail) throw new Error('test construction failure');
    }
    dispose() {
      pipelineMock.dispose();
    }
  },
}));

describe('ambient occlusion preference', () => {
  it('uses the visual default and stored preference when no comparison override is present', () => {
    expect(readAmbientOcclusionPreference('')).toBe(true);
    expect(readAmbientOcclusionPreference('?ao=invalid', { getItem: () => 'off', setItem: () => {} })).toBe(
      false,
    );
    expect(readAmbientOcclusionPreference('', { getItem: () => 'on', setItem: () => {} })).toBe(true);
  });

  it('uses explicit benchmark overrides independent of persistent settings', () => {
    const stored = { getItem: () => 'off', setItem: () => {} };
    expect(readAmbientOcclusionPreference('?ao=1&seed=42', stored)).toBe(true);
    expect(readAmbientOcclusionPreference('?ao=0', { getItem: () => 'on', setItem: () => {} })).toBe(false);
  });

  it('handles unavailable browser storage', () => {
    expect(
      readAmbientOcclusionPreference('', {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {},
      }),
    ).toBe(true);
  });
});

class FakeControl extends EventTarget {
  checked = false;
  disabled = false;
  title = '';

  toggle(checked: boolean): void {
    this.checked = checked;
    this.dispatchEvent(new Event('change'));
  }
}

function fixture(preExistingPrepass?: object) {
  const scene = {
    prePassRenderer: preExistingPrepass,
    disablePrePassRenderer: vi.fn(() => {
      scene.prePassRenderer = undefined;
    }),
  };
  const control = new FakeControl();
  const canvas = { dataset: {} as Record<string, string> };
  const abort = new AbortController();
  const storage = { getItem: () => null, setItem: vi.fn() };
  const adapter = connectAmbientOcclusion(
    scene as unknown as Scene,
    {} as Camera,
    control as unknown as HTMLInputElement,
    canvas as unknown as HTMLCanvasElement,
    abort.signal,
    '?ao=1',
    storage,
  );
  return { scene, control, canvas, abort, storage, adapter };
}

describe('ambient occlusion scene lifecycle', () => {
  beforeEach(() => {
    pipelineMock.supported = true;
    pipelineMock.fail = false;
    pipelineMock.create.mockClear();
    pipelineMock.dispose.mockClear();
  });

  it('releases its pipeline and owned prepass on every disable and disposal', () => {
    const { scene, control, adapter, abort } = fixture();
    expect(adapter.mode).toBe('on');
    expect(scene.prePassRenderer).toBeDefined();
    control.toggle(false);
    expect(adapter.mode).toBe('off');
    expect(pipelineMock.dispose).toHaveBeenCalledTimes(1);
    expect(scene.disablePrePassRenderer).toHaveBeenCalledTimes(1);
    expect(scene.prePassRenderer).toBeUndefined();
    control.toggle(true);
    expect(adapter.mode).toBe('on');
    expect(pipelineMock.create).toHaveBeenCalledTimes(2);
    abort.abort();
    adapter.dispose();
    adapter.dispose();
    expect(pipelineMock.dispose).toHaveBeenCalledTimes(2);
    expect(scene.disablePrePassRenderer).toHaveBeenCalledTimes(2);
  });

  it('keeps another consumer’s prepass in place', () => {
    const original = {};
    const { scene, control, adapter, abort } = fixture(original);
    control.toggle(false);
    expect(pipelineMock.dispose).toHaveBeenCalledOnce();
    expect(scene.disablePrePassRenderer).not.toHaveBeenCalled();
    expect(scene.prePassRenderer).toBe(original);
    abort.abort();
    adapter.dispose();
  });

  it('falls back when the renderer lacks support or pipeline construction fails', () => {
    pipelineMock.supported = false;
    const unsupported = fixture();
    expect(unsupported.adapter.mode).toBe('unavailable');
    expect(unsupported.control.disabled).toBe(true);
    expect(pipelineMock.create).not.toHaveBeenCalled();
    unsupported.abort.abort();
    unsupported.adapter.dispose();
    pipelineMock.supported = true;
    pipelineMock.fail = true;
    const failed = fixture();
    expect(failed.adapter.mode).toBe('unavailable');
    expect(failed.control.disabled).toBe(true);
    expect(failed.scene.disablePrePassRenderer).toHaveBeenCalledOnce();
    expect(failed.scene.prePassRenderer).toBeUndefined();
    failed.abort.abort();
    failed.adapter.dispose();
  });
});
