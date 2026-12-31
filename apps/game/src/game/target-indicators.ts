import type { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import type { Engine } from '@babylonjs/core/Engines/engine.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type {
  DestroyStructureObjective,
  ScanObjective,
  ExplosiveSnapshot,
  MissileTargetingSnapshot,
  ObjectiveProgress,
  SortieEvent,
  SupplySnapshot,
  ThreatSnapshot,
} from '@voxel-strike/contracts';
import { weaponAimPoint, type AirfieldResponseSnapshot } from '@voxel-strike/simulation';
import type { SortiePresentation, SortieTerrainView } from './sortie-replay';
import { enemyHelicopterName } from './aerial-threat-view';
import { GROUND_EQUIPMENT_PRESENTATION } from './equipment-presentation';
import { missileLocked } from './missile-targeting';

interface TargetView {
  element: HTMLElement;
  health: HTMLElement;
  healthFill: HTMLElement;
  capacity: number;
  baseTitle: string;
  cargoSupplyId?: string;
}

interface StructureTargetView {
  readonly element: HTMLElement;
  readonly objective: DestroyStructureObjective;
}

interface ScanTargetView {
  readonly element: HTMLElement;
  readonly objective: ScanObjective;
}

export type CargoPresentationStatus = 'carrying' | 'available' | 'collected' | 'lost';

export interface AirfieldMarkerCue {
  readonly phase: AirfieldResponseSnapshot['phase'];
  readonly label: string;
}

export function airfieldMarkerCue(response: AirfieldResponseSnapshot): AirfieldMarkerCue {
  const seconds = Math.ceil(response.launchTicksRemaining / 60);
  const label =
    response.phase === 'ready'
      ? 'parked at airfield'
      : response.phase === 'warning'
        ? `launch warning, ${seconds} second${seconds === 1 ? '' : 's'}`
        : response.phase === 'takeoff'
          ? 'taking off'
          : response.phase === 'active'
            ? 'airborne'
            : 'destroyed';
  return { phase: response.phase, label };
}

export function cargoPresentationStatus(
  armor: number,
  supplyId: string,
  supplies: readonly Readonly<SupplySnapshot>[],
): CargoPresentationStatus {
  if (armor > 0) return 'carrying';
  const supply = supplies.find(({ id }) => id === supplyId);
  if (!supply) return 'lost';
  return supply.collected ? 'collected' : 'available';
}

export function targetMarkerShouldBeVisible(armor: number, cargoStatus?: CargoPresentationStatus): boolean {
  return armor > 0 || (cargoStatus !== undefined && cargoStatus !== 'carrying');
}

const HEALTH_HOLD_SECONDS = 2.5;
const HEALTH_FADE_SECONDS = 1.5;

/** Presentation-only visibility policy driven by authoritative damage events. */
export class ThreatHealthBarPolicy {
  readonly #lastDamageAt = new Map<string, number>();

  consumeEvents(events: readonly SortieEvent[], timeSeconds: number): void {
    if (!Number.isFinite(timeSeconds) || timeSeconds < 0) return;
    for (const event of events) {
      if (event.type === 'actor-destroyed') {
        this.#lastDamageAt.delete(event.targetId);
        continue;
      }
      if (event.type !== 'damage-applied' || event.amount <= 0) continue;
      if (event.armorRemaining === 0) this.#lastDamageAt.delete(event.targetId);
      else this.#lastDamageAt.set(event.targetId, timeSeconds);
    }
  }

  opacity(threatId: string, timeSeconds: number): number {
    const damagedAt = this.#lastDamageAt.get(threatId);
    if (damagedAt === undefined || !Number.isFinite(timeSeconds)) return 0;
    const elapsed = Math.max(0, timeSeconds - damagedAt);
    if (elapsed <= HEALTH_HOLD_SECONDS) return 1;
    return Math.max(0, 1 - (elapsed - HEALTH_HOLD_SECONDS) / HEALTH_FADE_SECONDS);
  }

  reset(): void {
    this.#lastDamageAt.clear();
  }
}

/** World-space threat feedback projected onto the canvas; cover hides occluded markers. */
export class TargetIndicators {
  readonly #views = new Map<string, TargetView>();
  readonly #infrastructureViews = new Map<string, HTMLElement>();
  readonly #structureViews = new Map<string, StructureTargetView>();
  readonly #scanViews = new Map<string, ScanTargetView>();
  readonly #healthPolicy = new ThreatHealthBarPolicy();
  readonly #missileLock = document.createElement('span');
  readonly #missileLockLabel = document.createElement('span');

  constructor(
    private readonly container: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
  ) {
    this.#missileLock.className = 'missile-target-lock';
    this.#missileLockLabel.className = 'missile-target-lock-label';
    this.#missileLockLabel.setAttribute('aria-hidden', 'true');
    this.#missileLock.append(this.#missileLockLabel);
  }

  reset(generated: SortiePresentation): void {
    this.#views.clear();
    this.#infrastructureViews.clear();
    this.#structureViews.clear();
    this.#scanViews.clear();
    this.#healthPolicy.reset();
    this.container.replaceChildren();
    const cargoByCarrier = new Map(
      (generated.combat.cargoDrops ?? []).map(({ carrierId, supplyId }) => [carrierId, supplyId]),
    );
    const waveThreatIds = new Set(generated.combat.defense?.waves.flatMap(({ threatIds }) => threatIds));
    for (const threat of generated.combat.threats ?? []) {
      const element = document.createElement('span');
      element.className = 'target-indicator';
      element.dataset.threatId = threat.id;
      if (threat.hostileWeapon) element.dataset.hostileWeapon = threat.hostileWeapon;
      const mobile = threat.patrol?.kind === 'scout-loop' || threat.roadTravel !== undefined;
      const aerial = threat.aerial !== undefined;
      const equipment = generated.equipment?.[threat.id];
      element.dataset.threatKind = threat.roadTravel
        ? 'convoy'
        : aerial
          ? 'helicopter'
          : equipment
            ? mobile
              ? 'patrol'
              : 'ground'
            : mobile
              ? 'scout'
              : 'turret';
      if (equipment) element.dataset.equipment = equipment;
      const pursuer = waveThreatIds.has(threat.id);
      if (pursuer) element.dataset.defensePursuer = '';
      const baseTitle = pursuer
        ? 'Relay raider'
        : aerial
          ? enemyHelicopterName(generated.mission.seed)
          : equipment
            ? GROUND_EQUIPMENT_PRESENTATION[equipment].name
            : mobile
              ? 'Mobile scout'
              : 'Defense turret';
      const cargoSupplyId = cargoByCarrier.get(threat.id);
      element.title = cargoSupplyId ? `${baseTitle}, carrying supplies` : baseTitle;
      if (cargoSupplyId) element.dataset.cargoStatus = 'carrying';
      element.setAttribute('aria-label', element.title);
      element.hidden = true;
      const health = document.createElement('span');
      health.className = 'target-health';
      health.hidden = true;
      health.setAttribute('role', 'progressbar');
      health.setAttribute('aria-label', `${element.title} armor`);
      health.setAttribute('aria-valuemin', '0');
      health.setAttribute('aria-valuemax', String(threat.armor));
      health.setAttribute('aria-valuenow', String(threat.armor));
      const healthFill = document.createElement('i');
      healthFill.className = 'target-health-fill';
      health.append(healthFill);
      element.append(health);
      this.container.append(element);
      this.#views.set(threat.id, {
        element,
        health,
        healthFill,
        capacity: threat.armor,
        baseTitle,
        ...(cargoSupplyId === undefined ? {} : { cargoSupplyId }),
      });
    }
    for (const prop of generated.combat.explosives ?? []) {
      const marker = document.createElement('span');
      marker.className = 'infrastructure-indicator';
      marker.dataset.structureId = prop.id;
      marker.dataset.kind = prop.kind;
      marker.setAttribute('role', 'img');
      marker.hidden = true;
      this.container.append(marker);
      this.#infrastructureViews.set(prop.id, marker);
    }
    for (const objective of generated.mission.objectives) {
      if (objective.type !== 'destroy-structure') continue;
      const marker = document.createElement('span');
      marker.className = 'structure-objective-indicator';
      marker.dataset.structureObjectiveId = objective.id;
      marker.dataset.structureId = objective.structureId;
      marker.dataset.structureKind = objective.targetKind;
      marker.dataset.structureStatus = 'pending';
      marker.dataset.structureCompletedCount = '0';
      marker.dataset.structureRequiredCount = String(objective.requiredRemovedVoxels);
      marker.dataset.visibleMarker = 'false';
      marker.dataset.label = objective.label;
      marker.dataset.worldPosition = [
        objective.targetPosition.x,
        objective.targetPosition.y,
        objective.targetPosition.z,
      ]
        .map((coordinate) => coordinate.toFixed(3))
        .join(',');
      marker.setAttribute('role', 'img');
      marker.setAttribute('aria-label', `${objective.label}, 0%`);
      marker.hidden = true;
      this.container.append(marker);
      this.#structureViews.set(objective.id, { element: marker, objective });
    }
    for (const objective of generated.mission.objectives) {
      if (objective.type !== 'scan') continue;
      const marker = document.createElement('span');
      marker.className = 'scan-objective-indicator';
      marker.dataset.scanObjectiveId = objective.id;
      marker.dataset.scanState = 'out-of-range';
      marker.dataset.visibleMarker = 'false';
      marker.dataset.label = objective.label;
      marker.dataset.worldPosition = [
        objective.targetPosition.x,
        objective.targetPosition.y,
        objective.targetPosition.z,
      ]
        .map((coordinate) => coordinate.toFixed(3))
        .join(',');
      marker.setAttribute('role', 'img');
      marker.setAttribute('aria-label', `${objective.label}, out of range`);
      marker.hidden = true;
      this.container.append(marker);
      this.#scanViews.set(objective.id, { element: marker, objective });
    }
    this.#hideMissileLock();
    this.container.append(this.#missileLock);
  }

  consumeEvents(events: readonly SortieEvent[], timeSeconds: number): void {
    this.#healthPolicy.consumeEvents(events, timeSeconds);
  }

  update(
    threats: readonly ThreatSnapshot[],
    terrain: SortieTerrainView,
    scene: Scene,
    camera: ArcRotateCamera,
    engine: Engine,
    timeSeconds: number,
    lockedAirThreatId?: string,
    explosives: readonly ExplosiveSnapshot[] = [],
    supplies: readonly SupplySnapshot[] = [],
    airfieldResponse?: AirfieldResponseSnapshot,
    objectives: readonly ObjectiveProgress[] = [],
    missileTargeting?: Readonly<MissileTargetingSnapshot>,
  ): void {
    const width = engine.getRenderWidth();
    const height = engine.getRenderHeight();
    const viewport = camera.viewport.toGlobal(width, height);
    for (const threat of threats) {
      const view = this.#views.get(threat.id);
      if (!view) continue;
      view.element.dataset.armor = String(threat.armor);
      const responseCue =
        airfieldResponse?.aircraftId === threat.id ? airfieldMarkerCue(airfieldResponse) : undefined;
      if (responseCue) {
        view.element.dataset.airfieldPhase = responseCue.phase;
        view.element.dataset.markerRole = 'airfield-response';
        view.element.title = `${view.baseTitle}, ${responseCue.label}`;
        view.element.setAttribute('aria-label', view.element.title);
      } else if (view.element.dataset.markerRole === 'airfield-response') {
        delete view.element.dataset.airfieldPhase;
        delete view.element.dataset.markerRole;
        view.element.title = view.baseTitle;
        view.element.setAttribute('aria-label', view.baseTitle);
      }
      let cargoStatus: CargoPresentationStatus | undefined;
      let markerPosition = weaponAimPoint(threat);
      if (view.cargoSupplyId) {
        cargoStatus = cargoPresentationStatus(threat.armor, view.cargoSupplyId, supplies);
        const cargoSupply = supplies.find(({ id }) => id === view.cargoSupplyId);
        if (cargoStatus !== 'carrying' && cargoSupply) markerPosition = cargoSupply.position;
        const label =
          cargoStatus === 'carrying'
            ? 'carrying supplies'
            : cargoStatus === 'available'
              ? 'cargo available'
              : cargoStatus === 'collected'
                ? 'cargo collected'
                : 'cargo lost';
        view.element.dataset.cargoStatus = cargoStatus;
        view.element.dataset.markerRole = cargoStatus === 'carrying' ? 'hostile' : 'cargo-status';
        view.element.title = `${view.baseTitle}, ${label}`;
        view.element.setAttribute('aria-label', view.element.title);
      }
      view.health.setAttribute('aria-valuenow', String(threat.armor));
      view.health.setAttribute('aria-valuetext', `${threat.armor} of ${view.capacity} armor`);
      view.element.toggleAttribute('data-air-lock', lockedAirThreatId === threat.id && threat.armor > 0);
      view.element.dataset.worldPosition = [markerPosition.x, markerPosition.y, markerPosition.z]
        .map((coordinate) => coordinate.toFixed(3))
        .join(',');
      const projected = Vector3.Project(
        new Vector3(markerPosition.x, markerPosition.y, markerPosition.z),
        Matrix.Identity(),
        scene.getTransformMatrix(),
        viewport,
      );
      const visible =
        targetMarkerShouldBeVisible(threat.armor, cargoStatus) &&
        projected.z >= 0 &&
        projected.z <= 1 &&
        projected.x > 0 &&
        projected.x < width &&
        projected.y > 0 &&
        projected.y < height;
      if (!visible || terrain.traceTerrain(camera.globalPosition, markerPosition)) {
        view.element.hidden = true;
        continue;
      }
      const x = (projected.x * this.canvas.clientWidth) / width;
      const y = (projected.y * this.canvas.clientHeight) / height;
      view.element.hidden = false;
      view.element.style.left = `${x}px`;
      view.element.style.top = `${y}px`;
      const healthOpacity = this.#healthPolicy.opacity(threat.id, timeSeconds);
      view.health.hidden = threat.armor === 0 || healthOpacity === 0;
      view.health.style.opacity = healthOpacity.toFixed(3);
      view.healthFill.style.width = `${(100 * threat.armor) / Math.max(1, view.capacity)}%`;
    }
    for (const prop of explosives) {
      const element = this.#infrastructureViews.get(prop.id);
      if (!element) continue;
      const label = prop.kind === 'fuel-tank' ? 'FUEL' : 'AMMO';
      if (element.dataset.status !== prop.status) {
        element.dataset.status = prop.status;
        element.dataset.label = prop.status === 'burning' ? 'BURNING' : label;
        element.setAttribute(
          'aria-label',
          `${prop.kind === 'fuel-tank' ? 'Fuel tank' : 'Ammunition store'}, ${prop.status}`,
        );
      }
      if (prop.status === 'detonated') {
        element.hidden = true;
        continue;
      }
      const { x, z } = prop.position;
      const surface = terrain.surfaceHeight(x, z) ?? prop.position.y;
      const point = { x, y: surface + 0.12, z };
      const projected = Vector3.Project(
        new Vector3(point.x, point.y, point.z),
        Matrix.Identity(),
        scene.getTransformMatrix(),
        viewport,
      );
      const visible =
        projected.z >= 0 &&
        projected.z <= 1 &&
        projected.x > 0 &&
        projected.x < width &&
        projected.y > 0 &&
        projected.y < height;
      if (!visible || terrain.traceTerrain(camera.globalPosition, point)) {
        element.hidden = true;
        continue;
      }
      element.hidden = false;
      element.style.left = `${(projected.x * this.canvas.clientWidth) / width}px`;
      element.style.top = `${(projected.y * this.canvas.clientHeight) / height}px`;
    }
    for (const [objectiveId, view] of this.#structureViews) {
      const progress = objectives.find(({ id }) => id === objectiveId);
      const status = progress?.status ?? 'pending';
      const completedCount = progress?.completedCount ?? 0;
      const requiredCount = progress?.requiredCount ?? view.objective.requiredRemovedVoxels;
      view.element.dataset.structureStatus = status;
      view.element.dataset.structureCompletedCount = String(completedCount);
      view.element.dataset.structureRequiredCount = String(requiredCount);
      const percent = Math.floor((100 * completedCount) / Math.max(1, requiredCount));
      view.element.setAttribute(
        'aria-label',
        status === 'complete' ? `${view.objective.label}, disabled` : `${view.objective.label}, ${percent}%`,
      );
      if (status === 'complete') {
        view.element.hidden = true;
        view.element.dataset.visibleMarker = 'false';
        continue;
      }
      const point = view.objective.targetPosition;
      const projected = Vector3.Project(
        new Vector3(point.x, point.y, point.z),
        Matrix.Identity(),
        scene.getTransformMatrix(),
        viewport,
      );
      if (projected.z < 0 || projected.z > 1) {
        view.element.hidden = true;
        view.element.dataset.visibleMarker = 'false';
        continue;
      }
      const margin = 24;
      const x = Math.min(
        Math.max((projected.x * this.canvas.clientWidth) / width, margin),
        Math.max(margin, this.canvas.clientWidth - margin),
      );
      const y = Math.min(
        Math.max((projected.y * this.canvas.clientHeight) / height, margin),
        Math.max(margin, this.canvas.clientHeight - margin),
      );
      view.element.hidden = false;
      view.element.dataset.visibleMarker = 'true';
      view.element.style.left = `${x}px`;
      view.element.style.top = `${y}px`;
    }
    for (const [objectiveId, view] of this.#scanViews) {
      const progress = objectives.find(({ id }) => id === objectiveId);
      const state = progress?.scanState ?? 'out-of-range';
      view.element.dataset.scanState = state;
      const percent = Math.floor(
        (100 * (progress?.interactionTicks ?? 0)) /
          Math.max(1, progress?.requiredInteractionTicks ?? view.objective.requiredScanTicks),
      );
      view.element.dataset.scanProgress = String(percent);
      view.element.setAttribute(
        'aria-label',
        state === 'scanning'
          ? `${view.objective.label}, scanning ${percent}%`
          : `${view.objective.label}, ${state.replaceAll('-', ' ')}`,
      );
      if (progress?.status === 'complete') {
        view.element.hidden = true;
        view.element.dataset.visibleMarker = 'false';
        continue;
      }
      const point = view.objective.targetPosition;
      const projected = Vector3.Project(
        new Vector3(point.x, point.y, point.z),
        Matrix.Identity(),
        scene.getTransformMatrix(),
        viewport,
      );
      if (projected.z < 0 || projected.z > 1) {
        view.element.hidden = true;
        view.element.dataset.visibleMarker = 'false';
        continue;
      }
      const margin = 24;
      const x = Math.min(
        Math.max((projected.x * this.canvas.clientWidth) / width, margin),
        Math.max(margin, this.canvas.clientWidth - margin),
      );
      const y = Math.min(
        Math.max((projected.y * this.canvas.clientHeight) / height, margin),
        Math.max(margin, this.canvas.clientHeight - margin),
      );
      view.element.hidden = false;
      view.element.dataset.visibleMarker = 'true';
      view.element.style.left = `${x}px`;
      view.element.style.top = `${y}px`;
    }
    const lockPosition = missileTargeting?.targetPosition;
    if (!lockPosition || !missileTargeting.targetId) {
      this.#hideMissileLock();
      return;
    }
    const projected = Vector3.Project(
      new Vector3(lockPosition.x, lockPosition.y, lockPosition.z),
      Matrix.Identity(),
      scene.getTransformMatrix(),
      viewport,
    );
    const targetView = this.#views.get(missileTargeting.targetId);
    if (
      targetView?.element.hidden === true ||
      projected.z < 0 ||
      projected.z > 1 ||
      projected.x < 0 ||
      projected.x > width ||
      projected.y < 0 ||
      projected.y > height
    ) {
      this.#hideMissileLock();
      return;
    }
    this.#missileLock.hidden = false;
    const locked = missileLocked(missileTargeting);
    const progress = Math.min(1, missileTargeting.acquiredTicks / missileTargeting.requiredTicks);
    this.#missileLock.dataset.targetId = missileTargeting.targetId;
    this.#missileLock.dataset.lockState = locked ? 'locked' : 'acquiring';
    this.#missileLock.style.left = `${(projected.x * this.canvas.clientWidth) / width}px`;
    this.#missileLock.style.top = `${(projected.y * this.canvas.clientHeight) / height}px`;
    this.#missileLock.style.width = `${64 - progress * 24}px`;
    this.#missileLock.style.height = `${52 - progress * 18}px`;
    const label = locked ? 'Locked' : 'Locking';
    if (this.#missileLockLabel.textContent !== label) this.#missileLockLabel.textContent = label;
  }

  #hideMissileLock(): void {
    if (this.#missileLock.hidden) return;
    this.#missileLock.hidden = true;
    delete this.#missileLock.dataset.targetId;
    delete this.#missileLock.dataset.lockState;
    this.#missileLockLabel.textContent = '';
  }
}
