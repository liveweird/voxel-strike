import './styles.css';

import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
// Pointer targeting requires Babylon's scene picking registration.
import '@babylonjs/core/Culling/ray.js';
import { Camera } from '@babylonjs/core/Cameras/camera.js';
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js';
// Scene-level physics methods and the Havok v2 implementation register separately.
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent.js';
import '@babylonjs/core/Physics/v2/physicsEngineComponent.js';
import { Scene } from '@babylonjs/core/scene.js';
import HavokPhysics from '@babylonjs/havok';
import {
  BENCHMARK_DURATION_MS,
  BENCHMARK_FIXTURE_VERSION,
  BENCHMARK_HEIGHT,
  BENCHMARK_SCENARIOS,
  BENCHMARK_WORKLOAD_REVISION,
  BENCHMARK_WIDTH,
  type BurstTiming,
  canCompleteRun,
  createBenchmarkWorkloadId,
  formatBytes,
  nextDueStage,
  sampleFrameInterval,
  summarizeTimings,
} from './benchmark';
import { ChunkRenderer, type ColliderTopology } from './chunk-renderer';
import { BENCHMARK_DEBRIS_BODY_LIMIT, DEFAULT_FRAGMENT_SIZE, DebrisEffects } from './debris-effects';
import { getRuntimeMetadata } from './runtime-metadata';
import {
  DEFAULT_BENCHMARK_CHUNK_SIZE,
  VoxelWorld,
  isBenchmarkChunkSize,
  type BenchmarkChunkSize,
  type Vec3,
  type VoxelWorldProfile,
} from './voxel-world';

const FRAME_SAMPLE_CAPACITY = 1_200;
const BLAST_RADIUS = 4.25;

interface BenchmarkRun {
  profile: VoxelWorldProfile;
  chunkEdgeVoxels: BenchmarkChunkSize;
  colliderTopology: ColliderTopology;
  bodyTarget: number;
  startedAt: number;
  lastFrameAt?: number;
  nextStage: number;
  samples: number[];
  physicsSamples: number[];
  bursts: MeasuredBurst[];
  peakMovingBodies: number;
  peakTrackedMemoryBytes: number;
  initialChunkBuildMs: number;
  initialGeometry: ReturnType<ChunkRenderer['getGeometryStats']>;
}

interface MeasuredBurst extends BurstTiming {
  visibleLatencyMs?: number;
}

interface CompletedRun {
  schemaVersion: 1;
  capturedAt: string;
  runtime: ReturnType<typeof getRuntimeMetadata>;
  profile: VoxelWorldProfile;
  bodyTarget: number;
  durationMs: number;
  resolution: { width: number; height: number };
  workload: {
    id: string;
    fixtureVersion: typeof BENCHMARK_FIXTURE_VERSION;
    workloadRevision: typeof BENCHMARK_WORKLOAD_REVISION;
    fragmentEdgeVoxels: number;
    stages: readonly { atMs: number; centers: readonly Vec3[] }[];
    blastRadius: number;
    allocatedBodies: number;
    movingBodies: number;
    peakMovingBodies: number;
    chunkEdgeVoxels: BenchmarkChunkSize;
    voxelsPerChunk: number;
    colliderTopology: ColliderTopology;
  };
  geometry: {
    initialBuildMs: number;
    initial: ReturnType<ChunkRenderer['getGeometryStats']>;
    final: ReturnType<ChunkRenderer['getGeometryStats']>;
  };
  frameMs: ReturnType<typeof summarizeTimings>;
  physicsMs: ReturnType<typeof summarizeTimings>;
  bursts: readonly MeasuredBurst[];
  memory: { final: ReturnType<typeof getTrackedMemory>; peakTotalTrackedBytes: number };
}

const canvas = getElement<HTMLCanvasElement>('game');
const engine = new Engine(canvas, true, { preserveDrawingBuffer: false, stencil: true });
const scene = new Scene(engine);
scene.useRightHandedSystem = true;
scene.clearColor = new Color4(0.76, 0.69, 0.52, 1);

const havok = await HavokPhysics();
scene.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, havok));
// Babylon creates the physics observables when physics is enabled.
const instrumentation = new SceneInstrumentation(scene);
instrumentation.capturePhysicsTime = true;
if (!instrumentation.capturePhysicsTime) throw new Error('Physics timing is unavailable.');

const camera = createCamera();
const shadowGenerator = createLights();
const terrainMaterial = createTerrainMaterial();
let selectedColliderTopology: ColliderTopology = 'full';
let chunkRenderer = createChunkRenderer();
const debris = new DebrisEffects(scene, shadowGenerator, {
  maxBodies: BENCHMARK_DEBRIS_BODY_LIMIT,
  maxParticleBursts: 8,
  fragmentSize: DEFAULT_FRAGMENT_SIZE,
});

let selectedProfile: VoxelWorldProfile = 'representative';
let selectedChunkSize: BenchmarkChunkSize = DEFAULT_BENCHMARK_CHUNK_SIZE;
let world = new VoxelWorld(selectedProfile, selectedChunkSize);
const frameSamples: number[] = [];
let currentRun: BenchmarkRun | undefined;
let lastCompletedRun: CompletedRun | undefined;
const completedRuns: CompletedRun[] = [];
let lastEditMs = 0;
let lastMeshGenerationMs = 0;
let lastMeshUpdateMs = 0;
let lastCollisionGeometryMs = 0;
let lastColliderMs = 0;
let lastVisibleLatencyMs = 0;
let lastPeakBurstMs = 0;
let pendingVisibleBurst: { startedAt: number; timing: MeasuredBurst } | undefined;
let clickStartedAt: { x: number; y: number } | undefined;
let lastTelemetryAt = 0;
let lastCameraRadius = camera.radius;
let fixedBenchmarkResolution = false;
let initialChunkBuildMs = 0;

resetCamera();
chunkRenderer.rebuildAll(world);
wireControls();
updateTelemetry();

engine.runRenderLoop(() => {
  const now = performance.now();
  if (!currentRun) {
    frameSamples.push(engine.getDeltaTime());
    if (frameSamples.length > FRAME_SAMPLE_CAPACITY) frameSamples.shift();
  }

  if (camera.radius !== lastCameraRadius) {
    lastCameraRadius = camera.radius;
    updateCameraOrtho(camera);
  }
  debris.updateInstances();
  updateBenchmark(now);
  if (now - lastTelemetryAt >= 250) {
    lastTelemetryAt = now;
    updateTelemetry();
  }
  scene.render();
  const run = currentRun;
  if (run) run.physicsSamples.push(instrumentation.physicsTimeCounter.current);
  if (pendingVisibleBurst) {
    pendingVisibleBurst.timing.visibleLatencyMs = performance.now() - pendingVisibleBurst.startedAt;
    lastVisibleLatencyMs = pendingVisibleBurst.timing.visibleLatencyMs;
    pendingVisibleBurst = undefined;
  }
  if (run && currentRun === run) {
    updateRunPeaks(run);
    finalizeBenchmarkAfterRender(run, performance.now());
  }
});

window.addEventListener('resize', () => {
  if (fixedBenchmarkResolution) {
    engine.setSize(BENCHMARK_WIDTH, BENCHMARK_HEIGHT, true);
  } else {
    engine.resize();
  }
  updateCameraOrtho(camera);
});
window.addEventListener('beforeunload', () => debris.dispose(), { once: true });
if (import.meta.hot) import.meta.hot.dispose(() => debris.dispose());

function createCamera(): ArcRotateCamera {
  const result = new ArcRotateCamera(
    'isometric-camera',
    -Math.PI / 4,
    Math.PI / 3.2,
    105,
    new Vector3(48, 1, 48),
    scene,
  );
  result.mode = Camera.ORTHOGRAPHIC_CAMERA;
  result.lowerBetaLimit = 0.58;
  result.upperBetaLimit = 1.28;
  result.lowerRadiusLimit = 55;
  result.upperRadiusLimit = 260;
  result.wheelDeltaPercentage = 0.025;
  result.panningSensibility = 0;
  result.attachControl(canvas, true);
  updateCameraOrtho(result);
  return result;
}

function updateCameraOrtho(target: ArcRotateCamera): void {
  const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
  const height = target.radius * 0.62;
  target.orthoTop = height / 2;
  target.orthoBottom = -height / 2;
  target.orthoLeft = (-height * aspect) / 2;
  target.orthoRight = (height * aspect) / 2;
}

function createLights(): ShadowGenerator {
  const fill = new HemisphericLight('sky-fill', new Vector3(0.2, 1, -0.15), scene);
  fill.intensity = 1.35;
  fill.diffuse = Color3.FromHexString('#f4deb2');
  fill.groundColor = Color3.FromHexString('#4d5038');

  const sun = new DirectionalLight('low-desert-sun', new Vector3(-0.7, -1.25, 0.52), scene);
  sun.position = new Vector3(40, 70, 18);
  sun.intensity = 2.45;
  sun.diffuse = Color3.FromHexString('#ffd5a0');

  const generator = new ShadowGenerator(2048, sun);
  generator.usePercentageCloserFiltering = true;
  generator.bias = 0.001;
  return generator;
}

function createTerrainMaterial(): StandardMaterial {
  const material = new StandardMaterial('voxel-material', scene);
  material.diffuseColor = Color3.White();
  material.specularColor = new Color3(0.08, 0.07, 0.04);
  material.ambientColor = new Color3(0.26, 0.21, 0.13);
  return material;
}

function createChunkRenderer(): ChunkRenderer {
  return new ChunkRenderer(scene, terrainMaterial, shadowGenerator, {
    physicsColliders: true,
    colliderTopology: selectedColliderTopology,
  });
}

function detonate(
  centers: readonly Vec3[],
  requestedBodies: number,
  burstOrdinal = 0,
  scheduledAtMs = 0,
  executedAtMs = 0,
): void {
  const startedAt = performance.now();
  const dirtyChunks = new Set<string>();
  let removedVoxels = 0;
  const editStartedAt = performance.now();
  for (const center of centers) {
    const result = world.blast(center, BLAST_RADIUS);
    removedVoxels += result.removedCount;
    for (const key of result.dirtyChunks) dirtyChunks.add(key);
  }
  const voxelEditMs = performance.now() - editStartedAt;
  let meshGenerationMs = 0;
  let meshUpdateMs = 0;
  let collisionGeometryMs = 0;
  let colliderRebuildMs = 0;
  for (const key of [...dirtyChunks].sort()) {
    const timing = chunkRenderer.rebuildChunk(world, key);
    meshGenerationMs += timing.meshGenerationMs;
    meshUpdateMs += timing.meshUpdateMs;
    collisionGeometryMs += timing.collisionGeometryMs;
    colliderRebuildMs += timing.colliderRebuildMs;
  }

  const debrisTiming = debris.relaunchBenchmark(centers, requestedBodies, burstOrdinal);
  const timing: MeasuredBurst = {
    stageIndex: burstOrdinal,
    scheduledAtMs,
    executedAtMs,
    voxelEditMs,
    meshGenerationMs,
    meshUpdateMs,
    collisionGeometryMs,
    colliderRebuildMs,
    rigidDebrisSetupMs: debrisTiming.rigidDebrisSetupMs,
    dustSetupMs: debrisTiming.dustSetupMs,
    totalMs: performance.now() - startedAt,
    removedVoxels,
    dirtyChunks: dirtyChunks.size,
  };
  lastEditMs = voxelEditMs;
  lastMeshGenerationMs = meshGenerationMs;
  lastMeshUpdateMs = meshUpdateMs;
  lastCollisionGeometryMs = collisionGeometryMs;
  lastColliderMs = colliderRebuildMs;
  pendingVisibleBurst = { startedAt, timing };
  if (currentRun) {
    currentRun.bursts.push(timing);
    lastPeakBurstMs = Math.max(...currentRun.bursts.map((burst) => burst.totalMs));
  } else {
    lastPeakBurstMs = timing.totalMs;
    lastCompletedRun = undefined;
  }
  updateTelemetry();
}

function resetRange(): void {
  currentRun = undefined;
  lastCompletedRun = undefined;
  fixedBenchmarkResolution = false;
  engine.resize();
  camera.attachControl(canvas, true);
  setControlsDisabled(false);
  debris.reset();
  chunkRenderer.dispose();
  chunkRenderer = createChunkRenderer();
  world = new VoxelWorld(selectedProfile, selectedChunkSize);
  resetCamera();
  lastEditMs = 0;
  lastMeshGenerationMs = 0;
  lastMeshUpdateMs = 0;
  lastCollisionGeometryMs = 0;
  lastColliderMs = 0;
  lastVisibleLatencyMs = 0;
  lastPeakBurstMs = 0;
  pendingVisibleBurst = undefined;
  const initialBuildStartedAt = performance.now();
  chunkRenderer.rebuildAll(world);
  initialChunkBuildMs = performance.now() - initialBuildStartedAt;
  frameSamples.length = 0;
  setStatus('Ready', false);
  updateTelemetry();
}

function startBenchmark(bodyTarget: number): void {
  resetRange();
  fixedBenchmarkResolution = true;
  engine.setSize(BENCHMARK_WIDTH, BENCHMARK_HEIGHT, true);
  resetCamera();
  camera.detachControl();
  setControlsDisabled(true);
  currentRun = {
    profile: selectedProfile,
    chunkEdgeVoxels: selectedChunkSize,
    colliderTopology: selectedColliderTopology,
    bodyTarget,
    startedAt: performance.now(),
    nextStage: 0,
    samples: [],
    physicsSamples: [],
    bursts: [],
    peakMovingBodies: 0,
    peakTrackedMemoryBytes: getTrackedMemory().totalTrackedBytes,
    initialChunkBuildMs,
    initialGeometry: chunkRenderer.getGeometryStats(),
  };
  setStatus(`Running ${bodyTarget}`, true);
}

function updateBenchmark(now: number): void {
  const run = currentRun;
  if (!run) return;

  const elapsed = now - run.startedAt;
  const frame = sampleFrameInterval(run.lastFrameAt, now);
  run.lastFrameAt = frame.nextFrameAt;
  if (frame.sampleMs !== undefined) run.samples.push(frame.sampleMs);
  camera.alpha = -Math.PI / 4 + elapsed * 0.000025;
  const stages = BENCHMARK_SCENARIOS[run.profile].stages;
  const dueStage = nextDueStage(stages, run.nextStage, elapsed, pendingVisibleBurst !== undefined);
  const stage = dueStage === undefined ? undefined : stages[dueStage];
  if (stage) {
    detonate(stage.centers, run.bodyTarget, dueStage, stage.atMs, elapsed);
    run.nextStage += 1;
  }

  getElement('sample-time').textContent = `${(elapsed / 1_000).toFixed(1)} s`;
}

function updateRunPeaks(run: BenchmarkRun): void {
  run.peakMovingBodies = Math.max(run.peakMovingBodies, debris.movingBodies);
  run.peakTrackedMemoryBytes = Math.max(run.peakTrackedMemoryBytes, getTrackedMemory().totalTrackedBytes);
}

function finalizeBenchmarkAfterRender(run: BenchmarkRun, completedAt: number): void {
  const scenario = BENCHMARK_SCENARIOS[run.profile];
  const elapsed = completedAt - run.startedAt;
  const visibleBurstCount = run.bursts.filter((burst) => burst.visibleLatencyMs !== undefined).length;
  if (
    !canCompleteRun({
      elapsedMs: elapsed,
      durationMs: BENCHMARK_DURATION_MS,
      nextStage: run.nextStage,
      stageCount: scenario.stages.length,
      pendingVisibleLatency: pendingVisibleBurst !== undefined,
      visibleBurstCount,
    })
  ) {
    return;
  }

  lastCompletedRun = {
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    runtime: getRuntimeMetadata(engine),
    profile: run.profile,
    bodyTarget: run.bodyTarget,
    durationMs: elapsed,
    resolution: { width: BENCHMARK_WIDTH, height: BENCHMARK_HEIGHT },
    workload: {
      id: createBenchmarkWorkloadId({
        profile: run.profile,
        bodyTarget: run.bodyTarget,
        chunkEdgeVoxels: run.chunkEdgeVoxels,
        colliderTopology: run.colliderTopology,
      }),
      fixtureVersion: BENCHMARK_FIXTURE_VERSION,
      workloadRevision: BENCHMARK_WORKLOAD_REVISION,
      fragmentEdgeVoxels: DEFAULT_FRAGMENT_SIZE,
      stages: scenario.stages.map((stage) => ({
        atMs: stage.atMs,
        centers: stage.centers.map((center) => ({ ...center })),
      })),
      blastRadius: BLAST_RADIUS,
      allocatedBodies: debris.allocatedBodies,
      movingBodies: debris.movingBodies,
      peakMovingBodies: run.peakMovingBodies,
      chunkEdgeVoxels: run.chunkEdgeVoxels,
      voxelsPerChunk: run.chunkEdgeVoxels ** 3,
      colliderTopology: run.colliderTopology,
    },
    geometry: {
      initialBuildMs: run.initialChunkBuildMs,
      initial: run.initialGeometry,
      final: chunkRenderer.getGeometryStats(),
    },
    frameMs: summarizeTimings(run.samples),
    physicsMs: summarizeTimings(run.physicsSamples),
    bursts: run.bursts.map((burst) => ({ ...burst })),
    memory: { final: getTrackedMemory(), peakTotalTrackedBytes: run.peakTrackedMemoryBytes },
  };
  completedRuns.push(lastCompletedRun);
  currentRun = undefined;
  camera.attachControl(canvas, true);
  setControlsDisabled(false);
  setStatus('Complete', false);
  updateTelemetry();
}

function wireControls(): void {
  canvas.addEventListener('pointerdown', (event) => {
    clickStartedAt = { x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener('pointerup', (event) => {
    const start = clickStartedAt;
    clickStartedAt = undefined;
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5 || currentRun) return;
    const rect = canvas.getBoundingClientRect();
    const pick = scene.pick(event.clientX - rect.left, event.clientY - rect.top, (mesh) =>
      mesh.name.startsWith('voxel-chunk-'),
    );
    if (!pick?.hit || !pick.pickedPoint) return;
    const normal = pick.getNormal(true) ?? Vector3.Up();
    const point = pick.pickedPoint.subtract(normal.scale(0.35));
    detonate([{ x: point.x, y: point.y, z: point.z }], Math.max(100, debris.allocatedBodies));
  });

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-body-count]')) {
    button.addEventListener('click', () => startBenchmark(Number(button.dataset.bodyCount)));
  }
  getElement<HTMLButtonElement>('reset').addEventListener('click', resetRange);
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-world-profile]')) {
    button.addEventListener('click', () => {
      selectedProfile = button.dataset.worldProfile === 'prototype' ? 'prototype' : 'representative';
      resetRange();
    });
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-chunk-edge]')) {
    button.addEventListener('click', () => {
      const chunkSize = Number(button.dataset.chunkEdge);
      if (!isBenchmarkChunkSize(chunkSize)) return;
      selectedChunkSize = chunkSize;
      resetRange();
    });
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-collider-topology]')) {
    button.addEventListener('click', () => {
      selectedColliderTopology = button.dataset.colliderTopology === 'merged' ? 'merged' : 'full';
      resetRange();
    });
  }
  getElement<HTMLButtonElement>('export-results').addEventListener('click', exportResults);
}

function resetCamera(): void {
  camera.alpha = -Math.PI / 4;
  camera.beta = Math.PI / 3.2;
  const scenario = BENCHMARK_SCENARIOS[selectedProfile];
  camera.radius = scenario.cameraRadius;
  camera.setTarget(new Vector3(world.size / 2, 1, world.size / 2));
  lastCameraRadius = camera.radius;
  updateCameraOrtho(camera);
}

function setControlsDisabled(disabled: boolean): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>('button')) {
    button.disabled = disabled || (button.id === 'export-results' && completedRuns.length === 0);
  }
}

function updateTelemetry(): void {
  const summary = currentRun
    ? summarizeTimings(currentRun.samples)
    : (lastCompletedRun?.frameMs ?? summarizeTimings(frameSamples));
  setDuration('frame-p50', summary.p50, summary.samples);
  setDuration('frame-p95', summary.p95, summary.samples);
  setDuration('frame-p99', summary.p99, summary.samples);
  const physics = currentRun ? summarizeTimings(currentRun.physicsSamples) : lastCompletedRun?.physicsMs;
  setDuration('physics-p95', physics?.p95 ?? 0, physics?.samples ?? 0);
  getElement('body-count').textContent = String(debris.allocatedBodies);
  getElement('moving-count').textContent = String(debris.movingBodies);
  getElement('edit-time').textContent = lastEditMs > 0 ? `${lastEditMs.toFixed(1)} ms` : '—';
  getElement('mesh-generate-time').textContent =
    lastMeshGenerationMs > 0 ? `${lastMeshGenerationMs.toFixed(1)} ms` : '—';
  getElement('mesh-update-time').textContent =
    lastMeshUpdateMs > 0 ? `${lastMeshUpdateMs.toFixed(1)} ms` : '—';
  getElement('collision-geometry-time').textContent =
    lastCollisionGeometryMs > 0 ? `${lastCollisionGeometryMs.toFixed(1)} ms` : '—';
  getElement('collider-time').textContent = lastColliderMs > 0 ? `${lastColliderMs.toFixed(1)} ms` : '—';
  getElement('visible-time').textContent =
    lastVisibleLatencyMs > 0 ? `${lastVisibleLatencyMs.toFixed(1)} ms` : '—';
  getElement('burst-time').textContent = lastPeakBurstMs > 0 ? `${lastPeakBurstMs.toFixed(1)} ms` : '—';
  const memory = getTrackedMemory();
  getElement('memory-size').textContent = formatBytes(memory.totalTrackedBytes);
  getElement('runtime').textContent =
    `${BENCHMARK_SCENARIOS[selectedProfile].label} · ${world.chunkSize}³ chunks · ${selectedColliderTopology === 'merged' ? 'Merged' : 'Full'} collider · WebGL ${engine.webGLVersion.toFixed(0)} · ${engine.getRenderWidth()} × ${engine.getRenderHeight()} px`;
  getElement('run-count').textContent =
    `${completedRuns.length} completed ${completedRuns.length === 1 ? 'run' : 'runs'}`;
  getElement<HTMLButtonElement>('export-results').disabled =
    completedRuns.length === 0 || Boolean(currentRun);
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-world-profile]')) {
    button.classList.toggle('selected', button.dataset.worldProfile === selectedProfile);
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-chunk-edge]')) {
    const selected = Number(button.dataset.chunkEdge) === selectedChunkSize;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-collider-topology]')) {
    const selected = button.dataset.colliderTopology === selectedColliderTopology;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  if (currentRun) {
    getElement('sample-time').textContent =
      `${((performance.now() - currentRun.startedAt) / 1_000).toFixed(1)} s`;
  } else if (lastCompletedRun) {
    getElement('sample-time').textContent = `${(lastCompletedRun.durationMs / 1_000).toFixed(1)} s`;
  } else {
    getElement('sample-time').textContent = '0.0 s';
  }
}

function setDuration(id: string, value: number, samples: number): void {
  const element = getElement(id);
  if (samples === 0) {
    element.textContent = '—';
    return;
  }
  element.textContent = `${value.toFixed(1)} ms`;
}

function getTrackedMemory(): {
  allocatedVoxelBytes: number;
  surfaceCacheBytes: number;
  meshTypedBufferBytes: number;
  collisionGeometryBytes: number;
  fragmentMatrixBytes: number;
  totalTrackedBytes: number;
} {
  const allocatedVoxelBytes = world.getStats().allocatedVoxelBytes;
  const surfaceCacheBytes = world.store.getSurfaceCacheBytes();
  const meshTypedBufferBytes = chunkRenderer.trackedGeometryBytes;
  const collisionGeometryBytes = chunkRenderer.trackedCollisionGeometryBytes;
  const fragmentMatrixBytes = debris.trackedMatrixBytes;
  return {
    allocatedVoxelBytes,
    surfaceCacheBytes,
    meshTypedBufferBytes,
    collisionGeometryBytes,
    fragmentMatrixBytes,
    totalTrackedBytes:
      allocatedVoxelBytes +
      surfaceCacheBytes +
      meshTypedBufferBytes +
      collisionGeometryBytes +
      fragmentMatrixBytes,
  };
}

function exportResults(): void {
  if (completedRuns.length === 0) return;
  const payload = JSON.stringify(
    { benchmark: 'voxel-strike-stack-validation', results: completedRuns },
    null,
    2,
  );
  const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `voxel-strike-benchmark-${new Date().toISOString().replaceAll(':', '-')}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function setStatus(text: string, running: boolean): void {
  const status = getElement('status');
  status.textContent = text;
  status.classList.toggle('running', running);
}

function getElement<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}
