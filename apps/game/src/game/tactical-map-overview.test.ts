import { describe, expect, it, vi } from 'vitest';

import {
  TacticalMapOverview,
  isTacticalMapOverviewShortcut,
  overviewWaypointSummary,
} from './tactical-map-overview.js';

describe('tactical map overview', () => {
  it('only accepts an unmodified M key from the focused game canvas', () => {
    const canvas = {} as HTMLCanvasElement;
    const event = (overrides: Partial<KeyboardEvent> = {}): KeyboardEvent =>
      ({
        code: 'KeyM',
        target: canvas,
        repeat: false,
        isComposing: false,
        defaultPrevented: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        ...overrides,
      }) as KeyboardEvent;

    expect(isTacticalMapOverviewShortcut(event(), canvas)).toBe(true);
    expect(isTacticalMapOverviewShortcut(event({ target: {} as EventTarget }), canvas)).toBe(false);
    expect(isTacticalMapOverviewShortcut(event({ repeat: true }), canvas)).toBe(false);
    expect(isTacticalMapOverviewShortcut(event({ isComposing: true }), canvas)).toBe(false);
    expect(isTacticalMapOverviewShortcut(event({ ctrlKey: true }), canvas)).toBe(false);
  });

  it('moves the existing map into the dialog and restores its exact original slot', () => {
    const origin = new FakeNode('origin');
    const before = new FakeNode('before');
    const mapSection = new FakeNode('map');
    const after = new FakeNode('after');
    origin.append(before, mapSection, after);
    const mount = new FakeNode('mount');
    const panel = new FakeNode('panel');
    const card = new FakeNode('card', { width: 520, height: 390 });
    const canvas = new FakeNode('canvas', { width: 192, height: 192 });
    const title = new FakeNode('title');
    title.textContent = 'Paused';
    const waypointName = new FakeNode('waypoint-name');
    const waypointDistance = new FakeNode('waypoint-distance');
    const setViewport = vi.fn();
    const overview = new TacticalMapOverview(
      {
        mapSection: mapSection as unknown as HTMLElement,
        mapCanvas: canvas as unknown as HTMLCanvasElement,
        mapMount: mount as unknown as HTMLElement,
        panel: panel as unknown as HTMLElement,
        pauseCard: card as unknown as HTMLElement,
        pauseTitle: title as unknown as HTMLElement,
        waypointName: waypointName as unknown as HTMLElement,
        waypointDistance: waypointDistance as unknown as HTMLElement,
      },
      { setViewport },
      { innerWidth: 1_024, innerHeight: 600, devicePixelRatio: 3 },
    );

    overview.open();

    expect(mount.children).toEqual([mapSection]);
    expect(panel.hidden).toBe(false);
    expect(card.dataset.pauseView).toBe('map');
    expect(title.textContent).toBe('Tactical map');
    expect(setViewport).toHaveBeenLastCalledWith({
      logicalSize: { width: 370, height: 370 },
      pixelRatio: 2,
      mode: 'overview',
    });
    expect(overview.resize()).toBe(false);

    overview.close();

    expect(origin.children).toEqual([before, mapSection, after]);
    expect(panel.hidden).toBe(true);
    expect(card.dataset.pauseView).toBeUndefined();
    expect(title.textContent).toBe('Paused');
    expect(setViewport).toHaveBeenLastCalledWith({
      logicalSize: { width: 192, height: 192 },
      pixelRatio: 1,
      mode: 'minimap',
    });
  });

  it('shrinks from a tall viewport using unclipped dialog content instead of the clamped card rect', () => {
    const origin = new FakeNode('origin');
    const mapSection = new FakeNode('map');
    origin.append(mapSection);
    const mount = new FakeNode('mount', { width: 658, height: 0 });
    const panel = new FakeNode('panel');
    const viewport = { innerWidth: 1_280, innerHeight: 720, devicePixelRatio: 2 };
    let canvasSize = 192;
    const canvas = new FakeNode('canvas', () => ({ width: canvasSize, height: canvasSize }));
    const card = new FakeNode('card', () => ({
      width: 900,
      height: Math.min(viewport.innerHeight - 32, canvasSize + 201),
    }));
    card.scrollHeightValue = () => canvasSize + 201;
    const setViewport = vi.fn((next: { logicalSize: { width: number; height: number } }) => {
      canvasSize = next.logicalSize.height;
    });
    const overview = new TacticalMapOverview(
      {
        mapSection: mapSection as unknown as HTMLElement,
        mapCanvas: canvas as unknown as HTMLCanvasElement,
        mapMount: mount as unknown as HTMLElement,
        panel: panel as unknown as HTMLElement,
        pauseCard: card as unknown as HTMLElement,
        pauseTitle: new FakeNode('title') as unknown as HTMLElement,
        waypointName: new FakeNode('waypoint-name') as unknown as HTMLElement,
        waypointDistance: new FakeNode('waypoint-distance') as unknown as HTMLElement,
      },
      { setViewport },
      viewport,
    );

    overview.open();
    expect(canvasSize).toBe(487);

    viewport.innerWidth = 1_024;
    viewport.innerHeight = 600;
    expect(overview.resize()).toBe(true);

    expect(canvasSize).toBe(367);
    expect(setViewport).toHaveBeenLastCalledWith({
      logicalSize: { width: 367, height: 367 },
      pixelRatio: 2,
      mode: 'overview',
    });
  });

  it('describes the same selected waypoint and rounded distance as the HUD', () => {
    const generated = {
      mission: {
        objectives: [],
        extractionPosition: { x: 25, y: 1, z: 35 },
      },
    };
    const snapshot = {
      objectives: [],
      combat: { flight: { position: { x: 10, y: 8, z: 15 } } },
    };

    expect(overviewWaypointSummary(generated as never, snapshot as never)).toEqual({
      name: 'Extraction',
      distance: '25 m',
    });
  });
});

class FakeNode {
  readonly children: FakeNode[] = [];
  parentNode: FakeNode | null = null;
  hidden = true;
  dataset: Record<string, string | undefined> = {};
  textContent = '';

  constructor(
    readonly name: string,
    private readonly rect:
      Readonly<{ width: number; height: number }> | (() => Readonly<{ width: number; height: number }>) = {
      width: 0,
      height: 0,
    },
  ) {}

  scrollHeightValue: number | (() => number) = 0;

  get scrollHeight(): number {
    return typeof this.scrollHeightValue === 'function' ? this.scrollHeightValue() : this.scrollHeightValue;
  }

  get nextSibling(): FakeNode | null {
    if (!this.parentNode) return null;
    const index = this.parentNode.children.indexOf(this);
    return this.parentNode.children[index + 1] ?? null;
  }

  append(...nodes: FakeNode[]): void {
    for (const node of nodes) this.appendChild(node);
  }

  appendChild(node: FakeNode): FakeNode {
    node.remove();
    node.parentNode = this;
    this.children.push(node);
    return node;
  }

  insertBefore(node: FakeNode, reference: FakeNode | null): FakeNode {
    node.remove();
    node.parentNode = this;
    const index = reference ? this.children.indexOf(reference) : -1;
    if (index < 0) this.children.push(node);
    else this.children.splice(index, 0, node);
    return node;
  }

  remove(): void {
    if (!this.parentNode) return;
    const index = this.parentNode.children.indexOf(this);
    if (index >= 0) this.parentNode.children.splice(index, 1);
    this.parentNode = null;
  }

  getBoundingClientRect(): DOMRect {
    const rect = typeof this.rect === 'function' ? this.rect() : this.rect;
    return { width: rect.width, height: rect.height } as DOMRect;
  }
}
