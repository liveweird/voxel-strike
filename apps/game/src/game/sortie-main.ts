import './sortie.css';

import { Engine, HavokPlugin, Matrix, Scene, Vector3 } from '@babylonjs/core';
import HavokPhysics from '@babylonjs/havok';
import {
  CONTRACT_FORMAT_VERSION,
  SIMULATION_TICKS_PER_SECOND,
  type SortieCommand,
  type SortieSnapshot,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { generateSortie, type GeneratedSortie } from '@voxel-strike/generation';
import {
  createCombatSession,
  createSortieSession,
  findWeaponImpact,
  type CombatSession,
  type DestructionCommit,
  type SortieSession,
} from '@voxel-strike/simulation';

import { ChunkRenderer } from '../chunk-renderer';
import { DebrisEffects, GAME_DEBRIS_BODY_LIMIT } from '../debris-effects';
import { FlightControls } from './controls';
import {
  configureDesertScene,
  createDesertLights,
  createFlightCamera,
  createGroundShadow,
  createTerrainMaterial,
  getCameraBasis,
  interpolateFlightSnapshot,
  resizeFlightCamera,
  snapCameraTo,
  updateFollowCamera,
  updateGroundShadow,
} from './flight-view';
import { createHelicopter } from './helicopter';
import { SORTIE_COMBAT_CONFIG } from './sortie-config';
import { getElement, SortieHud } from './sortie-hud';
import { SortieTerrain } from './sortie-terrain';
import { createSortieVisuals, type SortieVisuals } from './sortie-visuals';
import { TacticalMap } from './tactical-map';
import { TargetIndicators } from './target-indicators';

const FIXED_STEP_SECONDS = 1 / SIMULATION_TICKS_PER_SECOND;
const MAX_FRAME_SECONDS = 0.2;
const MAX_CATCHUP_STEPS = 8;
const VIEW_HEIGHT = 44;
const DEFAULT_SEED = 42;
const HUD_INTERVAL_MS = 100;

const canvas = getElement<HTMLCanvasElement>('game');
const loading = getElement('loading');
const seedInput = getElement<HTMLInputElement>('seed-input');
const seedError = getElement('seed-error');
const pauseDialog = getElement<HTMLDialogElement>('pause-dialog');
const debriefDialog = getElement<HTMLDialogElement>('debrief-dialog');
const reticle = getElement('aim-reticle');
const pauseButton = getElement<HTMLButtonElement>('pause-button');
const abort = new AbortController();
const hud = new SortieHud();
const map = new TacticalMap(getElement<HTMLCanvasElement>('map'));
const targetIndicators = new TargetIndicators(getElement('target-indicators'), canvas);

const engine = new Engine(canvas, true, { preserveDrawingBuffer: false, stencil: true, antialias: true });
const scene = new Scene(engine);
configureDesertScene(scene);
const havok = await HavokPhysics();
scene.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, havok));
const camera = createFlightCamera(scene, { x: 20, y: 12, z: 20 });
const shadows = createDesertLights(scene);
const chunkRenderer = new ChunkRenderer(scene, createTerrainMaterial(scene), shadows, {
  physicsColliders: true,
  shadeVoxelColors: true,
});
const helicopter = createHelicopter(scene);
for (const mesh of helicopter.shadowMeshes) shadows.addShadowCaster(mesh, false);
const groundShadow = createGroundShadow(scene);
const debris = new DebrisEffects(scene, shadows, { maxBodies: GAME_DEBRIS_BODY_LIMIT });

let generated: GeneratedSortie;
let terrain: SortieTerrain;
let combat: CombatSession;
let session: SortieSession;
let visuals: SortieVisuals | undefined;
let current: SortieSnapshot;
let previous: SortieSnapshot;
let paused = false;
let disposed = false;
let accumulator = 0;
let previousFrameTime = performance.now();
let lastHudAt = 0;
let removedVoxels = 0;
let presentationTimeSeconds = 0;

const controls = new FlightControls(canvas, { onPause: togglePause, onRestart: restart });

function startSortie(seed: number): void {
  controls.clear();
  visuals?.dispose();
  debris.reset();
  chunkRenderer.dispose();
  generated = generateSortie(seed);
  terrain = new SortieTerrain(generated.world, generated.structures);
  combat = createCombatSession(generated.combat, terrain, SORTIE_COMBAT_CONFIG);
  session = createSortieSession(generated.mission, combat, terrain);
  current = session.getSnapshot();
  previous = current;
  chunkRenderer.rebuildAll(terrain);
  visuals = createSortieVisuals(scene, shadows, generated);
  if (pauseDialog.open) pauseDialog.close();
  if (debriefDialog.open) debriefDialog.close();
  paused = false;
  accumulator = 0;
  removedVoxels = 0;
  presentationTimeSeconds = 0;
  scene.physicsEnabled = true;
  pauseButton.disabled = false;
  pauseButton.textContent = 'Pause';
  seedInput.value = String(seed);
  const url = new URL(window.location.href);
  url.searchParams.set('seed', String(seed));
  window.history.replaceState({}, '', url);
  seedError.hidden = true;
  map.reset();
  hud.reset(generated);
  targetIndicators.reset(generated);
  helicopter.update(current.combat.flight, 0);
  snapCameraTo(camera, current.combat.flight);
  updateGroundShadow(groundShadow, current.combat.flight, (x, z) => terrain.surfaceHeight(x, z));
  visuals.update(current, 0, presentationTimeSeconds);
  previousFrameTime = performance.now();
  lastHudAt = 0;
  updateHud(previousFrameTime);
  canvas.focus({ preventScroll: true });
}

function pointerTarget(): WorldVector3 | null {
  const pointer = controls.pointerPosition;
  if (!pointer || canvas.clientWidth === 0 || canvas.clientHeight === 0) return null;
  const x = (pointer.x * engine.getRenderWidth()) / canvas.clientWidth;
  const y = (pointer.y * engine.getRenderHeight()) / canvas.clientHeight;
  const ray = scene.createPickingRay(x, y, Matrix.Identity(), camera, false);
  const end = ray.origin.add(ray.direction.scale(camera.maxZ));
  const hit = findWeaponImpact(terrain, ray.origin, end, current.combat.threats);
  if (!hit) return null;
  if (hit.kind === 'threat')
    return current.combat.threats.find(({ id }) => id === hit.threatId)?.position ?? hit.point;
  return hit.point;
}

function applyDestruction(commits: readonly DestructionCommit[]): void {
  for (const commit of commits) {
    removedVoxels += commit.removedVoxels.length;
    if (commit.removedVoxels.length === 0) continue;
    const count = Math.min(GAME_DEBRIS_BODY_LIMIT, commit.removedVoxels.length);
    const positions = Array.from({ length: count }, (_, index) => {
      const voxel =
        commit.removedVoxels[Math.floor((index * commit.removedVoxels.length) / count)]!.coordinate;
      return { x: voxel.x + 0.5, y: voxel.y + 0.5, z: voxel.z + 0.5 };
    });
    debris.spawnBlast(commit.center, positions);
  }
}

function advanceSimulation(frameSeconds: number): void {
  accumulator += frameSeconds;
  let steps = 0;
  const dirtyChunks = new Set<string>();
  const commits: DestructionCommit[] = [];
  while (accumulator >= FIXED_STEP_SECONDS && steps < MAX_CATCHUP_STEPS && current.status === 'active') {
    const target = pointerTarget();
    const flight = current.combat.flight;
    const input = controls.sample(
      getCameraBasis(camera),
      target ? { x: target.x - flight.position.x, z: target.z - flight.position.z } : undefined,
    );
    const command: SortieCommand = {
      formatVersion: CONTRACT_FORMAT_VERSION,
      type: 'sortie-input',
      tick: current.combat.tick + 1,
      playerId: flight.playerId,
      input: { flight: input, aimPoint: controls.aimSource === 'pointer' ? target : null },
    };
    const frame = session.step(command);
    previous = current;
    current = frame.snapshot;
    for (const key of frame.dirtyChunks) dirtyChunks.add(key);
    commits.push(...frame.destructionCommits);
    visuals?.consumeEvents(frame.events);
    accumulator -= FIXED_STEP_SECONDS;
    steps += 1;
  }
  if (steps === MAX_CATCHUP_STEPS && accumulator >= FIXED_STEP_SECONDS) accumulator %= FIXED_STEP_SECONDS;
  // The synchronous simulation sees every edit immediately. Refresh the union of affected
  // chunk meshes and terrain colliders before the next Babylon physics step.
  for (const key of dirtyChunks) chunkRenderer.rebuildChunk(terrain, key);
  if (dirtyChunks.size > 0) map.invalidateTerrain();
  applyDestruction(commits);
  if (current.status !== 'active') finishSortie();
}

function updateHud(nowMs: number): void {
  hud.update(generated, current, combat.getClearance(), getCameraBasis(camera), paused, removedVoxels);
  map.draw(generated, current, nowMs);
  lastHudAt = nowMs;
}

function updateReticle(): void {
  const pointer = controls.pointerPosition;
  reticle.hidden = pointer === undefined || paused || current.status !== 'active';
  if (!pointer) return;
  reticle.style.left = `${pointer.x}px`;
  reticle.style.top = `${pointer.y}px`;
}

function finishSortie(): void {
  if (debriefDialog.open) return;
  controls.clear();
  accumulator = 0;
  pauseButton.disabled = true;
  scene.physicsEnabled = false;
  const success = current.status === 'succeeded';
  getElement('debrief-kicker').textContent = success ? 'Sortie secured' : 'Sortie lost';
  getElement('debrief-title').textContent = success
    ? 'Operation complete'
    : current.combat.failureReason === 'armor-depleted'
      ? 'Aircraft destroyed'
      : 'Fuel exhausted';
  const completed = current.objectives.filter(({ status }) => status === 'complete').length;
  const seconds = Math.floor(current.combat.tick / SIMULATION_TICKS_PER_SECOND);
  getElement('debrief-summary').textContent =
    `${completed}/${current.objectives.length} objectives • ${seconds}s flight time • ${current.combat.resources.armor} armor remaining`;
  updateHud(performance.now());
  debriefDialog.showModal();
  getElement<HTMLButtonElement>('retry-button').focus();
}

function setPaused(next: boolean): void {
  if (current.status !== 'active' || next === paused) return;
  paused = next;
  accumulator = 0;
  controls.clear();
  previousFrameTime = performance.now();
  scene.physicsEnabled = !paused;
  pauseButton.textContent = paused ? 'Resume' : 'Pause';
  if (paused) {
    pauseDialog.showModal();
    getElement<HTMLButtonElement>('resume-button').focus();
  } else {
    if (pauseDialog.open) pauseDialog.close();
    canvas.focus({ preventScroll: true });
  }
  updateHud(previousFrameTime);
}
function togglePause(): void {
  setPaused(!paused);
}
function restart(): void {
  startSortie(generated.mission.seed);
}
function randomSortie(): void {
  const randomSeed = crypto.getRandomValues(new Uint32Array(1))[0]!;
  startSortie(randomSeed === generated.mission.seed ? (randomSeed + 1) >>> 0 : randomSeed);
}
function resize(): void {
  resizeFlightCamera(engine, camera, VIEW_HEIGHT);
}

getElement<HTMLFormElement>('seed-form').addEventListener(
  'submit',
  (event) => {
    event.preventDefault();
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
getElement('next-button').addEventListener('click', randomSortie, { signal: abort.signal });
getElement('retry-button').addEventListener('click', restart, { signal: abort.signal });
getElement('restart-button').addEventListener('click', restart, { signal: abort.signal });
pauseButton.addEventListener('click', togglePause, { signal: abort.signal });
getElement('resume-button').addEventListener('click', togglePause, { signal: abort.signal });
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
    if (
      paused &&
      !event.defaultPrevented &&
      !event.repeat &&
      (event.code === 'Escape' || event.code === 'KeyP')
    ) {
      event.preventDefault();
      setPaused(false);
    }
    if (paused && !event.defaultPrevented && !event.repeat && event.code === 'KeyR') {
      event.preventDefault();
      restart();
    }
  },
  { signal: abort.signal },
);
window.addEventListener('resize', resize, { signal: abort.signal });
window.addEventListener('beforeunload', dispose, { signal: abort.signal });

const requestedSeed = new URLSearchParams(location.search).get('seed');
const seed =
  requestedSeed !== null && /^\d+$/.test(requestedSeed) && Number(requestedSeed) <= 0xffff_ffff
    ? Number(requestedSeed)
    : DEFAULT_SEED;
startSortie(seed);
resize();
loading.hidden = true;
engine.runRenderLoop(() => {
  const nowMs = performance.now();
  const frameSeconds = Math.min(Math.max((nowMs - previousFrameTime) / 1000, 0), MAX_FRAME_SECONDS);
  previousFrameTime = nowMs;
  if (!paused && current.status === 'active') advanceSimulation(frameSeconds);
  const interpolation = paused || current.status !== 'active' ? 1 : accumulator / FIXED_STEP_SECONDS;
  const rendered = interpolateFlightSnapshot(previous.combat.flight, current.combat.flight, interpolation);
  const visualDelta = paused || current.status !== 'active' ? 0 : frameSeconds;
  presentationTimeSeconds += visualDelta;
  helicopter.update(rendered, visualDelta);
  updateFollowCamera(camera, rendered, visualDelta);
  updateGroundShadow(groundShadow, rendered, (x, z) => terrain.surfaceHeight(x, z));
  visuals?.update(current, visualDelta, presentationTimeSeconds);
  debris.updateInstances();
  updateReticle();
  if (nowMs - lastHudAt >= HUD_INTERVAL_MS) updateHud(nowMs);
  scene.render();
  targetIndicators.update(current.combat.threats, terrain, scene, camera, engine);
});

if (import.meta.hot) import.meta.hot.dispose(dispose);
function dispose(): void {
  if (disposed) return;
  disposed = true;
  abort.abort();
  controls.dispose();
  engine.stopRenderLoop();
  visuals?.dispose();
  debris.dispose();
  chunkRenderer.dispose();
  helicopter.dispose();
  scene.dispose();
  engine.dispose();
}
