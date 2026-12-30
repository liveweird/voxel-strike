import './styles.css';

import { Engine } from '@babylonjs/core/Engines/engine.js';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent.js';
import '@babylonjs/core/Physics/v2/physicsEngineComponent.js';
import { Scene } from '@babylonjs/core/scene.js';
import HavokPhysics from '@babylonjs/havok';
import type { WorldVector3 } from '@voxel-strike/contracts';
import {
  EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION,
  EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION,
  EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  CONVOY_DESERT_FINE_GENERATOR_VERSION,
  LARGE_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
  generateSortie,
  type SortieGeneratorVersion,
} from '@voxel-strike/generation';

import { BENCHMARK_HEIGHT, BENCHMARK_WIDTH, summarizeTimings } from './benchmark';
import { ChunkRenderer } from './chunk-renderer';
import { DebrisEffects, DEFAULT_FRAGMENT_SIZE, GAME_DEBRIS_BODY_LIMIT } from './debris-effects';
import { ChunkResidency } from './game/chunk-residency';
import { selectDebrisFragments } from './game/debris-fragments';
import {
  configureFlightLighting,
  configureFlightScene,
  configureTerrainAppearance,
  configureTerrainShadowExtent,
  createFlightCamera,
  createFlightLighting,
  createTerrainMaterial,
  getTerrainCameraBounds,
} from './game/flight-view';
import { SortieTerrain } from './game/sortie-terrain';
import { TERRAIN_TEXTURE_WORLD_SCALE } from './game/terrain-material';
import { createWaterView } from './game/water-view';
import { prepareLargeTerrain } from './game/large-terrain';
import { TerrainPrefetch } from './game/terrain-prefetch';
import {
  createGeneratedTraversalPhases,
  GENERATED_TRAVERSAL_BLAST_RADIUS,
  GENERATED_TRAVERSAL_BLAST_STRENGTH,
  GENERATED_TRAVERSAL_SEED,
  GENERATED_TRAVERSAL_STEP,
  GENERATED_TRAVERSAL_VIEW_HEIGHT,
  summarizeGeneratedTraversalPath,
  traversalWorkloadId,
} from './generated-traversal-workload';
import { getRuntimeMetadata } from './runtime-metadata';

const FIXTURES = [
  { label: 'Desert · Fine', version: EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION },
  { label: 'Desert · Extra fine', version: EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION },
  { label: 'Forest · Fine', version: EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION },
  { label: 'Forest · Extra fine', version: EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION },
  { label: 'Desert · Fine (convoys, 256)', version: CONVOY_DESERT_FINE_GENERATOR_VERSION },
  { label: 'Desert · Fine (512 experimental)', version: LARGE_DESERT_FINE_GENERATOR_VERSION },
  {
    label: 'Expanded Forest · Extra fine (recovery pads)',
    version: EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  },
  {
    label: 'Large Desert · Fine (strategic battery)',
    version: STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
  },
] as const;

const PHASE_LABELS: Readonly<Record<string, string>> = {
  warmup: 'Warm-up',
  diagonal: 'Diagonal',
  'airfield-approach': 'Approach',
  'cold-first-blast': 'First blast',
  'travel-with-debris': 'Travel',
  'second-blast': 'Second blast',
  'return-with-remote-debris': 'Returning',
  settling: 'Settling',
};

type Mode = 'eager' | 'manual';
interface FrameSample {
  readonly intervalMs: number;
  readonly cpuMs: number;
  readonly physicsMs: number;
  readonly residencyMs: number;
  readonly activeColliders: number;
  readonly requiredAdmissionMs: number;
  readonly preloadAdmissionMs: number;
  readonly colliderActivationMs: number;
  readonly colliderDeactivationMs: number;
  readonly requiredAdmissions: number;
  readonly preloadAdmissions: number;
  readonly preparedCollisionBytes: number;
  readonly debrisBodies: number;
}

interface PhaseEvidence {
  readonly id: string;
  readonly samples: FrameSample[];
  readonly blast?: {
    readonly center: Readonly<WorldVector3>;
    readonly removedVoxels: number;
    readonly dirtyChunks: number;
    readonly editMs: number;
    readonly rebuildMs: number;
    readonly spawnMs: number;
  };
}

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
}

const canvas = element<HTMLCanvasElement>('game');
const panel = document.querySelector<HTMLElement>('.benchmark');
if (!panel) throw new Error('Missing benchmark panel.');
panel.innerHTML = `
  <div class="panel-heading"><div><p class="eyebrow">Generated terrain</p><h2 id="benchmark-title">Traversal range</h2><p id="generated-runtime" class="runtime"></p></div><span id="status" class="status">Ready</span></div>
  <p class="instruction">Fixed camera path and real voxel blasts on generated battlefields, with live Havok debris.</p>
  <div class="profiles"><label for="generated-fixture">Terrain</label><select id="generated-fixture"></select></div>
  <div class="profiles"><label for="generated-mode">Terrain colliders</label><select id="generated-mode"><option value="eager">Eager</option><option value="manual">Debris regions</option></select></div>
  <dl class="metrics"><div><dt>Phase</dt><dd id="generated-phase">Ready</dd></div><div><dt>Frame p95</dt><dd id="generated-p95">—</dd></div><div><dt>Active colliders</dt><dd id="generated-colliders">—</dd></div><div><dt>Progress</dt><dd id="generated-progress">—</dd></div></dl>
  <div class="actions"><button id="generated-run" type="button">Run traversal</button><button id="generated-export" type="button" class="secondary" disabled>Export JSON</button></div>`;
const rangeLink = document.querySelector<HTMLAnchorElement>('a[href="/benchmark.html?workload=generated"]');
if (rangeLink) {
  rangeLink.href = '/benchmark.html';
  rangeLink.textContent = 'Destruction range';
}
const identitySubtitle = document.querySelector('.identity span');
if (identitySubtitle) identitySubtitle.textContent = 'Generated terrain traversal';
const hint = document.querySelector<HTMLElement>('.hint');
if (hint) hint.textContent = 'Keep this tab visible throughout the run.';
const reticle = document.querySelector<HTMLElement>('.reticle');
if (reticle) reticle.hidden = true;
const fixtureSelect = element<HTMLSelectElement>('generated-fixture');
for (const fixture of FIXTURES) {
  const option = document.createElement('option');
  option.value = fixture.version;
  option.textContent = fixture.label;
  fixtureSelect.append(option);
}
const modeSelect = element<HTMLSelectElement>('generated-mode');
const parameters = new URLSearchParams(location.search);
const requestedVersion = FIXTURES.find(({ version }) => version === parameters.get('generator'))?.version;
const requestedSize = parameters.get('large-size');
const benchmarkWorldSize = requestedSize === '512' ? 512 : requestedSize === '1024' ? 1024 : undefined;
if (requestedVersion) fixtureSelect.value = requestedVersion;
if (parameters.get('colliders') === 'manual') modeSelect.value = 'manual';
if (benchmarkWorldSize) {
  fixtureSelect.value = LARGE_DESERT_FINE_GENERATOR_VERSION;
  fixtureSelect.selectedOptions[0]!.textContent = `Desert · Fine (${benchmarkWorldSize}-unit scale fixture)`;
  modeSelect.value = 'manual';
}
const engine = new Engine(canvas, true, { preserveDrawingBuffer: false, stencil: true });
engine.setSize(BENCHMARK_WIDTH, BENCHMARK_HEIGHT, true);
const status = element('status');
const runButton = element<HTMLButtonElement>('generated-run');
const exportButton = element<HTMLButtonElement>('generated-export');
let completedReport: unknown;
let completedFilename = '';
let busy = false;
let cancelled = false;
const havok = await HavokPhysics();
element('generated-runtime').textContent =
  `WebGL ${engine.webGLVersion} · ${BENCHMARK_WIDTH} × ${BENCHMARK_HEIGHT}`;

document.addEventListener('visibilitychange', () => {
  if (busy && document.hidden) cancelled = true;
});
runButton.addEventListener('click', () => {
  if (busy || document.hidden) return;
  const fixture = FIXTURES.find(({ version }) => version === fixtureSelect.value);
  if (!fixture) return;
  const mode: Mode = modeSelect.value === 'manual' ? 'manual' : 'eager';
  busy = true;
  cancelled = false;
  completedReport = undefined;
  exportButton.disabled = true;
  runButton.disabled = true;
  fixtureSelect.disabled = true;
  modeSelect.disabled = true;
  status.textContent = 'Generating';
  // Allow the browser to paint the status before generation begins.
  requestAnimationFrame(() => {
    runWorkload(fixture.version, mode)
      .then((report) => {
        completedReport = report;
        completedFilename = `voxel-strike-traversal-${benchmarkWorldSize ?? fixture.version}-${mode}.json`;
        status.textContent = 'Complete';
        exportButton.disabled = false;
      })
      .catch((error: unknown) => {
        status.textContent = cancelled ? 'Interrupted' : 'Failed';
        element('generated-phase').textContent = cancelled ? 'Tab hidden' : String(error);
      })
      .finally(() => {
        busy = false;
        runButton.disabled = false;
        fixtureSelect.disabled = benchmarkWorldSize !== undefined;
        modeSelect.disabled = false;
      });
  });
});
fixtureSelect.disabled = benchmarkWorldSize !== undefined;
exportButton.addEventListener('click', () => {
  if (!completedReport) return;
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(completedReport, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = completedFilename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
});

async function runWorkload(version: SortieGeneratorVersion, mode: Mode) {
  if (cancelled || document.hidden) throw new Error('Traversal interrupted.');
  const runtime = getRuntimeMetadata(engine);
  const generationStarted = performance.now();
  const generated = benchmarkWorldSize
    ? await prepareLargeTerrain({ seed: GENERATED_TRAVERSAL_SEED, benchmarkWorldSize })
    : generateSortie(GENERATED_TRAVERSAL_SEED, version);
  if (!generated) throw new Error('Scale fixture requires a successful terrain worker deployment.');
  const terrain = new SortieTerrain(
    generated.world,
    generated.structures,
    generated.waterBodies,
    generated.combat.explosives?.map(({ id }) => id),
  );
  const generationMs = performance.now() - generationStarted;
  const props = generated.combat.explosives ?? [];
  const fuel = props.find(({ kind }) => kind === 'fuel-tank');
  const ammunition = props.find(({ kind }) => kind === 'ammunition-store');
  if (!fuel || !ammunition)
    throw new Error('Generated traversal requires both explosive installation types.');
  const phases = createGeneratedTraversalPhases(
    fuel.position,
    ammunition.position,
    generated.mission.worldSize.x,
  );
  const scene = new Scene(engine);
  const cleanup: Array<() => void> = [() => scene.dispose()];
  const cleanupErrors: unknown[] = [];
  let report;
  try {
    const prefetch = benchmarkWorldSize && new TerrainPrefetch(generated.world);
    if (prefetch) cleanup.push(() => prefetch.dispose());
    configureFlightScene(scene, generated.mission.biome);
    scene.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, havok));
    const instrumentation = new SceneInstrumentation(scene);
    cleanup.push(() => instrumentation.dispose());
    instrumentation.capturePhysicsTime = true;
    const lighting = createFlightLighting(scene);
    configureFlightLighting(lighting, generated.mission.biome);
    configureTerrainShadowExtent(lighting, generated.mission.worldSize);
    const material = createTerrainMaterial(scene);
    configureTerrainAppearance(material, generated.mission.biome);
    const renderer = new ChunkRenderer(scene, material, lighting.shadows, {
      physicsColliders: true,
      colliderTopology: 'merged',
      colliderActivation: mode,
      shadeVoxelColors: true,
      terrainTextureWorldScale: TERRAIN_TEXTURE_WORLD_SCALE,
    });
    cleanup.push(() => renderer.dispose());
    const camera = createFlightCamera(scene, phases[0]!.positions[0]!);
    scene.activeCamera = camera;
    camera.orthoTop = GENERATED_TRAVERSAL_VIEW_HEIGHT / 2;
    camera.orthoBottom = -camera.orthoTop;
    camera.orthoRight = (camera.orthoTop * BENCHMARK_WIDTH) / BENCHMARK_HEIGHT;
    camera.orthoLeft = -camera.orthoRight;
    const debris = new DebrisEffects(scene, lighting.shadows, {
      maxBodies: GAME_DEBRIS_BODY_LIMIT,
      fragmentSize: DEFAULT_FRAGMENT_SIZE * generated.world.voxelSize,
      dustStyle: generated.mission.biome,
      fragmentColors: true,
    });
    cleanup.push(() => debris.dispose());
    const water = createWaterView(scene, generated.waterBodies, generated.mission.biome);
    cleanup.push(() => water.dispose());
    const world = generated.mission.worldSize;
    const source = prefetch
      ? {
          getChunks: terrain.getChunks.bind(terrain),
          hasAllocatedChunk: terrain.hasAllocatedChunk.bind(terrain),
          meshChunk: terrain.meshChunk.bind(terrain),
          meshCollisionChunk: terrain.meshCollisionChunk.bind(terrain),
          meshChunkPair: terrain.meshChunkPair.bind(terrain),
          prefetchChunks: prefetch.prefetchChunks.bind(prefetch),
        }
      : terrain;
    const residency = new ChunkResidency(
      source,
      renderer,
      {
        width: world.x,
        height: world.y,
        depth: world.z,
        chunkWidth: generated.world.chunkSize * generated.world.voxelSize,
      },
      undefined,
      { colliderActivation: mode },
    );
    const bounds = () =>
      getTerrainCameraBounds(camera, generated.world.occupiedHeightUpperBound, lighting.sun.direction);
    const sync = (initial = false) =>
      residency.sync(bounds(), debris.getPhysicsResidencyBounds(0.1), initial);
    const resources = () => ({
      ...renderer.getGeometryStats(),
      residentMeshes: renderer.residentMeshCount,
      activeColliders: renderer.activeColliderCount,
      preparedCollisionBytes: renderer.trackedCollisionGeometryBytes,
      activeCollisionBytes: renderer.trackedActiveCollisionGeometryBytes,
      renderBytes: renderer.trackedGeometryBytes,
      allocatedDebris: debris.allocatedBodies,
      allocatedVoxelBytes: generated.world.getStats().allocatedVoxelBytes,
      streaming: generated.world.getStreamingStats(),
    });
    const start = performance.now();
    sync(true);
    const initialAdmissionMs = performance.now() - start;
    const deploymentMs = performance.now() - generationStarted;
    const initial = resources();
    const evidence: PhaseEvidence[] = [];
    let phaseIndex = 0;
    let frameIndex = 0;
    let previousFrameAt: number | undefined;
    let renderedFrames = 0;
    const totalFrames = phases.reduce((total, { positions }) => total + positions.length, 0);
    const loopStartedAt = performance.now();
    status.textContent = 'Running';
    await new Promise<void>((resolve, reject) => {
      engine.runRenderLoop(() => {
        try {
          if (cancelled || document.hidden) throw new Error('Traversal interrupted.');
          const phase = phases[phaseIndex];
          if (!phase) {
            engine.stopRenderLoop();
            resolve();
            return;
          }
          const frameAt = performance.now();
          const position = phase.positions[frameIndex]!;
          camera.setTarget(new Vector3(position.x, position.y, position.z), false, true, true);
          if (frameIndex === 0) {
            const phaseEvidence: PhaseEvidence = { id: phase.id, samples: [] };
            if (phase.blast) {
              const editAt = performance.now();
              const commit = terrain.destroyTerrain({
                center: phase.blast,
                radius: GENERATED_TRAVERSAL_BLAST_RADIUS,
                strength: GENERATED_TRAVERSAL_BLAST_STRENGTH,
              });
              const editMs = performance.now() - editAt;
              if (commit.removedVoxels.length === 0) throw new Error('Traversal blast removed no voxels.');
              const rebuildAt = performance.now();
              residency.rebuildDirty(new Set(commit.dirtyChunks));
              const rebuildMs = performance.now() - rebuildAt;
              const spawnAt = performance.now();
              const fragments = selectDebrisFragments(
                commit.removedVoxels,
                GAME_DEBRIS_BODY_LIMIT / 2,
                (id) => generated.world.getMaterial(id)!.color,
                generated.world.voxelSize,
              );
              debris.spawnBlast(commit.center, fragments);
              evidence.push({
                ...phaseEvidence,
                blast: {
                  center: phase.blast,
                  removedVoxels: commit.removedVoxels.length,
                  dirtyChunks: commit.dirtyChunks.length,
                  editMs,
                  rebuildMs,
                  spawnMs: performance.now() - spawnAt,
                },
              });
            } else evidence.push(phaseEvidence);
            element('generated-phase').textContent = PHASE_LABELS[phase.id] ?? phase.id;
          }
          debris.updateInstances();
          const syncAt = performance.now();
          sync();
          const residencyMs = performance.now() - syncAt;
          const syncDiagnostics = residency.getDiagnostics();
          const phaseMs = ({
            meshGenerationMs,
            collisionGeometryMs,
            meshUpdateMs,
            colliderRebuildMs,
          }: typeof syncDiagnostics.lastRequiredAdmission) =>
            meshGenerationMs + collisionGeometryMs + meshUpdateMs + colliderRebuildMs;
          scene.render();
          const cpuMs = performance.now() - frameAt;
          evidence[phaseIndex]!.samples.push({
            intervalMs: previousFrameAt === undefined ? 0 : frameAt - previousFrameAt,
            cpuMs,
            physicsMs: instrumentation.physicsTimeCounter.current,
            residencyMs,
            activeColliders: renderer.activeColliderCount,
            requiredAdmissionMs: phaseMs(syncDiagnostics.lastRequiredAdmission),
            preloadAdmissionMs: phaseMs(syncDiagnostics.lastPreloadAdmission),
            colliderActivationMs: syncDiagnostics.lastColliderActivationMs,
            colliderDeactivationMs: syncDiagnostics.lastColliderDeactivationMs,
            requiredAdmissions: syncDiagnostics.lastRequiredAdmission.chunks,
            preloadAdmissions: syncDiagnostics.lastPreloadAdmission.chunks,
            preparedCollisionBytes: renderer.trackedCollisionGeometryBytes,
            debrisBodies: debris.allocatedBodies,
          });
          previousFrameAt = frameAt;
          renderedFrames += 1;
          frameIndex += 1;
          if (frameIndex === phase.positions.length) {
            phaseIndex += 1;
            frameIndex = 0;
          }
          if (renderedFrames % 30 === 0 || renderedFrames === totalFrames) {
            element('generated-progress').textContent = `${renderedFrames}/${totalFrames}`;
            element('generated-colliders').textContent = String(renderer.activeColliderCount);
            element('generated-p95').textContent = `${summarizeTimings(
              evidence
                .at(-1)!
                .samples.map(({ intervalMs }) => intervalMs)
                .filter((value) => value > 0),
            ).p95.toFixed(1)} ms`;
          }
        } catch (error) {
          engine.stopRenderLoop();
          reject(error);
        }
      });
    });
    const elapsedMs = performance.now() - loopStartedAt;
    const final = resources();
    const diagnostics = residency.getDiagnostics();
    debris.reset();
    sync();
    const afterDebrisReset = resources();
    renderer.dispose();
    report = {
      schemaVersion: 1,
      capturedAt: new Date().toISOString(),
      workload: {
        id: traversalWorkloadId(generated.mission.worldSize.x),
        worldSize: generated.mission.worldSize,
        mode,
        version,
        seed: GENERATED_TRAVERSAL_SEED,
        voxelSize: generated.world.voxelSize,
        stepPhysicalUnits: GENERATED_TRAVERSAL_STEP,
        viewHeight: GENERATED_TRAVERSAL_VIEW_HEIGHT,
        ambientOcclusion: false,
        blastRadius: GENERATED_TRAVERSAL_BLAST_RADIUS,
        blastStrength: GENERATED_TRAVERSAL_BLAST_STRENGTH,
        maxDebris: GAME_DEBRIS_BODY_LIMIT,
        phases: summarizeGeneratedTraversalPath(phases),
        totalFrames,
      },
      runtime,
      generationMs,
      generationThread: benchmarkWorldSize ? 'worker' : 'main',
      initialAdmissionMs,
      deploymentMs,
      elapsedMs,
      initial,
      final,
      afterDebrisReset,
      disposed: resources(),
      diagnostics,
      phases: evidence.map((phase) => ({
        ...phase,
        frameMs: summarizeTimings(
          phase.samples.map(({ intervalMs }) => intervalMs).filter((value) => value > 0),
        ),
        cpuMs: summarizeTimings(phase.samples.map(({ cpuMs }) => cpuMs)),
        residencyMs: summarizeTimings(phase.samples.map(({ residencyMs }) => residencyMs)),
        physicsMs: summarizeTimings(phase.samples.map(({ physicsMs }) => physicsMs)),
      })),
    };
  } finally {
    engine.stopRenderLoop();
    for (const release of cleanup.reverse()) {
      try {
        release();
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
  }
  if (cleanupErrors.length > 0) throw new AggregateError(cleanupErrors, 'Traversal resource cleanup failed.');
  return report;
}
