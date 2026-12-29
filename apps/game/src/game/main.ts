import './styles.css';
import './pause-controls.css';

import { Engine } from '@babylonjs/core/Engines/engine.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Plane } from '@babylonjs/core/Maths/math.plane.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import {
  SIMULATION_TICKS_PER_SECOND,
  type FlightInput,
  type FlightSnapshot,
  type WorldVector2,
} from '@voxel-strike/contracts';
import {
  STABILIZED_COLLISION_FLIGHT_CONFIG,
  createFlightSnapshot,
  getFlightClearance,
  stepFlight,
  type FlightEnvironment,
} from '@voxel-strike/simulation';
import { sweepVoxelBox } from '@voxel-strike/voxels';
import { ChunkRenderer } from '../chunk-renderer';
import { VoxelWorld } from '../voxel-world';
import { FlightControls, isFormControlTarget } from './controls';
import { connectControllerCalibration } from './controller-preferences';
import {
  configureDesertScene,
  createDesertLights,
  createFlightCamera,
  createTerrainMaterial,
  getCameraBasis,
  horizontalSpeed,
  interpolateFlightSnapshot,
  resizeFlightCamera,
  snapCameraTo,
  updateFollowCamera,
} from './flight-view';
import { createHelicopter } from './helicopter';
import { loadApacheAsset } from './models/apache-asset';
import {
  cameraViewHeight,
  connectCameraFramingControl,
  DEFAULT_CAMERA_FRAMING,
  type CameraFraming,
} from './camera-framing';
import { connectRenderScaleControl, pointerCoordinatesForPicking } from './render-scale';
import { TERRAIN_TEXTURE_WORLD_SCALE } from './terrain-material';
import { connectAmbientOcclusion } from './ambient-occlusion';

const FIXED_STEP_SECONDS = 1 / SIMULATION_TICKS_PER_SECOND;
const MAX_FRAME_SECONDS = 0.2;
const MAX_CATCHUP_STEPS = 8;
const PICKUP_RADIUS = 4.5;
const PICKUP_APPROACH_RADIUS = 13;
const PICKUP_MAX_SPEED = 1.6;
const PICKUP_SETTLE_SECONDS = 1.25;
const CAMERA_VIEW_HEIGHT = 38;
const SPAWN_POSITION = { x: 32, z: 32 };
const FLIGHT_CONFIG = STABILIZED_COLLISION_FLIGHT_CONFIG;

const canvas = getElement<HTMLCanvasElement>('game');
const pauseButton = getElement<HTMLButtonElement>('pause-button');
const restartButton = getElement<HTMLButtonElement>('restart-button');
const resumeButton = getElement<HTMLButtonElement>('resume-button');
const cameraFramingSelect = getElement<HTMLSelectElement>('camera-framing');
const renderScaleSelect = getElement<HTMLSelectElement>('render-scale');
const ambientOcclusionControl = getElement<HTMLInputElement>('ambient-occlusion');
const pauseOverlay = getElement<HTMLDialogElement>('pause-overlay');
const statusElement = getElement<HTMLElement>('flight-status');
const speedElement = getElement<HTMLElement>('speed');
const altitudeElement = getElement<HTMLElement>('altitude');
const positionElement = getElement<HTMLElement>('position');
const headingElement = getElement<HTMLElement>('heading');
const hoverElement = getElement<HTMLElement>('hover-state');
const objectiveElement = getElement<HTMLElement>('objective-state');
const objectiveDistanceElement = getElement<HTMLElement>('objective-distance');
const objectiveDirectionElement = getElement<HTMLElement>('objective-direction');
const hoverCheckElement = getElement<HTMLElement>('hover-check');
const successElement = getElement<HTMLElement>('success-message');
const aimReticle = getElement<HTMLElement>('aim-reticle');

const abortController = new AbortController();
const engine = new Engine(canvas, true, {
  preserveDrawingBuffer: false,
  stencil: true,
  antialias: true,
});
const scene = new Scene(engine);
configureDesertScene(scene);
const apacheAssetReady = loadApacheAsset(scene).catch((error: unknown) => {
  console.warn('Using the procedural Apache because its GLB could not load.', error);
  return undefined;
});

const world = new VoxelWorld('prototype');
const environment: FlightEnvironment = {
  bounds: { minX: 0, maxX: world.size, minZ: 0, maxZ: world.size },
  terrainCellSize: world.store.voxelSize,
  surfaceHeight: (x: number, z: number): number | undefined => world.surfaceHeight(x, z),
  sweepTerrain: (start, end, halfExtents, contactPolicy) =>
    sweepVoxelBox(world.store, start, end, halfExtents, contactPolicy),
};
const pickupPosition = { x: world.size * 0.76, z: world.size * 0.72 };
const pickupSurface = world.surfaceHeight(pickupPosition.x, pickupPosition.z) ?? 0;

const camera = createFlightCamera(scene, { x: SPAWN_POSITION.x, y: 8, z: SPAWN_POSITION.z });
const ambientOcclusion = connectAmbientOcclusion(
  scene,
  camera,
  ambientOcclusionControl,
  canvas,
  abortController.signal,
);
const shadowGenerator = createDesertLights(scene);
const terrainMaterial = createTerrainMaterial(scene);
const chunkRenderer = new ChunkRenderer(scene, terrainMaterial, shadowGenerator, {
  physicsColliders: false,
  shadeVoxelColors: true,
  terrainTextureWorldScale: TERRAIN_TEXTURE_WORLD_SCALE,
});
chunkRenderer.rebuildAll(world);

const apacheAsset = await apacheAssetReady;
const helicopter = createHelicopter(scene, apacheAsset);
for (const mesh of helicopter.shadowMeshes) shadowGenerator.addShadowCaster(mesh, false);
const pickupMarker = createPickupMarker(scene, pickupPosition.x, pickupSurface, pickupPosition.z);

let previousSnapshot = createSpawnSnapshot();
let currentSnapshot = previousSnapshot;
let renderedSnapshot = currentSnapshot;
let accumulatorSeconds = 0;
let previousFrameTime = performance.now();
let paused = false;
let disposed = false;
let pickupSettledSeconds = 0;
let pickupComplete = false;
let cameraFraming: CameraFraming = DEFAULT_CAMERA_FRAMING;

const controls = new FlightControls(canvas, {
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
  abortController.signal,
);

pauseButton.addEventListener('click', togglePause, { signal: abortController.signal });
resumeButton.addEventListener('click', togglePause, { signal: abortController.signal });
pauseOverlay.addEventListener(
  'cancel',
  (event) => {
    event.preventDefault();
    setPaused(false);
  },
  { signal: abortController.signal },
);
restartButton.addEventListener('click', restart, { signal: abortController.signal });
window.addEventListener('resize', resize, { signal: abortController.signal });
window.addEventListener('beforeunload', dispose, { signal: abortController.signal });
window.addEventListener('keydown', handlePausedShortcut, { signal: abortController.signal });
connectRenderScaleControl(engine, renderScaleSelect, resize, abortController.signal);
cameraFraming = connectCameraFramingControl(
  cameraFramingSelect,
  (framing) => {
    cameraFraming = framing;
    resize();
  },
  abortController.signal,
);

resize();
helicopter.reset(currentSnapshot);
snapCameraTo(camera, currentSnapshot);
updateHud(currentSnapshot);
canvas.focus({ preventScroll: true });

engine.runRenderLoop(() => {
  const now = performance.now();
  const frameSeconds = Math.min(Math.max((now - previousFrameTime) / 1_000, 0), MAX_FRAME_SECONDS);
  previousFrameTime = now;
  controls.pollGamepadActions();

  if (!paused) advanceSimulation(frameSeconds);

  const interpolation = paused ? 1 : accumulatorSeconds / FIXED_STEP_SECONDS;
  renderedSnapshot = interpolateFlightSnapshot(previousSnapshot, currentSnapshot, interpolation);
  const visualDelta = paused ? 0 : frameSeconds;
  helicopter.update(renderedSnapshot, visualDelta);
  updateFollowCamera(camera, renderedSnapshot, visualDelta);
  pickupMarker.update(now / 1_000, pickupComplete);
  updateAimReticle();
  updateHud(currentSnapshot);
  scene.render();
});

if (import.meta.hot) import.meta.hot.dispose(dispose);

function advanceSimulation(frameSeconds: number): void {
  accumulatorSeconds += frameSeconds;
  let steps = 0;
  while (accumulatorSeconds >= FIXED_STEP_SECONDS && steps < MAX_CATCHUP_STEPS) {
    const pointerAim = getPointerAim(currentSnapshot);
    const input: FlightInput = controls.sample(getCameraBasis(camera), pointerAim);
    previousSnapshot = currentSnapshot;
    currentSnapshot = stepFlight(currentSnapshot, input, environment, FLIGHT_CONFIG);
    updatePickupPractice(currentSnapshot);
    accumulatorSeconds -= FIXED_STEP_SECONDS;
    steps += 1;
  }
  if (steps === MAX_CATCHUP_STEPS && accumulatorSeconds >= FIXED_STEP_SECONDS) {
    accumulatorSeconds %= FIXED_STEP_SECONDS;
  }
}

function createSpawnSnapshot(): FlightSnapshot {
  return createFlightSnapshot(
    {
      playerId: 'player-one',
      position: { x: SPAWN_POSITION.x, y: 0, z: SPAWN_POSITION.z },
      yawRadians: Math.PI / 4,
      aimRadians: Math.PI / 4,
    },
    environment,
    FLIGHT_CONFIG,
  );
}

function restart(): void {
  controls.clear();
  controls.resetControllerActivity();
  currentSnapshot = createSpawnSnapshot();
  previousSnapshot = currentSnapshot;
  renderedSnapshot = currentSnapshot;
  accumulatorSeconds = 0;
  pickupSettledSeconds = 0;
  pickupComplete = false;
  successElement.hidden = true;
  if (paused) setPaused(false);
  helicopter.reset(currentSnapshot);
  snapCameraTo(camera, currentSnapshot);
  updateHud(currentSnapshot);
  canvas.focus({ preventScroll: true });
}

function togglePause(): void {
  setPaused(!paused);
}

function handleControllerLost(): void {
  if (!paused) setPaused(true);
}

function handlePausedShortcut(event: KeyboardEvent): void {
  if (!paused || event.defaultPrevented || event.repeat) return;
  if (event.code !== 'Escape' && isFormControlTarget(event.target)) return;
  if (event.code === 'Escape' || event.code === 'KeyP') {
    event.preventDefault();
    setPaused(false);
  } else if (event.code === 'KeyR') {
    event.preventDefault();
    restart();
  }
}

function setPaused(nextPaused: boolean): void {
  paused = nextPaused;
  accumulatorSeconds = 0;
  controls.clear();
  if (paused && !pauseOverlay.open) pauseOverlay.showModal();
  if (!paused && pauseOverlay.open) pauseOverlay.close();
  pauseButton.textContent = paused ? 'Resume' : 'Pause';
  pauseButton.setAttribute('aria-pressed', String(paused));
  previousFrameTime = performance.now();
  updateHud(currentSnapshot);
  if (paused) {
    resumeButton.focus({ preventScroll: true });
  } else {
    controls.acknowledgeControllerLoss();
    canvas.focus({ preventScroll: true });
  }
}

function updatePickupPractice(snapshot: FlightSnapshot): void {
  if (pickupComplete) return;
  const distance = Math.hypot(snapshot.position.x - pickupPosition.x, snapshot.position.z - pickupPosition.z);
  const speed = horizontalSpeed(snapshot);
  const clearance = getClearance(snapshot);
  const stable =
    distance <= PICKUP_RADIUS &&
    snapshot.hoverActive &&
    speed <= PICKUP_MAX_SPEED &&
    clearance <= FLIGHT_CONFIG.hoverClearance + 1.1;
  pickupSettledSeconds = stable ? pickupSettledSeconds + FIXED_STEP_SECONDS : 0;
  if (pickupSettledSeconds >= PICKUP_SETTLE_SECONDS) {
    pickupComplete = true;
    successElement.hidden = false;
  }
}

function updateHud(snapshot: FlightSnapshot): void {
  const speed = horizontalSpeed(snapshot);
  const clearance = getClearance(snapshot);
  const distance = Math.hypot(snapshot.position.x - pickupPosition.x, snapshot.position.z - pickupPosition.z);
  const heading = ((snapshot.yawRadians * 180) / Math.PI + 360) % 360;
  const objectiveState = getObjectiveState(snapshot, distance, speed, clearance);

  statusElement.textContent = paused ? 'Paused' : pickupComplete ? 'Exercise complete' : 'In flight';
  statusElement.dataset.flightStatus = paused ? 'paused' : pickupComplete ? 'complete' : 'flying';
  speedElement.textContent = `${speed.toFixed(1)} m/s`;
  speedElement.dataset.flightSpeed = speed.toFixed(2);
  altitudeElement.textContent = `${clearance.toFixed(1)} m`;
  altitudeElement.dataset.flightClearance = clearance.toFixed(2);
  positionElement.textContent = `${snapshot.position.x.toFixed(1)} / ${snapshot.position.z.toFixed(1)}`;
  positionElement.dataset.flightPosition = [
    snapshot.position.x.toFixed(2),
    snapshot.position.y.toFixed(2),
    snapshot.position.z.toFixed(2),
  ].join(',');
  headingElement.textContent = `${heading.toFixed(0).padStart(3, '0')}°`;
  headingElement.dataset.flightAim = snapshot.aimRadians.toFixed(3);
  hoverElement.textContent = snapshot.hoverActive ? 'Low hover' : 'Cruise';
  hoverElement.classList.toggle('active', snapshot.hoverActive);
  objectiveElement.textContent = objectiveState.label;
  objectiveDistanceElement.textContent = `${distance.toFixed(0)} m`;
  const basis = getCameraBasis(camera);
  const offsetX = pickupPosition.x - snapshot.position.x;
  const offsetZ = pickupPosition.z - snapshot.position.z;
  const right = offsetX * basis.right.x + offsetZ * basis.right.z;
  const forward = offsetX * basis.forward.x + offsetZ * basis.forward.z;
  objectiveDirectionElement.style.transform = `rotate(${Math.atan2(right, forward)}rad)`;
  objectiveDirectionElement.hidden = pickupComplete;
  hoverCheckElement.textContent = objectiveState.detail;
  hoverCheckElement.dataset.hoverTest = objectiveState.code;
}

function getObjectiveState(
  snapshot: FlightSnapshot,
  distance: number,
  speed: number,
  clearance: number,
): { code: string; label: string; detail: string } {
  if (pickupComplete) {
    return { code: 'complete', label: 'Pickup secured', detail: 'Hover check complete' };
  }
  if (distance > PICKUP_APPROACH_RADIUS) {
    return { code: 'approach', label: 'Reach the pickup marker', detail: 'Follow the amber beacon' };
  }
  if (distance > PICKUP_RADIUS) {
    return { code: 'center', label: 'Center over the marker', detail: 'Move inside the landing ring' };
  }
  if (!snapshot.hoverActive) {
    return { code: 'hover', label: 'Hold low hover', detail: 'Hold Space to descend safely' };
  }
  if (clearance > FLIGHT_CONFIG.hoverClearance + 1.1) {
    return { code: 'descending', label: 'Descending', detail: 'Maintain low hover' };
  }
  if (speed > PICKUP_MAX_SPEED) {
    return { code: 'stabilize', label: 'Reduce drift', detail: `${speed.toFixed(1)} m/s — target 1.6` };
  }
  const progress = Math.min(1, pickupSettledSeconds / PICKUP_SETTLE_SECONDS);
  return {
    code: 'settling',
    label: 'Hold position',
    detail: `Stability check ${Math.round(progress * 100)}%`,
  };
}

function createPickupMarker(
  targetScene: Scene,
  x: number,
  surface: number,
  z: number,
): { update(timeSeconds: number, complete: boolean): void } {
  const root = new TransformNode('pickup-marker', targetScene);
  root.position.set(x, surface + 0.08, z);
  const amber = new StandardMaterial('pickup-amber', targetScene);
  amber.diffuseColor = Color3.FromHexString('#e79532');
  amber.emissiveColor = Color3.FromHexString('#c76b20').scale(0.65);
  amber.specularColor = Color3.FromHexString('#513218');
  const ring = CreateTorus(
    'pickup-ring',
    { diameter: PICKUP_RADIUS * 1.65, thickness: 0.22, tessellation: 40 },
    targetScene,
  );
  ring.parent = root;
  ring.material = amber;
  ring.isPickable = false;

  const beaconMaterial = new StandardMaterial('pickup-beacon-material', targetScene);
  beaconMaterial.diffuseColor = Color3.FromHexString('#ef9b3d');
  beaconMaterial.emissiveColor = Color3.FromHexString('#d56d23');
  beaconMaterial.alpha = 0.13;
  beaconMaterial.backFaceCulling = false;
  const beacon = CreateCylinder(
    'pickup-beacon',
    { height: 13, diameterTop: 1.1, diameterBottom: 6.5, tessellation: 24 },
    targetScene,
  );
  beacon.parent = root;
  beacon.position.y = 6.5;
  beacon.material = beaconMaterial;
  beacon.isPickable = false;

  for (let index = 0; index < 4; index += 1) {
    const angle = (index * Math.PI) / 2 + Math.PI / 4;
    const lamp = CreateSphere(`pickup-lamp-${index}`, { diameter: 0.38, segments: 8 }, targetScene);
    lamp.parent = root;
    lamp.position.set(Math.cos(angle) * 3.2, 0.22, Math.sin(angle) * 3.2);
    lamp.material = amber;
    lamp.isPickable = false;
  }

  return {
    update(timeSeconds: number, complete: boolean): void {
      const pulse = 1 + Math.sin(timeSeconds * 2.8) * 0.035;
      ring.scaling.setAll(pulse);
      beaconMaterial.alpha = complete ? 0.045 : 0.11 + Math.sin(timeSeconds * 2.2) * 0.025;
      amber.emissiveColor = complete
        ? Color3.FromHexString('#7ca968')
        : Color3.FromHexString('#c76b20').scale(0.65 + Math.sin(timeSeconds * 3.2) * 0.12);
    },
  };
}

function getPointerAim(snapshot: FlightSnapshot): WorldVector2 | undefined {
  const pointer = controls.pointerPosition;
  if (!pointer || canvas.clientWidth === 0 || canvas.clientHeight === 0) return undefined;
  const { x, y } = pointerCoordinatesForPicking(pointer);
  const ray = scene.createPickingRay(x, y, Matrix.Identity(), camera, false);
  const distance = ray.intersectsPlane(
    Plane.FromPositionAndNormal(
      new Vector3(snapshot.position.x, snapshot.position.y, snapshot.position.z),
      Vector3.Up(),
    ),
  );
  if (distance === null || distance < 0) return undefined;
  const point = ray.origin.add(ray.direction.scale(distance));
  const aim = { x: point.x - snapshot.position.x, z: point.z - snapshot.position.z };
  return Math.hypot(aim.x, aim.z) < 0.25 ? undefined : aim;
}

function updateAimReticle(): void {
  const pointer = controls.pointerPosition;
  aimReticle.hidden = pointer === undefined;
  if (!pointer) return;
  aimReticle.style.left = `${pointer.x}px`;
  aimReticle.style.top = `${pointer.y}px`;
}

function resize(): void {
  const viewHeight = cameraViewHeight(CAMERA_VIEW_HEIGHT, cameraFraming);
  canvas.dataset.cameraFraming = cameraFraming;
  resizeFlightCamera(engine, camera, viewHeight);
  canvas.dataset.cameraViewHeight = ((camera.orthoTop ?? 0) - (camera.orthoBottom ?? 0)).toFixed(2);
}

function getClearance(snapshot: FlightSnapshot): number {
  return getFlightClearance(snapshot, environment, FLIGHT_CONFIG);
}

function dispose(): void {
  if (disposed) return;
  disposed = true;
  abortController.abort();
  controls.dispose();
  engine.stopRenderLoop();
  helicopter.dispose();
  apacheAsset?.dispose();
  chunkRenderer.dispose();
  ambientOcclusion.dispose();
  scene.dispose();
  engine.dispose();
}

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}
