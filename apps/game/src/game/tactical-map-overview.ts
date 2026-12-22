import type { SortieSnapshot } from '@voxel-strike/contracts';

import type { SortiePresentation } from './sortie-replay';
import type { TacticalMapViewport } from './tactical-map';
import { selectWaypoint } from './waypoint-presentation';

const MIN_OVERVIEW_SIZE = 96;
const MAX_OVERVIEW_SIZE = 560;
const MINIMAP_SIZE = 192;
const DIALOG_MARGIN = 32;

interface TacticalMapViewportPort {
  setViewport(viewport: TacticalMapViewport): void;
}

interface OverviewWindow {
  readonly innerWidth: number;
  readonly innerHeight: number;
  readonly devicePixelRatio: number;
}

export interface TacticalMapOverviewElements {
  readonly mapSection: HTMLElement;
  readonly mapCanvas: HTMLCanvasElement;
  readonly mapMount: HTMLElement;
  readonly panel: HTMLElement;
  readonly pauseCard: HTMLElement;
  readonly pauseTitle: HTMLElement;
  readonly waypointName: HTMLElement;
  readonly waypointDistance: HTMLElement;
}

/** True only for the explicit map shortcut while keyboard focus remains on the battlefield. */
export function isTacticalMapOverviewShortcut(event: KeyboardEvent, gameCanvas: HTMLCanvasElement): boolean {
  return (
    event.code === 'KeyM' &&
    event.target === gameCanvas &&
    !event.defaultPrevented &&
    !event.repeat &&
    !event.isComposing &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey
  );
}

/** Format the shared waypoint selection without duplicating mission progression rules. */
export function overviewWaypointSummary(
  generated: SortiePresentation,
  snapshot: SortieSnapshot,
): Readonly<{ name: string; distance: string }> {
  const waypoint = selectWaypoint(generated, snapshot);
  const flight = snapshot.combat.flight.position;
  return {
    name: waypoint.name,
    distance: `${Math.hypot(waypoint.position.x - flight.x, waypoint.position.z - flight.z).toFixed(0)} m`,
  };
}

/** Owns the temporary DOM move and viewport of the one authoritative tactical-map renderer. */
export class TacticalMapOverview {
  readonly #originParent: ParentNode;
  readonly #originNextSibling: ChildNode | null;
  #active = false;
  #overviewSize: number | undefined;
  #overviewPixelRatio: number | undefined;

  constructor(
    private readonly elements: TacticalMapOverviewElements,
    private readonly renderer: TacticalMapViewportPort,
    private readonly viewport: OverviewWindow = window,
  ) {
    const originParent = elements.mapSection.parentNode;
    if (!originParent) throw new Error('Tactical map must have an original DOM parent.');
    this.#originParent = originParent;
    this.#originNextSibling = elements.mapSection.nextSibling;
  }

  get active(): boolean {
    return this.#active;
  }

  open(): void {
    if (this.#active) return;
    this.#active = true;
    this.elements.panel.hidden = false;
    this.elements.pauseCard.dataset.pauseView = 'map';
    this.elements.pauseTitle.textContent = 'Tactical map';
    this.elements.mapMount.appendChild(this.elements.mapSection);
    this.resize();
  }

  update(generated: SortiePresentation, snapshot: SortieSnapshot): void {
    if (!this.#active) return;
    const summary = overviewWaypointSummary(generated, snapshot);
    this.elements.waypointName.textContent = summary.name;
    this.elements.waypointDistance.textContent = summary.distance;
  }

  resize(): boolean {
    if (!this.#active) return false;
    const cardRect = this.elements.pauseCard.getBoundingClientRect();
    const canvasRect = this.elements.mapCanvas.getBoundingClientRect();
    const mapMountRect = this.elements.mapMount.getBoundingClientRect();
    // The card is max-height clamped. scrollHeight retains its unclipped content extent, so the
    // fixed dialog chrome remains stable when a previously large map is resized into a short view.
    const unclippedCardHeight = Math.max(cardRect.height, this.elements.pauseCard.scrollHeight);
    const nonMapHeight = Math.max(0, unclippedCardHeight - canvasRect.height);
    const nonMapWidth = Math.max(0, cardRect.width - mapMountRect.width);
    const logicalSize = Math.max(
      MIN_OVERVIEW_SIZE,
      Math.min(
        MAX_OVERVIEW_SIZE,
        this.viewport.innerWidth - DIALOG_MARGIN - nonMapWidth,
        this.viewport.innerHeight - DIALOG_MARGIN - nonMapHeight,
      ),
    );
    const size = Math.floor(logicalSize);
    const pixelRatio = Math.min(2, Math.max(1, this.viewport.devicePixelRatio || 1));
    if (size === this.#overviewSize && pixelRatio === this.#overviewPixelRatio) return false;
    this.#overviewSize = size;
    this.#overviewPixelRatio = pixelRatio;
    this.renderer.setViewport({
      logicalSize: { width: size, height: size },
      pixelRatio,
      mode: 'overview',
    });
    return true;
  }

  close(): void {
    if (!this.#active) return;
    this.#active = false;
    if (this.#originNextSibling?.parentNode === this.#originParent) {
      this.#originParent.insertBefore(this.elements.mapSection, this.#originNextSibling);
    } else {
      this.#originParent.appendChild(this.elements.mapSection);
    }
    this.elements.panel.hidden = true;
    delete this.elements.pauseCard.dataset.pauseView;
    this.elements.pauseTitle.textContent = 'Paused';
    this.#overviewSize = undefined;
    this.#overviewPixelRatio = undefined;
    this.renderer.setViewport({
      logicalSize: { width: MINIMAP_SIZE, height: MINIMAP_SIZE },
      pixelRatio: 1,
      mode: 'minimap',
    });
  }

  dispose(): void {
    this.close();
  }
}
