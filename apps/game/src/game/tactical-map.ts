import {
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  type SortieSnapshot,
  type AmmoDropSnapshot,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { isObjectiveAvailable, type AirfieldResponseSnapshot } from '@voxel-strike/simulation';
import type { SortiePresentation } from './sortie-replay';
import { parseChunkKey } from '@voxel-strike/voxels';
import {
  fieldObjectivePresentation,
  selectWaypoint,
  structureObjectivePresentation,
} from './waypoint-presentation';
import type { ResourceAdvisory } from './resource-guidance';
import { cargoPresentationStatus } from './target-indicators';

const TERRAIN_SAMPLE_SPACING = 4;
const MAX_GRID_SIZE = 64;
const MIN_LOGICAL_SIZE = 96;
const MAX_LOGICAL_SIZE = 1_024;
const MAX_OVERVIEW_LOGICAL_SIZE = 560;
const MAX_PIXEL_RATIO = 2;

export type TacticalMapMode = 'minimap' | 'overview';

export interface TacticalMapViewport {
  readonly logicalSize: Readonly<{ readonly width: number; readonly height: number }>;
  readonly pixelRatio: number;
  readonly mode: TacticalMapMode;
}

interface ResolvedTacticalMapViewport {
  readonly logicalWidth: number;
  readonly logicalHeight: number;
  readonly pixelRatio: number;
  readonly mode: TacticalMapMode;
}

interface TacticalMapMarkerMetrics {
  readonly scale: number;
  readonly labelFontSize: number;
  readonly installationFontSize: number;
}

export interface CargoMapCue {
  readonly color: string;
  readonly label: string;
  readonly filled: boolean;
}

export interface AirfieldMapCue {
  readonly color: string;
  readonly label: string;
  readonly filled: boolean;
}

export function ammoDropMapCue(phase: AmmoDropSnapshot['phase']): CargoMapCue {
  switch (phase) {
    case 'waiting':
      return { color: '#f7d686', label: 'D', filled: false };
    case 'descending':
      return { color: '#b8fff0', label: '↓', filled: true };
    case 'ready':
      return { color: '#93d2c2', label: 'A', filled: true };
    case 'delayed':
      return { color: '#ffad62', label: '!', filled: false };
    case 'exhausted':
      return { color: '#817f73', label: '×', filled: false };
  }
}

export function airfieldMapCue(phase: AirfieldResponseSnapshot['phase']): AirfieldMapCue {
  switch (phase) {
    case 'ready':
      return { color: '#f7d686', label: 'P', filled: false };
    case 'warning':
      return { color: '#ffad62', label: '!', filled: true };
    case 'takeoff':
      return { color: '#ffe09c', label: '↑', filled: true };
    case 'active':
      return { color: '#ffc095', label: 'A', filled: true };
    case 'destroyed':
      return { color: '#817f73', label: '×', filled: false };
  }
}

export function cargoMapCue(status: ReturnType<typeof cargoPresentationStatus>): CargoMapCue {
  switch (status) {
    case 'carrying':
      return { color: '#f7d686', label: 'C', filled: true };
    case 'available':
      return { color: '#b8fff0', label: 'A', filled: false };
    case 'collected':
      return { color: '#8fb98a', label: '✓', filled: false };
    case 'lost':
      return { color: '#d27d6d', label: '×', filled: false };
  }
}

/** Small north-up map derived from the same authoritative world and actor snapshots. */
export class TacticalMap {
  readonly #context: CanvasRenderingContext2D;
  readonly #background: HTMLCanvasElement;
  readonly #backgroundContext: CanvasRenderingContext2D;
  #terrainDirty = true;
  // The minimap samples up to 4,096 columns. A local crater must not pull the
  // whole battlefield back through the dense page cache on every repaint.
  readonly #terrainColors: string[] = [];
  readonly #dirtyColumns = new Set<string>();
  #lastRebuild = 0;
  #viewport: ResolvedTacticalMapViewport;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    const background = document.createElement('canvas');
    background.width = canvas.width;
    background.height = canvas.height;
    const backgroundContext = background.getContext('2d');
    if (!context || !backgroundContext) throw new Error('Tactical map canvas is unavailable');
    this.#context = context;
    this.#background = background;
    this.#backgroundContext = backgroundContext;
    this.#viewport = resolveViewport({
      logicalSize: { width: canvas.width, height: canvas.height },
      pixelRatio: 1,
      mode: 'minimap',
    });
    this.#applyContextTransforms();
  }

  /** Resize one shared renderer using CSS-pixel geometry and a bounded high-DPI backing store. */
  setViewport(viewport: TacticalMapViewport): void {
    const resolved = resolveViewport(viewport);
    if (sameViewport(this.#viewport, resolved)) return;
    this.#viewport = resolved;
    this.canvas.style.width = resolved.mode === 'overview' ? `${resolved.logicalWidth}px` : '';
    this.canvas.style.height = resolved.mode === 'overview' ? `${resolved.logicalHeight}px` : '';
    this.canvas.width = Math.round(resolved.logicalWidth * resolved.pixelRatio);
    this.canvas.height = Math.round(resolved.logicalHeight * resolved.pixelRatio);
    this.#background.width = this.canvas.width;
    this.#background.height = this.canvas.height;
    this.#applyContextTransforms();
    this.#terrainDirty = true;
    this.#lastRebuild = 0;
  }

  invalidateTerrain(dirtyChunks: ReadonlySet<string>): void {
    this.#terrainDirty = true;
    for (const key of dirtyChunks) {
      const column = parseChunkKey(key);
      if (column) this.#dirtyColumns.add(`${column.x},${column.z}`);
    }
  }

  draw(
    generated: SortiePresentation,
    snapshot: SortieSnapshot,
    nowMs: number,
    resourceAdvisory: ResourceAdvisory | undefined,
    waterLevel?: (x: number, z: number) => number | undefined,
    airfieldResponse?: AirfieldResponseSnapshot,
  ): void {
    if (this.#terrainDirty && (this.#lastRebuild === 0 || nowMs - this.#lastRebuild > 500)) {
      this.#drawTerrain(generated, waterLevel);
      this.#terrainDirty = false;
      this.#lastRebuild = nowMs;
    }
    const context = this.#context;
    const { logicalWidth, logicalHeight } = this.#viewport;
    const metrics = markerMetrics(this.#viewport.mode);
    const marker = (value: number): number => value * metrics.scale;
    context.clearRect(0, 0, logicalWidth, logicalHeight);
    context.drawImage(
      this.#background,
      0,
      0,
      this.#background.width,
      this.#background.height,
      0,
      0,
      logicalWidth,
      logicalHeight,
    );
    const project = (point: Readonly<WorldVector3>): [number, number] => [
      (point.x / generated.mission.worldSize.x) * logicalWidth,
      logicalHeight - (point.z / generated.mission.worldSize.z) * logicalHeight,
    ];
    const circle = (point: Readonly<WorldVector3>, radius: number, color: string, filled = true): void => {
      const [x, y] = project(point);
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.lineWidth = marker(1.4);
      context.strokeStyle = color;
      context.fillStyle = color;
      if (filled) context.fill();
      else context.stroke();
    };
    const worldCircle = (point: Readonly<WorldVector3>, radius: number, color: string): void => {
      const [x, y] = project(point);
      context.beginPath();
      context.ellipse(
        x,
        y,
        (radius / generated.mission.worldSize.x) * logicalWidth,
        (radius / generated.mission.worldSize.z) * logicalHeight,
        0,
        0,
        Math.PI * 2,
      );
      context.lineWidth = marker(1.4);
      context.strokeStyle = color;
      context.stroke();
    };
    const square = (point: Readonly<WorldVector3>, radius: number, color: string): void => {
      const [x, y] = project(point);
      context.strokeStyle = color;
      context.lineWidth = marker(1.4);
      context.strokeRect(x - radius, y - radius, radius * 2, radius * 2);
    };
    const diamond = (point: Readonly<WorldVector3>, radius: number, color: string): void => {
      const [x, y] = project(point);
      context.save();
      context.translate(x, y);
      context.rotate(Math.PI / 4);
      context.strokeStyle = color;
      context.lineWidth = marker(1.6);
      context.strokeRect(-radius, -radius, radius * 2, radius * 2);
      context.restore();
    };
    const patrol = (
      point: Readonly<WorldVector3>,
      color: string,
      active: boolean,
      label = generated.equipment ? 'P' : 'S',
    ): void => {
      const [x, y] = project(point);
      context.save();
      context.translate(x, y);
      context.rotate(Math.PI / 4);
      context.beginPath();
      context.rect(-marker(2.8), -marker(2.8), marker(5.6), marker(5.6));
      context.lineWidth = marker(1.4);
      context.strokeStyle = color;
      context.fillStyle = color;
      if (active) context.fill();
      else context.stroke();
      context.restore();
      context.save();
      context.fillStyle = active ? '#2a241d' : color;
      context.font = `bold ${metrics.labelFontSize}px sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(label, x, y + marker(0.3));
      context.restore();
    };
    const airThreat = (
      point: Readonly<WorldVector3>,
      color: string,
      active: boolean,
      label?: string,
    ): void => {
      const [x, y] = project(point);
      context.beginPath();
      context.moveTo(x - marker(5), y);
      context.lineTo(x + marker(5), y);
      context.moveTo(x, y - marker(5));
      context.lineTo(x, y + marker(5));
      context.lineWidth = marker(1.5);
      context.strokeStyle = color;
      context.stroke();
      circle(point, marker(2.8), color, active);
      if (label) {
        context.fillStyle = active ? '#2a241d' : color;
        context.font = `bold ${metrics.labelFontSize}px sans-serif`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(label, x, y + marker(0.3));
      }
    };
    for (const site of generated.installations ?? []) {
      const [left, top] = project({ x: site.bounds.minX, y: 0, z: site.bounds.maxZ });
      const [right, bottom] = project({ x: site.bounds.maxX, y: 0, z: site.bounds.minZ });
      context.save();
      context.strokeStyle = '#b7c5bd';
      context.lineWidth = marker(0.8);
      context.strokeRect(left, top, right - left, bottom - top);
      context.fillStyle = '#e2e8de';
      context.font = `bold ${metrics.installationFontSize}px sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'bottom';
      context.fillText(
        site.label ?? (site.kind === 'airfield' ? 'AIRFIELD' : 'BASE'),
        (left + right) / 2,
        top - marker(1),
      );
      context.restore();
    }
    const threatDefinitions = new Map((generated.combat.threats ?? []).map((threat) => [threat.id, threat]));
    const cargoByCarrier = new Map(
      (generated.combat.cargoDrops ?? []).map(({ carrierId, supplyId }) => [carrierId, supplyId]),
    );
    const waypoint = selectWaypoint(generated, snapshot);
    const fieldObjective = fieldObjectivePresentation(generated, snapshot);
    const fieldPending = fieldObjective !== undefined && fieldObjective.status !== 'complete';
    this.canvas.dataset.fieldObjectiveId = fieldObjective?.assignment.objectiveId ?? '';
    this.canvas.dataset.fieldObjectiveKind = fieldObjective?.assignment.kind ?? '';
    this.canvas.dataset.fieldObjectiveStatus = fieldObjective?.status ?? '';
    this.canvas.dataset.fieldObjectiveLiveTargets = String(fieldObjective?.liveTargets.length ?? 0);
    const structureObjective = structureObjectivePresentation(generated, snapshot);
    this.canvas.dataset.structureObjectiveId = structureObjective?.objective.id ?? '';
    this.canvas.dataset.structureId = structureObjective?.objective.structureId ?? '';
    this.canvas.dataset.structureKind = structureObjective?.objective.targetKind ?? '';
    this.canvas.dataset.structureStatus = structureObjective?.status ?? '';
    this.canvas.dataset.structureCompletedCount = String(structureObjective?.completedCount ?? 0);
    this.canvas.dataset.structureRequiredCount = String(structureObjective?.requiredCount ?? 0);
    for (const threat of snapshot.combat.threats) {
      const active = threat.armor > 0;
      const color = active ? '#e98669' : '#817f73';
      const definition = threatDefinitions.get(threat.id);
      if (definition?.aerial) {
        const responseCue =
          airfieldResponse?.aircraftId === threat.id ? airfieldMapCue(airfieldResponse.phase) : undefined;
        airThreat(
          threat.position,
          responseCue?.color ?? (active ? '#ffc095' : color),
          responseCue?.filled ?? active,
          responseCue?.label,
        );
      } else if (definition?.patrol?.kind === 'scout-loop' || definition?.roadTravel) {
        const supplyId = cargoByCarrier.get(threat.id);
        const cargoStatus =
          supplyId === undefined
            ? undefined
            : cargoPresentationStatus(threat.armor, supplyId, snapshot.combat.supplies);
        const cue = cargoStatus === undefined ? undefined : cargoMapCue(cargoStatus);
        const cargoSupply =
          supplyId === undefined ? undefined : snapshot.combat.supplies.find(({ id }) => id === supplyId);
        patrol(
          cargoStatus === 'available' || cargoStatus === 'collected'
            ? (cargoSupply?.position ?? threat.position)
            : threat.position,
          cue?.color ?? color,
          cue?.filled ?? active,
          cue?.label,
        );
      } else circle(threat.position, marker(3.2), color, active);
    }
    if (fieldPending) {
      for (const target of fieldObjective.liveTargets) {
        circle(target.position, marker(6.4), '#ffc770', false);
      }
      if (fieldObjective.assignment.kind === 'sector') {
        worldCircle(fieldObjective.assignment.center, fieldObjective.assignment.radius, '#ffc770');
      }
    }
    if (snapshot.combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION) {
      for (const prop of snapshot.combat.explosives) {
        if (prop.status === 'detonated') continue;
        square(prop.position, marker(2.2), '#f1b85c');
        if (prop.status === 'burning') circle(prop.position, marker(5), '#ff8754', false);
      }
    }
    const ammoDrop = 'ammoDrop' in snapshot.combat ? snapshot.combat.ammoDrop : undefined;
    for (const supply of snapshot.combat.supplies) {
      if (supply.collected) continue;
      if (supply.id === ammoDrop?.id) continue;
      square(supply.position, marker(3.1), '#93d2c2');
      if (supply.id === resourceAdvisory?.supply?.id) square(supply.position, marker(6), '#b8fff0');
    }
    if (ammoDrop) {
      const cue = ammoDropMapCue(ammoDrop.phase);
      patrol(ammoDrop.position, cue.color, cue.filled, cue.label);
      if (ammoDrop.id === resourceAdvisory?.supply?.id) square(ammoDrop.position, marker(6), '#b8fff0');
    }
    const defense = 'defense' in snapshot.combat ? snapshot.combat.defense : undefined;
    this.canvas.dataset.defenseTargetId = defense?.targetId ?? '';
    for (const objective of generated.mission.objectives) {
      if (
        (objective.type === 'rescue' || objective.type === 'retrieve') &&
        snapshot.objectives.find(({ id }) => id === objective.id)?.status !== 'complete'
      ) {
        circle(
          objective.pickupPosition,
          marker(4.2),
          isObjectiveAvailable(objective, snapshot.objectives) ? '#ffc770' : '#9c9b8a',
          false,
        );
      }
      if (objective.type === 'scan') {
        const progress = snapshot.objectives.find(({ id }) => id === objective.id);
        if (progress?.status === 'complete') continue;
        const color = progress?.scanState === 'lost' ? '#d27d6d' : '#b8fff0';
        square(objective.targetPosition, marker(4.2), color);
        circle(objective.targetPosition, marker(6.4), color, false);
      }
      if (objective.type === 'defend' && defense && defense.phase !== 'held') {
        const color = defense.phase === 'lost' ? '#d27d6d' : '#b8fff0';
        diamond(objective.targetPosition, marker(4.5), color);
      }
    }
    if (structureObjective?.status !== 'complete' && structureObjective !== undefined) {
      square(structureObjective.objective.targetPosition, marker(4.2), '#ffc770');
      circle(structureObjective.objective.targetPosition, marker(6.4), '#ffc770', false);
    }
    const allComplete = snapshot.objectives.every(({ status }) => status === 'complete');
    diamond(generated.mission.extractionPosition, marker(3.5), allComplete ? '#b7e698' : '#7b8b72');
    circle(waypoint.position, marker(7), '#ffc770', false);
    const flight = snapshot.combat.flight;
    const [x, y] = project(flight.position);
    context.save();
    context.translate(x, y);
    context.rotate(flight.yawRadians);
    context.beginPath();
    context.moveTo(0, -marker(6));
    context.lineTo(marker(3.8), marker(4));
    context.lineTo(0, marker(1.5));
    context.lineTo(-marker(3.8), marker(4));
    context.closePath();
    context.fillStyle = '#fff6db';
    context.fill();
    context.strokeStyle = '#272820';
    context.lineWidth = marker(1);
    context.stroke();
    context.restore();
  }

  reset(): void {
    this.#terrainColors.length = 0;
    this.#dirtyColumns.clear();
    this.#lastRebuild = 0;
    this.#terrainDirty = true;
  }

  #applyContextTransforms(): void {
    const ratio = this.#viewport.pixelRatio;
    this.#context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.#backgroundContext.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  #drawTerrain(
    generated: SortiePresentation,
    waterLevel?: (x: number, z: number) => number | undefined,
  ): void {
    const context = this.#backgroundContext;
    const gridWidth = Math.min(
      MAX_GRID_SIZE,
      Math.ceil(generated.mission.worldSize.x / TERRAIN_SAMPLE_SPACING),
    );
    const gridHeight = Math.min(
      MAX_GRID_SIZE,
      Math.ceil(generated.mission.worldSize.z / TERRAIN_SAMPLE_SPACING),
    );
    const width = this.#viewport.logicalWidth / gridWidth;
    const height = this.#viewport.logicalHeight / gridHeight;
    const { world } = generated;
    const chunkWidth = world.voxelSize * world.chunkSize;
    for (let z = 0; z < gridHeight; z += 1) {
      for (let x = 0; x < gridWidth; x += 1) {
        const worldX = ((x + 0.5) * generated.mission.worldSize.x) / gridWidth;
        const worldZ = ((z + 0.5) * generated.mission.worldSize.z) / gridHeight;
        const index = x + z * gridWidth;
        const column = `${Math.floor(worldX / chunkWidth)},${Math.floor(worldZ / chunkWidth)}`;
        if (this.#terrainColors[index] === undefined || this.#dirtyColumns.has(column)) {
          this.#terrainColors[index] = terrainColor(world, worldX, worldZ, waterLevel);
        }
        context.fillStyle = this.#terrainColors[index];
        context.fillRect(x * width, (gridHeight - z - 1) * height, width + 0.5, height + 0.5);
      }
    }
    this.#dirtyColumns.clear();
  }
}

function terrainColor(
  world: SortiePresentation['world'],
  worldX: number,
  worldZ: number,
  waterLevel?: (x: number, z: number) => number | undefined,
): string {
  const sample = world.sampleSurface(
    Math.floor(worldX / world.voxelSize),
    Math.floor(worldZ / world.voxelSize),
  );
  const top = (sample?.height ?? 0) * world.voxelSize;
  const water = waterLevel?.(worldX, worldZ);
  if (water !== undefined && top < water) {
    const depthShade = Math.min(1, Math.max(0, water - top) / 3);
    return `rgb(${Math.round(43 - depthShade * 8)},${Math.round(
      112 - depthShade * 12,
    )},${Math.round(128 - depthShade * 9)})`;
  }
  const material = world.getMaterial(sample?.materialId ?? 0);
  const color = material?.color ?? { r: 0.22, g: 0.23, b: 0.19 };
  const shade = 0.47 + Math.min(top, 18) * 0.023;
  const channel = (value: number) => Math.round(Math.min(1, value * shade + 0.1) * 255);
  return `rgb(${channel(color.r)},${channel(color.g)},${channel(color.b)})`;
}

function resolveViewport(viewport: TacticalMapViewport): ResolvedTacticalMapViewport {
  const maximumLogicalSize = viewport.mode === 'overview' ? MAX_OVERVIEW_LOGICAL_SIZE : MAX_LOGICAL_SIZE;
  return {
    logicalWidth: boundedLogicalSize(viewport.logicalSize.width, maximumLogicalSize),
    logicalHeight: boundedLogicalSize(viewport.logicalSize.height, maximumLogicalSize),
    pixelRatio: boundedPixelRatio(viewport.pixelRatio),
    mode: viewport.mode,
  };
}

function boundedLogicalSize(value: number, maximum: number): number {
  if (!Number.isFinite(value)) return MIN_LOGICAL_SIZE;
  return Math.round(Math.min(maximum, Math.max(MIN_LOGICAL_SIZE, value)));
}

function boundedPixelRatio(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_PIXEL_RATIO, Math.max(1, value));
}

function sameViewport(first: ResolvedTacticalMapViewport, second: ResolvedTacticalMapViewport): boolean {
  return (
    first.logicalWidth === second.logicalWidth &&
    first.logicalHeight === second.logicalHeight &&
    first.pixelRatio === second.pixelRatio &&
    first.mode === second.mode
  );
}

function markerMetrics(mode: TacticalMapMode): TacticalMapMarkerMetrics {
  return mode === 'overview'
    ? { scale: 1.3, labelFontSize: 8, installationFontSize: 9 }
    : { scale: 1, labelFontSize: 6, installationFontSize: 7 };
}
