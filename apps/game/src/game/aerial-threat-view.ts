import type { Material } from '@babylonjs/core/Materials/material.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { ThreatSnapshot, WorldVector3 } from '@voxel-strike/contracts';
import type { AirfieldResponseSnapshot, ThreatDefinition } from '@voxel-strike/simulation';
import { setSegment } from './mesh-segment';
import { enemyHelicopterVariant } from './enemy-aircraft';
import type { EnemyHelicopterAsset } from './models/enemy-helicopter-asset';

const CRASH_SECONDS = 1.3;
const WRECK_CLEARANCE = 1.1;

export function enemyHelicopterName(seed: number): string {
  return { 'mi-24': 'Mi-24 Hind', 'mi-28': 'Mi-28 Havoc', 'ka-50': 'Ka-50' }[enemyHelicopterVariant(seed)];
}

interface AerialMaterials {
  readonly burned: Material;
  readonly hostile: Material;
  readonly hostileBeam: Material;
  readonly impact: Material;
}

export interface AerialThreatView {
  readonly id: string;
  readonly shadowMeshes: readonly Mesh[];
  readonly wreckPosition: Readonly<WorldVector3> | undefined;
  muzzlePointAt(authoritativeCenter: Readonly<WorldVector3>): WorldVector3;
  flashDamage(): void;
  markDestroyed(): void;
  update(
    snapshot: ThreatSnapshot,
    delta: number,
    crashDelta: number,
    timeSeconds: number,
    airfieldResponse?: AirfieldResponseSnapshot,
  ): void;
  dispose(): void;
}

/** Presentation state for one airborne actor. Flight and death position come from the simulation. */
export function createAerialThreatView(
  scene: Scene,
  materials: AerialMaterials,
  threat: Pick<ThreatDefinition, 'id' | 'position' | 'aerial' | 'hostileWeapon'>,
  seed: number,
  surfaceHeight: (x: number, z: number) => number | undefined,
  asset: Pick<EnemyHelicopterAsset, 'variant' | 'instantiate'>,
): AerialThreatView {
  const variant = enemyHelicopterVariant(seed);
  if (asset.variant !== variant) {
    throw new Error(`The airborne threat ${threat.id} requires the ${variant} GLB.`);
  }
  const model = asset.instantiate(threat.id);
  const { root, body, weaponAnchor } = model;
  root.position.set(threat.position.x, threat.position.y, threat.position.z);
  const destination = threat.aerial?.waypoints[1];
  if (destination)
    root.rotation.y = Math.atan2(destination.x - threat.position.x, destination.z - threat.position.z);
  const beam = CreateBox(`aircraft-aim-${threat.id}`, { width: 0.055, height: 0.045, depth: 1 }, scene);
  beam.material = materials.hostileBeam;
  beam.isPickable = false;
  beam.setEnabled(false);
  const coil = CreateSphere(`aircraft-windup-${threat.id}`, { diameter: 0.38, segments: 6 }, scene);
  coil.parent = weaponAnchor;
  coil.material = materials.hostile;
  coil.isPickable = false;
  coil.setEnabled(false);

  let damageFlash = 0;
  let pendingCrash = false;
  let crashed = false;
  let crashElapsed = 0;
  let crashStartHeight = 0;
  let crashStartRoll = 0;
  let crashStartPitch = 0;
  let disposed = false;

  return {
    id: threat.id,
    shadowMeshes: model.opaqueShadowMeshes,
    get wreckPosition() {
      return crashed ? root.position : undefined;
    },
    muzzlePointAt(authoritativeCenter): WorldVector3 {
      if (disposed) return { ...authoritativeCenter };
      root.computeWorldMatrix(true);
      body.computeWorldMatrix(true);
      weaponAnchor.computeWorldMatrix(true);
      const renderedCenter = root.getAbsolutePosition();
      const renderedMuzzle = weaponAnchor.getAbsolutePosition();
      return {
        x: authoritativeCenter.x + renderedMuzzle.x - renderedCenter.x,
        y: authoritativeCenter.y + renderedMuzzle.y - renderedCenter.y,
        z: authoritativeCenter.z + renderedMuzzle.z - renderedCenter.z,
      };
    },
    flashDamage(): void {
      damageFlash = 0.18;
    },
    markDestroyed(): void {
      pendingCrash = true;
    },
    update(snapshot, delta, crashDelta, timeSeconds, airfieldResponse): void {
      if (disposed) return;
      const response = airfieldResponse?.aircraftId === threat.id ? airfieldResponse : undefined;
      if (snapshot.armor <= 0 || crashed) {
        if (!crashed) {
          crashed = true;
          const ground = surfaceHeight(snapshot.position.x, snapshot.position.z) ?? 0;
          const restingHeight = ground + WRECK_CLEARANCE;
          const groundedResponseWreck = response?.phase === 'destroyed' && !response.lifted;
          root.position.set(
            snapshot.position.x,
            groundedResponseWreck ? restingHeight : snapshot.position.y,
            snapshot.position.z,
          );
          crashStartHeight = root.position.y;
          crashStartRoll = body.rotation.z;
          crashStartPitch = body.rotation.x;
          crashElapsed = groundedResponseWreck || !pendingCrash ? CRASH_SECONDS : 0;
          beam.setEnabled(false);
          coil.setEnabled(false);
          for (const mesh of root.getChildMeshes()) {
            if (mesh === coil || model.rotorBlurMeshes.some((blur) => blur === mesh)) mesh.setEnabled(false);
            else mesh.material = materials.burned;
          }
        }
        crashElapsed = Math.min(CRASH_SECONDS, crashElapsed + crashDelta);
        const progress = crashElapsed / CRASH_SECONDS;
        const ground = surfaceHeight(snapshot.position.x, snapshot.position.z) ?? 0;
        const restingHeight = ground + WRECK_CLEARANCE;
        root.position.y = crashStartHeight + (restingHeight - crashStartHeight) * progress * progress;
        body.rotation.z = crashStartRoll + (0.32 - crashStartRoll) * progress;
        body.rotation.x = crashStartPitch + (0.18 - crashStartPitch) * progress;
        model.animateRotors(crashDelta * (1 - progress));
        return;
      }

      const pose = snapshot.weaponHitBoxes;
      if (pose) {
        root.rotation.y = pose.yaw;
        body.rotation.x = pose.pitch;
        body.rotation.z = pose.bank ?? 0;
      }
      if (response?.phase === 'ready' || response?.phase === 'warning') {
        root.position.set(snapshot.position.x, snapshot.position.y, snapshot.position.z);
        if (!pose) {
          const easing = delta > 0 ? 1 - Math.exp(-delta * 5) : 0;
          body.rotation.x += (0 - body.rotation.x) * easing;
          body.rotation.z += (0 - body.rotation.z) * easing;
        }
        beam.setEnabled(false);
        damageFlash = Math.max(0, damageFlash - delta);
        const warning = response.phase === 'warning';
        const spool = warning ? Math.max(0.08, Math.min(1, 1 - response.launchTicksRemaining / (6 * 60))) : 0;
        model.animateRotors(delta * spool);
        for (const blur of model.rotorBlurMeshes) blur.setEnabled(warning && spool >= 0.35);
        coil.setEnabled(warning || damageFlash > 0);
        coil.scaling.setAll(damageFlash > 0 ? 1.35 : 1 + Math.sin(timeSeconds * 9) * 0.25);
        coil.material = damageFlash > 0 ? materials.impact : materials.hostile;
        return;
      }

      const movementX = snapshot.position.x - root.position.x;
      const movementZ = snapshot.position.z - root.position.z;
      const horizontalMovement = Math.hypot(movementX, movementZ);
      if (!pose && delta > 0) {
        const headingX = snapshot.aimingAt ? snapshot.aimingAt.x - snapshot.position.x : movementX;
        const headingZ = snapshot.aimingAt ? snapshot.aimingAt.z - snapshot.position.z : movementZ;
        const desired =
          Math.hypot(headingX, headingZ) > 0.0001 ? Math.atan2(headingX, headingZ) : root.rotation.y;
        const turn = Math.atan2(Math.sin(desired - root.rotation.y), Math.cos(desired - root.rotation.y));
        const easing = 1 - Math.exp(-delta * 5);
        root.rotation.y += turn * easing;
        body.rotation.z += (Math.max(-0.3, Math.min(0.3, -turn * 0.45)) - body.rotation.z) * easing;
        body.rotation.x += (Math.min(0.13, (horizontalMovement / delta) * 0.012) - body.rotation.x) * easing;
      }
      root.position.set(snapshot.position.x, snapshot.position.y, snapshot.position.z);
      for (const blur of model.rotorBlurMeshes) blur.setEnabled(true);
      model.animateRotors(delta);
      damageFlash = Math.max(0, damageFlash - delta);
      const windingUp = snapshot.aimingAt !== null && snapshot.windupTicksRemaining > 0;
      if (snapshot.aimingAt && windingUp) {
        const next =
          snapshot.nextMuzzleIndex === undefined || threat.hostileWeapon !== 'air-to-air-missile'
            ? weaponAnchor
            : (model.missileLaunches[snapshot.nextMuzzleIndex] ?? weaponAnchor);
        coil.parent = next;
        next.computeWorldMatrix(true);
        setSegment(beam, next.getAbsolutePosition(), snapshot.aimingAt);
      }
      beam.setEnabled(windingUp);
      coil.setEnabled(windingUp || damageFlash > 0);
      coil.scaling.setAll(damageFlash > 0 ? 1.35 : 1 + Math.sin(timeSeconds * 13) * 0.18);
      coil.material = damageFlash > 0 ? materials.impact : materials.hostile;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      beam.dispose();
      model.dispose();
    },
  };
}
