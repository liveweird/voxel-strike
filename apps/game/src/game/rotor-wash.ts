import { Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { GPUParticleSystem } from '@babylonjs/core/Particles/gpuParticleSystem.js';
// The WebGL2 backend and scene particle component are registered independently.
import '@babylonjs/core/Particles/webgl2ParticleSystem.js';
import '@babylonjs/core/Particles/particleSystemComponent.js';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { FlightSnapshot, MissionDefinition } from '@voxel-strike/contracts';

const PARTICLE_CAPACITY = 900;
const MAX_CLEARANCE = 7.5;
const CLEARANCE_RANGE = 5.5;
const MIN_VISIBLE_STRENGTH = 0.08;

export interface RotorWashPolicyInput {
  readonly active: boolean;
  readonly hoverActive: boolean;
  readonly surfaceAvailable: boolean;
  readonly clearance: number;
  readonly horizontalSpeed: number;
  readonly verticalSpeed: number;
}

export interface RotorWashEmission {
  readonly emitRate: number;
  readonly radius: number;
  readonly power: number;
  readonly alpha: number;
}

export interface RotorWashUpdate {
  readonly flight: Readonly<FlightSnapshot>;
  /** Visual clearance immediately above the live center terrain surface. */
  readonly clearance: number;
  /** Current terrain height under the helicopter center, after destruction edits. */
  readonly surfaceY: number | undefined;
  /** False while paused, restoring, or terminal. */
  readonly active: boolean;
}

export interface RotorWash {
  readonly supported: boolean;
  update(input: RotorWashUpdate): void;
  reset(): void;
  dispose(): void;
}

export type RotorWashBiome = MissionDefinition['biome'];

type ColorTuple = readonly [red: number, green: number, blue: number, alpha: number];

export interface RotorWashDustProfile {
  readonly color1: ColorTuple;
  readonly color2: ColorTuple;
  readonly colorDead: ColorTuple;
  readonly textureStops: readonly (readonly [offset: number, color: string])[];
}

const ROTOR_WASH_DUST_PROFILES = {
  desert: {
    color1: [0.78, 0.56, 0.3, 0.15],
    color2: [0.55, 0.39, 0.23, 0.08],
    colorDead: [0.45, 0.32, 0.2, 0],
    textureStops: [
      [0, 'rgba(255,235,184,.9)'],
      [0.45, 'rgba(209,151,82,.48)'],
      [1, 'rgba(126,84,48,0)'],
    ],
  },
  forest: {
    color1: [0.58, 0.56, 0.45, 0.15],
    color2: [0.42, 0.42, 0.34, 0.08],
    colorDead: [0.34, 0.35, 0.29, 0],
    textureStops: [
      [0, 'rgba(239,239,218,.88)'],
      [0.45, 'rgba(186,188,153,.44)'],
      [1, 'rgba(96,101,78,0)'],
    ],
  },
  arctic: {
    color1: [0.83, 0.89, 0.94, 0.15],
    color2: [0.67, 0.76, 0.83, 0.08],
    colorDead: [0.53, 0.62, 0.72, 0],
    textureStops: [
      [0, 'rgba(243,250,255,.9)'],
      [0.45, 'rgba(184,210,231,.48)'],
      [1, 'rgba(125,154,181,0)'],
    ],
  },
} as const satisfies Readonly<Record<RotorWashBiome, RotorWashDustProfile>>;

/** Stable visual profile; particle count and emission policy stay biome-independent. */
export function rotorWashDustProfile(biome: RotorWashBiome = 'desert'): RotorWashDustProfile {
  return ROTOR_WASH_DUST_PROFILES[biome];
}

const NO_EMISSION: RotorWashEmission = Object.freeze({ emitRate: 0, radius: 0, power: 0, alpha: 0 });

/** Pure visual policy: close, settled low hover produces the densest but still translucent wash. */
export function rotorWashEmission(input: RotorWashPolicyInput): RotorWashEmission {
  if (
    !input.active ||
    !input.hoverActive ||
    !input.surfaceAvailable ||
    !finiteNonNegative(input.clearance) ||
    !finiteNonNegative(input.horizontalSpeed) ||
    !finiteNonNegative(input.verticalSpeed) ||
    input.clearance >= MAX_CLEARANCE
  ) {
    return NO_EMISSION;
  }

  const proximity = clamp((MAX_CLEARANCE - input.clearance) / CLEARANCE_RANGE, 0, 1);
  const horizontalMotion = clamp(input.horizontalSpeed / 8, 0, 1);
  const verticalMotion = clamp(input.verticalSpeed / 4, 0, 1);
  const settledFactor = 1 - horizontalMotion * 0.42 - verticalMotion * 0.24;
  const strength = proximity * Math.max(0.25, settledFactor);
  if (strength < MIN_VISIBLE_STRENGTH) return NO_EMISSION;

  return {
    emitRate: Math.round(65 + strength * 385),
    radius: 2 + proximity * 2.8 + horizontalMotion * 1.15,
    power: 2.2 + proximity * 4.5 + horizontalMotion * 1.4,
    alpha: 0.055 + strength * 0.115,
  };
}

/** Creates one reusable GPU system, or a harmless no-op when GPU particles are unavailable. */
export function createRotorWash(scene: Scene, biome: RotorWashBiome = 'desert'): RotorWash {
  let texture: DynamicTexture | undefined;
  let particles: GPUParticleSystem | undefined;
  try {
    if (!GPUParticleSystem.IsSupported) return createUnsupportedRotorWash();
    texture = createDustTexture(scene, biome);
    particles = createParticleSystem(scene, texture, biome);
    return new BabylonRotorWash(particles, texture);
  } catch {
    particles?.dispose(false);
    texture?.dispose();
    return createUnsupportedRotorWash();
  }
}

type CylinderEmitter = ReturnType<GPUParticleSystem['createCylinderEmitter']>;

class BabylonRotorWash implements RotorWash {
  readonly supported = true;
  readonly #particles: GPUParticleSystem;
  readonly #texture: DynamicTexture;
  readonly #emitterPosition = new Vector3(0, -1_000, 0);
  readonly #cylinder: CylinderEmitter;
  #emitting = false;
  #requiresReset = false;
  #disposed = false;

  constructor(particles: GPUParticleSystem, texture: DynamicTexture) {
    this.#particles = particles;
    this.#texture = texture;
    this.#particles.emitter = this.#emitterPosition;
    this.#cylinder = this.#particles.createCylinderEmitter(2, 0.12, 1, 0.18);
  }

  update(input: RotorWashUpdate): void {
    if (this.#disposed) return;
    if (input.active && this.#requiresReset) {
      this.#particles.reset();
      this.#requiresReset = false;
    }
    const horizontalSpeed = Math.hypot(input.flight.velocity.x, input.flight.velocity.z);
    const policy = rotorWashEmission({
      active: input.active,
      hoverActive: input.flight.hoverActive,
      surfaceAvailable: input.surfaceY !== undefined && Number.isFinite(input.surfaceY),
      clearance: input.clearance,
      horizontalSpeed,
      verticalSpeed: Math.abs(input.flight.velocity.y),
    });

    if (policy.emitRate === 0 || input.surfaceY === undefined) {
      if (!input.active) this.#stop();
      else if (this.#emitting) this.#particles.emitRate = 0;
      return;
    }

    this.#emitterPosition.set(input.flight.position.x, input.surfaceY + 0.12, input.flight.position.z);
    this.#cylinder.radius = policy.radius;
    this.#particles.emitRate = policy.emitRate;
    this.#particles.minEmitPower = policy.power * 0.55;
    this.#particles.maxEmitPower = policy.power;
    this.#particles.color1.a = policy.alpha;
    this.#particles.color2.a = policy.alpha * 0.58;
    if (!this.#emitting) {
      this.#particles.reset();
      this.#particles.start();
      this.#emitting = true;
    }
  }

  reset(): void {
    if (this.#disposed) return;
    this.#stop();
    this.#particles.reset();
    this.#requiresReset = false;
    this.#emitterPosition.set(0, -1_000, 0);
  }

  dispose(): void {
    if (this.#disposed) return;
    this.reset();
    this.#disposed = true;
    this.#particles.dispose(false);
    this.#texture.dispose();
  }

  #stop(): void {
    if (this.#emitting) {
      this.#particles.emitRate = 0;
      this.#particles.stop();
    }
    this.#emitting = false;
    this.#requiresReset = true;
  }
}

function createParticleSystem(
  scene: Scene,
  texture: DynamicTexture,
  biome: RotorWashBiome,
): GPUParticleSystem {
  const particles = new GPUParticleSystem(
    'rotor-wash',
    { capacity: PARTICLE_CAPACITY, randomTextureSize: 256 },
    scene,
  );
  try {
    const profile = rotorWashDustProfile(biome);
    particles.activeParticleCount = PARTICLE_CAPACITY;
    particles.particleTexture = texture;
    particles.emitRate = 0;
    particles.minLifeTime = 0.32;
    particles.maxLifeTime = 0.72;
    particles.minSize = 0.12;
    particles.maxSize = 0.5;
    particles.minEmitPower = 2;
    particles.maxEmitPower = 5;
    particles.gravity = new Vector3(0, 0.18, 0);
    particles.color1 = new Color4(...profile.color1);
    particles.color2 = new Color4(...profile.color2);
    particles.colorDead = new Color4(...profile.colorDead);
    particles.minAngularSpeed = -1.2;
    particles.maxAngularSpeed = 1.2;
    particles.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    return particles;
  } catch (error) {
    particles.dispose(false);
    throw error;
  }
}

function createDustTexture(scene: Scene, biome: RotorWashBiome): DynamicTexture {
  const texture = new DynamicTexture('rotor-wash-dust', { width: 48, height: 48 }, scene, false);
  try {
    const profile = rotorWashDustProfile(biome);
    texture.hasAlpha = true;
    const context = texture.getContext();
    const gradient = context.createRadialGradient(24, 24, 3, 24, 24, 22);
    for (const [offset, color] of profile.textureStops) gradient.addColorStop(offset, color);
    context.clearRect(0, 0, 48, 48);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 48, 48);
    texture.update();
    return texture;
  } catch (error) {
    texture.dispose();
    throw error;
  }
}

function createUnsupportedRotorWash(): RotorWash {
  return Object.freeze({
    supported: false,
    update: (): void => {},
    reset: (): void => {},
    dispose: (): void => {},
  });
}

function finiteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}
