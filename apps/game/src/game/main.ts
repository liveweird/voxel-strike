import './styles.css';

import {
  ArcRotateCamera,
  Camera,
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  HemisphericLight,
  Matrix,
  MeshBuilder,
  Plane,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import {
  SIMULATION_TICKS_PER_SECOND,
  type FlightInput,
  type FlightSnapshot,
  type WorldVector2,
} from '@voxel-strike/contracts';
import {
  DEFAULT_FLIGHT_CONFIG,
  createFlightSnapshot,
  getFlightClearance,
  stepFlight,
} from '@voxel-strike/simulation';
import { ChunkRenderer } from '../chunk-renderer';
import { VoxelWorld } from '../voxel-world';
import { FlightControls, type CameraBasis } from './controls';
import { createHelicopter } from './helicopter';

const FIXED_STEP_SECONDS = 1 / SIMULATION_TICKS_PER_SECOND;
const MAX_FRAME_SECONDS = 0.2;
const MAX_CATCHUP_STEPS = 8;
const PICKUP_RADIUS = 4.5;
const PICKUP_APPROACH_RADIUS = 13;
const PICKUP_MAX_SPEED = 1.6;
const PICKUP_SETTLE_SECONDS = 1.25;
const CAMERA_VIEW_HEIGHT = 38;
const SPAWN_POSITION = { x: 32, z: 32 };
const FLIGHT_CONFIG = Object.freeze({
  ...DEFAULT_FLIGHT_CONFIG,
  normalClearance: 9,
  hoverClearance: 3.25,
  footprintRadius: 3.75,
  boundaryMargin: 1,
});

const canvas = getElement<HTMLCanvasElement>('game');
const pauseButton = getElement<HTMLButtonElement>('pause-button');
const restartButton = getElement<HTMLButtonElement>('restart-button');
const resumeButton = getElement<HTMLButtonElement>('resume-button');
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
scene.useRightHandedSystem = true;
scene.clearColor = new Color4(0.69, 0.63, 0.5, 1);
scene.ambientColor = Color3.FromHexString('#766b55');
scene.fogMode = Scene.FOGMODE_LINEAR;
scene.fogColor = Color3.FromHexString('#b4a47f');
scene.fogStart = 72;
scene.fogEnd = 145;
scene.imageProcessingConfiguration.contrast = 1.12;
scene.imageProcessingConfiguration.exposure = 1.04;

const world = new VoxelWorld('prototype');
const environment = {
  bounds: { minX: 0, maxX: world.size, minZ: 0, maxZ: world.size },
  surfaceHeight: (x: number, z: number): number | undefined => world.surfaceHeight(x, z),
};
const pickupPosition = { x: world.size * 0.76, z: world.size * 0.72 };
const pickupSurface = world.surfaceHeight(pickupPosition.x, pickupPosition.z) ?? 0;

const camera = createCamera(scene);
const shadowGenerator = createLights(scene);
const terrainMaterial = createTerrainMaterial(scene);
const chunkRenderer = new ChunkRenderer(scene, terrainMaterial, shadowGenerator, {
  physicsColliders: false,
  shadeVoxelColors: true,
});
chunkRenderer.rebuildAll(world);

const helicopter = createHelicopter(scene);
for (const mesh of helicopter.shadowMeshes) shadowGenerator.addShadowCaster(mesh, false);
const groundShadow = createGroundShadow(scene);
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

const controls = new FlightControls(canvas, {
  onPause: togglePause,
  onRestart: restart,
});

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

resize();
helicopter.update(currentSnapshot, 0);
snapCameraTo(currentSnapshot);
updateHud(currentSnapshot);
canvas.focus({ preventScroll: true });

engine.runRenderLoop(() => {
  const now = performance.now();
  const frameSeconds = Math.min(Math.max((now - previousFrameTime) / 1_000, 0), MAX_FRAME_SECONDS);
  previousFrameTime = now;

  if (!paused) advanceSimulation(frameSeconds);

  const interpolation = paused ? 1 : accumulatorSeconds / FIXED_STEP_SECONDS;
  renderedSnapshot = interpolateSnapshot(previousSnapshot, currentSnapshot, interpolation);
  helicopter.update(renderedSnapshot, frameSeconds);
  updateCamera(renderedSnapshot, frameSeconds);
  updateGroundShadow(renderedSnapshot);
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
    const input: FlightInput = controls.sample(getCameraBasis(), pointerAim);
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
  currentSnapshot = createSpawnSnapshot();
  previousSnapshot = currentSnapshot;
  renderedSnapshot = currentSnapshot;
  accumulatorSeconds = 0;
  pickupSettledSeconds = 0;
  pickupComplete = false;
  successElement.hidden = true;
  if (paused) setPaused(false);
  helicopter.update(currentSnapshot, 0);
  snapCameraTo(currentSnapshot);
  updateHud(currentSnapshot);
  canvas.focus({ preventScroll: true });
}

function togglePause(): void {
  setPaused(!paused);
}

function handlePausedShortcut(event: KeyboardEvent): void {
  if (!paused || event.defaultPrevented || event.repeat) return;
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
  const basis = getCameraBasis();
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

function createCamera(targetScene: Scene): ArcRotateCamera {
  const result = new ArcRotateCamera(
    'flight-camera',
    -Math.PI / 4,
    Math.PI / 3.25,
    70,
    new Vector3(SPAWN_POSITION.x, 8, SPAWN_POSITION.z),
    targetScene,
  );
  result.mode = Camera.ORTHOGRAPHIC_CAMERA;
  result.minZ = 0.1;
  result.maxZ = 320;
  result.inputs.clear();
  return result;
}

function createLights(targetScene: Scene): ShadowGenerator {
  const sky = new HemisphericLight('desert-sky', new Vector3(0.25, 1, -0.18), targetScene);
  sky.intensity = 0.95;
  sky.diffuse = Color3.FromHexString('#f5e8d5');
  sky.groundColor = Color3.FromHexString('#94836c');

  const sun = new DirectionalLight('desert-sun', new Vector3(-0.75, -1.35, 0.55), targetScene);
  sun.position.set(45, 80, 16);
  sun.intensity = 1.15;
  sun.diffuse = Color3.FromHexString('#ffe1bc');

  const shadows = new ShadowGenerator(2048, sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.bias = 0.0015;
  shadows.normalBias = 0.02;
  shadows.setDarkness(0.35);
  return shadows;
}

function createTerrainMaterial(targetScene: Scene): StandardMaterial {
  const material = new StandardMaterial('desert-voxel-material', targetScene);
  material.diffuseColor = Color3.White();
  material.specularColor = Color3.FromHexString('#292517');
  material.ambientColor = Color3.FromHexString('#9c8058');
  return material;
}

function createGroundShadow(targetScene: Scene): {
  node: TransformNode;
  material: StandardMaterial;
} {
  const material = new StandardMaterial('helicopter-ground-shadow-material', targetScene);
  material.diffuseColor = Color3.FromHexString('#17170f');
  material.emissiveColor = Color3.FromHexString('#17170f');
  material.specularColor = Color3.Black();
  material.alpha = 0.22;
  material.disableLighting = true;
  material.backFaceCulling = false;
  material.zOffset = -2;
  const node = MeshBuilder.CreateDisc(
    'helicopter-ground-shadow',
    { radius: 2.5, tessellation: 32 },
    targetScene,
  );
  node.rotation.x = Math.PI / 2;
  node.scaling.set(1.2, 0.68, 1);
  node.material = material;
  node.isPickable = false;
  return { node, material };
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
  const ring = MeshBuilder.CreateTorus(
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
  const beacon = MeshBuilder.CreateCylinder(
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
    const lamp = MeshBuilder.CreateSphere(
      `pickup-lamp-${index}`,
      { diameter: 0.38, segments: 8 },
      targetScene,
    );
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

function getCameraBasis(): CameraBasis {
  const cameraPosition = camera.globalPosition;
  const forwardX = camera.target.x - cameraPosition.x;
  const forwardZ = camera.target.z - cameraPosition.z;
  const magnitude = Math.hypot(forwardX, forwardZ) || 1;
  const forward = { x: forwardX / magnitude, z: forwardZ / magnitude };
  return { forward, right: { x: -forward.z, z: forward.x } };
}

function getPointerAim(snapshot: FlightSnapshot): WorldVector2 | undefined {
  const pointer = controls.pointerPosition;
  if (!pointer || canvas.clientWidth === 0 || canvas.clientHeight === 0) return undefined;
  const x = pointer.x * (engine.getRenderWidth() / canvas.clientWidth);
  const y = pointer.y * (engine.getRenderHeight() / canvas.clientHeight);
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

function interpolateSnapshot(from: FlightSnapshot, to: FlightSnapshot, amount: number): FlightSnapshot {
  const t = Math.min(Math.max(amount, 0), 1);
  return {
    ...to,
    position: {
      x: lerp(from.position.x, to.position.x, t),
      y: lerp(from.position.y, to.position.y, t),
      z: lerp(from.position.z, to.position.z, t),
    },
    velocity: {
      x: lerp(from.velocity.x, to.velocity.x, t),
      y: lerp(from.velocity.y, to.velocity.y, t),
      z: lerp(from.velocity.z, to.velocity.z, t),
    },
    yawRadians: interpolateAngle(from.yawRadians, to.yawRadians, t),
    aimRadians: interpolateAngle(from.aimRadians, to.aimRadians, t),
  };
}

function updateCamera(snapshot: FlightSnapshot, frameSeconds: number): void {
  const target = new Vector3(snapshot.position.x, snapshot.position.y - 1.5, snapshot.position.z);
  const easing = 1 - Math.exp(-frameSeconds * 4.5);
  camera.setTarget(Vector3.Lerp(camera.target, target, easing), false, true, true);
}

function snapCameraTo(snapshot: FlightSnapshot): void {
  camera.setTarget(
    new Vector3(snapshot.position.x, snapshot.position.y - 1.5, snapshot.position.z),
    false,
    true,
    true,
  );
}

function updateGroundShadow(snapshot: FlightSnapshot): void {
  const surface = world.surfaceHeight(snapshot.position.x, snapshot.position.z) ?? 0;
  const clearance = Math.max(0, snapshot.position.y - surface);
  groundShadow.node.position.set(snapshot.position.x, surface + 0.04, snapshot.position.z);
  const scale = 1 + Math.min(clearance, 14) * 0.035;
  groundShadow.node.scaling.x = scale * 1.2;
  groundShadow.node.scaling.y = scale * 0.68;
  groundShadow.material.alpha = Math.max(0.08, 0.25 - clearance * 0.01);
}

function updateAimReticle(): void {
  const pointer = controls.pointerPosition;
  aimReticle.hidden = pointer === undefined;
  if (!pointer) return;
  aimReticle.style.left = `${pointer.x}px`;
  aimReticle.style.top = `${pointer.y}px`;
}

function resize(): void {
  engine.resize();
  const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
  camera.orthoTop = CAMERA_VIEW_HEIGHT / 2;
  camera.orthoBottom = -CAMERA_VIEW_HEIGHT / 2;
  camera.orthoLeft = (-CAMERA_VIEW_HEIGHT * aspect) / 2;
  camera.orthoRight = (CAMERA_VIEW_HEIGHT * aspect) / 2;
}

function getClearance(snapshot: FlightSnapshot): number {
  return getFlightClearance(snapshot, environment, FLIGHT_CONFIG);
}

function horizontalSpeed(snapshot: FlightSnapshot): number {
  return Math.hypot(snapshot.velocity.x, snapshot.velocity.z);
}

function interpolateAngle(from: number, to: number, amount: number): number {
  const difference = normalizeAngle(to - from);
  return normalizeAngle(from + difference * amount);
}

function normalizeAngle(angle: number): number {
  const fullTurn = Math.PI * 2;
  return ((((angle + Math.PI) % fullTurn) + fullTurn) % fullTurn) - Math.PI;
}

function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

function dispose(): void {
  if (disposed) return;
  disposed = true;
  abortController.abort();
  controls.dispose();
  engine.stopRenderLoop();
  helicopter.dispose();
  chunkRenderer.dispose();
  scene.dispose();
  engine.dispose();
}

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}
