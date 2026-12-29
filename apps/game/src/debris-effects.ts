import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import '@babylonjs/core/Meshes/thinInstanceMesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { GPUParticleSystem } from '@babylonjs/core/Particles/gpuParticleSystem.js';
// The WebGL2 backend and scene particle component are registered independently.
import '@babylonjs/core/Particles/webgl2ParticleSystem.js';
import '@babylonjs/core/Particles/particleSystemComponent.js';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem.js';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin.js';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody.js';
import { PhysicsShapeBox } from '@babylonjs/core/Physics/v2/physicsShape.js';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { MissionDefinition, RgbaColor } from '@voxel-strike/contracts';

export const DEFAULT_FRAGMENT_SIZE = 0.72;
const DEFAULT_MAX_PARTICLE_BURSTS = 8;
const MOVING_SPEED_SQUARED = 0.04;

export const GAME_DEBRIS_BODY_LIMIT = 300;
export const BENCHMARK_DEBRIS_BODY_LIMIT = 1_000;

export type DebrisDustStyle = 'technical' | MissionDefinition['biome'];

export interface DebrisEffectsOptions {
  maxBodies: number;
  maxParticleBursts?: number;
  fragmentSize?: number;
  dustStyle?: DebrisDustStyle;
  fragmentColors?: boolean;
}

export interface DebrisPosition {
  x: number;
  y: number;
  z: number;
}

export interface DebrisFragment extends DebrisPosition {
  readonly color?: Readonly<RgbaColor>;
}

/** Synchronous CPU setup only; deferred particle simulation and GPU work are not included. */
export interface DebrisBenchmarkTiming {
  readonly rigidDebrisSetupMs: number;
  readonly dustSetupMs: number;
}

interface FragmentBody {
  node: TransformNode;
  body: PhysicsBody;
  launched: boolean;
}

interface ParticleBurstSlot {
  system: GPUParticleSystem;
  stopTimer?: number;
  resetTimer?: number;
}

/**
 * Bounded Babylon adapter for physical voxel fragments and short-lived GPU dust bursts.
 * Gameplay callers rebuild terrain colliders before calling `spawnBlast`.
 */
export class DebrisEffects {
  readonly #maxBodies: number;
  readonly #maxParticleBursts: number;
  readonly #fragmentSize: number;
  readonly #dustStyle: DebrisDustStyle;
  readonly #usesFragmentColors: boolean;
  readonly #fragmentShape: PhysicsShapeBox;
  readonly #fragmentMaterial: StandardMaterial;
  readonly #burstTexture: DynamicTexture;
  readonly #fragmentMesh: Mesh;
  readonly #fragments: FragmentBody[] = [];
  readonly #particleSlots: ParticleBurstSlot[] = [];
  readonly #residencyVelocity = Vector3.Zero();
  #matrices = new Float32Array(16);
  #colors: Float32Array | undefined;
  #bodyCursor = 0;
  #particleCursor = 0;
  #blastSequence = 0;
  #epoch = 0;
  #disposed = false;

  constructor(
    private readonly scene: Scene,
    private readonly shadows: ShadowGenerator,
    options: DebrisEffectsOptions,
  ) {
    this.#maxBodies = positiveInteger(options.maxBodies, 'maxBodies');
    if (this.#maxBodies > BENCHMARK_DEBRIS_BODY_LIMIT) {
      throw new RangeError(`maxBodies cannot exceed ${BENCHMARK_DEBRIS_BODY_LIMIT}`);
    }
    this.#maxParticleBursts = positiveInteger(
      options.maxParticleBursts ?? DEFAULT_MAX_PARTICLE_BURSTS,
      'maxParticleBursts',
    );
    this.#fragmentSize = positiveNumber(options.fragmentSize ?? DEFAULT_FRAGMENT_SIZE, 'fragmentSize');
    this.#dustStyle = options.dustStyle ?? 'technical';
    this.#usesFragmentColors = options.fragmentColors ?? false;
    this.#fragmentShape = new PhysicsShapeBox(
      Vector3.Zero(),
      Quaternion.Identity(),
      new Vector3(this.#fragmentSize, this.#fragmentSize, this.#fragmentSize),
      scene,
    );
    this.#fragmentMaterial = createDebrisMaterial(scene, this.#usesFragmentColors);
    this.#burstTexture = createBurstTexture(scene, this.#dustStyle);
    this.#fragmentMesh = CreateBox('fragment-instances', { size: this.#fragmentSize }, scene);
    this.#fragmentMesh.material = this.#fragmentMaterial;
    this.#fragmentMesh.isPickable = false;
    this.#fragmentMesh.thinInstanceSetBuffer('matrix', this.#matrices, 16, false);
    if (this.#usesFragmentColors) {
      this.#colors = new Float32Array(4);
      writeFragmentColor(this.#colors, 0, DEFAULT_FRAGMENT_COLOR);
      this.#fragmentMesh.thinInstanceSetBuffer('color', this.#colors, 4, false);
    }
    shadows.addShadowCaster(this.#fragmentMesh);
  }

  get allocatedBodies(): number {
    return this.#fragments.length;
  }

  get movingBodies(): number {
    let moving = 0;
    for (const fragment of this.#fragments) {
      if (fragment.body.getLinearVelocity().lengthSquared() > MOVING_SPEED_SQUARED) moving += 1;
    }
    return moving;
  }

  get trackedMatrixBytes(): number {
    return this.#fragments.length === 0 ? 0 : this.#matrices.byteLength;
  }

  get trackedColorBytes(): number {
    return this.#fragments.length === 0 ? 0 : (this.#colors?.byteLength ?? 0);
  }

  /**
   * Conservative per-body regions for chunk residency. Keeping regions separate
   * avoids turning distant debris clusters into one map-wide resident rectangle.
   * The world planner remains responsible for clipping them to world bounds.
   */
  getPhysicsResidencyBounds(
    horizonSeconds: number,
  ): readonly { minX: number; maxX: number; minZ: number; maxZ: number }[] {
    if (!Number.isFinite(horizonSeconds) || horizonSeconds < 0) {
      throw new RangeError('horizonSeconds must be a non-negative finite number');
    }
    if (this.#disposed) return [];

    const gravityMagnitude = this.scene.getPhysicsEngine()?.gravity.length() ?? 0;
    const rotatedCubeExtent = (Math.sqrt(3) * this.#fragmentSize) / 2;
    const accelerationTravel = 0.5 * gravityMagnitude * horizonSeconds * horizonSeconds;
    const safetyMargin = this.#fragmentSize / 2;
    const regions: { minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
    for (const fragment of this.#fragments) {
      if (!fragment.launched) continue;
      // Fragment nodes are unparented; local position is authoritative immediately
      // after a blast, before Babylon has refreshed the world matrix.
      const position = fragment.node.position;
      fragment.body.getLinearVelocityToRef(this.#residencyVelocity);
      const speed = this.#residencyVelocity.length();
      const extent = rotatedCubeExtent + speed * horizonSeconds + accelerationTravel + safetyMargin;
      regions.push({
        minX: position.x - extent,
        maxX: position.x + extent,
        minZ: position.z - extent,
        maxZ: position.z + extent,
      });
    }
    return regions;
  }

  /** Ensures a reusable body pool, clamped to the configured upper bound. */
  ensure(count: number): number {
    this.#assertActive();
    const target = Math.min(this.#maxBodies, nonNegativeInteger(count, 'count'));
    const start = this.#fragments.length;
    for (let index = start; index < target; index += 1) {
      const node = new TransformNode(`fragment-body-${index}`, this.scene);
      node.position.set(0, -1_000 - index, 0);
      node.rotationQuaternion = Quaternion.Identity();
      const body = new PhysicsBody(node, PhysicsMotionType.DYNAMIC, false, this.scene);
      body.shape = this.#fragmentShape;
      body.setMassProperties({ mass: 0.55 });
      body.disablePreStep = true;
      this.#fragments.push({ node, body, launched: false });
    }
    if (this.#fragments.length !== start) this.#resizeInstanceBuffer();
    return this.#fragments.length;
  }

  /** Preserves the technical benchmark's exact launch grid and deterministic velocities. */
  relaunchBenchmark(
    centers: readonly DebrisPosition[],
    count: number,
    burstOrdinal: number,
  ): DebrisBenchmarkTiming {
    const rigidStartedAt = performance.now();
    this.#assertActive();
    this.ensure(count);
    if (centers.length === 0) {
      return { rigidDebrisSetupMs: performance.now() - rigidStartedAt, dustSetupMs: 0 };
    }
    const gridWidth = 10;
    const spacing = 1.16;

    for (let index = 0; index < this.#fragments.length; index += 1) {
      const fragment = this.#fragments[index];
      if (!fragment) continue;
      const center = centers[index % centers.length] ?? centers[0];
      if (!center) continue;
      const baseY = Math.max(22, center.y + 10);
      const localIndex = Math.floor(index / centers.length);
      const column = localIndex % gridWidth;
      const row = Math.floor(localIndex / gridWidth) % gridWidth;
      const layer = Math.floor(localIndex / (gridWidth * gridWidth));
      fragment.node.position.set(
        center.x + (column - (gridWidth - 1) / 2) * spacing,
        baseY + layer * spacing,
        center.z + (row - (gridWidth - 1) / 2) * spacing,
      );
      fragment.node.rotationQuaternion?.set(0, 0, 0, 1);
      fragment.body.disablePreStep = false;
      fragment.launched = true;

      const angle = Math.atan2(fragment.node.position.z - center.z, fragment.node.position.x - center.x);
      const randomSeed = index + burstOrdinal * 1_009;
      const lateral = 4 + seededUnit(randomSeed * 47 + 11) * 8;
      fragment.body.setLinearVelocity(
        new Vector3(
          Math.cos(angle) * lateral,
          8 + seededUnit(randomSeed * 59 + 13) * 11,
          Math.sin(angle) * lateral,
        ),
      );
      fragment.body.setAngularVelocity(
        new Vector3(
          (seededUnit(randomSeed + 17) - 0.5) * 12,
          (seededUnit(randomSeed + 29) - 0.5) * 12,
          (seededUnit(randomSeed + 43) - 0.5) * 12,
        ),
      );
    }

    this.#disablePreStepAfterRender(this.#fragments);
    const rigidDebrisSetupMs = performance.now() - rigidStartedAt;
    const dustStartedAt = performance.now();
    for (const center of centers) this.#emitParticleBurst(center);
    return {
      rigidDebrisSetupMs,
      dustSetupMs: performance.now() - dustStartedAt,
    };
  }

  /** Launches ring-reused bodies from authoritative removed-voxel centers. */
  spawnBlast(
    center: DebrisPosition,
    fragments: readonly DebrisFragment[],
    bodyCount = fragments.length,
  ): void {
    this.#assertActive();
    const requested = Math.min(nonNegativeInteger(bodyCount, 'bodyCount'), fragments.length);
    const launchCount = Math.min(requested, this.#maxBodies);
    const previousBodyCount = this.#fragments.length;
    this.ensure(previousBodyCount + launchCount);
    if (this.#fragments.length > previousBodyCount) this.#bodyCursor = previousBodyCount;
    const activated: FragmentBody[] = [];
    const sequence = this.#blastSequence;
    this.#blastSequence += 1;

    for (let index = 0; index < launchCount; index += 1) {
      const source = fragments[index];
      if (!source || this.#fragments.length === 0) continue;
      const fragmentIndex = this.#bodyCursor % this.#fragments.length;
      this.#bodyCursor = (this.#bodyCursor + 1) % this.#fragments.length;
      const fragment = this.#fragments[fragmentIndex];
      if (!fragment) continue;
      fragment.node.position.set(source.x, source.y, source.z);
      fragment.node.rotationQuaternion?.set(0, 0, 0, 1);
      fragment.body.disablePreStep = false;
      fragment.launched = true;

      const deltaX = source.x - center.x;
      const deltaZ = source.z - center.z;
      const horizontalLength = Math.hypot(deltaX, deltaZ);
      const seed = positionSeed(source, index + sequence * 1_009);
      const fallbackAngle = seededUnit(seed + 5) * Math.PI * 2;
      const directionX = horizontalLength > 0.001 ? deltaX / horizontalLength : Math.cos(fallbackAngle);
      const directionZ = horizontalLength > 0.001 ? deltaZ / horizontalLength : Math.sin(fallbackAngle);
      const lateral = 4 + seededUnit(seed * 47 + 11) * 7;
      fragment.body.setLinearVelocity(
        new Vector3(directionX * lateral, 6 + seededUnit(seed * 59 + 13) * 9, directionZ * lateral),
      );
      fragment.body.setAngularVelocity(
        new Vector3(
          (seededUnit(seed + 17) - 0.5) * 12,
          (seededUnit(seed + 29) - 0.5) * 12,
          (seededUnit(seed + 43) - 0.5) * 12,
        ),
      );
      if (this.#colors)
        writeFragmentColor(this.#colors, fragmentIndex, source.color ?? DEFAULT_FRAGMENT_COLOR);
      activated.push(fragment);
    }

    if (activated.length > 0 && this.#colors) this.#fragmentMesh.thinInstanceBufferUpdated('color');
    if (activated.length > 0) this.#disablePreStepAfterRender(activated);
    this.#emitParticleBurst(center);
  }

  updateInstances(): void {
    if (this.#disposed || this.#fragments.length === 0) return;
    for (let index = 0; index < this.#fragments.length; index += 1) {
      const fragment = this.#fragments[index];
      if (!fragment) continue;
      fragment.node.computeWorldMatrix(true).copyToArray(this.#matrices, index * 16);
    }
    this.#fragmentMesh.thinInstanceBufferUpdated('matrix');
  }

  reset(): void {
    if (this.#disposed) return;
    this.#epoch += 1;
    this.#clearParticleBursts();
    for (const fragment of this.#fragments) {
      fragment.body.dispose();
      fragment.node.dispose();
    }
    this.#fragments.length = 0;
    this.#bodyCursor = 0;
    this.#blastSequence = 0;
    this.#matrices = new Float32Array(16);
    this.#fragmentMesh.thinInstanceSetBuffer('matrix', this.#matrices, 16, false);
    if (this.#colors) {
      this.#colors = new Float32Array(4);
      writeFragmentColor(this.#colors, 0, DEFAULT_FRAGMENT_COLOR);
      this.#fragmentMesh.thinInstanceSetBuffer('color', this.#colors, 4, false);
    }
  }

  dispose(): void {
    if (this.#disposed) return;
    this.reset();
    this.#disposed = true;
    this.#fragmentShape.dispose();
    this.shadows.removeShadowCaster(this.#fragmentMesh);
    this.#fragmentMesh.dispose();
    this.#fragmentMaterial.dispose();
    this.#burstTexture.dispose();
  }

  #resizeInstanceBuffer(): void {
    this.#matrices = new Float32Array(Math.max(1, this.#fragments.length) * 16);
    this.#fragmentMesh.thinInstanceSetBuffer('matrix', this.#matrices, 16, false);
    if (this.#colors) {
      const nextColors = new Float32Array(Math.max(1, this.#fragments.length) * 4);
      nextColors.set(this.#colors.subarray(0, nextColors.length));
      for (let index = this.#colors.length / 4; index < this.#fragments.length; index += 1) {
        writeFragmentColor(nextColors, index, DEFAULT_FRAGMENT_COLOR);
      }
      this.#colors = nextColors;
      this.#fragmentMesh.thinInstanceSetBuffer('color', this.#colors, 4, false);
    }
  }

  #disablePreStepAfterRender(fragments: readonly FragmentBody[]): void {
    const epoch = this.#epoch;
    this.scene.onAfterRenderObservable.addOnce(() => {
      if (this.#disposed || epoch !== this.#epoch) return;
      for (const fragment of fragments) fragment.body.disablePreStep = true;
    });
  }

  #emitParticleBurst(center: DebrisPosition): void {
    let slot: ParticleBurstSlot;
    if (this.#particleSlots.length < this.#maxParticleBursts) {
      slot = { system: this.#createParticleSystem() };
      this.#particleSlots.push(slot);
    } else {
      slot = this.#particleSlots[this.#particleCursor % this.#particleSlots.length]!;
      this.#particleCursor = (this.#particleCursor + 1) % this.#particleSlots.length;
      clearParticleTimers(slot);
      slot.system.stop();
      slot.system.reset();
    }

    slot.system.emitter = new Vector3(center.x, center.y, center.z);
    slot.system.start();
    slot.stopTimer = window.setTimeout(() => {
      slot.stopTimer = undefined;
      slot.system.stop();
    }, 90);
    slot.resetTimer = window.setTimeout(() => {
      slot.resetTimer = undefined;
      slot.system.stop();
      slot.system.reset();
      slot.system.dispose(false);
      const index = this.#particleSlots.indexOf(slot);
      if (index >= 0) this.#particleSlots.splice(index, 1);
      if (this.#particleSlots.length === 0) this.#particleCursor = 0;
      else this.#particleCursor %= this.#particleSlots.length;
    }, 1_400);
  }

  #createParticleSystem(): GPUParticleSystem {
    const particles = new GPUParticleSystem('blast-dust', { capacity: 4_000 }, this.scene);
    particles.particleTexture = this.#burstTexture;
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
    if (this.#dustStyle === 'desert') {
      particles.color1 = new Color4(0.96, 0.78, 0.52, 0.68);
      particles.color2 = new Color4(0.68, 0.48, 0.3, 0.42);
      particles.colorDead = new Color4(0.5, 0.36, 0.24, 0);
    } else if (this.#dustStyle === 'forest') {
      particles.color1 = new Color4(0.67, 0.65, 0.52, 0.6);
      particles.color2 = new Color4(0.42, 0.41, 0.32, 0.38);
      particles.colorDead = new Color4(0.32, 0.33, 0.27, 0);
    } else if (this.#dustStyle === 'arctic') {
      particles.color1 = new Color4(0.83, 0.9, 0.96, 0.65);
      particles.color2 = new Color4(0.57, 0.67, 0.77, 0.38);
      particles.colorDead = new Color4(0.41, 0.51, 0.62, 0);
    } else {
      particles.color1 = new Color4(1, 0.63, 0.18, 1);
      particles.color2 = new Color4(0.45, 0.31, 0.2, 0.75);
    }
    particles.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    return particles;
  }

  #clearParticleBursts(): void {
    for (const slot of this.#particleSlots) {
      clearParticleTimers(slot);
      slot.system.stop();
      slot.system.reset();
      slot.system.dispose(false);
    }
    this.#particleSlots.length = 0;
    this.#particleCursor = 0;
  }

  #assertActive(): void {
    if (this.#disposed) throw new Error('DebrisEffects has been disposed');
  }
}

const DEFAULT_FRAGMENT_COLOR: Readonly<RgbaColor> = Object.freeze({ r: 0.67, g: 0.44, b: 0.26, a: 1 });

function writeFragmentColor(buffer: Float32Array, index: number, color: Readonly<RgbaColor>): void {
  const offset = index * 4;
  buffer[offset] = color.r;
  buffer[offset + 1] = color.g;
  buffer[offset + 2] = color.b;
  buffer[offset + 3] = color.a;
}

function createDebrisMaterial(scene: Scene, usesFragmentColors: boolean): StandardMaterial {
  const material = new StandardMaterial('debris-material', scene);
  material.diffuseColor = usesFragmentColors ? Color3.White() : Color3.FromHexString('#aa7042');
  material.specularColor = new Color3(0.08, 0.06, 0.04);
  return material;
}

function createBurstTexture(scene: Scene, dustStyle: DebrisDustStyle): DynamicTexture {
  const texture = new DynamicTexture('dust-particle', { width: 64, height: 64 }, scene, false);
  const context = texture.getContext();
  const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 30);
  if (dustStyle === 'desert') {
    gradient.addColorStop(0, 'rgba(255,255,255,.82)');
    gradient.addColorStop(0.38, 'rgba(255,255,255,.58)');
    gradient.addColorStop(0.72, 'rgba(255,255,255,.16)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
  } else if (dustStyle === 'forest') {
    gradient.addColorStop(0, 'rgba(242,241,222,.78)');
    gradient.addColorStop(0.4, 'rgba(203,205,177,.46)');
    gradient.addColorStop(0.74, 'rgba(151,155,126,.14)');
    gradient.addColorStop(1, 'rgba(101,105,83,0)');
  } else if (dustStyle === 'arctic') {
    gradient.addColorStop(0, 'rgba(246,251,255,.83)');
    gradient.addColorStop(0.4, 'rgba(211,228,241,.5)');
    gradient.addColorStop(0.74, 'rgba(163,188,212,.15)');
    gradient.addColorStop(1, 'rgba(125,156,182,0)');
  } else {
    gradient.addColorStop(0, 'rgba(255,235,185,1)');
    gradient.addColorStop(0.4, 'rgba(233,143,54,.9)');
    gradient.addColorStop(1, 'rgba(84,58,36,0)');
  }
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  texture.update();
  return texture;
}

function clearParticleTimers(slot: ParticleBurstSlot): void {
  if (slot.stopTimer !== undefined) window.clearTimeout(slot.stopTimer);
  if (slot.resetTimer !== undefined) window.clearTimeout(slot.resetTimer);
  slot.stopTimer = undefined;
  slot.resetTimer = undefined;
}

function positionSeed(position: DebrisPosition, salt: number): number {
  return (
    Math.round(position.x * 17) * 73_856_093 +
    Math.round(position.y * 17) * 19_349_663 +
    Math.round(position.z * 17) * 83_492_791 +
    salt
  );
}

function seededUnit(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43_758.5453;
  return value - Math.floor(value);
}

function positiveInteger(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(`${label} must be a positive integer`);
  return value;
}

function nonNegativeInteger(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer`);
  }
  return value;
}

function positiveNumber(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${label} must be positive`);
  return value;
}
