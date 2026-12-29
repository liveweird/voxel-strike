import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { GPUParticleSystem } from '@babylonjs/core/Particles/gpuParticleSystem.js';
import '@babylonjs/core/Particles/webgl2ParticleSystem.js';
import '@babylonjs/core/Particles/particleSystemComponent.js';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem.js';
import type { Scene } from '@babylonjs/core/scene.js';
import {
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  type SceneryFireKind,
  type SortieEvent,
  type SortieSnapshot,
  type TypedProjectileWeaponKind,
  type WorldVector3,
} from '@voxel-strike/contracts';

import { setSegment } from './mesh-segment.js';
import { isMissileProjectile } from './missile-targeting.js';

const MAX_EXPLOSIONS = 8;
const MAX_IMPACTS = 20;
const MAX_TRACERS = 28;
const MAX_MUZZLES = 8;
// Four live rockets plus bounded headroom for draining exhaust.
const MAX_ROCKET_TRAILS = 8;
const MAX_WRECKS = 4;
const MAX_INFRASTRUCTURE_FIRES = 4;
const MAX_SCENERY_FIRES = 12;
const EXPLOSION_SECONDS = 0.42;
const IMPACT_SECONDS = 0.22;
const TRACER_SECONDS = 0.09;
const MUZZLE_SECONDS = 0.055;
const WRECK_SECONDS = 18;
const PARTICLE_SPEED = 1 / 60;
const BURST_SECONDS = 0.1;
const EXPLOSION_SMOKE_RATE = 1_250;
const EXPLOSION_SPARK_RATE = 840;

export type CombatEffectsMode = 'active' | 'paused' | 'terminal';
export type SurfaceHeightQuery = (x: number, z: number) => number | undefined;

export interface CombatEffectsDiagnostics {
  readonly supported: boolean;
  readonly activeExplosions: number;
  readonly activeImpacts: number;
  readonly activeTracers: number;
  readonly activeRocketTrails: number;
  readonly activeWrecks: number;
  readonly activeInfrastructureFires: number;
  readonly activeSceneryFires: number;
  readonly activeCountermeasureDecoys: number;
  readonly particleSystems: number;
  readonly activeParticles: number;
  readonly explosionParticles: number;
}

export interface CombatEffects {
  consumeFrame(snapshot: Readonly<SortieSnapshot>, events: readonly SortieEvent[]): void;
  update(
    frameSeconds: number,
    mode: CombatEffectsMode,
    renderedRocketPositions?: ReadonlyMap<string, Readonly<WorldVector3>>,
    renderedAerialWreckPositions?: ReadonlyMap<string, Readonly<WorldVector3>>,
  ): void;
  diagnostics(): CombatEffectsDiagnostics;
  dispose(): void;
}

interface TimedMesh {
  readonly mesh: Mesh;
  remaining: number;
  duration: number;
}

interface ImpactSlot extends TimedMesh {
  readonly rays: readonly Mesh[];
}

interface ExplosionSlot {
  readonly core: Mesh;
  smoke: GPUParticleSystem | undefined;
  sparks: GPUParticleSystem | undefined;
  remaining: number;
  particleRemaining: number;
  burstRemaining: number;
  scale: number;
}

interface TrailSlot {
  system: GPUParticleSystem | undefined;
  readonly emitter: Vector3;
  rocketId: string | undefined;
  remaining: number;
}

interface WreckSlot {
  fire: GPUParticleSystem | undefined;
  smoke: GPUParticleSystem | undefined;
  readonly emitter: Vector3;
  targetId: string | undefined;
  position: WorldVector3 | undefined;
  remaining: number;
}

interface InfrastructureFireSlot {
  readonly core: Mesh;
  readonly emitter: Vector3;
  readonly fire: GPUParticleSystem | undefined;
  readonly smoke: GPUParticleSystem | undefined;
}

interface SceneryFireSlot extends InfrastructureFireSlot {
  readonly kind: SceneryFireKind;
}

interface CountermeasureDecoySlot {
  readonly core: Mesh;
  readonly trails: readonly Mesh[];
  active: boolean;
}

interface ParticleResources {
  readonly scene: Scene;
  readonly glow: DynamicTexture;
  readonly smoke: DynamicTexture;
  readonly trails: readonly TrailSlot[];
  readonly wrecks: readonly WreckSlot[];
}

interface RocketSample {
  readonly position: WorldVector3;
  readonly velocity: WorldVector3;
  readonly kind: 'rocket' | TypedProjectileWeaponKind;
}

/** Scene-owned, bounded presentation for weapon traces, impacts, smoke, and wreck fire. */
export function createCombatEffects(
  scene: Scene,
  surfaceHeight: SurfaceHeightQuery,
  aerialIds: ReadonlySet<string> = new Set(),
): CombatEffects {
  return new BabylonCombatEffects(scene, surfaceHeight, aerialIds);
}

class BabylonCombatEffects implements CombatEffects {
  readonly #materials: readonly StandardMaterial[];
  readonly #tracerMaterials: Readonly<
    Record<'default' | 'machine-gun' | 'autocannon' | 'tank-shell', StandardMaterial>
  >;
  readonly #impactMaterials: Readonly<Record<'default' | 'mortar' | 'missile', StandardMaterial>>;
  readonly #explosions: readonly ExplosionSlot[];
  readonly #impacts: readonly ImpactSlot[];
  readonly #tracers: readonly TimedMesh[];
  readonly #muzzles: readonly TimedMesh[];
  readonly #particles?: ParticleResources;
  readonly #surfaceHeight: SurfaceHeightQuery;
  readonly #rocketPositions = new Map<string, RocketSample>();
  readonly #infrastructureFires = new Map<string, InfrastructureFireSlot>();
  readonly #sceneryFires = new Map<string, SceneryFireSlot>();
  readonly #countermeasureDecoy: CountermeasureDecoySlot;
  #explosionCursor = 0;
  #impactCursor = 0;
  #tracerCursor = 0;
  #muzzleCursor = 0;
  #wreckCursor = 0;
  #disposed = false;

  constructor(
    private readonly scene: Scene,
    surfaceHeight: SurfaceHeightQuery,
    private readonly aerialIds: ReadonlySet<string>,
  ) {
    this.#surfaceHeight = surfaceHeight;
    const coreMaterial = material(scene, 'combat-effect-core', '#fff0ad', '#ff9b2f', 0.95);
    const impactMaterial = material(scene, 'combat-effect-impact', '#ffe49a', '#ff8b2e', 0.9);
    const tracerMaterial = material(scene, 'combat-effect-tracer', '#ffeab5', '#ffb33f', 0.92);
    const machineGunMaterial = material(scene, 'combat-effect-machine-gun', '#ffe3a3', '#ffb34e', 0.9);
    const autocannonMaterial = material(scene, 'combat-effect-autocannon', '#ffbd62', '#ff6b22', 0.95);
    const tankShellMaterial = material(scene, 'combat-effect-tank-shell', '#fff2ca', '#ff9d38', 0.96);
    const mortarMaterial = material(scene, 'combat-effect-mortar', '#ffca76', '#ff6b26', 0.92);
    const missileMaterial = material(scene, 'combat-effect-missile', '#fff0bd', '#ff7b28', 0.96);
    const countermeasureMaterial = material(scene, 'combat-effect-countermeasure', '#fffbe6', '#ff6f32', 1);
    this.#materials = [
      coreMaterial,
      impactMaterial,
      tracerMaterial,
      machineGunMaterial,
      autocannonMaterial,
      tankShellMaterial,
      mortarMaterial,
      missileMaterial,
      countermeasureMaterial,
    ];
    this.#tracerMaterials = {
      default: tracerMaterial,
      'machine-gun': machineGunMaterial,
      autocannon: autocannonMaterial,
      'tank-shell': tankShellMaterial,
    };
    this.#impactMaterials = { default: impactMaterial, mortar: mortarMaterial, missile: missileMaterial };
    this.#explosions = Array.from({ length: MAX_EXPLOSIONS }, (_, index) => {
      const core = CreateSphere(`combat-explosion-core-${index}`, { diameter: 2.05, segments: 8 }, scene);
      core.material = coreMaterial;
      prepareTransient(core);
      return {
        core,
        smoke: undefined,
        sparks: undefined,
        remaining: 0,
        particleRemaining: 0,
        burstRemaining: 0,
        scale: 1,
      };
    });
    this.#impacts = Array.from({ length: MAX_IMPACTS }, (_, index) => {
      const mesh = CreateSphere(`combat-hit-flash-${index}`, { diameter: 0.55, segments: 6 }, scene);
      mesh.material = impactMaterial;
      prepareTransient(mesh);
      const rays = Array.from({ length: 4 }, (__, rayIndex) => {
        const ray = CreateBox(
          `combat-hit-spark-${index}-${rayIndex}`,
          { width: 0.035, height: 0.035, depth: 0.75 },
          scene,
        );
        ray.material = impactMaterial;
        prepareTransient(ray);
        return ray;
      });
      return { mesh, rays, remaining: 0, duration: IMPACT_SECONDS };
    });
    this.#tracers = Array.from({ length: MAX_TRACERS }, (_, index) => {
      const mesh = CreateBox(
        `combat-effect-tracer-${index}`,
        { width: 0.045, height: 0.045, depth: 1 },
        scene,
      );
      mesh.material = tracerMaterial;
      prepareTransient(mesh);
      return { mesh, remaining: 0, duration: TRACER_SECONDS };
    });
    this.#muzzles = Array.from({ length: MAX_MUZZLES }, (_, index) => {
      const mesh = CreateSphere(`combat-muzzle-flash-${index}`, { diameter: 0.3, segments: 5 }, scene);
      mesh.material = tracerMaterial;
      prepareTransient(mesh);
      return { mesh, remaining: 0, duration: MUZZLE_SECONDS };
    });
    this.#particles = createParticleResources(scene);
    const decoyCore = CreateSphere('combat-countermeasure-decoy', { diameter: 0.48, segments: 6 }, scene);
    decoyCore.material = countermeasureMaterial;
    prepareTransient(decoyCore);
    const decoyTrails = Array.from({ length: 4 }, (_, index) => {
      const trail = CreateBox(
        `combat-countermeasure-trail-${index}`,
        { width: 0.055, height: 0.055, depth: 1 },
        scene,
      );
      trail.material = countermeasureMaterial;
      prepareTransient(trail);
      return trail;
    });
    this.#countermeasureDecoy = { core: decoyCore, trails: decoyTrails, active: false };
  }

  consumeFrame(snapshot: Readonly<SortieSnapshot>, events: readonly SortieEvent[]): void {
    if (this.#disposed) return;
    this.#rocketPositions.clear();
    for (const projectile of snapshot.combat.projectiles) {
      if (projectile.kind === 'rocket' || isMissileProjectile(projectile.kind)) {
        this.#rocketPositions.set(projectile.id, {
          position: { ...projectile.position },
          velocity: { ...projectile.velocity },
          kind: projectile.kind,
        });
      }
    }

    this.#syncInfrastructureFires(snapshot);
    this.#syncSceneryFires(snapshot);
    this.#syncCountermeasureDecoy(snapshot);

    const impactByWeapon = new Map<string, Extract<SortieEvent, { type: 'impact' }>>();
    for (const event of events) {
      if (event.type === 'impact' && !impactByWeapon.has(event.weapon)) {
        impactByWeapon.set(event.weapon, event);
      }
    }

    for (const event of events) {
      switch (event.type) {
        case 'weapon-fired': {
          this.#activateMuzzle(event.origin);
          if (event.weapon === 'rocket' || isMissileProjectile(event.weapon) || event.weapon === 'mortar')
            break;
          const maximum =
            event.weapon === 'cannon'
              ? 11
              : event.weapon === 'machine-gun'
                ? 2.4
                : event.weapon === 'autocannon'
                  ? 4.5
                  : event.weapon === 'tank-shell'
                    ? 7
                    : 3.5;
          const impact = event.weapon === 'cannon' ? impactByWeapon.get('cannon') : undefined;
          const end = impact ? impact.position : addScaled(event.origin, event.direction, maximum);
          this.#activateTracer(event.origin, limitSegment(event.origin, end, maximum), event.weapon);
          break;
        }
        case 'impact':
          if (event.weapon === 'rocket') {
            this.#activateExplosion(event.position, event.normal);
          } else if (isMissileProjectile(event.weapon)) {
            this.#activateExplosion(event.position, event.normal);
            this.#activateImpact(event.position, event.normal, 'missile');
          } else if (event.weapon === 'mortar') {
            this.#activateExplosion(event.position, event.normal);
            this.#activateImpact(event.position, event.normal, 'mortar');
          } else {
            this.#activateImpact(event.position, event.normal);
          }
          break;
        case 'infrastructure-detonated':
          this.#activateExplosion(event.position, { x: 0, y: 1, z: 0 }, Math.min(2, event.radius / 3.5));
          break;
        case 'actor-destroyed': {
          if (event.targetId === snapshot.combat.flight.playerId) {
            this.#activateExplosion(snapshot.combat.flight.position, { x: 0, y: 1, z: 0 });
          } else {
            const threat = snapshot.combat.threats.find(({ id }) => id === event.targetId);
            if (threat) {
              if (this.aerialIds.has(event.targetId))
                this.#activateExplosion(threat.position, { x: 0, y: 1, z: 0 });
              this.#activateWreck(event.targetId, threat.position);
            }
          }
          break;
        }
        default:
          break;
      }
    }
  }

  update(
    frameSeconds: number,
    mode: CombatEffectsMode,
    renderedRocketPositions?: ReadonlyMap<string, Readonly<WorldVector3>>,
    renderedAerialWreckPositions?: ReadonlyMap<string, Readonly<WorldVector3>>,
  ): void {
    if (this.#disposed) return;
    const paused = mode === 'paused';
    const showDecoy = this.#countermeasureDecoy.active && mode !== 'terminal';
    this.#countermeasureDecoy.core.setEnabled(showDecoy);
    for (const trail of this.#countermeasureDecoy.trails) trail.setEnabled(showDecoy);
    const delta = paused || !Number.isFinite(frameSeconds) ? 0 : clamp(frameSeconds, 0, 0.1);
    this.#updateParticles(delta, mode, renderedRocketPositions);
    if (delta === 0) return;
    for (const slot of this.#tracers) updateTimedMesh(slot, delta, false);
    for (const slot of this.#muzzles) updateTimedMesh(slot, delta, false);
    for (const slot of this.#impacts) {
      const active = updateTimedMesh(slot, delta, true);
      for (const ray of slot.rays) {
        ray.visibility = slot.mesh.visibility;
        if (!active) ray.setEnabled(false);
      }
    }
    for (const slot of this.#explosions) updateExplosion(slot, delta);
    for (const slot of this.#particles?.wrecks ?? []) {
      if (slot.remaining <= 0 || !slot.position) continue;
      slot.remaining = Math.max(0, slot.remaining - delta);
      if (slot.targetId !== undefined && this.aerialIds.has(slot.targetId)) {
        const rendered = renderedAerialWreckPositions?.get(slot.targetId) ?? slot.position;
        slot.emitter.set(rendered.x, rendered.y + 0.3, rendered.z);
      } else {
        const ground = this.#surfaceHeight(slot.position.x, slot.position.z);
        slot.emitter.set(slot.position.x, (ground ?? slot.position.y) + 0.3, slot.position.z);
      }
      if (slot.remaining === 0) {
        disposeSystem(slot.fire);
        disposeSystem(slot.smoke);
        slot.fire = undefined;
        slot.smoke = undefined;
        slot.targetId = undefined;
        slot.position = undefined;
      }
    }
  }

  diagnostics(): CombatEffectsDiagnostics {
    if (this.#disposed) {
      return Object.freeze({
        supported: false,
        activeExplosions: 0,
        activeImpacts: 0,
        activeTracers: 0,
        activeRocketTrails: 0,
        activeWrecks: 0,
        activeInfrastructureFires: 0,
        activeSceneryFires: 0,
        activeCountermeasureDecoys: 0,
        particleSystems: 0,
        activeParticles: 0,
        explosionParticles: 0,
      });
    }
    const systems = this.#particles
      ? [
          ...particleSystems(this.#explosions, this.#particles),
          ...[...this.#infrastructureFires.values()]
            .flatMap(({ fire, smoke }) => [fire, smoke])
            .filter((system): system is GPUParticleSystem => system !== undefined),
          ...[...this.#sceneryFires.values()]
            .flatMap(({ fire, smoke }) => [fire, smoke])
            .filter((system): system is GPUParticleSystem => system !== undefined),
        ]
      : [];
    return Object.freeze({
      supported: this.#particles !== undefined,
      activeExplosions: this.#explosions.filter(({ remaining }) => remaining > 0).length,
      activeImpacts: this.#impacts.filter(({ remaining }) => remaining > 0).length,
      activeTracers: this.#tracers.filter(({ remaining }) => remaining > 0).length,
      activeRocketTrails:
        this.#particles?.trails.filter(({ rocketId }) => rocketId !== undefined).length ?? 0,
      activeWrecks: this.#particles?.wrecks.filter(({ remaining }) => remaining > 0).length ?? 0,
      activeInfrastructureFires: this.#infrastructureFires.size,
      activeSceneryFires: this.#sceneryFires.size,
      activeCountermeasureDecoys: Number(this.#countermeasureDecoy.core.isEnabled()),
      particleSystems: systems.length,
      activeParticles: systems.reduce((count, system) => count + system.getActiveCount(), 0),
      explosionParticles: this.#explosions.reduce(
        (count, slot) => count + (slot.smoke?.getActiveCount() ?? 0) + (slot.sparks?.getActiveCount() ?? 0),
        0,
      ),
    });
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    for (const slot of this.#explosions) {
      disposeSystem(slot.smoke);
      disposeSystem(slot.sparks);
      slot.core.dispose();
    }
    for (const slot of this.#impacts) {
      slot.mesh.dispose();
      for (const ray of slot.rays) ray.dispose();
    }
    for (const slot of this.#tracers) slot.mesh.dispose();
    for (const slot of this.#muzzles) slot.mesh.dispose();
    if (this.#particles) {
      for (const slot of this.#particles.trails) disposeSystem(slot.system);
      for (const slot of this.#particles.wrecks) {
        disposeSystem(slot.fire);
        disposeSystem(slot.smoke);
      }
      this.#particles.glow.dispose();
      this.#particles.smoke.dispose();
    }
    for (const fire of this.#infrastructureFires.values()) this.#disposeInfrastructureFire(fire);
    this.#infrastructureFires.clear();
    for (const fire of this.#sceneryFires.values()) this.#disposeInfrastructureFire(fire);
    this.#sceneryFires.clear();
    this.#countermeasureDecoy.core.dispose();
    for (const trail of this.#countermeasureDecoy.trails) trail.dispose();
    for (const value of this.#materials) value.dispose();
    this.#rocketPositions.clear();
  }

  #activateTracer(
    start: Readonly<WorldVector3>,
    end: Readonly<WorldVector3>,
    weapon: Extract<SortieEvent, { type: 'weapon-fired' }>['weapon'],
  ): void {
    const slot = this.#tracers[this.#tracerCursor++ % this.#tracers.length];
    if (!slot) return;
    const style =
      weapon === 'machine-gun' || weapon === 'autocannon' || weapon === 'tank-shell' ? weapon : 'default';
    slot.mesh.material = this.#tracerMaterials[style];
    setSegment(slot.mesh, start, end);
    const width =
      weapon === 'machine-gun' ? 0.55 : weapon === 'autocannon' ? 1.25 : weapon === 'tank-shell' ? 1.6 : 1;
    slot.mesh.scaling.x = width;
    slot.mesh.scaling.y = width;
    slot.duration =
      weapon === 'machine-gun'
        ? 0.045
        : weapon === 'autocannon'
          ? 0.07
          : weapon === 'tank-shell'
            ? 0.11
            : TRACER_SECONDS;
    slot.remaining = slot.duration;
    slot.mesh.visibility = 1;
    slot.mesh.setEnabled(true);
  }

  #activateMuzzle(position: Readonly<WorldVector3>): void {
    const slot = this.#muzzles[this.#muzzleCursor++ % this.#muzzles.length];
    if (!slot) return;
    slot.mesh.position.copyFromFloats(position.x, position.y, position.z);
    slot.mesh.scaling.setAll(1);
    slot.mesh.visibility = 1;
    slot.mesh.setEnabled(true);
    slot.remaining = slot.duration;
  }

  #activateImpact(
    position: Readonly<WorldVector3>,
    normal: Readonly<WorldVector3>,
    style: 'default' | 'mortar' | 'missile' = 'default',
  ): void {
    const slot = this.#impacts[this.#impactCursor++ % this.#impacts.length];
    if (!slot) return;
    slot.mesh.position.copyFromFloats(position.x, position.y, position.z);
    slot.mesh.material = this.#impactMaterials[style];
    for (const ray of slot.rays) ray.material = this.#impactMaterials[style];
    slot.mesh.scaling.setAll(0.35);
    slot.mesh.visibility = 1;
    slot.mesh.setEnabled(true);
    slot.remaining = slot.duration;
    const directions = sparkDirections(normal);
    for (let index = 0; index < slot.rays.length; index += 1) {
      const direction = directions[index];
      const ray = slot.rays[index];
      if (!ray || !direction) continue;
      setSegment(ray, position, addScaled(position, direction, 0.8));
      ray.visibility = 0.9;
      ray.setEnabled(true);
    }
  }

  #activateExplosion(position: Readonly<WorldVector3>, normal: Readonly<WorldVector3>, scale = 1): void {
    const slot = this.#explosions[this.#explosionCursor++ % this.#explosions.length];
    if (!slot) return;
    const center = addScaled(position, normalized(normal), 0.45);
    slot.core.position.copyFromFloats(center.x, center.y, center.z);
    slot.scale = scale;
    slot.core.scaling.setAll(0.75 * scale);
    slot.core.visibility = 1;
    slot.core.setEnabled(true);
    slot.remaining = EXPLOSION_SECONDS;
    slot.particleRemaining = 2.6;
    slot.burstRemaining = BURST_SECONDS;
    if (this.#particles) {
      disposeSystem(slot.smoke);
      disposeSystem(slot.sparks);
      slot.smoke = smokeBurst(this.#particles.scene, this.#particles.smoke, 'combat-explosion-smoke');
      slot.sparks = sparkBurst(this.#particles.scene, this.#particles.glow, 'combat-explosion-sparks');
      for (const system of [slot.smoke, slot.sparks]) {
        system.minSize *= scale;
        system.maxSize *= scale;
        system.minEmitPower *= scale;
        system.maxEmitPower *= scale;
      }
    }
    startBurst(slot.smoke, center, EXPLOSION_SMOKE_RATE);
    startDirectedBurst(slot.sparks, center, normal, EXPLOSION_SPARK_RATE);
  }

  #syncInfrastructureFires(snapshot: Readonly<SortieSnapshot>): void {
    if (
      snapshot.combat.formatVersion !== EXPLOSIVE_COMBAT_FORMAT_VERSION &&
      this.#infrastructureFires.size === 0
    )
      return;
    const burning =
      snapshot.combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION
        ? snapshot.combat.explosives
            .filter(({ status }) => status === 'burning')
            .slice(0, MAX_INFRASTRUCTURE_FIRES)
        : [];
    const activeIds = new Set(burning.map(({ id }) => id));
    for (const [id, slot] of this.#infrastructureFires) {
      if (activeIds.has(id)) continue;
      this.#disposeInfrastructureFire(slot);
      this.#infrastructureFires.delete(id);
    }
    for (const prop of burning) {
      let slot = this.#infrastructureFires.get(prop.id);
      if (!slot) {
        const core = CreateSphere(
          `infrastructure-fire-${prop.id}`,
          { diameter: 0.6, segments: 6 },
          this.scene,
        );
        core.material = this.#explosions[0]!.core.material;
        prepareTransient(core);
        core.setEnabled(true);
        const emitter = new Vector3();
        const fire = this.#particles
          ? wreckFire(this.scene, this.#particles.glow, `infrastructure-flame-${prop.id}`, emitter)
          : undefined;
        const smoke = this.#particles
          ? wreckSmokeSystem(this.scene, this.#particles.smoke, `infrastructure-smoke-${prop.id}`, emitter)
          : undefined;
        fire?.start();
        smoke?.start();
        slot = { core, emitter, fire, smoke };
        this.#infrastructureFires.set(prop.id, slot);
      }
      const { x, y, z } = prop.position;
      const top = this.#surfaceHeight(x, z) ?? y;
      slot.emitter.set(x, Math.max(y, top) + 0.25, z);
      slot.core.position.copyFrom(slot.emitter);
      const pulse = 0.8 + 0.2 * Math.sin(snapshot.combat.tick * 0.35);
      slot.core.scaling.set(pulse, 1.5 * pulse, pulse);
      slot.core.visibility = 0.85;
    }
  }

  #disposeInfrastructureFire(slot: InfrastructureFireSlot): void {
    disposeSystem(slot.fire);
    disposeSystem(slot.smoke);
    slot.core.dispose();
  }

  #syncSceneryFires(snapshot: Readonly<SortieSnapshot>): void {
    const burning =
      snapshot.combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION && 'sceneryFires' in snapshot.combat
        ? (snapshot.combat.sceneryFires ?? []).slice(0, MAX_SCENERY_FIRES)
        : [];
    const activeIds = new Set(burning.map(({ id }) => id));
    for (const [id, slot] of this.#sceneryFires) {
      if (activeIds.has(id)) continue;
      this.#disposeInfrastructureFire(slot);
      this.#sceneryFires.delete(id);
    }
    for (const prop of burning) {
      let slot = this.#sceneryFires.get(prop.id);
      if (!slot) {
        const diameter = prop.kind === 'timber' ? 0.48 : 0.38;
        const core = CreateSphere(`scenery-fire-${prop.id}`, { diameter, segments: 6 }, this.scene);
        core.material = this.#explosions[0]!.core.material;
        prepareTransient(core);
        core.setEnabled(true);
        const emitter = new Vector3();
        const fire = this.#particles
          ? sceneryFireSystem(this.scene, this.#particles.glow, `scenery-flame-${prop.id}`, emitter)
          : undefined;
        const smoke = this.#particles
          ? scenerySmokeSystem(this.scene, this.#particles.smoke, `scenery-smoke-${prop.id}`, emitter)
          : undefined;
        fire?.start();
        smoke?.start();
        slot = { core, emitter, fire, smoke, kind: prop.kind };
        this.#sceneryFires.set(prop.id, slot);
      }
      const { x, y, z } = prop.position;
      slot.emitter.set(x, y, z);
      slot.core.position.copyFrom(slot.emitter);
      const pulse = 0.82 + 0.18 * Math.sin(snapshot.combat.tick * 0.41 + prop.id.length);
      const width = slot.kind === 'timber' ? 1 : 0.82;
      slot.core.scaling.set(width * pulse, 1.65 * pulse, width * pulse);
      slot.core.visibility = 0.9;
    }
  }

  #syncCountermeasureDecoy(snapshot: Readonly<SortieSnapshot>): void {
    const decoy =
      snapshot.combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION
        ? snapshot.combat.countermeasures?.decoy
        : undefined;
    const active = decoy !== null && decoy !== undefined;
    this.#countermeasureDecoy.active = active;
    this.#countermeasureDecoy.core.setEnabled(active);
    for (const trail of this.#countermeasureDecoy.trails) trail.setEnabled(active);
    if (!decoy) return;

    const origin = decoy.position;
    this.#countermeasureDecoy.core.position.copyFromFloats(origin.x, origin.y, origin.z);
    const pulse = 0.9 + 0.1 * Math.sin(snapshot.combat.tick * 0.8);
    this.#countermeasureDecoy.core.scaling.setAll(pulse);
    this.#countermeasureDecoy.core.visibility = 1;
    const phase = decoy.deployedAtTick * 0.73;
    for (let index = 0; index < this.#countermeasureDecoy.trails.length; index += 1) {
      const trail = this.#countermeasureDecoy.trails[index];
      if (!trail) continue;
      const angle = phase + (index * Math.PI) / 2;
      const length = 1.15 + index * 0.16;
      const end = {
        x: origin.x - Math.cos(angle) * length,
        y: origin.y - 0.32 - index * 0.09,
        z: origin.z - Math.sin(angle) * length,
      };
      setSegment(trail, origin, end);
      trail.visibility = 0.92 - index * 0.08;
    }
  }

  #activateWreck(targetId: string, position: Readonly<WorldVector3>): void {
    if (!this.#particles) return;
    const slot = this.#particles.wrecks[this.#wreckCursor++ % this.#particles.wrecks.length];
    if (!slot) return;
    slot.targetId = targetId;
    slot.position = { ...position };
    slot.remaining = WRECK_SECONDS;
    slot.emitter.set(position.x, position.y + 0.3, position.z);
    disposeSystem(slot.fire);
    disposeSystem(slot.smoke);
    slot.fire = wreckFire(this.#particles.scene, this.#particles.glow, 'combat-wreck-fire', slot.emitter);
    slot.smoke = wreckSmokeSystem(
      this.#particles.scene,
      this.#particles.smoke,
      'combat-wreck-smoke',
      slot.emitter,
    );
    slot.fire.start();
    slot.smoke.start();
  }

  #updateParticles(
    delta: number,
    mode: CombatEffectsMode,
    renderedRocketPositions?: ReadonlyMap<string, Readonly<WorldVector3>>,
  ): void {
    if (!this.#particles) return;
    const paused = mode === 'paused';
    for (const slot of this.#explosions) {
      setPaused(slot.smoke, paused);
      setPaused(slot.sparks, paused);
      // A lazy particle system may need several render frames to compile its shaders.
      // Preserve the short emission interval until both systems can actually render.
      const emitting =
        !paused && slot.burstRemaining > 0 && Boolean(slot.smoke?.isReady() && slot.sparks?.isReady());
      setBurstEmission(slot.smoke, emitting, EXPLOSION_SMOKE_RATE);
      setBurstEmission(slot.sparks, emitting, EXPLOSION_SPARK_RATE);
      if (delta <= 0 || slot.particleRemaining <= 0) continue;
      if (emitting) slot.burstRemaining = Math.max(0, slot.burstRemaining - delta);
      slot.particleRemaining = Math.max(0, slot.particleRemaining - delta);
      if (slot.particleRemaining === 0) {
        disposeSystem(slot.smoke);
        disposeSystem(slot.sparks);
        slot.smoke = undefined;
        slot.sparks = undefined;
      }
    }
    for (const slot of this.#particles.wrecks) {
      setPaused(slot.fire, paused);
      setPaused(slot.smoke, paused);
      if (slot.fire) {
        slot.fire.emitRate = mode !== 'active' ? 0 : slot.remaining > WRECK_SECONDS - 4 ? 72 : 18;
      }
      if (slot.smoke) slot.smoke.emitRate = mode === 'active' && slot.remaining > 1 ? 64 : 0;
    }
    for (const slot of this.#infrastructureFires.values()) {
      setPaused(slot.fire, paused);
      setPaused(slot.smoke, paused);
      if (slot.fire) slot.fire.emitRate = mode === 'active' ? 100 : 0;
      if (slot.smoke) slot.smoke.emitRate = mode === 'active' ? 90 : 0;
    }
    for (const slot of this.#sceneryFires.values()) {
      setPaused(slot.fire, paused);
      setPaused(slot.smoke, paused);
      if (slot.fire) slot.fire.emitRate = mode === 'active' ? 32 : 0;
      if (slot.smoke) slot.smoke.emitRate = mode === 'active' ? 22 : 0;
    }
    if (paused) {
      for (const slot of this.#particles.trails) {
        setPaused(slot.system, true);
        if (slot.system) slot.system.emitRate = 0;
      }
      return;
    }
    const activeIds = mode === 'terminal' ? new Set<string>() : new Set(this.#rocketPositions.keys());
    for (const [id, authoritative] of this.#rocketPositions) {
      if (!activeIds.has(id)) continue;
      let slot = this.#particles.trails.find((candidate) => candidate.rocketId === id);
      if (!slot) slot = this.#particles.trails.find((candidate) => candidate.system === undefined);
      if (!slot) continue;
      if (slot.rocketId === undefined) {
        slot.rocketId = id;
        slot.system = rocketTrail(
          this.#particles.scene,
          this.#particles.smoke,
          `combat-rocket-trail-${id}`,
          slot.emitter,
          authoritative.kind,
        );
        slot.remaining = 0;
        slot.system.start();
      }
      const system = slot.system;
      if (!system) continue;
      const position = renderedRocketPositions?.get(id) ?? authoritative.position;
      const velocity = normalized(authoritative.velocity);
      slot.emitter.set(
        position.x - velocity.x * 0.35,
        position.y - velocity.y * 0.35,
        position.z - velocity.z * 0.35,
      );
      system.updateSpeed = paused ? 0 : PARTICLE_SPEED;
      system.emitRate = paused
        ? 0
        : authoritative.kind === 'manpad'
          ? 95
          : authoritative.kind === 'sam'
            ? 210
            : 150;
    }
    for (const slot of this.#particles.trails) {
      // A detached exhaust trail must resume fading after a paused frame as well.
      setPaused(slot.system, false);
      if (slot.rocketId && !activeIds.has(slot.rocketId)) {
        if (slot.system) slot.system.emitRate = 0;
        slot.rocketId = undefined;
        slot.remaining = 0.75;
      } else if (!slot.rocketId && slot.system) {
        slot.remaining = Math.max(0, slot.remaining - delta);
        if (slot.remaining === 0) {
          disposeSystem(slot.system);
          slot.system = undefined;
        }
      }
    }
  }
}

function createParticleResources(scene: Scene): ParticleResources | undefined {
  if (!GPUParticleSystem.IsSupported) return undefined;
  let glow: DynamicTexture | undefined;
  let smoke: DynamicTexture | undefined;
  try {
    glow = radialTexture(scene, 'combat-glow-texture', [
      [0, 'rgba(255,255,225,1)'],
      [0.35, 'rgba(255,170,55,.9)'],
      [1, 'rgba(255,70,12,0)'],
    ]);
    smoke = radialTexture(scene, 'combat-smoke-texture', [
      [0, 'rgba(255,255,255,.7)'],
      [0.45, 'rgba(248,244,238,.42)'],
      [0.78, 'rgba(237,228,218,.14)'],
      [1, 'rgba(232,222,210,0)'],
    ]);
    const trails = Array.from({ length: MAX_ROCKET_TRAILS }, () => {
      const emitter = new Vector3(0, -1_000, 0);
      return { emitter, system: undefined, rocketId: undefined, remaining: 0 };
    });
    const wrecks = Array.from({ length: MAX_WRECKS }, () => {
      const emitter = new Vector3(0, -1_000, 0);
      return {
        emitter,
        fire: undefined,
        smoke: undefined,
        targetId: undefined,
        position: undefined,
        remaining: 0,
      };
    });
    return { scene, glow, smoke, trails, wrecks };
  } catch {
    glow?.dispose();
    smoke?.dispose();
    return undefined;
  }
}

function smokeBurst(scene: Scene, texture: DynamicTexture, name: string): GPUParticleSystem {
  const system = particleSystem(scene, texture, name, 1_024);
  system.minLifeTime = 0.8;
  system.maxLifeTime = 2.5;
  system.minSize = 0.45;
  system.maxSize = 2.5;
  system.minEmitPower = 2;
  system.maxEmitPower = 6.5;
  system.gravity = new Vector3(0, 1.8, 0);
  system.direction1 = new Vector3(-1, 0.35, -1);
  system.direction2 = new Vector3(1, 1.4, 1);
  system.color1 = new Color4(0.27, 0.25, 0.23, 0.57);
  system.color2 = new Color4(0.46, 0.39, 0.33, 0.38);
  system.colorDead = new Color4(0.48, 0.43, 0.37, 0);
  return system;
}

function sparkBurst(scene: Scene, texture: DynamicTexture, name: string): GPUParticleSystem {
  const system = particleSystem(scene, texture, name, 256);
  system.minLifeTime = 0.18;
  system.maxLifeTime = 0.55;
  system.minSize = 0.12;
  system.maxSize = 0.58;
  system.minEmitPower = 4;
  system.maxEmitPower = 13;
  system.gravity = new Vector3(0, -11, 0);
  system.color1 = new Color4(1, 0.9, 0.5, 1);
  system.color2 = new Color4(1, 0.28, 0.04, 0.85);
  system.colorDead = new Color4(0.5, 0.05, 0, 0);
  system.blendMode = ParticleSystem.BLENDMODE_ADD;
  return system;
}

function rocketTrail(
  scene: Scene,
  smoke: DynamicTexture,
  name: string,
  emitter: Vector3,
  kind: RocketSample['kind'],
): GPUParticleSystem {
  const system = particleSystem(scene, smoke, name, 384);
  system.emitter = emitter;
  system.emitRate = 160;
  system.minLifeTime = 0.18;
  system.maxLifeTime = 0.7;
  system.minSize = 0.32;
  system.maxSize = 0.9;
  system.minEmitPower = 0.05;
  system.maxEmitPower = 0.35;
  system.direction1 = new Vector3(-0.2, -0.05, -0.2);
  system.direction2 = new Vector3(0.2, 0.25, 0.2);
  system.color1 = new Color4(0.96, 0.88, 0.76, 0.65);
  system.color2 = new Color4(0.74, 0.68, 0.58, 0.4);
  system.colorDead = new Color4(0.75, 0.68, 0.6, 0);
  if (kind === 'manpad') {
    system.minLifeTime = 0.12;
    system.maxLifeTime = 0.42;
    system.minSize = 0.18;
    system.maxSize = 0.52;
  } else if (kind === 'sam') {
    system.minLifeTime = 0.28;
    system.maxLifeTime = 0.9;
    system.minSize = 0.42;
    system.maxSize = 1.15;
  } else if (kind === 'air-to-air-missile') {
    system.minLifeTime = 0.12;
    system.maxLifeTime = 0.55;
    system.minSize = 0.14;
    system.maxSize = 0.48;
    system.direction1 = new Vector3(-0.08, -0.02, -0.08);
    system.direction2 = new Vector3(0.08, 0.12, 0.08);
    system.color1 = new Color4(1, 0.82, 0.38, 0.85);
    system.color2 = new Color4(0.92, 0.5, 0.18, 0.45);
  } else if (kind === 'air-to-ground-missile') {
    system.minSize = 0.24;
    system.maxSize = 0.72;
    system.color1 = new Color4(1, 0.68, 0.36, 0.78);
  }
  return system;
}

function wreckFire(scene: Scene, texture: DynamicTexture, name: string, emitter: Vector3): GPUParticleSystem {
  const system = particleSystem(scene, texture, name, 512);
  system.emitter = emitter;
  system.emitRate = 0;
  system.minLifeTime = 0.22;
  system.maxLifeTime = 0.7;
  system.minSize = 0.18;
  system.maxSize = 0.75;
  system.minEmitPower = 0.8;
  system.maxEmitPower = 2.5;
  system.direction1 = new Vector3(-0.35, 0.8, -0.35);
  system.direction2 = new Vector3(0.35, 1.5, 0.35);
  system.color1 = new Color4(1, 0.68, 0.12, 0.95);
  system.color2 = new Color4(1, 0.12, 0.02, 0.78);
  system.colorDead = new Color4(0.25, 0.03, 0, 0);
  system.blendMode = ParticleSystem.BLENDMODE_ADD;
  return system;
}

function wreckSmokeSystem(
  scene: Scene,
  texture: DynamicTexture,
  name: string,
  emitter: Vector3,
): GPUParticleSystem {
  const system = particleSystem(scene, texture, name, 512);
  system.emitter = emitter;
  system.emitRate = 0;
  system.minLifeTime = 0.9;
  system.maxLifeTime = 2.4;
  system.minSize = 0.35;
  system.maxSize = 1.65;
  system.minEmitPower = 0.8;
  system.maxEmitPower = 2.4;
  system.direction1 = new Vector3(-0.25, 0.8, -0.25);
  system.direction2 = new Vector3(0.25, 1.4, 0.25);
  system.color1 = new Color4(0.25, 0.23, 0.22, 0.55);
  system.color2 = new Color4(0.4, 0.35, 0.31, 0.38);
  system.colorDead = new Color4(0.36, 0.32, 0.29, 0);
  return system;
}

function sceneryFireSystem(
  scene: Scene,
  texture: DynamicTexture,
  name: string,
  emitter: Vector3,
): GPUParticleSystem {
  const system = particleSystem(scene, texture, name, 128);
  system.emitter = emitter;
  system.emitRate = 0;
  system.minLifeTime = 0.18;
  system.maxLifeTime = 0.55;
  system.minSize = 0.1;
  system.maxSize = 0.58;
  system.minEmitPower = 0.45;
  system.maxEmitPower = 1.35;
  system.direction1 = new Vector3(-0.2, 0.55, -0.2);
  system.direction2 = new Vector3(0.2, 1.1, 0.2);
  system.color1 = new Color4(1, 0.74, 0.18, 0.95);
  system.color2 = new Color4(1, 0.18, 0.025, 0.76);
  system.colorDead = new Color4(0.28, 0.035, 0, 0);
  system.blendMode = ParticleSystem.BLENDMODE_ADD;
  return system;
}

function scenerySmokeSystem(
  scene: Scene,
  texture: DynamicTexture,
  name: string,
  emitter: Vector3,
): GPUParticleSystem {
  const system = particleSystem(scene, texture, name, 192);
  system.emitter = emitter;
  system.emitRate = 0;
  system.minLifeTime = 1.15;
  system.maxLifeTime = 2.45;
  system.minSize = 0.32;
  system.maxSize = 1.38;
  system.minEmitPower = 0.55;
  system.maxEmitPower = 1.5;
  system.direction1 = new Vector3(-0.2, 0.55, -0.2);
  system.direction2 = new Vector3(0.2, 1.1, 0.2);
  system.color1 = new Color4(0.19, 0.17, 0.15, 0.56);
  system.color2 = new Color4(0.37, 0.32, 0.28, 0.44);
  system.colorDead = new Color4(0.37, 0.33, 0.29, 0);
  return system;
}

function particleSystem(
  scene: Scene,
  texture: DynamicTexture,
  name: string,
  capacity: number,
): GPUParticleSystem {
  const system = new GPUParticleSystem(
    name,
    { capacity, randomTextureSize: 256, emitRateControl: true },
    scene,
  );
  system.activeParticleCount = capacity;
  system.particleTexture = texture;
  system.emitRate = 0;
  system.updateSpeed = PARTICLE_SPEED;
  system.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  return system;
}

function setPaused(system: GPUParticleSystem | undefined, paused: boolean): void {
  if (system) system.updateSpeed = paused ? 0 : PARTICLE_SPEED;
}

function disposeSystem(system: GPUParticleSystem | undefined): void {
  system?.dispose(false);
}

function particleSystems(
  explosions: readonly ExplosionSlot[],
  resources: ParticleResources,
): readonly GPUParticleSystem[] {
  return [
    ...explosions.flatMap(({ smoke, sparks }) => [smoke, sparks]),
    ...resources.trails.map(({ system }) => system),
    ...resources.wrecks.flatMap(({ fire, smoke }) => [fire, smoke]),
  ].filter((system): system is GPUParticleSystem => system !== undefined);
}

function startBurst(
  system: GPUParticleSystem | undefined,
  position: Readonly<WorldVector3>,
  rate: number,
): void {
  if (!system) return;
  system.emitter = new Vector3(position.x, position.y, position.z);
  system.reset();
  system.emitRate = rate;
  system.start();
}

function startDirectedBurst(
  system: GPUParticleSystem | undefined,
  position: Readonly<WorldVector3>,
  normal: Readonly<WorldVector3>,
  rate: number,
): void {
  if (!system) return;
  const direction = normalized(normal);
  system.direction1 = new Vector3(direction.x - 0.8, Math.max(0.2, direction.y), direction.z - 0.8);
  system.direction2 = new Vector3(direction.x + 0.8, direction.y + 1.2, direction.z + 0.8);
  startBurst(system, position, rate);
}

function setBurstEmission(system: GPUParticleSystem | undefined, emitting: boolean, rate: number): void {
  if (system) system.emitRate = emitting ? rate : 0;
}

function radialTexture(
  scene: Scene,
  name: string,
  stops: readonly (readonly [number, string])[],
): DynamicTexture {
  const texture = new DynamicTexture(name, { width: 48, height: 48 }, scene, false);
  texture.hasAlpha = true;
  const context = texture.getContext();
  const gradient = context.createRadialGradient(24, 24, 2, 24, 24, 23);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  context.clearRect(0, 0, 48, 48);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 48, 48);
  texture.update();
  return texture;
}

function material(
  scene: Scene,
  name: string,
  diffuse: string,
  emissive: string,
  alpha: number,
): StandardMaterial {
  const value = new StandardMaterial(name, scene);
  value.diffuseColor = Color3.FromHexString(diffuse);
  value.emissiveColor = Color3.FromHexString(emissive);
  value.specularColor = Color3.Black();
  value.alpha = alpha;
  value.disableLighting = true;
  value.backFaceCulling = false;
  return value;
}

function prepareTransient(mesh: Mesh): void {
  mesh.isPickable = false;
  mesh.visibility = 0;
  mesh.setEnabled(false);
}

function updateTimedMesh(slot: TimedMesh, delta: number, expand: boolean): boolean {
  if (slot.remaining <= 0) return false;
  slot.remaining = Math.max(0, slot.remaining - delta);
  if (slot.remaining === 0) {
    slot.mesh.visibility = 0;
    slot.mesh.setEnabled(false);
    return false;
  }
  const progress = 1 - slot.remaining / slot.duration;
  slot.mesh.visibility = 1 - progress;
  if (expand) slot.mesh.scaling.setAll(0.35 + progress * 1.2);
  return true;
}

function updateExplosion(slot: ExplosionSlot, delta: number): void {
  if (slot.remaining <= 0) return;
  slot.remaining = Math.max(0, slot.remaining - delta);
  if (slot.remaining === 0) {
    slot.core.visibility = 0;
    slot.core.setEnabled(false);
    return;
  }
  const progress = 1 - slot.remaining / EXPLOSION_SECONDS;
  slot.core.scaling.setAll((0.75 + progress * 1.65) * slot.scale);
  slot.core.visibility = Math.max(0, 1 - progress * 1.35);
}

function sparkDirections(normal: Readonly<WorldVector3>): readonly WorldVector3[] {
  const outward = normalized(normal);
  const tangent = normalized(
    Math.abs(outward.y) < 0.9 ? { x: -outward.z, y: 0, z: outward.x } : { x: 1, y: 0, z: 0 },
  );
  const bitangent = {
    x: outward.y * tangent.z - outward.z * tangent.y,
    y: outward.z * tangent.x - outward.x * tangent.z,
    z: outward.x * tangent.y - outward.y * tangent.x,
  };
  return [
    combined(outward, tangent, 0.75),
    combined(outward, tangent, -0.75),
    combined(outward, bitangent, 0.75),
    combined(outward, bitangent, -0.75),
  ];
}

function combined(a: Readonly<WorldVector3>, b: Readonly<WorldVector3>, scale: number): WorldVector3 {
  return normalized({ x: a.x + b.x * scale, y: a.y + b.y * scale, z: a.z + b.z * scale });
}

function normalized(vector: Readonly<WorldVector3>): WorldVector3 {
  const magnitude = Math.hypot(vector.x, vector.y, vector.z);
  if (!Number.isFinite(magnitude) || magnitude <= 0.0001) return { x: 0, y: 1, z: 0 };
  return { x: vector.x / magnitude, y: vector.y / magnitude, z: vector.z / magnitude };
}

function limitSegment(
  start: Readonly<WorldVector3>,
  end: Readonly<WorldVector3>,
  maximum: number,
): WorldVector3 {
  const delta = { x: end.x - start.x, y: end.y - start.y, z: end.z - start.z };
  const length = Math.hypot(delta.x, delta.y, delta.z);
  if (length <= maximum) return { ...end };
  return addScaled(start, delta, maximum / length);
}

function addScaled(
  start: Readonly<WorldVector3>,
  direction: Readonly<WorldVector3>,
  scale: number,
): WorldVector3 {
  return {
    x: start.x + direction.x * scale,
    y: start.y + direction.y * scale,
    z: start.z + direction.z * scale,
  };
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}
