import {
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  type SortieSnapshot,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { isObjectiveAvailable, type AirfieldResponseSnapshot } from '@voxel-strike/simulation';
import type { SortiePresentation } from './sortie-replay';
import { surfaceHeight } from '@voxel-strike/voxels';
import { selectWaypoint } from './waypoint-presentation';
import type { ResourceAdvisory } from './resource-guidance';
import { cargoPresentationStatus } from './target-indicators';

const TERRAIN_SAMPLE_SPACING = 4;
const MAX_GRID_SIZE = 64;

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
  #lastRebuild = 0;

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
  }

  invalidateTerrain(): void {
    this.#terrainDirty = true;
  }

  draw(
    generated: SortiePresentation,
    snapshot: SortieSnapshot,
    nowMs: number,
    resourceAdvisory: ResourceAdvisory | undefined,
    waterSurfaceHeight?: (x: number, z: number) => number | undefined,
    airfieldResponse?: AirfieldResponseSnapshot,
  ): void {
    if (this.#terrainDirty && (this.#lastRebuild === 0 || nowMs - this.#lastRebuild > 500)) {
      this.#drawTerrain(generated, waterSurfaceHeight);
      this.#terrainDirty = false;
      this.#lastRebuild = nowMs;
    }
    const context = this.#context;
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    context.drawImage(this.#background, 0, 0);
    const project = (point: Readonly<WorldVector3>): [number, number] => [
      (point.x / generated.mission.worldSize.x) * this.canvas.width,
      this.canvas.height - (point.z / generated.mission.worldSize.z) * this.canvas.height,
    ];
    const circle = (point: Readonly<WorldVector3>, radius: number, color: string, filled = true): void => {
      const [x, y] = project(point);
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.lineWidth = 1.4;
      context.strokeStyle = color;
      context.fillStyle = color;
      if (filled) context.fill();
      else context.stroke();
    };
    const square = (point: Readonly<WorldVector3>, radius: number, color: string): void => {
      const [x, y] = project(point);
      context.strokeStyle = color;
      context.lineWidth = 1.4;
      context.strokeRect(x - radius, y - radius, radius * 2, radius * 2);
    };
    const diamond = (point: Readonly<WorldVector3>, radius: number, color: string): void => {
      const [x, y] = project(point);
      context.save();
      context.translate(x, y);
      context.rotate(Math.PI / 4);
      context.strokeStyle = color;
      context.lineWidth = 1.6;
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
      context.rect(-2.8, -2.8, 5.6, 5.6);
      context.lineWidth = 1.4;
      context.strokeStyle = color;
      context.fillStyle = color;
      if (active) context.fill();
      else context.stroke();
      context.restore();
      context.save();
      context.fillStyle = active ? '#2a241d' : color;
      context.font = 'bold 6px sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(label, x, y + 0.3);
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
      context.moveTo(x - 5, y);
      context.lineTo(x + 5, y);
      context.moveTo(x, y - 5);
      context.lineTo(x, y + 5);
      context.lineWidth = 1.5;
      context.strokeStyle = color;
      context.stroke();
      circle(point, 2.8, color, active);
      if (label) {
        context.fillStyle = active ? '#2a241d' : color;
        context.font = 'bold 6px sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(label, x, y + 0.3);
      }
    };
    for (const site of generated.installations ?? []) {
      const [left, top] = project({ x: site.bounds.minX, y: 0, z: site.bounds.maxZ });
      const [right, bottom] = project({ x: site.bounds.maxX, y: 0, z: site.bounds.minZ });
      context.save();
      context.strokeStyle = '#b7c5bd';
      context.lineWidth = 0.8;
      context.strokeRect(left, top, right - left, bottom - top);
      context.fillStyle = '#e2e8de';
      context.font = 'bold 7px sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'bottom';
      context.fillText(site.kind === 'airfield' ? 'AIRFIELD' : 'BASE', (left + right) / 2, top - 1);
      context.restore();
    }
    const threatDefinitions = new Map((generated.combat.threats ?? []).map((threat) => [threat.id, threat]));
    const cargoByCarrier = new Map(
      (generated.combat.cargoDrops ?? []).map(({ carrierId, supplyId }) => [carrierId, supplyId]),
    );
    const waypoint = selectWaypoint(generated, snapshot);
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
      } else circle(threat.position, 3.2, color, active);
    }
    if (snapshot.combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION) {
      for (const prop of snapshot.combat.explosives) {
        if (prop.status === 'detonated') continue;
        square(prop.position, 2.2, '#f1b85c');
        if (prop.status === 'burning') circle(prop.position, 5, '#ff8754', false);
      }
    }
    for (const supply of snapshot.combat.supplies) {
      if (supply.collected) continue;
      square(supply.position, 3.1, '#93d2c2');
      if (supply.id === resourceAdvisory?.supply?.id) square(supply.position, 6, '#b8fff0');
    }
    for (const objective of generated.mission.objectives) {
      if (
        objective.type !== 'destroy' &&
        snapshot.objectives.find(({ id }) => id === objective.id)?.status !== 'complete'
      ) {
        circle(
          objective.pickupPosition,
          4.2,
          isObjectiveAvailable(objective, snapshot.objectives) ? '#ffc770' : '#9c9b8a',
          false,
        );
      }
    }
    const allComplete = snapshot.objectives.every(({ status }) => status === 'complete');
    diamond(generated.mission.extractionPosition, 3.5, allComplete ? '#b7e698' : '#7b8b72');
    circle(waypoint.position, 7, '#ffc770', false);
    const flight = snapshot.combat.flight;
    const [x, y] = project(flight.position);
    context.save();
    context.translate(x, y);
    context.rotate(flight.yawRadians);
    context.beginPath();
    context.moveTo(0, -6);
    context.lineTo(3.8, 4);
    context.lineTo(0, 1.5);
    context.lineTo(-3.8, 4);
    context.closePath();
    context.fillStyle = '#fff6db';
    context.fill();
    context.strokeStyle = '#272820';
    context.lineWidth = 1;
    context.stroke();
    context.restore();
  }

  reset(): void {
    this.#lastRebuild = 0;
    this.#terrainDirty = true;
  }

  #drawTerrain(
    generated: SortiePresentation,
    waterSurfaceHeight?: (x: number, z: number) => number | undefined,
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
    const width = this.canvas.width / gridWidth;
    const height = this.canvas.height / gridHeight;
    const { world } = generated;
    for (let z = 0; z < gridHeight; z += 1) {
      for (let x = 0; x < gridWidth; x += 1) {
        const worldX = ((x + 0.5) * generated.mission.worldSize.x) / gridWidth;
        const worldZ = ((z + 0.5) * generated.mission.worldSize.z) / gridHeight;
        const top = surfaceHeight(world, worldX, worldZ) ?? 0;
        const water = waterSurfaceHeight?.(worldX, worldZ);
        if (water !== undefined) {
          const depthShade = Math.min(1, Math.max(0, water - top) / 3);
          context.fillStyle = `rgb(${Math.round(43 - depthShade * 8)},${Math.round(
            112 - depthShade * 12,
          )},${Math.round(128 - depthShade * 9)})`;
          context.fillRect(x * width, (gridHeight - z - 1) * height, width + 0.5, height + 0.5);
          continue;
        }
        const material = world.getMaterial(
          world.getVoxel(
            Math.floor(worldX / world.voxelSize),
            top / world.voxelSize - 1,
            Math.floor(worldZ / world.voxelSize),
          ),
        );
        const color = material?.color ?? { r: 0.22, g: 0.23, b: 0.19 };
        const shade = 0.47 + Math.min(top, 18) * 0.023;
        const channel = (value: number) => Math.round(Math.min(1, value * shade + 0.1) * 255);
        context.fillStyle = `rgb(${channel(color.r)},${channel(color.g)},${channel(color.b)})`;
        context.fillRect(x * width, (gridHeight - z - 1) * height, width + 0.5, height + 0.5);
      }
    }
  }
}
