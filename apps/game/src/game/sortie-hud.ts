import {
  SIMULATION_TICKS_PER_SECOND,
  type AmmoDropSnapshot,
  type DefenseSnapshot,
  type ObjectiveProgress,
  type SortieSnapshot,
} from '@voxel-strike/contracts';
import { isObjectiveAvailable, type AirfieldResponseSnapshot } from '@voxel-strike/simulation';
import type { SortiePresentation } from './sortie-replay';
import type { FlightCameraBasis } from './flight-view';
import { horizontalSpeed } from './flight-view';
import {
  fieldObjectivePresentation,
  selectWaypoint,
  structureObjectivePresentation,
} from './waypoint-presentation';
import type { ResourceAdvisory } from './resource-guidance';
import { missileTargetingOf } from './missile-targeting';

const CAMERA_DIRECTIONS = [
  'forward',
  'forward-right',
  'right',
  'back-right',
  'back',
  'back-left',
  'left',
  'forward-left',
] as const;

const RECOVERY_CONFIRMATION = {
  'prisoner-of-war': 'POW aboard',
  'downed-pilot': 'Pilot aboard',
  'crash-black-box': 'Black box recovered',
} as const;

export function getElement<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}

export interface AirfieldHudCue {
  readonly phase: AirfieldResponseSnapshot['phase'];
  readonly text: string;
  readonly announcement: string;
}

export function ammoDropHudText(drop: Readonly<AmmoDropSnapshot>, tick: number): string {
  const seconds = Math.ceil(Math.max(0, (drop.phaseEndsAtTick ?? tick) - tick) / SIMULATION_TICKS_PER_SECOND);
  const remaining = drop.deliveriesTotal - drop.deliveriesCollected;
  switch (drop.phase) {
    case 'waiting':
      return `Ammo drop · In ${seconds} s · ${remaining} left`;
    case 'descending':
      return `Ammo drop · Descending · ${seconds} s`;
    case 'ready':
      return `Ammo drop · Ready · ${remaining} left`;
    case 'delayed':
      return `Ammo drop · Landing blocked · Retry in ${seconds} s`;
    case 'exhausted':
      return 'Ammo drop · Reserve exhausted';
  }
}

export function ammoDropAnnouncement(phase: AmmoDropSnapshot['phase']): string {
  switch (phase) {
    case 'descending':
      return 'Ammunition drop descending.';
    case 'ready':
      return 'Ammunition drop ready for recovery.';
    case 'delayed':
      return 'Ammunition drop delayed. Landing zone blocked.';
    case 'exhausted':
      return 'Ammunition drop reserve exhausted.';
    case 'waiting':
      return '';
  }
}

export function structureObjectiveProgressText(
  progress: Pick<ObjectiveProgress, 'status' | 'completedCount' | 'requiredCount'>,
): string {
  return progress.status === 'complete'
    ? 'Disabled'
    : `${Math.floor((100 * progress.completedCount) / Math.max(1, progress.requiredCount))}%`;
}

function defenseObjectiveProgressText(defense: Readonly<DefenseSnapshot>): string {
  const health = `${defense.targetHealth}/${defense.maximumTargetHealth} HP`;
  const seconds = Math.ceil(defense.ticksRemaining / SIMULATION_TICKS_PER_SECOND);
  if (defense.phase === 'held') return `${health} · Held`;
  if (defense.phase === 'lost') return `${health} · Target lost`;
  if (defense.phase === 'ready') return `${health} · ${seconds} s defense`;
  const wave = `Wave ${defense.wavesArrived}/${defense.totalWaves}`;
  const next =
    defense.nextWaveTicks === null
      ? 'Final wave'
      : `${wave} · Next in ${Math.ceil(defense.nextWaveTicks / SIMULATION_TICKS_PER_SECOND)} s`;
  return `${health} · ${seconds} s left\n${next}`;
}

export function scanObjectiveProgressText(
  progress: Pick<ObjectiveProgress, 'status' | 'interactionTicks' | 'requiredInteractionTicks' | 'scanState'>,
): string {
  if (progress.status === 'complete' || progress.scanState === 'captured') return 'Captured';
  if (progress.scanState === 'lost') return 'Subject lost';
  const stateText = (() => {
    switch (progress.scanState) {
      case 'out-of-range':
        return 'Out of range';
      case 'unframed':
        return 'Frame target';
      case 'obstructed':
        return 'Obstructed';
      case 'unstable':
        return 'Stabilize';
      case 'ready':
        return 'Hold E to scan';
      case 'scanning':
        return 'Scanning';
      default:
        return 'Pending';
    }
  })();
  if (progress.interactionTicks === 0) return stateText;
  const percent = Math.floor(
    (100 * progress.interactionTicks) / Math.max(1, progress.requiredInteractionTicks),
  );
  return progress.scanState === 'scanning' ? `${percent}%` : `${percent}% · ${stateText}`;
}

export function airfieldHudCue(response: AirfieldResponseSnapshot): AirfieldHudCue {
  const seconds = Math.ceil(response.launchTicksRemaining / SIMULATION_TICKS_PER_SECOND);
  switch (response.phase) {
    case 'ready':
      return {
        phase: response.phase,
        text: 'Airfield · Aircraft parked',
        announcement: 'Airfield response aircraft parked.',
      };
    case 'warning':
      return {
        phase: response.phase,
        text: `Airfield · Scramble in ${seconds} s`,
        announcement: `Airfield response warning. Aircraft launch in ${seconds} second${seconds === 1 ? '' : 's'}.`,
      };
    case 'takeoff':
      return {
        phase: response.phase,
        text: 'Airfield · Enemy taking off',
        announcement: 'Airfield response aircraft taking off.',
      };
    case 'active':
      return {
        phase: response.phase,
        text: 'Airfield · Enemy airborne',
        announcement: 'Airfield response aircraft airborne.',
      };
    case 'destroyed':
      return {
        phase: response.phase,
        text: 'Airfield · Aircraft destroyed',
        announcement: 'Airfield response aircraft destroyed.',
      };
  }
}

function createAirfieldStatus(): { visual: HTMLParagraphElement; live: HTMLSpanElement } {
  const existingVisual = document.getElementById('airfield-response-status') as HTMLParagraphElement | null;
  const existingLive = document.getElementById('airfield-response-live') as HTMLSpanElement | null;
  if (existingVisual && existingLive) return { visual: existingVisual, live: existingLive };
  const visual = document.createElement('p');
  visual.id = 'airfield-response-status';
  visual.className = 'airfield-response-status';
  visual.hidden = true;
  visual.setAttribute('aria-hidden', 'true');
  const live = document.createElement('span');
  live.id = 'airfield-response-live';
  live.className = 'visually-hidden';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  getElement('mission-brief').after(visual, live);
  return { visual, live };
}

interface ObjectiveRow {
  row: HTMLLIElement;
  icon: HTMLElement;
  progress: HTMLElement;
  announcement?: HTMLElement;
}
export class SortieHud {
  readonly #rows = new Map<string, ObjectiveRow>();
  readonly #objectives = getElement<HTMLOListElement>('objective-list');
  readonly #status = getElement('sortie-status');
  readonly #armor = getElement('armor');
  readonly #fuel = getElement('fuel');
  readonly #cannon = getElement('cannon-ammo');
  readonly #stock = getElement('aircraft-stock');
  readonly #rocketLabel = getElement('rocket-label');
  readonly #rockets = getElement('rockets');
  readonly #airToAirStock = getElement('air-to-air-stock');
  readonly #airToGroundStock = getElement('air-to-ground-stock');
  readonly #airToAirMissiles = getElement('air-to-air-missiles');
  readonly #airToGroundMissiles = getElement('air-to-ground-missiles');
  readonly #speed = getElement('speed');
  readonly #position = getElement('position');
  readonly #clearance = getElement('clearance');
  readonly #removed = getElement('terrain-edits');
  readonly #hint = getElement('interaction-hint');
  readonly #arrow = getElement('nav-arrow');
  readonly #waypointName = getElement('waypoint-name');
  readonly #waypointDistance = getElement('waypoint-distance');
  readonly #armorBar = getElement('armor-bar');
  readonly #fuelBar = getElement('fuel-bar');
  readonly #flightMode = getElement('flight-mode');
  readonly #resourceAdvisory = getElement('resource-advisory');
  readonly #resourceAdvisoryLive = getElement('resource-advisory-live');
  readonly #resourceAdvisoryStatus = getElement('resource-advisory-status');
  readonly #resourceAdvisoryNavigation = getElement('resource-advisory-navigation');
  readonly #resourceAdvisoryArrow = getElement('resource-advisory-arrow');
  readonly #resourceAdvisoryDistance = getElement('resource-advisory-distance');
  readonly #airfieldStatus = createAirfieldStatus();
  readonly #ammoDropStatus = getElement('ammo-drop-status');
  readonly #ammoDropLive = getElement('ammo-drop-live');
  #lastAirfieldPhase: AirfieldResponseSnapshot['phase'] | undefined;
  #lastAmmoDropPhase: AmmoDropSnapshot['phase'] | undefined;

  reset(generated: SortiePresentation): void {
    this.#rows.clear();
    this.#objectives.replaceChildren();
    const hasScout =
      generated.combat.threats?.some((threat) => threat.patrol?.kind === 'scout-loop') ?? false;
    const hasAircraft = generated.combat.threats?.some((threat) => threat.aerial !== undefined) ?? false;
    const hasConvoy = generated.combat.threats?.some((threat) => threat.roadTravel !== undefined) ?? false;
    const hasCargo = (generated.combat.cargoDrops?.length ?? 0) > 0;
    const patrolKey = getElement('scout-key');
    patrolKey.hidden = !hasScout && !hasConvoy;
    patrolKey.textContent = hasCargo
      ? 'Patrol/cargo convoy'
      : hasConvoy
        ? 'Patrol/convoy'
        : generated.equipment
          ? 'Patrol'
          : 'Scout';
    getElement('air-key').hidden = !hasAircraft;
    const launcherObjectives = new Set(
      generated.mission.objectives
        .filter(
          (objective) =>
            objective.type === 'destroy' &&
            generated.combat.threats?.some(
              (threat) => threat.attackProfile === 'passive' && objective.targetIds.includes(threat.id),
            ),
        )
        .map(({ id }) => id),
    );
    const operations = generated.mission.objectives.some(
      (objective) =>
        (objective.type === 'rescue' || objective.type === 'retrieve') &&
        objective.prerequisiteIds !== undefined,
    );
    this.#objectives.dataset.operations = String(operations);
    this.#objectives.dataset.fieldObjectiveId = generated.fieldObjective?.objectiveId ?? '';
    this.#objectives.dataset.fieldObjectiveKind = generated.fieldObjective?.kind ?? '';
    this.#objectives.dataset.fieldObjectiveStatus = '';
    this.#objectives.dataset.fieldObjectiveLiveTargets = '0';
    const structureObjective = generated.mission.objectives.find(
      (objective) => objective.type === 'destroy-structure',
    );
    this.#objectives.dataset.structureObjectiveId = structureObjective?.id ?? '';
    this.#objectives.dataset.structureId = structureObjective?.structureId ?? '';
    this.#objectives.dataset.structureKind = structureObjective?.targetKind ?? '';
    this.#objectives.dataset.structureStatus = '';
    this.#objectives.dataset.structureCompletedCount = '0';
    this.#objectives.dataset.structureRequiredCount = String(structureObjective?.requiredRemovedVoxels ?? 0);
    const scanObjectives = generated.mission.objectives.filter((objective) => objective.type === 'scan');
    const hasDefense = generated.combat.defense !== undefined;
    this.#objectives.dataset.reconnaissance = String(scanObjectives.length > 0);
    this.#objectives.dataset.scanCount = String(scanObjectives.length);
    const objectiveInstruction = hasDefense
      ? 'Approach the allied relay and intercept the incoming waves. Complete both installations, then extract.'
      : scanObjectives.length > 0
        ? scanObjectives.some(({ subjectStructureId }) => subjectStructureId !== undefined)
          ? 'Photograph the marked subject, complete both installation operations and return to extraction.'
          : 'Capture every marked observation point, complete both installation operations and return to extraction.'
        : structureObjective
          ? 'Complete the marked assignment and both installation operations, then extract.'
          : generated.fieldObjective
            ? 'Complete the marked assignment and all objectives, then extract.'
            : operations
              ? 'Clear either installation, secure its objective and return to extraction.'
              : launcherObjectives.size > 0
                ? 'Disable defense and launcher. Secure objective and extract.'
                : hasAircraft
                  ? 'Disable defenses, secure the field objective and extract.'
                  : 'Disable air defenses, secure the field objective and extract.';
    const patrolWarning = hasCargo
      ? ' A marked convoy vehicle carries recoverable supplies.'
      : hasConvoy
        ? ' Watch for road convoys and hostile patrols.'
        : hasAircraft
          ? ' Watch for ground and air patrols.'
          : hasScout
            ? ' Watch for the mobile scout.'
            : '';
    getElement('mission-brief').textContent = objectiveInstruction + patrolWarning;
    for (const objective of generated.mission.objectives) {
      const label =
        objective.label ??
        (objective.type === 'destroy'
          ? launcherObjectives.has(objective.id)
            ? 'Disable defense and launcher'
            : generated.equipment
              ? 'Disable defenses'
              : 'Disable air defenses'
          : objective.type === 'rescue'
            ? 'Rescue the surveyor'
            : 'Retrieve field codes');
      const row = this.#addRow(objective.id, label);
      if (objective.id === generated.recoveryScenario?.objectiveId) {
        row.dataset.recoveryKind = generated.recoveryScenario.kind;
      }
      if (objective.type === 'destroy-structure') {
        row.dataset.structureObjectiveId = objective.id;
        row.dataset.structureId = objective.structureId;
        row.dataset.structureKind = objective.targetKind;
      }
      if (objective.type === 'scan') {
        row.dataset.scanObjectiveId = objective.id;
        row.dataset.scanState = 'out-of-range';
        row.dataset.scanTicks = '0';
        row.dataset.scanRequiredTicks = String(objective.requiredScanTicks);
      }
      if (objective.type === 'defend') {
        row.dataset.defenseTargetId = objective.targetId;
        const view = this.#rows.get(objective.id)!;
        const announcement = document.createElement('span');
        announcement.className = 'visually-hidden';
        announcement.setAttribute('role', 'status');
        row.append(announcement);
        view.announcement = announcement;
      }
    }
    this.#addRow('extraction', 'Extract safely');
    this.#status.dataset.seed = String(generated.mission.seed);
    this.#setResourceAdvisory(undefined);
    this.#setAirfieldResponse(undefined);
    this.#setAmmoDrop(undefined, 0);
  }

  update(
    generated: SortiePresentation,
    snapshot: SortieSnapshot,
    clearance: number,
    basis: FlightCameraBasis,
    paused: boolean,
    removedVoxels: number,
    resourceAdvisory: ResourceAdvisory | undefined,
    airfieldResponse?: AirfieldResponseSnapshot,
  ): void {
    const { flight, resources } = snapshot.combat;
    const caps = generated.combat.resourceCapacities;
    const displayStatus = paused ? 'paused' : snapshot.status;
    this.#status.dataset.sortieStatus = displayStatus;
    this.#status.dataset.tick = String(snapshot.combat.tick);
    this.#status.textContent =
      displayStatus === 'paused'
        ? 'Paused'
        : displayStatus === 'succeeded'
          ? 'Complete'
          : displayStatus === 'failed'
            ? 'Failed'
            : 'In flight';
    this.#armor.textContent = `${resources.armor}/${caps.armor}`;
    this.#armor.dataset.resourceArmor = String(resources.armor);
    this.#armorBar.style.width = `${(100 * resources.armor) / Math.max(caps.armor, 1)}%`;
    const seconds = Math.ceil(resources.fuelTicks / SIMULATION_TICKS_PER_SECOND);
    this.#fuel.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    this.#fuel.dataset.resourceFuel = String(resources.fuelTicks);
    this.#fuelBar.style.width = `${(100 * resources.fuelTicks) / Math.max(caps.fuelTicks, 1)}%`;
    this.#cannon.textContent = String(resources.cannonAmmo);
    this.#cannon.dataset.resourceCannon = String(resources.cannonAmmo);
    this.#rockets.textContent = String(resources.rockets);
    this.#rockets.dataset.resourceRockets = String(resources.rockets);
    const missileMode = missileTargetingOf(snapshot)?.mode;
    const splitMissileStock =
      resources.airToAirMissiles !== undefined && resources.airToGroundMissiles !== undefined;
    this.#stock.toggleAttribute('data-split-missile-stock', splitMissileStock);
    if (splitMissileStock && missileMode) this.#stock.dataset.selectedMissile = missileMode;
    else delete this.#stock.dataset.selectedMissile;
    const rocketLabel = missileMode && !splitMissileStock ? 'Missiles' : 'Rockets';
    if (this.#rocketLabel.textContent !== rocketLabel) this.#rocketLabel.textContent = rocketLabel;
    this.#airToAirStock.hidden = !splitMissileStock;
    this.#airToGroundStock.hidden = !splitMissileStock;
    if (splitMissileStock) {
      this.#airToAirMissiles.textContent = String(resources.airToAirMissiles);
      this.#airToGroundMissiles.textContent = String(resources.airToGroundMissiles);
    }
    this.#speed.textContent = `${horizontalSpeed(flight).toFixed(1)}`;
    this.#speed.dataset.flightSpeed = horizontalSpeed(flight).toFixed(2);
    this.#position.textContent = `${flight.position.x.toFixed(1)} / ${flight.position.z.toFixed(1)}`;
    this.#position.dataset.flightPosition = [flight.position.x, flight.position.y, flight.position.z]
      .map((value) => value.toFixed(2))
      .join(',');
    this.#clearance.textContent = `${clearance.toFixed(1)} m`;
    this.#flightMode.textContent = flight.hoverActive ? 'Low hover' : 'Cruise';
    this.#removed.textContent = `${removedVoxels} voxels removed`;
    this.#removed.dataset.removedVoxels = String(removedVoxels);
    this.#setResourceAdvisory(resourceAdvisory, flight.position, basis);
    this.#setAirfieldResponse(airfieldResponse);
    this.#setAmmoDrop(
      'ammoDrop' in snapshot.combat ? snapshot.combat.ammoDrop : undefined,
      snapshot.combat.tick,
    );

    const defense = 'defense' in snapshot.combat ? snapshot.combat.defense : undefined;
    for (const objective of snapshot.objectives) {
      if (objective.type === 'defend' && defense) {
        this.#updateDefenseRow(objective, defense);
        continue;
      }
      const definition = generated.mission.objectives.find(({ id }) => id === objective.id);
      const recovery = generated.recoveryScenario;
      const locked =
        objective.status !== 'complete' &&
        definition !== undefined &&
        !isObjectiveAvailable(definition, snapshot.objectives);
      const progress = locked
        ? 'Locked'
        : objective.type === 'destroy'
          ? `${objective.completedCount}/${objective.requiredCount}`
          : objective.type === 'destroy-structure'
            ? structureObjectiveProgressText(objective)
            : objective.type === 'scan'
              ? scanObjectiveProgressText(objective)
              : objective.status === 'complete'
                ? recovery?.objectiveId === objective.id
                  ? RECOVERY_CONFIRMATION[recovery.kind]
                  : 'Secured'
                : objective.interactionTicks > 0
                  ? `${Math.floor((100 * objective.interactionTicks) / objective.requiredInteractionTicks)}%`
                  : 'Pending';
      this.#updateRow(objective.id, locked ? 'locked' : objective.status, progress);
      if (objective.type === 'scan') {
        const row = this.#rows.get(objective.id)?.row;
        if (row) {
          row.dataset.scanState = objective.scanState ?? '';
          row.dataset.scanTicks = String(objective.interactionTicks);
          row.dataset.scanRequiredTicks = String(objective.requiredInteractionTicks);
        }
      }
    }
    const fieldObjective = fieldObjectivePresentation(generated, snapshot);
    this.#objectives.dataset.fieldObjectiveStatus = fieldObjective?.status ?? '';
    this.#objectives.dataset.fieldObjectiveLiveTargets = String(fieldObjective?.liveTargets.length ?? 0);
    const structureObjective = structureObjectivePresentation(generated, snapshot);
    this.#objectives.dataset.structureStatus = structureObjective?.status ?? '';
    this.#objectives.dataset.structureCompletedCount = String(structureObjective?.completedCount ?? 0);
    this.#objectives.dataset.structureRequiredCount = String(structureObjective?.requiredCount ?? 0);
    if (structureObjective) {
      const row = this.#rows.get(structureObjective.objective.id)?.row;
      if (row) {
        row.dataset.structureStatus = structureObjective.status;
        row.dataset.structureCompletedCount = String(structureObjective.completedCount);
        row.dataset.structureRequiredCount = String(structureObjective.requiredCount);
      }
    }
    const objectivesComplete = snapshot.objectives.every(({ status }) => status === 'complete');
    const extractionStatus =
      snapshot.status === 'succeeded'
        ? 'complete'
        : snapshot.status === 'active' && objectivesComplete
          ? 'pending'
          : 'locked';
    const extractionProgress =
      snapshot.status === 'succeeded'
        ? 'Extracted'
        : snapshot.status === 'failed'
          ? 'Unavailable'
          : !objectivesComplete
            ? 'Locked'
            : snapshot.extractionTicks > 0
              ? `${Math.floor((100 * snapshot.extractionTicks) / snapshot.requiredExtractionTicks)}%`
              : 'Ready';
    this.#updateRow('extraction', extractionStatus, extractionProgress);

    const waypoint = selectWaypoint(generated, snapshot);
    const dx = waypoint.position.x - flight.position.x;
    const dz = waypoint.position.z - flight.position.z;
    const right = dx * basis.right.x + dz * basis.right.z;
    const forward = dx * basis.forward.x + dz * basis.forward.z;
    this.#arrow.style.transform = `rotate(${Math.atan2(right, forward)}rad)`;
    this.#waypointName.textContent = waypoint.name;
    this.#waypointName.dataset.waypointId = waypoint.id;
    this.#waypointName.dataset.waypointPosition = [
      waypoint.position.x,
      waypoint.position.y,
      waypoint.position.z,
    ].join(',');
    this.#waypointDistance.textContent = `${Math.hypot(dx, dz).toFixed(0)} m`;
    const supply = snapshot.combat.supplies.find(
      ({ collected, position, radius }) =>
        !collected &&
        Math.hypot(position.x - flight.position.x, position.z - flight.position.z) <= radius + 2,
    );
    const nearInteraction =
      snapshot.objectives.some(
        (objective) =>
          (objective.type === 'rescue' || objective.type === 'retrieve') &&
          objective.status === 'pending' &&
          generated.mission.objectives.some(
            (definition) =>
              definition.id === objective.id &&
              (definition.type === 'rescue' || definition.type === 'retrieve') &&
              isObjectiveAvailable(definition, snapshot.objectives) &&
              Math.hypot(
                definition.pickupPosition.x - flight.position.x,
                definition.pickupPosition.z - flight.position.z,
              ) < 7,
          ),
      ) ||
      (objectivesComplete && Math.hypot(dx, dz) < 7);
    const activeScan = snapshot.objectives.find(
      (objective) =>
        objective.type === 'scan' &&
        objective.status !== 'complete' &&
        objective.scanState !== 'out-of-range' &&
        objective.scanState !== 'unframed',
    );
    const hint =
      snapshot.status !== 'active'
        ? ''
        : supply
          ? 'Hold Space + E to resupply'
          : nearInteraction
            ? this.#objectives.dataset.operations === 'true'
              ? 'Center over marker · hold Space + E'
              : 'Hold Space + E and stabilize'
            : activeScan
              ? activeScan.scanState === 'obstructed'
                ? 'Sightline blocked · move to a clear angle'
                : activeScan.scanState === 'unstable'
                  ? 'Steady the aircraft · keep target framed'
                  : activeScan.scanState === 'scanning'
                    ? 'Scanning · keep E held and target framed'
                    : 'Aim at the marked subject · hold E to scan'
              : '';
    if (this.#hint.textContent !== hint) this.#hint.textContent = hint;
  }

  #addRow(id: string, label: string): HTMLLIElement {
    const row = document.createElement('li');
    row.dataset.objectiveId = id;
    const icon = document.createElement('span');
    icon.className = 'objective-icon';
    icon.setAttribute('aria-hidden', 'true');
    const title = document.createElement('span');
    title.textContent = label;
    const progress = document.createElement('strong');
    progress.className = 'objective-progress';
    row.append(icon, title, progress);
    this.#objectives.append(row);
    this.#rows.set(id, { row, icon, progress });
    return row;
  }

  #updateRow(id: string, status: string, progress: string): void {
    const view = this.#rows.get(id);
    if (!view) return;
    view.row.dataset.objectiveStatus = status;
    view.icon.textContent = status === 'complete' ? '✓' : status === 'locked' ? '·' : '';
    if (view.progress.textContent !== progress) view.progress.textContent = progress;
  }

  #updateDefenseRow(objective: ObjectiveProgress, defense: Readonly<DefenseSnapshot>): void {
    const view = this.#rows.get(objective.id);
    if (!view) return;
    const { row, announcement } = view;
    if (
      announcement &&
      (row.dataset.defensePhase !== defense.phase ||
        row.dataset.defenseWavesArrived !== String(defense.wavesArrived))
    ) {
      switch (defense.phase) {
        case 'ready':
          break;
        case 'active':
          announcement.textContent =
            defense.wavesArrived === 0
              ? 'Defense started.'
              : `Wave ${defense.wavesArrived} of ${defense.totalWaves} arrived.`;
          break;
        case 'held':
          announcement.textContent = 'Allied relay secured.';
          break;
        case 'lost':
          announcement.textContent = 'Allied relay lost.';
          break;
      }
    }
    row.dataset.defensePhase = defense.phase;
    row.dataset.defenseHealth = String(defense.targetHealth);
    row.dataset.defenseTicks = String(defense.ticksRemaining);
    row.dataset.defenseWavesArrived = String(defense.wavesArrived);
    this.#updateRow(objective.id, objective.status, defenseObjectiveProgressText(defense));
  }

  #setResourceAdvisory(
    advisory: ResourceAdvisory | undefined,
    flightPosition?: Readonly<{ x: number; z: number }>,
    basis?: FlightCameraBasis,
  ): void {
    const text = advisory?.message ?? '';
    // Avoid re-announcing an unchanged advisory on the throttled HUD refresh.
    this.#resourceAdvisory.hidden = advisory === undefined;
    if (this.#resourceAdvisoryStatus.textContent !== text) this.#resourceAdvisoryStatus.textContent = text;
    if (this.#resourceAdvisoryLive.textContent !== text) this.#resourceAdvisoryLive.textContent = text;
    this.#resourceAdvisory.dataset.resource = advisory?.resource ?? '';
    this.#resourceAdvisory.dataset.supplyId = advisory?.supply?.id ?? '';
    const supply = advisory?.supply;
    this.#resourceAdvisoryNavigation.hidden = supply === undefined;
    if (supply === undefined || flightPosition === undefined || basis === undefined) {
      this.#resourceAdvisoryDistance.textContent = '';
      return;
    }
    const dx = supply.position.x - flightPosition.x;
    const dz = supply.position.z - flightPosition.z;
    const right = dx * basis.right.x + dz * basis.right.z;
    const forward = dx * basis.forward.x + dz * basis.forward.z;
    const angle = Math.atan2(right, forward);
    this.#resourceAdvisoryArrow.style.transform = `rotate(${angle}rad)`;
    const direction = CAMERA_DIRECTIONS[(Math.round(angle / (Math.PI / 4)) + 8) % 8];
    const directionLabel = `Supply direction ${direction}`;
    if (this.#resourceAdvisoryArrow.getAttribute('aria-label') !== directionLabel)
      this.#resourceAdvisoryArrow.setAttribute('aria-label', directionLabel);
    const distance = `${supply.distance.toFixed(0)} m`;
    if (this.#resourceAdvisoryDistance.textContent !== distance)
      this.#resourceAdvisoryDistance.textContent = distance;
  }

  #setAirfieldResponse(response: AirfieldResponseSnapshot | undefined): void {
    if (!response) {
      this.#airfieldStatus.visual.hidden = true;
      this.#airfieldStatus.visual.textContent = '';
      this.#airfieldStatus.visual.dataset.phase = '';
      this.#airfieldStatus.live.textContent = '';
      this.#lastAirfieldPhase = undefined;
      return;
    }
    const cue = airfieldHudCue(response);
    this.#airfieldStatus.visual.hidden = false;
    this.#airfieldStatus.visual.dataset.phase = cue.phase;
    if (this.#airfieldStatus.visual.textContent !== cue.text)
      this.#airfieldStatus.visual.textContent = cue.text;
    if (this.#lastAirfieldPhase !== cue.phase) {
      this.#airfieldStatus.live.textContent = cue.announcement;
      this.#lastAirfieldPhase = cue.phase;
    }
  }

  #setAmmoDrop(drop: Readonly<AmmoDropSnapshot> | undefined, tick: number): void {
    this.#ammoDropStatus.hidden = drop === undefined;
    this.#ammoDropStatus.dataset.ammoDropPhase = drop?.phase ?? '';
    this.#ammoDropStatus.dataset.ammoDropPosition = drop
      ? [drop.position.x, drop.position.y, drop.position.z].join(',')
      : '';
    this.#ammoDropStatus.dataset.ammoDropCollected = String(drop?.deliveriesCollected ?? 0);
    this.#ammoDropStatus.dataset.ammoDropRemaining = String(
      drop ? drop.deliveriesTotal - drop.deliveriesCollected : 0,
    );
    const text = drop ? ammoDropHudText(drop, tick) : '';
    if (this.#ammoDropStatus.textContent !== text) this.#ammoDropStatus.textContent = text;
    if (!drop) {
      this.#ammoDropLive.textContent = '';
      this.#lastAmmoDropPhase = undefined;
    } else if (drop.phase !== this.#lastAmmoDropPhase) {
      this.#ammoDropLive.textContent = ammoDropAnnouncement(drop.phase);
      this.#lastAmmoDropPhase = drop.phase;
    }
  }
}
