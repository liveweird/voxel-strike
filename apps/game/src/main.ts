import "./styles.css";

import {
  ArcRotateCamera,
  Camera,
  Color3,
  Color4,
  DirectionalLight,
  DynamicTexture,
  Engine,
  GPUParticleSystem,
  HavokPlugin,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  ParticleSystem,
  PhysicsAggregate,
  PhysicsBody,
  PhysicsMotionType,
  PhysicsShapeBox,
  PhysicsShapeType,
  Quaternion,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
  VertexData,
} from "@babylonjs/core";
import HavokPhysics from "@babylonjs/havok";
import { VoxelWorld, type Vec3 } from "./voxel-world";

const RUN_DURATION_MS = 8_000;
const FRAME_SAMPLE_CAPACITY = 1_200;
const BENCHMARK_BLASTS: readonly Vec3[] = [
  { x: 44, y: 9, z: 44 },
  { x: 50, y: 12, z: 45 },
  { x: 48, y: 10, z: 54 },
];

interface ChunkView {
  mesh: Mesh;
  collider: PhysicsAggregate;
}

interface FragmentBody {
  node: TransformNode;
  body: PhysicsBody;
}

interface BenchmarkRun {
  bodyTarget: number;
  startedAt: number;
  nextBlast: number;
  peakBurstMs: number;
  samples: number[];
}

interface CompletedRun {
  durationMs: number;
  peakBurstMs: number;
  samples: readonly number[];
}

const canvas = getElement<HTMLCanvasElement>("game");
const engine = new Engine(canvas, true, { preserveDrawingBuffer: false, stencil: true });
const scene = new Scene(engine);
scene.useRightHandedSystem = true;
scene.clearColor = new Color4(0.76, 0.69, 0.52, 1);

const havok = await HavokPhysics();
scene.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, havok));

const camera = createCamera();
const shadowGenerator = createLights();
const terrainMaterial = createTerrainMaterial();
const debrisMaterial = createDebrisMaterial();
const burstTexture = createBurstTexture();

let world = new VoxelWorld();
const chunks = new Map<string, ChunkView>();
const fragments: FragmentBody[] = [];
const frameSamples: number[] = [];
const particleBursts = new Set<GPUParticleSystem>();
const particleTimers = new Set<number>();
let sharedFragmentShape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), Vector3.One(), scene);
let debrisMesh = createDebrisMesh();
let debrisMatrices = new Float32Array(0);
let currentRun: BenchmarkRun | undefined;
let lastCompletedRun: CompletedRun | undefined;
let completedRuns = 0;
let lastEditMs = 0;
let lastPeakBurstMs = 0;
let clickStartedAt: { x: number; y: number } | undefined;
let lastTelemetryAt = 0;
let lastCameraRadius = camera.radius;
let fixedBenchmarkResolution = false;

rebuildAllChunks();
wireControls();
updateTelemetry();

engine.runRenderLoop(() => {
  const now = performance.now();
  const delta = engine.getDeltaTime();
  frameSamples.push(delta);
  if (frameSamples.length > FRAME_SAMPLE_CAPACITY) frameSamples.shift();

  if (camera.radius !== lastCameraRadius) {
    lastCameraRadius = camera.radius;
    updateCameraOrtho(camera);
  }
  updateDebrisInstances();
  updateBenchmark(now, delta);
  if (now - lastTelemetryAt >= 250) {
    lastTelemetryAt = now;
    updateTelemetry();
  }
  scene.render();
});

window.addEventListener("resize", () => {
  if (fixedBenchmarkResolution) {
    engine.setSize(1_920, 1_080, true);
  } else {
    engine.resize();
  }
  updateCameraOrtho(camera);
});

function createCamera(): ArcRotateCamera {
  const result = new ArcRotateCamera(
    "isometric-camera",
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
  result.upperRadiusLimit = 150;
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
  const fill = new HemisphericLight("sky-fill", new Vector3(0.2, 1, -0.15), scene);
  fill.intensity = 1.35;
  fill.diffuse = Color3.FromHexString("#f4deb2");
  fill.groundColor = Color3.FromHexString("#4d5038");

  const sun = new DirectionalLight("low-desert-sun", new Vector3(-0.7, -1.25, 0.52), scene);
  sun.position = new Vector3(40, 70, 18);
  sun.intensity = 2.45;
  sun.diffuse = Color3.FromHexString("#ffd5a0");

  const generator = new ShadowGenerator(2048, sun);
  generator.usePercentageCloserFiltering = true;
  generator.bias = 0.001;
  return generator;
}

function createTerrainMaterial(): StandardMaterial {
  const material = new StandardMaterial("voxel-material", scene);
  material.diffuseColor = Color3.White();
  material.specularColor = new Color3(0.08, 0.07, 0.04);
  material.ambientColor = new Color3(0.26, 0.21, 0.13);
  return material;
}

function createDebrisMaterial(): StandardMaterial {
  const material = new StandardMaterial("debris-material", scene);
  material.diffuseColor = Color3.FromHexString("#aa7042");
  material.specularColor = new Color3(0.08, 0.06, 0.04);
  return material;
}

function createBurstTexture(): DynamicTexture {
  const texture = new DynamicTexture("dust-particle", { width: 64, height: 64 }, scene, false);
  const context = texture.getContext();
  const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 30);
  gradient.addColorStop(0, "rgba(255,235,185,1)");
  gradient.addColorStop(0.4, "rgba(233,143,54,.9)");
  gradient.addColorStop(1, "rgba(84,58,36,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  texture.update();
  return texture;
}

function createDebrisMesh(): Mesh {
  const mesh = MeshBuilder.CreateBox("fragment-instances", { size: 0.72 }, scene);
  mesh.material = debrisMaterial;
  mesh.isPickable = false;
  mesh.thinInstanceSetBuffer("matrix", new Float32Array(16), 16, false);
  shadowGenerator.addShadowCaster(mesh);
  return mesh;
}

function rebuildAllChunks(): void {
  disposeChunks();
  for (const key of world.getChunks()) rebuildChunk(key);
}

function rebuildChunk(key: string): void {
  const old = chunks.get(key);
  if (old) {
    old.collider.dispose();
    old.mesh.dispose();
    chunks.delete(key);
  }

  const geometry = world.meshChunk(key);
  if (geometry.indices.length === 0) return;

  const mesh = new Mesh(`voxel-chunk-${key}`, scene);
  const vertexData = new VertexData();
  vertexData.positions = geometry.positions;
  vertexData.indices = geometry.indices;
  vertexData.colors = geometry.colors;
  const normals = new Float32Array(geometry.positions.length);
  VertexData.ComputeNormals(geometry.positions, geometry.indices, normals, { useRightHandedSystem: true });
  vertexData.normals = normals;
  vertexData.applyToMesh(mesh, false);
  mesh.material = terrainMaterial;
  mesh.receiveShadows = true;
  mesh.isPickable = true;
  shadowGenerator.addShadowCaster(mesh);

  const collider = new PhysicsAggregate(mesh, PhysicsShapeType.MESH, { mass: 0 }, scene);
  chunks.set(key, { mesh, collider });
}

function disposeChunks(): void {
  for (const { collider, mesh } of chunks.values()) {
    collider.dispose();
    mesh.dispose();
  }
  chunks.clear();
}

function detonate(center: Vec3, requestedBodies: number, burstOrdinal = 0): void {
  const startedAt = performance.now();
  const result = world.blast(center, 4.25);
  for (const key of result.dirtyChunks) rebuildChunk(key);
  lastEditMs = performance.now() - startedAt;

  ensureFragmentPool(requestedBodies);
  relaunchFragmentPool(center, burstOrdinal);
  emitExplosion(center);
  const burstMs = performance.now() - startedAt;
  if (currentRun) {
    currentRun.peakBurstMs = Math.max(currentRun.peakBurstMs, burstMs);
    lastPeakBurstMs = currentRun.peakBurstMs;
  } else {
    lastPeakBurstMs = burstMs;
  }
  updateTelemetry();
}

function ensureFragmentPool(count: number): void {
  const start = fragments.length;
  const target = Math.max(start, count);
  for (let index = start; index < target; index += 1) {
    const node = new TransformNode(`fragment-body-${index}`, scene);
    node.position.set(0, 40 + index, 0);
    node.rotationQuaternion = Quaternion.Identity();

    const body = new PhysicsBody(node, PhysicsMotionType.DYNAMIC, false, scene);
    body.shape = sharedFragmentShape;
    body.setMassProperties({ mass: 0.55 });
    fragments.push({ node, body });
  }
  resizeDebrisBuffer();
}

function relaunchFragmentPool(center: Vec3, burstOrdinal: number): void {
  const gridWidth = 10;
  const spacing = 1.16;
  const baseY = Math.max(22, center.y + 10);

  for (let index = 0; index < fragments.length; index += 1) {
    const fragment = fragments[index];
    if (!fragment) continue;
    const column = index % gridWidth;
    const row = Math.floor(index / gridWidth) % gridWidth;
    const layer = Math.floor(index / (gridWidth * gridWidth));
    fragment.node.position.set(
      center.x + (column - (gridWidth - 1) / 2) * spacing,
      baseY + layer * spacing,
      center.z + (row - (gridWidth - 1) / 2) * spacing,
    );
    fragment.node.rotationQuaternion?.set(0, 0, 0, 1);
    fragment.body.disablePreStep = false;

    const angle = Math.atan2(fragment.node.position.z - center.z, fragment.node.position.x - center.x);
    const randomSeed = index + burstOrdinal * 1_009;
    const lateral = 4 + seededUnit(randomSeed * 47 + 11) * 8;
    fragment.body.setLinearVelocity(
      new Vector3(Math.cos(angle) * lateral, 8 + seededUnit(randomSeed * 59 + 13) * 11, Math.sin(angle) * lateral),
    );
    fragment.body.setAngularVelocity(
      new Vector3(
        (seededUnit(randomSeed + 17) - 0.5) * 12,
        (seededUnit(randomSeed + 29) - 0.5) * 12,
        (seededUnit(randomSeed + 43) - 0.5) * 12,
      ),
    );
  }

  scene.onAfterRenderObservable.addOnce(() => {
    for (const fragment of fragments) fragment.body.disablePreStep = true;
  });
}

function resizeDebrisBuffer(): void {
  debrisMatrices = new Float32Array(Math.max(1, fragments.length) * 16);
  debrisMesh.thinInstanceSetBuffer("matrix", debrisMatrices, 16, false);
}

function updateDebrisInstances(): void {
  for (let index = 0; index < fragments.length; index += 1) {
    const entry = fragments[index];
    if (!entry) continue;
    entry.node.computeWorldMatrix(true).copyToArray(debrisMatrices, index * 16);
  }
  if (fragments.length > 0) debrisMesh.thinInstanceBufferUpdated("matrix");
}

function emitExplosion(center: Vec3): void {
  const particles = new GPUParticleSystem("blast-dust", { capacity: 4_000 }, scene);
  particleBursts.add(particles);
  particles.particleTexture = burstTexture;
  particles.emitter = new Vector3(center.x, center.y, center.z);
  particles.emitRate = 4_000;
  particles.minLifeTime = 0.28;
  particles.maxLifeTime = 0.95;
  particles.minSize = 0.18;
  particles.maxSize = 1.35;
  particles.minEmitPower = 4;
  particles.maxEmitPower = 17;
  particles.direction1 = new Vector3(-1, 0.2, -1);
  particles.direction2 = new Vector3(1, 1.8, 1);
  particles.gravity = new Vector3(0, -10, 0);
  particles.color1 = new Color4(1, 0.63, 0.18, 1);
  particles.color2 = new Color4(0.45, 0.31, 0.2, 0.75);
  particles.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  particles.start();
  const stopTimer = window.setTimeout(() => {
    particleTimers.delete(stopTimer);
    if (particleBursts.has(particles)) particles.stop();
  }, 90);
  const disposeTimer = window.setTimeout(() => {
    particleTimers.delete(disposeTimer);
    if (!particleBursts.delete(particles)) return;
    particles.dispose(false);
  }, 1_400);
  particleTimers.add(stopTimer);
  particleTimers.add(disposeTimer);
}

function resetRange(): void {
  currentRun = undefined;
  lastCompletedRun = undefined;
  fixedBenchmarkResolution = false;
  engine.resize();
  resetCamera();
  camera.attachControl(canvas, true);
  setControlsDisabled(false);
  disposeParticleBursts();
  disposeFragments();
  disposeChunks();
  world = new VoxelWorld();
  lastEditMs = 0;
  lastPeakBurstMs = 0;
  rebuildAllChunks();
  frameSamples.length = 0;
  setStatus("Ready", false);
  updateTelemetry();
}

function disposeParticleBursts(): void {
  for (const timer of particleTimers) window.clearTimeout(timer);
  particleTimers.clear();
  for (const particles of particleBursts) particles.dispose(false);
  particleBursts.clear();
}

function disposeFragments(): void {
  for (const fragment of fragments) {
    fragment.body.dispose();
    fragment.node.dispose();
  }
  fragments.length = 0;
  sharedFragmentShape.dispose();
  sharedFragmentShape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), Vector3.One(), scene);
  debrisMesh.dispose();
  debrisMesh = createDebrisMesh();
  debrisMatrices = new Float32Array(0);
}

function startBenchmark(bodyTarget: number): void {
  resetRange();
  const now = performance.now();
  currentRun = { bodyTarget, startedAt: now, nextBlast: 0, peakBurstMs: 0, samples: [] };
  fixedBenchmarkResolution = true;
  engine.setSize(1_920, 1_080, true);
  resetCamera();
  camera.detachControl();
  setControlsDisabled(true);
  setStatus(`Running ${bodyTarget}`, true);
}

function updateBenchmark(now: number, frameMs: number): void {
  const run = currentRun;
  if (!run) return;

  const elapsed = now - run.startedAt;
  run.samples.push(frameMs);
  camera.alpha = -Math.PI / 4 + elapsed * 0.000025;
  if (run.nextBlast < BENCHMARK_BLASTS.length && elapsed >= 250 + run.nextBlast * 1_100) {
    const point = BENCHMARK_BLASTS[run.nextBlast];
    if (point) detonate(point, run.bodyTarget, run.nextBlast);
    run.nextBlast += 1;
  }

  getElement("sample-time").textContent = `${(elapsed / 1_000).toFixed(1)} s`;
  if (elapsed < RUN_DURATION_MS) return;

  completedRuns += 1;
  lastCompletedRun = { durationMs: elapsed, peakBurstMs: run.peakBurstMs, samples: [...run.samples] };
  currentRun = undefined;
  camera.attachControl(canvas, true);
  setControlsDisabled(false);
  setStatus("Complete", false);
  updateTelemetry();
}

function wireControls(): void {
  canvas.addEventListener("pointerdown", (event) => {
    clickStartedAt = { x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener("pointerup", (event) => {
    const start = clickStartedAt;
    clickStartedAt = undefined;
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5 || currentRun) return;
    const rect = canvas.getBoundingClientRect();
    const pick = scene.pick(
      event.clientX - rect.left,
      event.clientY - rect.top,
      (mesh) => mesh.name.startsWith("voxel-chunk-"),
    );
    if (!pick?.hit || !pick.pickedPoint) return;
    const normal = pick.getNormal(true) ?? Vector3.Up();
    const point = pick.pickedPoint.subtract(normal.scale(0.35));
    detonate({ x: point.x, y: point.y, z: point.z }, Math.max(100, fragments.length));
  });

  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-body-count]")) {
    button.addEventListener("click", () => startBenchmark(Number(button.dataset.bodyCount)));
  }
  getElement<HTMLButtonElement>("reset").addEventListener("click", resetRange);
}

function resetCamera(): void {
  camera.alpha = -Math.PI / 4;
  camera.beta = Math.PI / 3.2;
  camera.radius = 105;
  camera.setTarget(new Vector3(48, 1, 48));
  lastCameraRadius = camera.radius;
  updateCameraOrtho(camera);
}

function setControlsDisabled(disabled: boolean): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>("button")) button.disabled = disabled;
}

function updateTelemetry(): void {
  const samples = currentRun?.samples ?? lastCompletedRun?.samples ?? frameSamples;
  const sorted = [...samples].sort((a, b) => a - b);
  setMetric("frame-p50", sorted, 0.5);
  setMetric("frame-p95", sorted, 0.95);
  setMetric("frame-p99", sorted, 0.99);
  getElement("body-count").textContent = String(fragments.length);
  getElement("moving-count").textContent = String(countMovingBodies());
  getElement("edit-time").textContent = lastEditMs > 0 ? `${lastEditMs.toFixed(1)} ms` : "—";
  getElement("burst-time").textContent = lastPeakBurstMs > 0 ? `${lastPeakBurstMs.toFixed(1)} ms` : "—";
  getElement("runtime").textContent = `WebGL ${engine.webGLVersion.toFixed(0)} · ${engine.getRenderWidth()} × ${engine.getRenderHeight()} px`;
  getElement("run-count").textContent = `${completedRuns} completed ${completedRuns === 1 ? "run" : "runs"}`;
  if (currentRun) {
    getElement("sample-time").textContent = `${((performance.now() - currentRun.startedAt) / 1_000).toFixed(1)} s`;
  } else if (lastCompletedRun) {
    getElement("sample-time").textContent = `${(lastCompletedRun.durationMs / 1_000).toFixed(1)} s`;
  } else {
    getElement("sample-time").textContent = "0.0 s";
  }
}

function countMovingBodies(): number {
  let moving = 0;
  for (const fragment of fragments) {
    if (fragment.body.getLinearVelocity().lengthSquared() > 0.04) moving += 1;
  }
  return moving;
}

function setMetric(id: string, values: readonly number[], percentile: number): void {
  const element = getElement(id);
  if (values.length === 0) {
    element.textContent = "—";
    return;
  }
  const index = Math.min(values.length - 1, Math.max(0, Math.ceil(values.length * percentile) - 1));
  element.textContent = `${(values[index] ?? 0).toFixed(1)} ms`;
}

function setStatus(text: string, running: boolean): void {
  const status = getElement("status");
  status.textContent = text;
  status.classList.toggle("running", running);
}

function seededUnit(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43_758.5453;
  return value - Math.floor(value);
}

function getElement<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}
