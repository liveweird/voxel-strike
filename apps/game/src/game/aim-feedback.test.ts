import type { WorldVector3 } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { previewCannonAim } from './aim-feedback.js';

const config = { cannon: { range: 70 }, defaultAimDistance: 28, muzzleOffsetY: -1 };
const flight = { position: { x: 0, y: 10, z: 0 }, aimRadians: 0 };

function threat(id: string, z: number, radius = 2, armor = 40) {
  return { id, position: { x: 0, y: 9, z }, radius, armor };
}

function terrainAt(distance?: number) {
  return {
    surfaceHeight: () => 0,
    traceTerrain(start: Readonly<WorldVector3>, end: Readonly<WorldVector3>) {
      if (distance === undefined) return undefined;
      const span = Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z);
      if (distance > span) return undefined;
      return {
        distance,
        fraction: distance / span,
        materialId: 1,
        point: { x: start.x, y: start.y, z: start.z + distance },
        normal: { x: 0, y: 1, z: 0 },
        startsInside: false,
        voxel: { x: 0, y: 0, z: Math.floor(distance) },
      };
    },
  };
}

describe('cannon aim preview', () => {
  it('reports a clear shot when the selected live hostile is the first cannon impact', () => {
    expect(
      previewCannonAim(terrainAt(), { flight, threats: [threat('selected', 40)] }, 'selected', config),
    ).toBe('clear');
  });

  it('uses the hostile collision radius at the cannon range boundary', () => {
    expect(
      previewCannonAim(terrainAt(), { flight, threats: [threat('selected', 72, 2)] }, 'selected', config),
    ).toBe('clear');
    expect(
      previewCannonAim(terrainAt(), { flight, threats: [threat('selected', 72.01, 2)] }, 'selected', config),
    ).toBe('out-of-range');
  });

  it('updates the line classification when the aircraft moves across the range boundary', () => {
    const threats = [threat('selected', 72, 2)];
    const origin = { ...flight, position: { ...flight.position, z: -0.1 } };
    expect(previewCannonAim(terrainAt(), { flight: origin, threats }, 'selected', config)).toBe(
      'out-of-range',
    );
    expect(previewCannonAim(terrainAt(), { flight, threats }, 'selected', config)).toBe('clear');
  });

  it.each([
    ['terrain', terrainAt(20), [threat('selected', 40)]],
    ['nearer actor', terrainAt(), [threat('selected', 40), threat('screening', 20)]],
  ])('reports cover when %s is the first cannon impact', (_name, terrain, threats) => {
    expect(previewCannonAim(terrain, { flight, threats }, 'selected', config)).toBe('cover');
  });

  it('reports no cue for an absent or destroyed selection', () => {
    const snapshot = { flight, threats: [threat('destroyed', 40, 2, 0)] };
    expect(previewCannonAim(terrainAt(), snapshot, 'missing', config)).toBeUndefined();
    expect(previewCannonAim(terrainAt(), snapshot, 'destroyed', config)).toBeUndefined();
  });

  it('starts the preview at the configured authoritative muzzle offset', () => {
    let observedOrigin: Readonly<WorldVector3> | undefined;
    const terrain = {
      surfaceHeight: () => 0,
      traceTerrain(start: Readonly<WorldVector3>) {
        observedOrigin = start;
        return undefined;
      },
    };

    previewCannonAim(terrain, { flight, threats: [threat('selected', 40)] }, 'selected', config);

    expect(observedOrigin).toEqual({ x: 0, y: 9, z: 0 });
  });
});
