import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareLargeTerrain } from './large-terrain';

const request = { seed: 8, generatorVersion: '1.60.0' } as const;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Large battlefield planner lifecycle', () => {
  it('leaves synchronous generation available when module workers are blocked', async () => {
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new Error('Workers disabled');
        }
      },
    );
    expect(await prepareLargeTerrain(request)).toBeUndefined();
  });

  it('terminates the planner on cancellation and never falls back to generating a disposed world', async () => {
    const terminate = vi.fn();
    const postMessage = vi.fn();
    vi.stubGlobal(
      'Worker',
      class {
        terminate = terminate;
        postMessage = postMessage;
      },
    );
    const abort = new AbortController();
    const descriptor = { ...request, benchmarkWorldSize: 1024, runtimeOnlyCallback: () => undefined };
    const pending = prepareLargeTerrain(descriptor, abort.signal);
    expect(postMessage).toHaveBeenCalledWith(request);
    abort.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(terminate).toHaveBeenCalledTimes(1);
  });

  it('releases a stalled planner before falling back', async () => {
    vi.useFakeTimers();
    const terminate = vi.fn();
    vi.stubGlobal(
      'Worker',
      class {
        terminate = terminate;
        postMessage = vi.fn();
      },
    );
    const pending = prepareLargeTerrain(request);
    await vi.runAllTimersAsync();
    expect(await pending).toBeUndefined();
    expect(terminate).toHaveBeenCalledTimes(1);
  });

  it('sends an isolated benchmark request without a published generator identity', async () => {
    const postMessage = vi.fn();
    vi.stubGlobal(
      'Worker',
      class {
        postMessage = postMessage;
        terminate() {}
      },
    );
    const abort = new AbortController();
    const fixture = { seed: 8, benchmarkWorldSize: 1024 } as const;
    const pending = prepareLargeTerrain(fixture, abort.signal);
    expect(postMessage).toHaveBeenCalledWith(fixture);
    abort.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
