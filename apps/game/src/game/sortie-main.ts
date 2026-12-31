import {
  LATEST_EXTRA_FINE_GENERATOR_VERSION,
  LATEST_GENERATOR_VERSION,
  isExpandedGenerator,
} from '@voxel-strike/generation';
import './sortie.css';
import './pause-controls.css';

import { Engine } from '@babylonjs/core/Engines/engine.js';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js';
// Scene-level physics methods and the Havok v2 implementation register separately.
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent.js';
import '@babylonjs/core/Physics/v2/physicsEngineComponent.js';
import { Scene } from '@babylonjs/core/scene.js';
import HavokPhysics from '@babylonjs/havok';
import {
  CONTRACT_FORMAT_VERSION,
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  ContractValidationError,
  SIMULATION_TICKS_PER_SECOND,
  assertContract,
  type GuidedMissileMode,
  type MissionDefinition,
  type SortieSave,
  type SortieCommand,
  type SortieSnapshot,
  type WorldVector3,
} from '@voxel-strike/contracts';
import {
  MISSILE_MAX_LOCK_RANGE,
  findWeaponImpact,
  weaponAimPoint,
  type CombatConfig,
  type DestructionCommit,
} from '@voxel-strike/simulation';

import { ChunkRenderer } from '../chunk-renderer';
import { formatBytes } from '../benchmark';
import { getRuntimeMetadata } from '../runtime-metadata';
import {
  GameplayTelemetry,
  type GameplayFrameTelemetrySample,
  type RenderedDestructionTelemetrySample,
} from './game-telemetry';
import { DebrisEffects, DEFAULT_FRAGMENT_SIZE, GAME_DEBRIS_BODY_LIMIT } from '../debris-effects';
import { FlightControls, isFormControlTarget } from './controls';
import { connectControllerCalibration } from './controller-preferences';
import { createCombatEffects, type CombatEffects } from './combat-effects';
import { previewCannonAim, type CannonAimFeedback } from './aim-feedback';
import { selectAirAimTarget } from './air-targeting';
import {
  cycleMissileMode,
  missileLocked,
  missileTargetingOf,
  MISSILE_MODE_LABEL,
  pointerMissileAimPoint,
  stickMissileAimPoint,
  type MissileAimCandidate,
  type MissilePointerRay,
} from './missile-targeting';
import { GROUND_EQUIPMENT_PRESENTATION } from './equipment-presentation';
import { PlayerDamageFeedback } from './damage-feedback';
import { selectDebrisFragments } from './debris-fragments';
import { ChunkResidency } from './chunk-residency';
import {
  configureDesertScene,
  configureFlightLighting,
  configureFlightScene,
  configureTerrainAppearance,
  configureTerrainShadowExtent,
  createFlightCamera,
  createFlightLighting,
  createTerrainMaterial,
  getCameraBasis,
  getTerrainCameraBounds,
  interpolateFlightSnapshot,
  resizeFlightCamera,
  snapCameraTo,
  updateFollowCamera,
} from './flight-view';
import { createHelicopter } from './helicopter';
import {
  cameraViewHeight,
  connectCameraFramingControl,
  DEFAULT_CAMERA_FRAMING,
  type CameraFraming,
} from './camera-framing';
import { connectRenderScaleControl, pointerCoordinatesForPicking } from './render-scale';
import { TERRAIN_TEXTURE_WORLD_SCALE } from './terrain-material';
import { AMBIENT_OCCLUSION_CONFIG, connectAmbientOcclusion } from './ambient-occlusion';
import { createRotorWash } from './rotor-wash';
import { getElement, SortieHud } from './sortie-hud';
import { selectResourceAdvisory } from './resource-guidance';
import { createSortieAudio } from './sortie-audio';
import { connectAudioControls } from './sortie-audio-controls';
import { descriptorForSortieLink, matchesSortieLink, parseSortieLink, writeSortieLink } from './sortie-link';
import {
  createSortieRuntimeFromDescriptor,
  createSortieRuntimeAsync,
  restoreSortieAsync,
  sortieDescriptorFromSave,
  type SortiePresentation,
  type SortieRuntime,
  type SortieTerrainView,
} from './sortie-replay';
import {
  DEFAULT_DIFFICULTY,
  isDifficulty,
  currentSortieDescriptor,
  LEGACY_SORTIE_RULES_VERSION,
  INERTIAL_SORTIE_RULES_VERSION,
  resolveSortieRules,
  type SortieRuntimeDescriptor,
} from './sortie-rules';
import { SortieSaveConflictError, SortieSaveStore, type LocalSaveRead } from './sortie-save-store';
import {
  battlefieldSizeForGenerator,
  generatorVersionForSelection,
  type BattlefieldSize,
} from './sortie-selection';
import { createSortieVisuals, type SortieVisuals } from './sortie-visuals';
import { loadApacheAsset } from './models/apache-asset';
import { ModelLoadError } from '../model-load-error';
import { SortieModelLibrary } from './sortie-model-library';
import { TacticalMap } from './tactical-map';
import { TacticalMapOverview, isTacticalMapOverviewShortcut } from './tactical-map-overview';
import { TargetIndicators } from './target-indicators';
import { createWaterView, type WaterView } from './water-view';

const FIXED_STEP_SECONDS = 1 / SIMULATION_TICKS_PER_SECOND;
const MAX_FRAME_SECONDS = 0.2;
// The pinned Babylon v2 physics engine clamps its non-lockstep delta to 0.1 s.
const PHYSICS_RESIDENCY_HORIZON_SECONDS = 0.1;
const MAX_CATCHUP_STEPS = 8;
const VIEW_HEIGHT = 44;
const DEFAULT_SEED = 42;
const HUD_INTERVAL_MS = 100;
const AUTOSAVE_TICKS = 120;
const MAX_IMPORT_BYTES = 32 * 1024 * 1024;
const PERF_REFRESH_MS = 1000;
const PERF_RESOURCE_MS = 500;
const TERRAIN_LOADING_MESSAGE = 'Generating Large battlefield…';
const MODEL_LOADING_MESSAGE = 'Loading sortie models…';
const BIOME_BRIEFING = {
  desert: { label: 'Desert', title: 'Field operation' },
  forest: { label: 'Forest', title: 'Forest operation' },
  arctic: { label: 'Arctic Tundra', title: 'Arctic tundra operation' },
} as const satisfies Record<MissionDefinition['biome'], { label: string; title: string }>;

const canvas = getElement<HTMLCanvasElement>('game');
const legacyCanvasLabel = canvas.getAttribute('aria-label') ?? '';
const loading = getElement('loading');
const seedInput = getElement<HTMLInputElement>('seed-input');
const difficultySelect = getElement<HTMLSelectElement>('difficulty-select');
const biomeSelect = getElement<HTMLSelectElement>('biome-select');
const battlefieldSizeSelect = getElement<HTMLSelectElement>('battlefield-size');
const terrainDetailSelect = getElement<HTMLSelectElement>('terrain-detail');
const seedError = getElement('seed-error');
const saveState = getElement('save-state');
const saveError = getElement('save-error');
const exportLocalRecord = getElement<HTMLButtonElement>('export-local-record');
const saveFile = getElement<HTMLInputElement>('save-file');
const pauseDialog = getElement<HTMLDialogElement>('pause-dialog');
const pauseCard = pauseDialog.querySelector<HTMLElement>('.pause-card');
if (!pauseCard) throw new Error('Pause dialog card is unavailable.');
const debriefDialog = getElement<HTMLDialogElement>('debrief-dialog');
const debriefModelError = getElement('debrief-model-error');
const reticle = getElement('aim-reticle');
const pauseButton = getElement<HTMLButtonElement>('pause-button');
const cameraFramingSelect = getElement<HTMLSelectElement>('camera-framing');
const renderScaleSelect = getElement<HTMLSelectElement>('render-scale');
const ambientOcclusionControl = getElement<HTMLInputElement>('ambient-occlusion');
const abort = new AbortController();
const hud = new SortieHud();
const map = new TacticalMap(getElement<HTMLCanvasElement>('map'));
const mapOverview = new TacticalMapOverview(
  {
    mapSection: getElement('tactical-map'),
    mapCanvas: getElement<HTMLCanvasElement>('map'),
    mapMount: getElement('tactical-map-mount'),
    panel: getElement('tactical-map-overview'),
    pauseCard,
    pauseTitle: getElement('pause-title'),
    waypointName: getElement('overview-waypoint-name'),
    waypointDistance: getElement('overview-waypoint-distance'),
  },
  map,
);
const targetIndicators = new TargetIndicators(getElement('target-indicators'), canvas);
const damageFeedback = new PlayerDamageFeedback(getElement('damage-feedback'));
const saveStore = new SortieSaveStore();

const engine = new Engine(canvas, true, { preserveDrawingBuffer: false, stencil: true, antialias: true });
const scene = new Scene(engine);
const telemetry =
  new URLSearchParams(location.search).get('perf') === '1' ? new GameplayTelemetry() : undefined;
const performancePanel = getElement<HTMLDetailsElement>('performance-panel');
performancePanel.hidden = !telemetry;
const countermeasureStock = getElement('countermeasure-stock');
const countermeasureCharges = getElement('countermeasure-charges');
const countermeasureStatus = getElement('countermeasure-status');
const countermeasureReadiness = getElement('countermeasure-readiness');
const missileWarning = getElement('missile-warning');
const hostileLockWarning = getElement('hostile-lock-warning');
const missileWeaponStatus = getElement('missile-weapon-status');
const missileMode = getElement('missile-mode');
const missileAimState = getElement('missile-aim-state');
const missileHints = document.querySelectorAll<HTMLElement>('[data-missile-hint]');
const legacyWeaponHints = document.querySelectorAll<HTMLElement>('[data-legacy-weapon-hint]');
const countermeasureHints = document.querySelectorAll<HTMLElement>('[data-countermeasure-hint]');
const aimFadePanels = [
  getElement<HTMLElement>('seed-form'),
  getElement<HTMLElement>('save-tools'),
  document.querySelector<HTMLElement>('.mission-panel'),
  document.querySelector<HTMLElement>('.resources'),
  getElement<HTMLElement>('tactical-map'),
].filter((panel): panel is HTMLElement => panel !== null);
configureDesertScene(scene);
const [havok, apacheAsset] = await Promise.all([
  HavokPhysics(),
  loadApacheAsset(scene).catch((error: unknown) => {
    throw new ModelLoadError('Apache', error);
  }),
]);
const models = new SortieModelLibrary(scene);
scene.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, havok));
const instrumentation = telemetry ? new SceneInstrumentation(scene) : undefined;
if (instrumentation) {
  instrumentation.capturePhysicsTime = true;
  if (!instrumentation.capturePhysicsTime) throw new Error('Physics timing is unavailable.');
}
const camera = createFlightCamera(scene, { x: 20, y: 12, z: 20 });
const ambientOcclusion = connectAmbientOcclusion(
  scene,
  camera,
  ambientOcclusionControl,
  canvas,
  abort.signal,
);
const flightLighting = createFlightLighting(scene);
const shadows = flightLighting.shadows;
const terrainMaterial = createTerrainMaterial(scene);
// Keep an explicit eager mode for comparable diagnostics and rollback.
const colliderActivation =
  new URLSearchParams(location.search).get('colliders') === 'eager' ? 'eager' : 'manual';
const chunkRenderer = new ChunkRenderer(scene, terrainMaterial, shadows, {
  physicsColliders: true,
  colliderTopology: 'merged',
  colliderActivation,
  shadeVoxelColors: true,
  terrainTextureWorldScale: TERRAIN_TEXTURE_WORLD_SCALE,
});
const helicopter = createHelicopter(apacheAsset);
for (const mesh of helicopter.shadowMeshes) shadows.addShadowCaster(mesh, false);
function createDebrisEffects(voxelSize: number, biome: MissionDefinition['biome']): DebrisEffects {
  return new DebrisEffects(scene, shadows, {
    maxBodies: GAME_DEBRIS_BODY_LIMIT,
    fragmentSize: DEFAULT_FRAGMENT_SIZE * voxelSize,
    dustStyle: biome,
    fragmentColors: true,
  });
}
let debrisVoxelSize = 1;
let presentationBiome: MissionDefinition['biome'] = 'desert';
let debris = createDebrisEffects(debrisVoxelSize, presentationBiome);
let rotorWash = createRotorWash(scene, presentationBiome);
let waterView: WaterView = createWaterView(scene);

let runtime: SortieRuntime;
let residency: ChunkResidency;
let generated: SortiePresentation;
let terrain: SortieTerrainView;
let combatConfig: Readonly<CombatConfig>;
let aerialIds: ReadonlySet<string> = new Set();
let lockedAirThreatId: string | undefined;
let visuals: SortieVisuals | undefined;
let combatEffects: CombatEffects | undefined;
let current: SortieSnapshot;
let previous: SortieSnapshot;
let paused = false;
let mapOwnedPause = false;
let disposed = false;
let accumulator = 0;
let previousFrameTime = performance.now();
let lastHudAt = 0;
let lastPerformanceAt = 0;
let lastResourceAt = 0;
let telemetryStartTick = 0;
let presentationTimeSeconds = 0;
let restoring = true;
let cameraFraming: CameraFraming = DEFAULT_CAMERA_FRAMING;
let saveGeneration = 0;
let lastRequestedSaveTick = -AUTOSAVE_TICKS;
let lastSavedTick = -1;
let autosaveEnabled = true;
let rejectedLinkIssue: string | undefined;
let unloadedLocalSave: LocalSaveRead = { present: false };
type AimReticleTarget = 'empty' | 'terrain' | 'hostile' | 'scan';
interface PointerTargetSelection {
  readonly point: WorldVector3 | null;
  readonly reticleTarget: AimReticleTarget;
  readonly pointer?: Readonly<{ x: number; y: number }>;
  readonly threatId?: string;
  readonly scanObjectiveId?: string;
  readonly cannonFeedback?: CannonAimFeedback;
  readonly missileRay?: MissilePointerRay;
}
let pointerTargetSelection: PointerTargetSelection = { point: null, reticleTarget: 'empty' };

const controls = new FlightControls(canvas, {
  supportsWeaponCycle: () => !!current && current.status === 'active' && !!missileTargetingOf(current),
  onPause: togglePause,
  onRestart: restart,
  onControllerLost: handleControllerLost,
});
connectControllerCalibration(
  controls,
  {
    status: getElement('controller-status'),
    moveDeadzone: getElement<HTMLInputElement>('controller-move-deadzone'),
    aimDeadzone: getElement<HTMLInputElement>('controller-aim-deadzone'),
    moveReading: getElement<HTMLOutputElement>('controller-move-reading'),
    aimReading: getElement<HTMLOutputElement>('controller-aim-reading'),
  },
  abort.signal,
);
const audio = createSortieAudio();
connectAudioControls(
  audio,
  canvas,
  getElement<HTMLButtonElement>('sound-toggle'),
  getElement<HTMLInputElement>('sound-volume'),
  getElement<HTMLInputElement>('sound-muted'),
  {
    rotor: getElement<HTMLInputElement>('sound-rotor'),
    combat: getElement<HTMLInputElement>('sound-combat'),
    alerts: getElement<HTMLInputElement>('sound-alerts'),
    rotorReading: getElement<HTMLOutputElement>('sound-rotor-reading'),
    combatReading: getElement<HTMLOutputElement>('sound-combat-reading'),
    alertsReading: getElement<HTMLOutputElement>('sound-alerts-reading'),
  },
  getElement<HTMLButtonElement>('resume-button'),
  abort.signal,
);

function startSortie(seed: number): void {
  void deploySortie(currentSortieDescriptor(seed, selectedDifficulty(), selectedGeneratorVersion()));
}

function selectedGeneratorVersion() {
  const extraFine = terrainDetailSelect.value === LATEST_EXTRA_FINE_GENERATOR_VERSION;
  const selection = biomeSelect.value;
  const biome = selection === 'forest' || selection === 'arctic' ? selection : 'desert';
  const battlefieldSize: BattlefieldSize =
    battlefieldSizeSelect.value === 'large'
      ? 'large'
      : battlefieldSizeSelect.value === 'expanded'
        ? 'expanded'
        : 'compact';
  return generatorVersionForSelection(biome, battlefieldSize, extraFine);
}

function syncBattlefieldControls(): void {
  const tundra = biomeSelect.value === 'arctic';
  if (tundra) battlefieldSizeSelect.value = 'compact';
  const large = battlefieldSizeSelect.value === 'large';
  for (const option of biomeSelect.options) {
    option.disabled = large && option.value !== 'desert';
  }
  for (const option of battlefieldSizeSelect.options) {
    option.disabled = tundra && option.value !== 'compact';
  }
  for (const option of terrainDetailSelect.options) {
    option.disabled = large && option.value === LATEST_EXTRA_FINE_GENERATOR_VERSION;
  }
  if (large) {
    biomeSelect.value = 'desert';
    terrainDetailSelect.value = LATEST_GENERATOR_VERSION;
  }
}

function selectedDifficulty() {
  return isDifficulty(difficultySelect.value) ? difficultySelect.value : DEFAULT_DIFFICULTY;
}

function clearUnloadedLocalSave(): void {
  unloadedLocalSave = { present: false };
  exportLocalRecord.hidden = true;
}

async function deploySortie(descriptor: SortieRuntimeDescriptor, enableAutosave = true): Promise<void> {
  if (restoring || disposed) return;
  const large = battlefieldSizeForGenerator(descriptor.generatorVersion) === 'large';
  const returnToDebrief = debriefDialog.open;
  debriefModelError.hidden = true;
  let pending = false;
  function showLoading(message: string): void {
    if (!pending) {
      beginRuntimeLoad(message);
      if (returnToDebrief) debriefDialog.close();
      pending = true;
    } else {
      loading.textContent = message;
    }
  }
  try {
    let next: SortieRuntime;
    try {
      if (large) showLoading(TERRAIN_LOADING_MESSAGE);
      next = large
        ? await createSortieRuntimeAsync(descriptor, abort.signal)
        : createSortieRuntimeFromDescriptor(descriptor);
      if (disposed) return;
      const pendingModels = models.prepare(next.generated);
      if (pendingModels) {
        showLoading(MODEL_LOADING_MESSAGE);
        await pendingModels;
      }
    } catch (error) {
      if (!disposed) {
        const message = describeSaveError(error, 'Unable to deploy sortie.');
        if (returnToDebrief) {
          debriefModelError.textContent = message;
          debriefModelError.hidden = false;
          debriefDialog.showModal();
        } else {
          showSaveError(message);
        }
      }
      return;
    }
    if (disposed) return;
    if (enableAutosave) {
      autosaveEnabled = true;
      rejectedLinkIssue = undefined;
      saveError.hidden = true;
      clearUnloadedLocalSave();
    }
    installRuntime(next);
  } finally {
    if (pending && !disposed) finishRuntimeLoad();
  }
  if (!paused) queueSave(true);
}

function installRuntime(next: SortieRuntime): void {
  resetAimFeedback();
  controls.clear();
  controls.resetControllerActivity();
  visuals?.dispose();
  combatEffects?.dispose();
  waterView.dispose();
  const nextBiome = next.generated.mission.biome;
  apacheAsset.applyPaint(nextBiome);
  const biomeChanged = nextBiome !== presentationBiome;
  if (debrisVoxelSize === next.generated.world.voxelSize && !biomeChanged) {
    debris.reset();
  } else {
    debris.dispose();
    debrisVoxelSize = next.generated.world.voxelSize;
    debris = createDebrisEffects(debrisVoxelSize, nextBiome);
  }
  if (biomeChanged) {
    rotorWash.dispose();
    rotorWash = createRotorWash(scene, nextBiome);
    configureFlightScene(scene, nextBiome);
    configureFlightLighting(flightLighting, nextBiome);
    configureTerrainAppearance(terrainMaterial, nextBiome);
    presentationBiome = nextBiome;
  } else {
    rotorWash.reset();
  }
  damageFeedback.reset();
  terrain?.disposePrefetch?.();
  chunkRenderer.dispose();
  runtime = next;
  generated = next.generated;
  terrain = next.terrain;
  combatConfig = resolveSortieRules(next.descriptor).combat;
  aerialIds = new Set(
    (generated.combat.threats ?? []).filter(({ aerial }) => aerial !== undefined).map(({ id }) => id),
  );
  lockedAirThreatId = undefined;
  current = next.snapshot;
  previous = current;
  telemetry?.reset();
  telemetryStartTick = current.combat.tick;
  lastPerformanceAt = 0;
  lastResourceAt = 0;
  audio.reset(current, aerialIds);
  // Initial coverage uses the deployed camera, including the selected framing
  // and viewport aspect, before any geometry or physics bodies can render.
  snapCameraTo(camera, current.combat.flight);
  resize();
  configureTerrainShadowExtent(flightLighting, generated.mission.worldSize);
  const worldSize = generated.mission.worldSize;
  residency = new ChunkResidency(
    terrain,
    chunkRenderer,
    {
      width: worldSize.x,
      height: worldSize.y,
      depth: worldSize.z,
      chunkWidth: generated.world.chunkSize * generated.world.voxelSize,
    },
    undefined,
    { colliderActivation },
  );
  syncTerrainResidency(true);
  waterView = createWaterView(scene, generated.waterBodies ?? [], generated.mission.biome);
  visuals = createSortieVisuals(scene, shadows, generated, models);
  combatEffects = createCombatEffects(scene, (x, z) => terrain.surfaceHeight(x, z), aerialIds);
  combatEffects.consumeFrame(current, []);
  mapOverview.close();
  mapOwnedPause = false;
  if (pauseDialog.open) pauseDialog.close();
  if (debriefDialog.open) debriefDialog.close();
  paused = false;
  if (!restoring) audio.resume();
  accumulator = 0;
  presentationTimeSeconds = 0;
  saveGeneration += 1;
  lastRequestedSaveTick = -AUTOSAVE_TICKS;
  lastSavedTick = -1;
  saveState.dataset.savedTick = '-1';
  scene.physicsEnabled = true;
  pauseButton.disabled = false;
  pauseButton.textContent = 'Pause';
  seedInput.value = String(generated.mission.seed);
  difficultySelect.value = next.descriptor.difficulty;
  biomeSelect.value = generated.mission.biome;
  battlefieldSizeSelect.value = battlefieldSizeForGenerator(next.descriptor.generatorVersion);
  terrainDetailSelect.value =
    next.generated.world.voxelSize === 0.25 ? LATEST_EXTRA_FINE_GENERATOR_VERSION : LATEST_GENERATOR_VERSION;
  syncBattlefieldControls();
  const { difficulty, generatorVersion, rulesVersion } = next.descriptor;
  const { label: biomeName, title: biomeTitle } = BIOME_BRIEFING[generated.mission.biome];
  const battlefieldSize = battlefieldSizeForGenerator(generatorVersion);
  const battlefieldName =
    battlefieldSize === 'large'
      ? 'Large experimental'
      : battlefieldSize === 'expanded'
        ? 'Expanded'
        : 'Compact';
  const modeName = difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
  const terrainName =
    generated.world.voxelSize === 1
      ? 'Classic terrain'
      : generated.world.voxelSize === 0.5
        ? 'Fine terrain'
        : 'Extra fine terrain';
  const steering =
    combatConfig.collisionDamage !== undefined
      ? 'Inertia + impacts'
      : rulesVersion === INERTIAL_SORTIE_RULES_VERSION
        ? 'Inertial steering'
        : 'Classic steering';
  getElement('mission-mode').textContent =
    `${biomeName} · ${modeName} · ${battlefieldName} · ${rulesVersion === LEGACY_SORTIE_RULES_VERSION ? 'Legacy sortie' : terrainName} · ${steering}`;
  getElement('mission-title').textContent = biomeTitle;
  const statusElement = getElement('sortie-status');
  statusElement.dataset.biome = generated.mission.biome;
  statusElement.dataset.battlefieldSize = battlefieldSize;
  statusElement.dataset.worldWidth = String(generated.mission.worldSize.x);
  statusElement.dataset.difficulty = difficulty;
  statusElement.dataset.generatorVersion = generatorVersion;
  statusElement.dataset.voxelSize = String(generated.world.voxelSize);
  statusElement.dataset.rulesVersion = rulesVersion;
  if (rejectedLinkIssue) {
    seedError.textContent = `${rejectedLinkIssue} Choose Deploy to start a supported sortie.`;
    seedError.hidden = false;
  } else {
    window.history.replaceState({}, '', writeSortieLink(new URL(window.location.href), next.descriptor));
    seedError.hidden = true;
  }
  const hasExplosiveInfrastructure =
    current.combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION && current.combat.explosives.length > 0;
  getElement('explosive-key').hidden = !hasExplosiveInfrastructure;
  getElement('map').setAttribute(
    'aria-label',
    hasExplosiveInfrastructure
      ? 'Tactical map of pilot, targets, supply pads, extraction and explosive infrastructure'
      : 'Tactical map of pilot, targets, supply pads and extraction',
  );
  map.reset();
  hud.reset(generated);
  targetIndicators.reset(generated);
  helicopter.reset(current.combat.flight);
  visuals.update(current, 0, presentationTimeSeconds, undefined, runtime.getAirfieldResponse());
  previousFrameTime = performance.now();
  lastHudAt = 0;
  updateHud(previousFrameTime);
  if (telemetry) {
    observePerformanceResources();
    updatePerformancePanel();
  }
  canvas.focus({ preventScroll: true });
  if (current.status !== 'active') finishSortie();
}

function pointerTarget(): PointerTargetSelection {
  const pointer = controls.pointerPosition;
  if (!pointer || canvas.clientWidth === 0 || canvas.clientHeight === 0)
    return { point: null, reticleTarget: 'empty' };
  const scanObjectiveId = scanObjectiveAtPointer(pointer);
  const scanTarget = scanObjectiveId ? 'scan' : undefined;
  const scanIdentity = scanObjectiveId ? { scanObjectiveId } : {};
  const { x, y } = pointerCoordinatesForPicking(pointer);
  const ray = scene.createPickingRay(x, y, Matrix.Identity(), camera, false);
  const end = ray.origin.add(ray.direction.scale(camera.maxZ));
  const hit = findWeaponImpact(terrain, ray.origin, end, current.combat.threats);
  const missileRay: MissilePointerRay = {
    origin: ray.origin,
    direction: ray.direction,
    hitPoint: hit?.point ?? null,
    hitDistance: hit?.distance ?? camera.maxZ,
  };
  if (!hit) {
    return { point: null, reticleTarget: scanTarget ?? 'empty', pointer, missileRay, ...scanIdentity };
  }
  if (hit.kind === 'threat') {
    const threat = current.combat.threats.find(({ id }) => id === hit.threatId);
    const liveThreat = threat && threat.armor > 0;
    return {
      point: threat?.weaponHitBoxes ? hit.point : (threat?.position ?? hit.point),
      reticleTarget: scanTarget ?? (liveThreat ? 'hostile' : 'empty'),
      pointer,
      missileRay,
      threatId: hit.threatId,
      ...scanIdentity,
    };
  }
  return { point: hit.point, reticleTarget: scanTarget ?? 'terrain', pointer, missileRay, ...scanIdentity };
}

function missileAimCandidates(mode: GuidedMissileMode): readonly MissileAimCandidate[] {
  const aerial = mode === 'guided-a2a';
  const candidates: MissileAimCandidate[] = current.combat.threats
    .filter(({ id, armor }) => armor > 0 && aerialIds.has(id) === aerial)
    .map((threat) => ({ id: threat.id, position: weaponAimPoint(threat) }));
  if (!aerial) {
    for (const objective of generated.mission.objectives) {
      if (
        objective.type === 'destroy-structure' &&
        !current.objectives.some(({ id, status }) => id === objective.id && status === 'complete')
      ) {
        candidates.push({ id: objective.structureId, position: objective.targetPosition });
      }
    }
  }
  return candidates;
}

function scanObjectiveAtPointer(pointer: Readonly<{ x: number; y: number }>): string | undefined {
  if (!current.objectives.some(({ type, status }) => type === 'scan' && status !== 'complete')) {
    return undefined;
  }
  for (const marker of document.querySelectorAll<HTMLElement>('.scan-objective-indicator')) {
    if (marker.hidden || marker.dataset.visibleMarker !== 'true') continue;
    const bounds = marker.getBoundingClientRect();
    if (
      pointer.x < bounds.left - 4 ||
      pointer.x > bounds.right + 4 ||
      pointer.y < bounds.top - 4 ||
      pointer.y > bounds.bottom + 4
    ) {
      continue;
    }
    const objectiveId = marker.dataset.scanObjectiveId;
    if (
      objectiveId &&
      current.objectives.some(
        ({ id, type, status }) => id === objectiveId && type === 'scan' && status !== 'complete',
      )
    ) {
      return objectiveId;
    }
  }
  return undefined;
}

function applyDestruction(commits: readonly DestructionCommit[]): void {
  for (const commit of commits) {
    if (commit.removedVoxels.length === 0) continue;
    const fragments = selectDebrisFragments(
      commit.removedVoxels,
      GAME_DEBRIS_BODY_LIMIT,
      (materialId) => {
        const material = generated.world.getMaterial(materialId);
        if (!material) throw new Error(`Removed voxel uses unknown material ${materialId}.`);
        return material.color;
      },
      generated.world.voxelSize,
    );
    debris.spawnBlast(commit.center, fragments);
  }
}

type RenderedDestructionWork = Omit<RenderedDestructionTelemetrySample, 'cpuToRenderCompletionMs'> & {
  readonly startedAtMs: number;
};

type SimulationWork = {
  -readonly [
    Key in keyof Omit<GameplayFrameTelemetrySample, 'frameIntervalMs' | 'gameCpuMs' | 'physicsMs'>
  ]: GameplayFrameTelemetrySample[Key];
} & { destruction?: RenderedDestructionWork };

function advanceSimulation(frameSeconds: number, measure: boolean): SimulationWork | undefined {
  const startedAt = measure ? performance.now() : 0;
  accumulator += frameSeconds;
  let steps = 0;
  const dirtyChunks = new Set<string>();
  const commits: DestructionCommit[] = [];
  let destructionStartedAtMs: number | undefined;
  let destructionFirstTick = 0;
  let destructionLastTick = 0;
  let destructionCommitCount = 0;
  let destructionRemovedVoxels = 0;
  let destructionDirtyChunks: Set<string> | undefined;
  while (accumulator >= FIXED_STEP_SECONDS && steps < MAX_CATCHUP_STEPS && current.status === 'active') {
    pointerTargetSelection = pointerTarget();
    const target = pointerTargetSelection.point;
    const flight = current.combat.flight;
    const basis = getCameraBasis(camera);
    const targeting = missileTargetingOf(current);
    const weaponCycle = controls.consumeWeaponCycle();
    const selectedMode = targeting && (weaponCycle ? cycleMissileMode(targeting.mode) : targeting.mode);
    const guided = selectedMode !== undefined && selectedMode !== 'rocket';
    const input = controls.sample(
      basis,
      target ? { x: target.x - flight.position.x, z: target.z - flight.position.z } : undefined,
      guided,
    );
    const airTarget =
      controls.aimSource === 'gamepad'
        ? selectAirAimTarget(terrain, flight, current.combat.threats, aerialIds, input.aim, combatConfig)
        : undefined;
    lockedAirThreatId = guided ? undefined : airTarget?.id;
    const scanTarget = generated.mission.objectives.find(
      (objective) => objective.type === 'scan' && objective.id === pointerTargetSelection.scanObjectiveId,
    );
    const scanAcquisition = !input.firePrimary && !input.fireSecondary;
    const pointerAimPoint =
      scanAcquisition && scanTarget?.type === 'scan' ? scanTarget.targetPosition : target;
    const aimPoint = airTarget?.position ?? (controls.aimSource === 'pointer' ? pointerAimPoint : null);
    let guidedAimInput: Pick<SortieCommand['input'], 'missileMode' | 'missileAimPoint'> = {};
    if (guided) {
      const candidates = missileAimCandidates(selectedMode);
      const retainedId = targeting?.mode === selectedMode ? targeting.targetId : null;
      const missileAimPoint =
        controls.aimSource === 'gamepad'
          ? stickMissileAimPoint(
              flight.position,
              input.aim,
              candidates,
              retainedId,
              Math.min(
                MISSILE_MAX_LOCK_RANGE,
                combatConfig.rocket.speedPerTick * combatConfig.rocket.lifetimeTicks,
              ),
            )
          : pointerMissileAimPoint(pointerTargetSelection.missileRay, candidates, retainedId);
      guidedAimInput = { missileMode: selectedMode, missileAimPoint };
    }
    if (airTarget) {
      const dx = airTarget.position.x - flight.position.x;
      const dz = airTarget.position.z - flight.position.z;
      const distance = Math.hypot(dx, dz);
      input.aim = { x: dx / distance, z: dz / distance };
    }
    const deployCountermeasure = controls.consumeCountermeasure();
    const countermeasuresSupported =
      current.combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION &&
      current.combat.countermeasures !== undefined;
    const command: SortieCommand = {
      formatVersion: CONTRACT_FORMAT_VERSION,
      type: 'sortie-input',
      tick: current.combat.tick + 1,
      playerId: flight.playerId,
      input: {
        flight: input,
        aimPoint,
        ...guidedAimInput,
        ...(deployCountermeasure && countermeasuresSupported ? { deployCountermeasure: true } : {}),
      },
    };
    const stepStartedAtMs = measure ? performance.now() : 0;
    const frame = runtime.step(command);
    previous = current;
    current = frame.snapshot;
    for (const key of frame.dirtyChunks) dirtyChunks.add(key);
    commits.push(...frame.destructionCommits);
    if (measure) {
      for (const commit of frame.destructionCommits) {
        // Empty blast/collapse attempts do not change presentation and therefore do not
        // create a rendered-destruction observation.
        if (commit.removedVoxels.length === 0) continue;
        if (destructionStartedAtMs === undefined) {
          destructionStartedAtMs = stepStartedAtMs;
          destructionFirstTick = command.tick;
        }
        destructionLastTick = command.tick;
        destructionCommitCount += 1;
        destructionRemovedVoxels += commit.removedVoxels.length;
        destructionDirtyChunks ??= new Set<string>();
        for (const key of commit.dirtyChunks) destructionDirtyChunks.add(key);
      }
    }
    const presentationEvents =
      visuals?.consumeEvents(frame.events, (weapon) =>
        helicopter.weaponOriginAt(weapon, frame.snapshot.combat.flight),
      ) ?? frame.events;
    combatEffects?.consumeFrame(current, presentationEvents);
    damageFeedback.consumeEvents(frame.events, current.combat.flight.playerId);
    targetIndicators.consumeEvents(frame.events, presentationTimeSeconds);
    audio.consumeFrame(current, frame.events, { cameraRight: { ...basis.right, y: 0 } });
    accumulator -= FIXED_STEP_SECONDS;
    steps += 1;
  }
  // Describe the committed current line of fire after all catch-up ticks, only for pointer aim.
  // Future movement or impacts may change the line before the next shot resolves.
  if (
    steps > 0 &&
    current.status === 'active' &&
    controls.aimSource === 'pointer' &&
    pointerTargetSelection.reticleTarget === 'hostile' &&
    pointerTargetSelection.threatId !== undefined
  ) {
    pointerTargetSelection = {
      ...pointerTargetSelection,
      cannonFeedback: previewCannonAim(
        terrain,
        current.combat,
        pointerTargetSelection.threatId,
        combatConfig,
        pointerTargetSelection.point,
      ),
    };
  }
  const work: SimulationWork | undefined = measure
    ? {
        simulationMs: performance.now() - startedAt,
        simulationSteps: steps,
        droppedTimeMs: 0,
        meshGenerationMs: 0,
        collisionGeometryMs: 0,
        meshUpdateMs: 0,
        colliderRebuildMs: 0,
        dirtyChunks: dirtyChunks.size,
        debrisSpawnMs: 0,
      }
    : undefined;
  if (steps === MAX_CATCHUP_STEPS && accumulator >= FIXED_STEP_SECONDS) {
    const remainder = accumulator % FIXED_STEP_SECONDS;
    if (work) work.droppedTimeMs = (accumulator - remainder) * 1000;
    accumulator = remainder;
  }
  // The synchronous simulation sees every edit immediately. Refresh resident
  // geometry before the next physics step. An absent chunk is built from the
  // latest voxel state when it enters camera or debris coverage.
  if (dirtyChunks.size > 0) {
    const timing = residency.rebuildDirty(dirtyChunks);
    if (work) {
      work.meshGenerationMs += timing.meshGenerationMs;
      work.collisionGeometryMs += timing.collisionGeometryMs;
      work.meshUpdateMs += timing.meshUpdateMs;
      work.colliderRebuildMs += timing.colliderRebuildMs;
    }
  }
  if (dirtyChunks.size > 0) map.invalidateTerrain(dirtyChunks);
  const debrisStartedAt = work ? performance.now() : 0;
  applyDestruction(commits);
  if (work && commits.length > 0) work.debrisSpawnMs = performance.now() - debrisStartedAt;
  if (steps > 0) queueSave(false);
  if (current.status !== 'active') finishSortie();
  if (work && destructionStartedAtMs !== undefined) {
    work.destruction = {
      startedAtMs: destructionStartedAtMs,
      firstTick: destructionFirstTick,
      lastTick: destructionLastTick,
      commitCount: destructionCommitCount,
      removedVoxels: destructionRemovedVoxels,
      dirtyChunks: destructionDirtyChunks?.size ?? 0,
      simulationAndEditMs: work.simulationMs - (destructionStartedAtMs - startedAt),
      meshGenerationMs: work.meshGenerationMs,
      collisionGeometryMs: work.collisionGeometryMs,
      meshUpdateMs: work.meshUpdateMs,
      colliderRebuildMs: work.colliderRebuildMs,
      debrisSpawnMs: work.debrisSpawnMs,
    };
  }
  return work;
}

function syncTerrainResidency(initial = false): void {
  const terrainHeight = isExpandedGenerator(runtime.descriptor.generatorVersion)
    ? generated.world.occupiedHeightUpperBound
    : generated.mission.worldSize.y;
  const bounds = getTerrainCameraBounds(camera, terrainHeight, flightLighting.sun.direction);
  const horizon = scene.physicsEnabled ? PHYSICS_RESIDENCY_HORIZON_SECONDS : 0;
  residency.sync(bounds, debris.getPhysicsResidencyBounds(horizon), initial);
}

function updateHud(nowMs: number): void {
  const { combat } = current;
  const ammoDrop = combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION ? combat.ammoDrop : undefined;
  const selectedMode = missileTargetingOf(current)?.mode;
  const resourceAdvisory = selectResourceAdvisory(generated.combat, {
    status: current.status,
    flightPosition: combat.flight.position,
    resources: combat.resources,
    supplies: combat.supplies,
    ...(ammoDrop === undefined ? {} : { ammoDrop, tick: combat.tick }),
    ...(selectedMode === undefined ? {} : { missileMode: selectedMode }),
  });
  hud.update(
    generated,
    current,
    runtime.getClearance(),
    getCameraBasis(camera),
    paused,
    runtime.removedVoxels,
    resourceAdvisory,
    runtime.getAirfieldResponse(),
  );
  updateCountermeasureHud();
  updateMissileHud();
  map.draw(generated, current, nowMs, resourceAdvisory, terrain.waterLevel, runtime.getAirfieldResponse());
  mapOverview.update(generated, current);
  lastHudAt = nowMs;
}

function updateCountermeasureHud(): void {
  const countermeasures =
    current.combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION
      ? current.combat.countermeasures
      : undefined;
  const supported = countermeasures !== undefined;
  if (countermeasureStatus.hidden === supported) {
    countermeasureStock.hidden = !supported;
    countermeasureStatus.hidden = !supported;
    for (const hint of countermeasureHints) hint.hidden = !supported;
  }
  if (!countermeasures) {
    missileWarning.hidden = true;
    countermeasureStatus.dataset.countermeasureCharges = '0';
    countermeasureStatus.dataset.countermeasureMaxCharges = '0';
    countermeasureStatus.dataset.countermeasureReadyInTicks = '0';
    countermeasureStatus.dataset.countermeasureIncoming = '0';
    countermeasureStatus.dataset.countermeasureDecoyActive = 'false';
    return;
  }

  const readyInTicks = Math.max(0, countermeasures.readyAtTick - current.combat.tick);
  countermeasureCharges.textContent = `${countermeasures.charges} / ${countermeasures.maxCharges}`;
  countermeasureStatus.dataset.countermeasureCharges = String(countermeasures.charges);
  countermeasureStatus.dataset.countermeasureMaxCharges = String(countermeasures.maxCharges);
  countermeasureStatus.dataset.countermeasureReadyInTicks = String(readyInTicks);
  countermeasureStatus.dataset.countermeasureIncoming = String(countermeasures.incoming);
  countermeasureStatus.dataset.countermeasureDecoyActive = String(countermeasures.decoy !== null);
  countermeasureReadiness.textContent =
    countermeasures.charges === 0
      ? 'Countermeasures empty'
      : readyInTicks > 0
        ? `Flares cooling ${Math.ceil(readyInTicks / SIMULATION_TICKS_PER_SECOND)}s`
        : 'Countermeasures ready';
  missileWarning.hidden = countermeasures.incoming === 0;
  if (countermeasures.incoming > 0) {
    const warning =
      countermeasures.incoming === 1 ? 'Incoming missile' : `Incoming missiles ×${countermeasures.incoming}`;
    if (missileWarning.textContent !== warning) missileWarning.textContent = warning;
  }
}

function updateMissileHud(): void {
  const targeting = missileTargetingOf(current);
  const supported = targeting !== undefined;
  missileMode.classList.toggle('visually-hidden', current.combat.resources.airToAirMissiles !== undefined);
  if (missileWeaponStatus.hidden === supported) {
    missileWeaponStatus.hidden = !supported;
    canvas.setAttribute(
      'aria-label',
      supported
        ? 'Voxel Strike battlefield. Use W A S D to fly, pointer to aim, left click for cannon, V to cycle missiles, right click to fire a missile, and Space plus E for hover interactions.'
        : legacyCanvasLabel,
    );
    for (const hint of missileHints) hint.hidden = !supported;
    for (const hint of legacyWeaponHints) hint.hidden = supported;
  }
  const shortcuts = [countermeasureStatus.hidden ? '' : 'C', supported ? 'V' : ''].filter(Boolean).join(' ');
  if ((canvas.getAttribute('aria-keyshortcuts') ?? '') !== shortcuts) {
    if (shortcuts) canvas.setAttribute('aria-keyshortcuts', shortcuts);
    else canvas.removeAttribute('aria-keyshortcuts');
  }
  if (targeting && missileMode.dataset.mode !== targeting.mode) {
    missileMode.dataset.mode = targeting.mode;
    missileMode.textContent = MISSILE_MODE_LABEL[targeting.mode];
  }
  const locking = targeting && targeting.targetId !== null && !paused && current.status === 'active';
  missileAimState.hidden = !locking;
  if (locking) {
    const state = missileLocked(targeting) ? 'Locked' : 'Locking';
    if (missileAimState.textContent !== state) missileAimState.textContent = state;
  }
  const hostileLocks = !paused && current.status === 'active' ? (targeting?.hostileLockCount ?? 0) : 0;
  hostileLockWarning.hidden = hostileLocks === 0;
  const warning = hostileLocks > 1 ? `Enemy missile lock ×${hostileLocks}` : 'Enemy missile lock';
  if (hostileLockWarning.textContent !== warning) hostileLockWarning.textContent = warning;
}

function updateReticle(): void {
  const pointer = controls.pointerPosition;
  const hidden =
    pointer === undefined || controls.aimSource === 'gamepad' || paused || current.status !== 'active';
  const occludedPanels = new Set(
    hidden || pointer === undefined
      ? []
      : aimFadePanels.filter((panel) => {
          const bounds = panel.getBoundingClientRect();
          return (
            pointer.x >= bounds.left &&
            pointer.x <= bounds.right &&
            pointer.y >= bounds.top &&
            pointer.y <= bounds.bottom
          );
        }),
  );
  for (const panel of aimFadePanels) {
    panel.classList.toggle('aim-occluded', occludedPanels.has(panel));
  }
  const sampledPointer = pointerTargetSelection.pointer;
  let target: AimReticleTarget = 'empty';
  let cannonFeedback: CannonAimFeedback | undefined;
  if (!hidden && pointer && sampledPointer?.x === pointer.x && sampledPointer.y === pointer.y) {
    target = pointerTargetSelection.reticleTarget;
    if (
      target === 'hostile' &&
      !current.combat.threats.some(({ id, armor }) => id === pointerTargetSelection.threatId && armor > 0)
    ) {
      target = 'empty';
    }
    if (target === 'hostile') cannonFeedback = pointerTargetSelection.cannonFeedback;
  }
  if (reticle.dataset.aimTarget !== target) reticle.dataset.aimTarget = target;
  const activeScan = current.objectives.find(
    (objective) => objective.type === 'scan' && objective.id === pointerTargetSelection.scanObjectiveId,
  );
  if (!hidden && activeScan?.scanState) reticle.dataset.scanState = activeScan.scanState;
  else delete reticle.dataset.scanState;
  if (cannonFeedback && pointer) {
    if (reticle.dataset.cannonFeedback !== cannonFeedback) reticle.dataset.cannonFeedback = cannonFeedback;
    const cueVertical = pointer.y > window.innerHeight - 55 ? 'above' : 'below';
    const cueHorizontal = pointer.x < 70 ? 'start' : pointer.x > window.innerWidth - 70 ? 'end' : 'center';
    if (reticle.dataset.cueVertical !== cueVertical) reticle.dataset.cueVertical = cueVertical;
    if (reticle.dataset.cueHorizontal !== cueHorizontal) reticle.dataset.cueHorizontal = cueHorizontal;
  } else {
    clearCannonFeedback();
  }
  reticle.hidden = hidden;
  if (!pointer) return;
  reticle.style.left = `${pointer.x}px`;
  reticle.style.top = `${pointer.y}px`;
}

function resetAimFeedback(): void {
  lockedAirThreatId = undefined;
  pointerTargetSelection = { point: null, reticleTarget: 'empty' };
  reticle.dataset.aimTarget = 'empty';
  delete reticle.dataset.scanState;
  clearCannonFeedback();
  reticle.hidden = true;
  for (const panel of aimFadePanels) panel.classList.remove('aim-occluded');
}

function clearCannonFeedback(): void {
  if (reticle.dataset.cannonFeedback !== undefined) delete reticle.dataset.cannonFeedback;
  if (reticle.dataset.cueVertical !== undefined) delete reticle.dataset.cueVertical;
  if (reticle.dataset.cueHorizontal !== undefined) delete reticle.dataset.cueHorizontal;
}

function showSaveStatus(status: 'saving' | 'saved' | 'error', message: string): void {
  saveState.dataset.saveStatus = status;
  if (saveState.textContent !== message) saveState.textContent = message;
}

function showSaveError(message: string): void {
  saveError.textContent = message;
  saveError.hidden = false;
}

function describeSaveError(error: unknown, fallback: string): string {
  if (error instanceof ContractValidationError)
    return `Invalid ${error.contractName}. ${error.issues.slice(0, 2).join(' ')}`;
  return error instanceof Error ? error.message : fallback;
}

function rememberUnloadedLocalSave(record: LocalSaveRead): void {
  unloadedLocalSave = record;
  exportLocalRecord.hidden = !record.present;
}

function queueSave(force: boolean): void {
  if (restoring || disposed || !autosaveEnabled) return;
  const tick = current.combat.tick;
  if (!force && tick - lastRequestedSaveTick < AUTOSAVE_TICKS) return;
  if (force && tick === lastSavedTick) return;
  lastRequestedSaveTick = tick;
  const generation = saveGeneration;
  let save: SortieSave;
  try {
    save = runtime.getSave();
  } catch (error) {
    showSaveStatus('error', error instanceof Error ? error.message : 'Unable to prepare save.');
    return;
  }
  if (force || saveState.dataset.saveStatus !== 'saved') showSaveStatus('saving', 'Saving sortie…');
  void saveStore
    .save(save)
    .then(() => {
      if (disposed || generation !== saveGeneration) return;
      lastSavedTick = Math.max(lastSavedTick, tick);
      saveState.dataset.savedTick = String(lastSavedTick);
      if (tick >= lastRequestedSaveTick) showSaveStatus('saved', 'Autosaved locally');
    })
    .catch((error: unknown) => {
      if (!disposed && generation === saveGeneration) {
        if (error instanceof SortieSaveConflictError) {
          autosaveEnabled = false;
          showSaveStatus('error', 'Autosave paused');
          showSaveError(error.message);
        } else showSaveStatus('error', error instanceof Error ? error.message : 'Local save unavailable.');
      }
    });
}

function observePerformanceResources(): void {
  if (!telemetry) return;
  const collisionGeometryBytes = chunkRenderer.trackedCollisionGeometryBytes;
  telemetry.observeResources({
    allocatedBodies: debris.allocatedBodies,
    movingBodies: debris.movingBodies,
    collisionGeometryBytes,
    trackedBytes:
      generated.world.getStats().allocatedVoxelBytes +
      generated.world.getSurfaceCacheBytes() +
      chunkRenderer.trackedGeometryBytes +
      collisionGeometryBytes +
      debris.trackedMatrixBytes +
      debris.trackedColorBytes,
  });
}

function updatePerformancePanel(): void {
  if (!telemetry) return;
  const snapshot = telemetry.snapshot();
  const timing = snapshot.timingsMs;
  const ms = (value: number) => `${value.toFixed(1)} ms`;
  const pair = (first: number, second: number) => `${first.toFixed(1)} / ${ms(second)}`;
  getElement('perf-frame').textContent = pair(timing.frameInterval.p95, timing.frameInterval.p99);
  getElement('perf-cpu').textContent = ms(timing.gameCpu.p95);
  getElement('perf-work').textContent = pair(timing.simulation.p95, timing.physics.p95);
  getElement('perf-burst').textContent = ms(snapshot.work.peakDestructionFrameMs);
  const blastCpu = snapshot.destructions.timingsMs.cpuToRenderCompletion;
  getElement('perf-blast-cpu').textContent =
    blastCpu.samples === 0
      ? '— · 0 samples'
      : `${pair(blastCpu.p95, blastCpu.p99)} · ${blastCpu.samples} samples`;
  getElement('perf-bodies').textContent =
    `${snapshot.resources.currentMovingBodies} moving / ${snapshot.resources.currentAllocatedBodies}`;
  getElement('perf-memory').textContent = formatBytes(snapshot.resources.currentTrackedBytes);
  getElement('perf-dropped').textContent = ms(snapshot.work.totalDroppedTimeMs);
  getElement('perf-frames').textContent = `${snapshot.retainedFrames} / ${snapshot.totalObservedFrames}`;
  getElement('performance-metrics').dataset.observedFrames = String(snapshot.totalObservedFrames);
}

function exportPerformance(): void {
  if (!telemetry || restoring || disposed) return;
  downloadJson(
    {
      schemaVersion: 3,
      capturedAt: new Date().toISOString(),
      runtime: getRuntimeMetadata(engine),
      ambientOcclusion: {
        requested: ambientOcclusion.requested,
        mode: ambientOcclusion.mode,
        ...AMBIENT_OCCLUSION_CONFIG,
      },
      descriptor: runtime.descriptor,
      startTick: telemetryStartTick,
      endTick: current.combat.tick,
      combat: {
        ...(current.combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION
          ? {
              explosives: current.combat.explosives,
              ...(current.combat.sceneryFires === undefined
                ? {}
                : { sceneryFires: current.combat.sceneryFires }),
              ...(current.combat.countermeasures === undefined
                ? {}
                : { countermeasures: current.combat.countermeasures }),
            }
          : {}),
        activeProjectiles: current.combat.projectiles.map((projectile) => ({
          ...projectile,
          position: { ...projectile.position },
          velocity: { ...projectile.velocity },
        })),
      },
      terrain: {
        voxelSize: generated.world.voxelSize,
        chunkSize: generated.world.chunkSize,
        ...generated.world.getStats(),
        streaming: generated.world.getStreamingStats(),
        ...chunkRenderer.getGeometryStats(),
        geometryScope: 'resident',
        geometryMode: generated.world.voxelSize < 1 ? 'paired-greedy' : 'separate',
        installations: generated.installations,
        structures: generated.structures.map(({ id, cells }) => ({
          id,
          initialVoxels: cells.length,
          remainingVoxels: cells.reduce(
            (total, { x, y, z }) =>
              total + Number(generated.world.isSolidMaterial(generated.world.getVoxel(x, y, z))),
            0,
          ),
        })),
      },
      measurements: telemetry.snapshot(),
      residency: {
        ...residency.getDiagnostics(),
        colliderActivation,
        renderGeometryBytes: chunkRenderer.trackedGeometryBytes,
        collisionGeometryBytes: chunkRenderer.trackedCollisionGeometryBytes,
        activeColliders: chunkRenderer.activeColliderCount,
        activeCollisionGeometryBytes: chunkRenderer.trackedActiveCollisionGeometryBytes,
      },
      presentation: {
        biome: presentationBiome,
        shadowMapSize: shadows.getShadowMap()?.getSize(),
        meshes: scene.meshes.length,
        textures: scene.textures.length,
        particleSystems: scene.particleSystems.length,
        water: waterView.diagnostics(),
        combatEffects: combatEffects?.diagnostics(),
      },
    },
    `voxel-strike-performance-${generated.mission.seed}-tick${current.combat.tick}.json`,
  );
}

function exportSave(): void {
  if (restoring || disposed) return;
  try {
    const save = runtime.getSave();
    downloadJson(save, `voxel-strike-${save.seed}-tick${save.lastTick}.json`);
  } catch (error) {
    showSaveStatus('error', error instanceof Error ? error.message : 'Unable to export save.');
  }
}

function downloadJson(value: unknown, fileName: string): void {
  const json = JSON.stringify(value);
  if (json === undefined) throw new Error('The local record cannot be represented as JSON.');
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

async function exportExistingLocalSave(): Promise<void> {
  if (restoring || disposed || !unloadedLocalSave.present) return;
  const recovery = unloadedLocalSave;
  exportLocalRecord.disabled = true;
  try {
    let latest: LocalSaveRead;
    try {
      latest = await saveStore.peek();
    } catch {
      latest = { present: false };
    }
    if (disposed || restoring || recovery !== unloadedLocalSave) return;
    if (latest.present) downloadJson(latest.value, 'voxel-strike-local-recovery.json');
    else {
      downloadJson(recovery.value, 'voxel-strike-local-recovery-snapshot.json');
      showSaveError(
        'The current local record is unavailable. Exported the recovery copy from when this page opened.',
      );
    }
  } catch (error) {
    showSaveError(describeSaveError(error, 'Unable to export the existing record.'));
  } finally {
    if (!disposed) exportLocalRecord.disabled = false;
  }
}

function restoreProgress(completed: number, total: number): void {
  if (disposed) return;
  loading.textContent =
    total > 0 ? `Reconstructing sortie… ${Math.floor((completed / total) * 100)}%` : 'Reconstructing sortie…';
}

function setRestorePending(pending: boolean): void {
  restoring = pending;
  if (pending) {
    mapOverview.close();
    mapOwnedPause = false;
    audio.pause();
    resetAimFeedback();
  }
  canvas.inert = pending;
  getElement('seed-form').inert = pending;
  getElement('save-tools').inert = pending;
  getElement('sortie-actions').inert = pending;
  performancePanel.inert = pending;
  if (!pending && !paused && current.status === 'active' && document.visibilityState !== 'hidden') {
    audio.resume();
    canvas.focus({ preventScroll: true });
  }
}

function beginRuntimeLoad(message: string): void {
  setRestorePending(true);
  controls.clear();
  scene.physicsEnabled = false;
  loading.textContent = message;
  loading.hidden = false;
}

function finishRuntimeLoad(): void {
  loading.hidden = true;
  previousFrameTime = performance.now();
  accumulator = 0;
  scene.physicsEnabled = !paused && current.status === 'active';
  setRestorePending(false);
  if (document.visibilityState === 'hidden') setPaused(true);
}

async function importSave(file: File): Promise<void> {
  if (restoring || disposed) return;
  if (file.size > MAX_IMPORT_BYTES) {
    showSaveError('Save file exceeds the 32 MiB import limit.');
    return;
  }
  beginRuntimeLoad('Validating save…');
  saveError.hidden = true;
  try {
    const value: unknown = JSON.parse(await file.text());
    const restored = await restoreSortieAsync(value, restoreProgress, abort.signal);
    const pendingModels = models.prepare(restored.generated);
    if (pendingModels) {
      loading.textContent = MODEL_LOADING_MESSAGE;
      await pendingModels;
    }
    if (disposed) return;
    autosaveEnabled = true;
    rejectedLinkIssue = undefined;
    clearUnloadedLocalSave();
    installRuntime(restored);
  } catch (error) {
    if (!disposed) showSaveError(describeSaveError(error, 'Unable to import save.'));
    return;
  } finally {
    if (!disposed) finishRuntimeLoad();
  }
  if (!paused) queueSave(true);
}

function finishSortie(): void {
  if (debriefDialog.open) return;
  resetAimFeedback();
  controls.clear();
  controls.resetControllerActivity();
  accumulator = 0;
  pauseButton.disabled = true;
  scene.physicsEnabled = false;
  queueSave(true);
  const success = current.status === 'succeeded';
  const defenseLost =
    current.combat.status !== 'failed' &&
    'defense' in current.combat &&
    current.combat.defense?.phase === 'lost';
  getElement('debrief-kicker').textContent = success ? 'Sortie secured' : 'Sortie lost';
  getElement('debrief-title').textContent = success
    ? 'Operation complete'
    : defenseLost
      ? 'Allied relay lost'
      : current.objectives.some((objective) => objective.type === 'scan' && objective.scanState === 'lost')
        ? 'Reconnaissance subject lost'
        : current.combat.failureReason === 'armor-depleted'
          ? 'Aircraft destroyed'
          : 'Fuel exhausted';
  const completed = current.objectives.filter(({ status }) => status === 'complete').length;
  const seconds = Math.floor(current.combat.tick / SIMULATION_TICKS_PER_SECOND);
  const { difficulty, seed } = runtime.descriptor;
  const preset = difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
  getElement('debrief-summary').textContent =
    `Seed ${seed} · ${preset} · ${completed}/${current.objectives.length} objectives · ${seconds}s flight time`;
  const { resources, threats } = current.combat;
  getElement('debrief-armor').textContent = String(resources.armor);
  getElement('debrief-fuel').textContent = `${Math.ceil(resources.fuelTicks / SIMULATION_TICKS_PER_SECOND)}s`;
  getElement('debrief-cannon').textContent = String(resources.cannonAmmo);
  getElement('debrief-rockets').textContent = String(resources.rockets);
  const sharedMissileStock = missileTargetingOf(current) && resources.airToAirMissiles === undefined;
  getElement('debrief-rocket-label').textContent = sharedMissileStock
    ? 'Missiles remaining'
    : 'Rockets remaining';
  getElement('debrief-air-to-air-row').hidden = resources.airToAirMissiles === undefined;
  getElement('debrief-air-to-ground-row').hidden = resources.airToGroundMissiles === undefined;
  getElement('debrief-air-to-air').textContent = String(resources.airToAirMissiles ?? '');
  getElement('debrief-air-to-ground').textContent = String(resources.airToGroundMissiles ?? '');
  getElement('debrief-threats').textContent =
    `${threats.filter(({ armor }) => armor === 0).length}/${threats.length}`;
  getElement('debrief-terrain').textContent = String(runtime.removedVoxels);
  const ammoDrop =
    current.combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION ? current.combat.ammoDrop : undefined;
  const supplyOpportunities =
    (generated.combat.supplies?.length ?? 0) +
    (generated.combat.cargoDrops?.length ?? 0) +
    (ammoDrop?.deliveriesTotal ?? 0);
  const collectedSupplies =
    current.combat.supplies.filter(({ collected }) => collected).length +
    (ammoDrop?.deliveriesCollected ?? 0);
  getElement('debrief-supplies').textContent = `${collectedSupplies}/${supplyOpportunities}`;
  const scoutId = generated.combat.threats?.find((threat) => threat.patrol?.kind === 'scout-loop')?.id;
  const scout = threats.find(({ id }) => id === scoutId);
  getElement('debrief-scout-row').hidden = scout === undefined;
  if (scout) {
    const equipment = generated.equipment?.[scout.id];
    getElement('debrief-scout-label').textContent = equipment
      ? `${GROUND_EQUIPMENT_PRESENTATION[equipment].name} patrol`
      : 'Mobile scout';
    getElement('debrief-scout').textContent = scout.armor === 0 ? 'Disabled' : 'Active';
  }
  updateHud(performance.now());
  debriefDialog.showModal();
  getElement<HTMLButtonElement>('retry-button').focus();
}

function setPaused(next: boolean, owner: 'settings' | 'map' = 'settings'): void {
  if (restoring || disposed || current.status !== 'active' || next === paused) return;
  paused = next;
  accumulator = 0;
  resetAimFeedback();
  controls.clear();
  previousFrameTime = performance.now();
  scene.physicsEnabled = !paused;
  pauseButton.textContent = paused ? 'Resume' : 'Pause';
  if (paused) {
    mapOwnedPause = owner === 'map';
    audio.pause();
    queueSave(true);
    pauseDialog.showModal();
    if (mapOwnedPause) {
      mapOverview.open();
      mapOverview.update(generated, current);
    }
    getElement<HTMLButtonElement>('resume-button').focus();
  } else {
    mapOverview.close();
    mapOwnedPause = false;
    audio.resume();
    controls.acknowledgeControllerLoss();
    if (pauseDialog.open) pauseDialog.close();
    canvas.focus({ preventScroll: true });
  }
  updateHud(previousFrameTime);
  if (telemetry) updatePerformancePanel();
}
function togglePause(): void {
  setPaused(!paused);
}
function openTacticalMap(): void {
  if (!paused) setPaused(true, 'map');
}
function handleControllerLost(): void {
  if (!paused && current.status === 'active') setPaused(true);
}
function restart(): void {
  if (restoring || disposed) return;
  void deploySortie(runtime.descriptor, autosaveEnabled);
}
function randomSortie(): void {
  if (restoring || disposed) return;
  const randomSeed = crypto.getRandomValues(new Uint32Array(1))[0]!;
  const seed = randomSeed === generated.mission.seed ? (randomSeed + 1) >>> 0 : randomSeed;
  void deploySortie(
    currentSortieDescriptor(
      seed,
      debriefDialog.open ? runtime.descriptor.difficulty : selectedDifficulty(),
      selectedGeneratorVersion(),
    ),
  );
}
function resize(): void {
  const viewHeight = cameraViewHeight(VIEW_HEIGHT, cameraFraming);
  canvas.dataset.cameraFraming = cameraFraming;
  resizeFlightCamera(engine, camera, viewHeight);
  canvas.dataset.cameraViewHeight = ((camera.orthoTop ?? 0) - (camera.orthoBottom ?? 0)).toFixed(2);
  if (mapOverview.resize()) updateHud(performance.now());
}

getElement<HTMLFormElement>('seed-form').addEventListener(
  'submit',
  (event) => {
    event.preventDefault();
    if (restoring || disposed) return;
    const seed = seedInput.valueAsNumber;
    if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
      seedError.textContent = 'Enter a whole number from 0 to 4,294,967,295.';
      seedError.hidden = false;
      return;
    }
    startSortie(seed);
  },
  { signal: abort.signal },
);
getElement('random-seed').addEventListener('click', randomSortie, { signal: abort.signal });
biomeSelect.addEventListener('change', syncBattlefieldControls, { signal: abort.signal });
battlefieldSizeSelect.addEventListener('change', syncBattlefieldControls, { signal: abort.signal });
getElement('save-now').addEventListener(
  'click',
  () => {
    if (restoring || disposed) return;
    autosaveEnabled = true;
    if (rejectedLinkIssue) {
      rejectedLinkIssue = undefined;
      window.history.replaceState({}, '', writeSortieLink(new URL(window.location.href), runtime.descriptor));
      seedError.hidden = true;
    }
    saveError.hidden = true;
    clearUnloadedLocalSave();
    queueSave(true);
  },
  { signal: abort.signal },
);
getElement('export-save').addEventListener('click', exportSave, { signal: abort.signal });
exportLocalRecord.addEventListener(
  'click',
  () => {
    void exportExistingLocalSave();
  },
  { signal: abort.signal },
);
getElement('export-debrief').addEventListener('click', exportSave, { signal: abort.signal });
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-export-performance]')) {
  button.hidden = !telemetry;
  button.addEventListener('click', exportPerformance, { signal: abort.signal });
}
getElement('import-save').addEventListener(
  'click',
  () => {
    if (!restoring && !disposed) saveFile.click();
  },
  { signal: abort.signal },
);
saveFile.addEventListener(
  'change',
  () => {
    const file = saveFile.files?.[0];
    saveFile.value = '';
    if (file) void importSave(file);
  },
  { signal: abort.signal },
);
getElement('next-button').addEventListener('click', randomSortie, { signal: abort.signal });
getElement('retry-button').addEventListener('click', restart, { signal: abort.signal });
getElement('restart-button').addEventListener('click', restart, { signal: abort.signal });
pauseButton.addEventListener('click', togglePause, { signal: abort.signal });
getElement('map-button').addEventListener('click', openTacticalMap, { signal: abort.signal });
getElement('resume-button').addEventListener('click', togglePause, { signal: abort.signal });
// Nonmodal pointer actions should return flight input to the battlefield. Keyboard activation retains
// button focus so the player can continue navigating the controls with Tab.
for (const button of document.querySelectorAll<HTMLButtonElement>(
  '#save-now, #export-save, #export-local-record, #sound-toggle, [data-export-performance]',
)) {
  button.addEventListener(
    'click',
    (event) => {
      if (event.detail > 0 && !restoring && !disposed && !paused && current.status === 'active') {
        canvas.focus({ preventScroll: true });
      }
    },
    { signal: abort.signal },
  );
}
pauseDialog.addEventListener(
  'cancel',
  (event) => {
    event.preventDefault();
    setPaused(false);
  },
  { signal: abort.signal },
);
debriefDialog.addEventListener('cancel', (event) => event.preventDefault(), { signal: abort.signal });
window.addEventListener(
  'keydown',
  (event) => {
    if (!paused && isTacticalMapOverviewShortcut(event, canvas)) {
      event.preventDefault();
      openTacticalMap();
      return;
    }
    if (!paused || event.defaultPrevented || event.repeat) return;
    const plainMapShortcut =
      event.code === 'KeyM' &&
      mapOwnedPause &&
      !event.isComposing &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey;
    if (plainMapShortcut) {
      event.preventDefault();
      setPaused(false);
      return;
    }
    if (event.code !== 'Escape' && isFormControlTarget(event.target)) return;
    if (event.code === 'Escape' || event.code === 'KeyP') {
      event.preventDefault();
      setPaused(false);
    } else if (event.code === 'KeyR') {
      event.preventDefault();
      restart();
    }
  },
  { signal: abort.signal },
);
window.addEventListener('resize', resize, { signal: abort.signal });
connectRenderScaleControl(engine, renderScaleSelect, resize, abort.signal);
cameraFraming = connectCameraFramingControl(
  cameraFramingSelect,
  (framing) => {
    cameraFraming = framing;
    resetAimFeedback();
    resize();
  },
  abort.signal,
);
document.addEventListener(
  'visibilitychange',
  () => {
    if (document.visibilityState !== 'hidden' || !runtime || restoring || disposed) return;
    if (!paused && current.status === 'active') setPaused(true);
    else {
      audio.pause();
      queueSave(true);
    }
  },
  { signal: abort.signal },
);
window.addEventListener('beforeunload', dispose, { signal: abort.signal });
if (import.meta.hot) import.meta.hot.dispose(dispose);

const sortieLink = parseSortieLink(location.search);
// Unsupported explicit links open a protected preview only when no local sortie can be restored.
const requestedDescriptor = sortieLink.issue
  ? currentSortieDescriptor(sortieLink.seed ?? DEFAULT_SEED, sortieLink.difficulty)
  : descriptorForSortieLink(sortieLink, DEFAULT_SEED);
let loaded = false;
let localRecord: LocalSaveRead = { present: false };
try {
  localRecord = await saveStore.load();
  if (!disposed && localRecord.present) {
    const saved = localRecord.value;
    assertContract('SortieSave', saved);
    const savedDescriptor = sortieDescriptorFromSave(saved);
    if (sortieLink.issue || matchesSortieLink(sortieLink, savedDescriptor)) {
      const restored = await restoreSortieAsync(saved, restoreProgress, abort.signal);
      const pendingModels = models.prepare(restored.generated);
      if (pendingModels) {
        loading.textContent = MODEL_LOADING_MESSAGE;
        await pendingModels;
      }
      if (!disposed) {
        installRuntime(restored);
        loaded = true;
        lastSavedTick = restored.snapshot.combat.tick;
        lastRequestedSaveTick = lastSavedTick;
        saveState.dataset.savedTick = String(lastSavedTick);
        showSaveStatus('saved', 'Local sortie restored');
      }
    } else {
      autosaveEnabled = false;
      rememberUnloadedLocalSave(localRecord);
      showSaveStatus('error', 'Autosave paused');
      showSaveError(
        `A local sortie for seed ${saved.seed} already exists. Choose Save or Deploy to replace it.`,
      );
    }
  }
} catch (error) {
  if (!disposed) {
    autosaveEnabled = false;
    rememberUnloadedLocalSave(localRecord);
    showSaveStatus('error', 'Autosave paused');
    showSaveError(
      `${describeSaveError(error, 'Unable to restore local save.')} Choose Save or Deploy to start a new local record.`,
    );
  }
}
if (!disposed && !loaded) {
  if (sortieLink.issue) {
    rejectedLinkIssue = sortieLink.issue;
    autosaveEnabled = false;
    showSaveStatus('error', 'Autosave paused');
  }
  if (battlefieldSizeForGenerator(requestedDescriptor.generatorVersion) === 'large') {
    loading.textContent = TERRAIN_LOADING_MESSAGE;
  }
  const next = await createSortieRuntimeAsync(requestedDescriptor, abort.signal);
  const pendingModels = models.prepare(next.generated);
  if (pendingModels) {
    loading.textContent = MODEL_LOADING_MESSAGE;
    await pendingModels;
  }
  if (!disposed) installRuntime(next);
}
if (!disposed) {
  if (sortieLink.issue) {
    seedError.textContent = `${sortieLink.issue} ${loaded ? 'Restored the existing local sortie.' : 'Choose Deploy to start a supported sortie.'}`;
    seedError.hidden = false;
  }
  setRestorePending(false);
  if (!loaded) queueSave(true);
  resize();
  loading.hidden = true;
  engine.runRenderLoop(() => {
    const nowMs = performance.now();
    const frameIntervalMs = Math.max(nowMs - previousFrameTime, 0);
    const frameSeconds = Math.min(frameIntervalMs / 1000, MAX_FRAME_SECONDS);
    previousFrameTime = nowMs;
    if (restoring) return;
    controls.pollGamepadActions();
    const work =
      !paused && current.status === 'active'
        ? advanceSimulation(frameSeconds, Boolean(telemetry && document.visibilityState === 'visible'))
        : undefined;
    const interpolation = paused || current.status !== 'active' ? 1 : accumulator / FIXED_STEP_SECONDS;
    const rendered = interpolateFlightSnapshot(previous.combat.flight, current.combat.flight, interpolation);
    const visualDelta = paused || current.status !== 'active' ? 0 : frameSeconds;
    damageFeedback.update(
      visualDelta,
      current.status !== 'active' ? 'terminal' : paused ? 'paused' : 'active',
    );
    presentationTimeSeconds += visualDelta;
    helicopter.update(rendered, visualDelta);
    updateFollowCamera(camera, rendered, visualDelta);
    const active = !paused && current.status === 'active';
    const waterSurfaceY =
      active && rendered.hoverActive
        ? terrain.waterSurfaceHeight?.(rendered.position.x, rendered.position.z)
        : undefined;
    waterView.update({ flight: rendered, waterSurfaceY, active }, visualDelta);
    const surfaceY =
      rotorWash.supported && active && rendered.hoverActive && waterSurfaceY === undefined
        ? terrain.surfaceHeight(rendered.position.x, rendered.position.z)
        : undefined;
    rotorWash.update({
      flight: rendered,
      clearance:
        surfaceY === undefined ? Number.POSITIVE_INFINITY : Math.max(0, rendered.position.y - surfaceY),
      surfaceY,
      active,
    });
    visuals?.update(
      current,
      visualDelta,
      presentationTimeSeconds,
      paused ? 0 : frameSeconds,
      runtime.getAirfieldResponse(),
    );
    combatEffects?.update(
      frameSeconds,
      current.status !== 'active' ? 'terminal' : paused ? 'paused' : 'active',
      visuals?.rocketPositions,
      visuals?.aerialWreckPositions,
    );
    debris.updateInstances();
    // Bodies launched by this frame can pin newly edited chunks before Havok steps.
    syncTerrainResidency();
    updateReticle();
    if (nowMs - lastHudAt >= HUD_INTERVAL_MS) updateHud(nowMs);
    const physicsActive = scene.physicsEnabled;
    scene.render();
    const destructionRenderCompletedAtMs = telemetry && work?.destruction ? performance.now() : undefined;
    targetIndicators.update(
      current.combat.threats,
      terrain,
      scene,
      camera,
      engine,
      presentationTimeSeconds,
      active && controls.aimSource === 'gamepad' ? lockedAirThreatId : undefined,
      current.combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION ? current.combat.explosives : [],
      current.combat.supplies,
      runtime.getAirfieldResponse(),
      current.objectives,
      active ? missileTargetingOf(current) : undefined,
    );
    if (telemetry && work) {
      const { destruction, ...frameWork } = work;
      const gameCpuMs = performance.now() - nowMs;
      telemetry.recordFrame({
        ...frameWork,
        frameIntervalMs,
        gameCpuMs,
        droppedTimeMs: work.droppedTimeMs + Math.max(0, frameIntervalMs - frameSeconds * 1000),
        physicsMs: physicsActive ? (instrumentation?.physicsTimeCounter.current ?? 0) : 0,
      });
      if (destruction && destructionRenderCompletedAtMs !== undefined) {
        const { startedAtMs, ...sample } = destruction;
        telemetry.recordRenderedDestruction({
          ...sample,
          cpuToRenderCompletionMs: destructionRenderCompletedAtMs - startedAtMs,
        });
      }
      if (work.dirtyChunks > 0 || lastResourceAt === 0 || nowMs - lastResourceAt >= PERF_RESOURCE_MS) {
        observePerformanceResources();
        lastResourceAt = nowMs;
      }
      if (
        lastPerformanceAt === 0 ||
        nowMs - lastPerformanceAt >= PERF_REFRESH_MS ||
        current.status !== 'active'
      ) {
        updatePerformancePanel();
        lastPerformanceAt = nowMs;
      }
    }
  });
}

function dispose(): void {
  if (disposed) return;
  disposed = true;
  mapOverview.dispose();
  abort.abort();
  saveStore.close();
  void audio.dispose().catch(() => undefined);
  controls.dispose();
  engine.stopRenderLoop();
  visuals?.dispose();
  combatEffects?.dispose();
  rotorWash.dispose();
  waterView.dispose();
  damageFeedback.reset();
  debris.dispose();
  terrain?.disposePrefetch?.();
  chunkRenderer.dispose();
  helicopter.dispose();
  apacheAsset.dispose();
  instrumentation?.dispose();
  ambientOcclusion.dispose();
  models.dispose();
  scene.dispose();
  engine.dispose();
}
