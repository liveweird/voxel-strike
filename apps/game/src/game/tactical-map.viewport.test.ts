import type { SortieSnapshot } from '@voxel-strike/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { SortiePresentation } from './sortie-replay.js';
import { TacticalMap, type TacticalMapViewport } from './tactical-map.js';

class FakeContext {
  readonly transforms: number[][] = [];
  readonly translations: [number, number][] = [];
  readonly arcs: number[] = [];
  readonly ellipses: number[][] = [];
  readonly fillRectCalls: number[][] = [];
  readonly drawImageCalls: unknown[][] = [];
  readonly fillTexts: string[] = [];
  lineWidth = 1;
  strokeStyle: string | CanvasGradient | CanvasPattern = '';
  fillStyle: string | CanvasGradient | CanvasPattern = '';
  font = '';
  textAlign: CanvasTextAlign = 'start';
  textBaseline: CanvasTextBaseline = 'alphabetic';

  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.transforms.push([a, b, c, d, e, f]);
  }
  clearRect(): void {}
  drawImage(...arguments_: unknown[]): void {
    this.drawImageCalls.push(arguments_);
  }
  beginPath(): void {}
  arc(_x: number, _y: number, radius: number): void {
    this.arcs.push(radius);
  }
  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    startAngle: number,
    endAngle: number,
  ): void {
    this.ellipses.push([x, y, radiusX, radiusY, rotation, startAngle, endAngle]);
  }
  stroke(): void {}
  fill(): void {}
  strokeRect(): void {}
  save(): void {}
  translate(x: number, y: number): void {
    this.translations.push([x, y]);
  }
  rotate(): void {}
  rect(): void {}
  restore(): void {}
  fillText(text: string): void {
    this.fillTexts.push(text);
  }
  moveTo(): void {}
  lineTo(): void {}
  closePath(): void {}
  fillRect(x: number, y: number, width: number, height: number): void {
    this.fillRectCalls.push([x, y, width, height]);
  }
}

class FakeCanvas {
  readonly context = new FakeContext();
  readonly dataset: DOMStringMap = {};
  readonly style: Pick<CSSStyleDeclaration, 'width' | 'height'> = { width: '', height: '' };
  widthWrites = 0;
  heightWrites = 0;
  #width: number;
  #height: number;

  constructor(width = 192, height = 192) {
    this.#width = width;
    this.#height = height;
  }

  get width(): number {
    return this.#width;
  }
  set width(value: number) {
    this.widthWrites += 1;
    this.#width = value;
  }
  get height(): number {
    return this.#height;
  }
  set height(value: number) {
    this.heightWrites += 1;
    this.#height = value;
  }
  getContext(kind: string): FakeContext | null {
    return kind === '2d' ? this.context : null;
  }
}

const createdCanvases: FakeCanvas[] = [];
const previousDocument = globalThis.document;

beforeEach(() => {
  createdCanvases.length = 0;
  globalThis.document = {
    createElement: (tagName: string) => {
      if (tagName !== 'canvas') throw new Error(`Unexpected element ${tagName}`);
      const canvas = new FakeCanvas();
      createdCanvases.push(canvas);
      return canvas;
    },
  } as unknown as Document;
});

afterEach(() => {
  globalThis.document = previousDocument;
});

describe('tactical map viewport', () => {
  it('resamples only edited chunk columns across deferred map repaints and clears on reset', () => {
    const map = new TacticalMap(new FakeCanvas() as unknown as HTMLCanvasElement);
    const sortie = generated();
    let samples = 0;
    const sampleWater = () => {
      samples += 1;
      return undefined;
    };
    const draw = (time: number) => map.draw(sortie, snapshot(), time, undefined, sampleWater);
    draw(1_000);
    expect(samples).toBe(625);
    map.invalidateTerrain(new Set(['0,0,0']));
    draw(1_100);
    map.invalidateTerrain(new Set(['0,1,0', '1,0,0']));
    draw(1_600);
    expect(samples).toBe(625 + 32);
    map.setViewport(viewport(400, 400, 2, 'overview'));
    draw(2_200);
    expect(samples).toBe(625 + 32);
    map.reset();
    draw(2_300);
    expect(samples).toBe(625 * 2 + 32);
  });

  it('uses bounded logical CSS pixels and caps both backing stores at 2x', () => {
    const canvas = new FakeCanvas();
    const map = new TacticalMap(canvas as unknown as HTMLCanvasElement);

    map.setViewport(viewport(2_000, 2_000, 4, 'overview'));

    expect(canvas.style).toEqual({ width: '560px', height: '560px' });
    expect([canvas.width, canvas.height]).toEqual([1_120, 1_120]);
    expect([createdCanvases[0]!.width, createdCanvases[0]!.height]).toEqual([1_120, 1_120]);
    expect(canvas.context.transforms.at(-1)).toEqual([2, 0, 0, 2, 0, 0]);
    expect(createdCanvases[0]!.context.transforms.at(-1)).toEqual([2, 0, 0, 2, 0, 0]);
  });

  it('does not resize or invalidate cached terrain for an unchanged effective viewport', () => {
    const canvas = new FakeCanvas();
    const map = new TacticalMap(canvas as unknown as HTMLCanvasElement);
    const selected = viewport(320, 240, 2, 'minimap');
    map.setViewport(selected);
    map.draw(generated(), snapshot(), 1_000, undefined);
    const background = createdCanvases[0]!;
    const rebuildCalls = background.context.fillRectCalls.length;
    const writes = [canvas.widthWrites, canvas.heightWrites, background.widthWrites, background.heightWrites];

    map.setViewport(selected);
    map.draw(generated(), snapshot(), 1_100, undefined);

    expect([
      canvas.widthWrites,
      canvas.heightWrites,
      background.widthWrites,
      background.heightWrites,
    ]).toEqual(writes);
    expect(background.context.fillRectCalls).toHaveLength(rebuildCalls);
  });

  it('returns inline sizing to responsive CSS when an overview closes to the minimap', () => {
    const canvas = new FakeCanvas();
    const map = new TacticalMap(canvas as unknown as HTMLCanvasElement);
    map.setViewport(viewport(480, 480, 2, 'overview'));
    expect(canvas.style).toEqual({ width: '480px', height: '480px' });

    map.setViewport(viewport(192, 192, 2, 'minimap'));

    expect(canvas.style).toEqual({ width: '', height: '' });
    expect([canvas.width, canvas.height]).toEqual([384, 384]);
    expect(canvas.context.transforms.at(-1)).toEqual([2, 0, 0, 2, 0, 0]);
  });

  it('projects in logical pixels and rebuilds terrain immediately when viewport geometry changes', () => {
    const canvas = new FakeCanvas();
    const map = new TacticalMap(canvas as unknown as HTMLCanvasElement);
    map.setViewport(viewport(400, 240, 2, 'minimap'));
    map.draw(generated(), snapshot(), 1_000, undefined);
    const background = createdCanvases[0]!;
    const firstRebuild = background.context.fillRectCalls.length;

    expect(canvas.context.translations.at(-1)).toEqual([100, 60]);
    expect(canvas.context.drawImageCalls.at(-1)?.slice(5)).toEqual([0, 0, 400, 240]);

    map.setViewport(viewport(500, 300, 2, 'minimap'));
    map.draw(generated(), snapshot(), 1_001, undefined);

    expect(background.context.fillRectCalls.length).toBeGreaterThan(firstRebuild);
    expect(canvas.context.translations.at(-1)).toEqual([125, 75]);
  });

  it('keeps overview markers modestly readable without scaling them with canvas size or DPR', () => {
    const canvas = new FakeCanvas();
    const map = new TacticalMap(canvas as unknown as HTMLCanvasElement);
    map.setViewport(viewport(800, 800, 2, 'minimap'));
    map.draw(generated(), snapshot(), 1_000, undefined);
    const minimapThreatRadius = canvas.context.arcs[0];

    const beforeOverview = canvas.context.arcs.length;
    map.setViewport(viewport(800, 800, 2, 'overview'));
    map.draw(generated(), snapshot(), 1_001, undefined);
    const overviewThreatRadius = canvas.context.arcs[beforeOverview];

    expect(minimapThreatRadius).toBe(3.2);
    expect(overviewThreatRadius).toBeCloseTo(4.16);
    expect(overviewThreatRadius).toBeLessThan(6);
  });

  it('prefers an authored installation label and retains the historical kind fallback', () => {
    const canvas = new FakeCanvas();
    const map = new TacticalMap(canvas as unknown as HTMLCanvasElement);
    map.draw(
      generated([
        {
          id: 'missile-site',
          kind: 'base',
          label: 'MISSILE SITE',
          bounds: { minX: 10, maxX: 30, minZ: 10, maxZ: 30 },
        },
        {
          id: 'airfield',
          kind: 'airfield',
          bounds: { minX: 50, maxX: 70, minZ: 50, maxZ: 70 },
        },
      ]),
      snapshot(),
      1_000,
      undefined,
    );

    expect(canvas.context.fillTexts).toContain('MISSILE SITE');
    expect(canvas.context.fillTexts).toContain('AIRFIELD');
  });

  it('marks every live assigned target and draws a pending sector at world scale', () => {
    const canvas = new FakeCanvas();
    const map = new TacticalMap(canvas as unknown as HTMLCanvasElement);
    map.draw(fieldGenerated(), fieldSnapshot('pending'), 1_000, undefined);

    expect(canvas.dataset).toMatchObject({
      fieldObjectiveId: 'sector-clearance',
      fieldObjectiveKind: 'sector',
      fieldObjectiveStatus: 'pending',
      fieldObjectiveLiveTargets: '2',
    });
    expect(canvas.context.arcs.filter((radius) => radius === 6.4)).toHaveLength(2);
    expect(canvas.context.ellipses).toContainEqual([96, 96, 24, 24, 0, 0, Math.PI * 2]);

    map.draw(fieldGenerated(), fieldSnapshot('pending', 1), 1_050, undefined);
    expect(canvas.dataset.fieldObjectiveLiveTargets).toBe('1');
    expect(canvas.context.arcs.filter((radius) => radius === 6.4)).toHaveLength(3);

    const ellipseCount = canvas.context.ellipses.length;
    const highlightCount = canvas.context.arcs.filter((radius) => radius === 6.4).length;
    map.draw(fieldGenerated(), fieldSnapshot('complete'), 1_100, undefined);

    expect(canvas.dataset).toMatchObject({
      fieldObjectiveStatus: 'complete',
      fieldObjectiveLiveTargets: '0',
    });
    expect(canvas.context.ellipses).toHaveLength(ellipseCount);
    expect(canvas.context.arcs.filter((radius) => radius === 6.4)).toHaveLength(highlightCount);
  });

  it('exposes stable structure progress hooks and removes map emphasis when disabled', () => {
    const canvas = new FakeCanvas();
    const map = new TacticalMap(canvas as unknown as HTMLCanvasElement);

    map.draw(structureGenerated(), structureSnapshot('pending', 18), 1_000, undefined);

    expect(canvas.dataset).toMatchObject({
      structureObjectiveId: 'destroy-relay',
      structureId: 'relay-tower-7',
      structureKind: 'communications-post',
      structureStatus: 'pending',
      structureCompletedCount: '18',
      structureRequiredCount: '36',
    });
    expect(canvas.context.arcs.filter((radius) => radius === 6.4)).toHaveLength(1);

    const highlighted = canvas.context.arcs.filter((radius) => radius === 6.4).length;
    map.draw(structureGenerated(), structureSnapshot('complete', 36), 1_050, undefined);

    expect(canvas.dataset).toMatchObject({
      structureStatus: 'complete',
      structureCompletedCount: '36',
      structureRequiredCount: '36',
    });
    expect(canvas.context.arcs.filter((radius) => radius === 6.4)).toHaveLength(highlighted);
  });
});

function viewport(
  width: number,
  height: number,
  pixelRatio: number,
  mode: TacticalMapViewport['mode'],
): TacticalMapViewport {
  return { logicalSize: { width, height }, pixelRatio, mode };
}

function generated(installations: readonly unknown[] = []): SortiePresentation {
  return {
    mission: {
      worldSize: { x: 100, y: 20, z: 100 },
      extractionPosition: { x: 50, y: 0, z: 50 },
      objectives: [],
    },
    world: {
      dimensions: { x: 100, y: 1, z: 100 },
      voxelSize: 1,
      chunkSize: 16,
      sampleSurface: () => undefined,
      getVoxel: () => 0,
      getMaterial: () => undefined,
    },
    combat: { threats: [{ id: 'threat' }] },
    installations,
  } as unknown as SortiePresentation;
}

function snapshot(): SortieSnapshot {
  return {
    objectives: [],
    combat: {
      formatVersion: '2.0.0',
      flight: { position: { x: 25, y: 5, z: 75 }, yawRadians: 0 },
      threats: [
        {
          id: 'threat',
          position: { x: 75, y: 0, z: 25 },
          armor: 100,
        },
      ],
      supplies: [],
    },
  } as unknown as SortieSnapshot;
}

function fieldGenerated(): SortiePresentation {
  return {
    ...generated(),
    mission: {
      seed: 4,
      worldSize: { x: 100, y: 20, z: 100 },
      extractionPosition: { x: 5, y: 0, z: 5 },
      objectives: [
        {
          id: 'sector-clearance',
          type: 'destroy',
          targetIds: ['threat', 'threat-two'],
          requiredCount: 2,
          label: 'Clear assigned sector',
        },
      ],
    },
    combat: { threats: [{ id: 'threat' }, { id: 'threat-two' }] },
    fieldObjective: {
      objectiveId: 'sector-clearance',
      kind: 'sector',
      center: { x: 50, y: 0, z: 50 },
      radius: 12.5,
    },
  } as unknown as SortiePresentation;
}

function fieldSnapshot(status: 'pending' | 'complete', destroyed = 0): SortieSnapshot {
  return {
    objectives: [
      {
        id: 'sector-clearance',
        type: 'destroy',
        status,
        completedCount: status === 'complete' ? 2 : destroyed,
        requiredCount: 2,
      },
    ],
    combat: {
      formatVersion: '2.0.0',
      flight: { position: { x: 25, y: 5, z: 75 }, yawRadians: 0 },
      threats: [
        {
          id: 'threat',
          position: { x: 45, y: 0, z: 45 },
          armor: status === 'complete' || destroyed > 0 ? 0 : 100,
        },
        {
          id: 'threat-two',
          position: { x: 55, y: 0, z: 55 },
          armor: status === 'complete' ? 0 : 100,
        },
      ],
      supplies: [],
    },
  } as unknown as SortieSnapshot;
}

function structureGenerated(): SortiePresentation {
  return {
    ...generated(),
    mission: {
      seed: 1,
      worldSize: { x: 100, y: 20, z: 100 },
      extractionPosition: { x: 5, y: 0, z: 5 },
      objectives: [
        {
          id: 'destroy-relay',
          type: 'destroy-structure',
          label: 'Disable command post',
          structureId: 'relay-tower-7',
          targetKind: 'communications-post',
          targetPosition: { x: 62, y: 4, z: 37 },
          initialVoxelCount: 48,
          requiredRemovedVoxels: 36,
        },
      ],
    },
  } as unknown as SortiePresentation;
}

function structureSnapshot(status: 'pending' | 'complete', completedCount: number): SortieSnapshot {
  return {
    objectives: [
      {
        id: 'destroy-relay',
        type: 'destroy-structure',
        status,
        completedCount,
        requiredCount: 36,
        interactionTicks: 0,
        requiredInteractionTicks: 0,
      },
    ],
    combat: {
      formatVersion: '2.0.0',
      flight: { position: { x: 25, y: 5, z: 75 }, yawRadians: 0 },
      threats: [],
      supplies: [],
    },
  } as unknown as SortieSnapshot;
}
