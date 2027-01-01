import type { Material } from '@babylonjs/core/Materials/material.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { ThreatSnapshot, WorldVector3 } from '@voxel-strike/contracts';
import {
  roadConvoyDirectionAtDistance,
  type RoadConvoyRouteDefinition,
  type ThreatDefinition,
} from '@voxel-strike/simulation';
import { setSegment } from './mesh-segment';
import type { GroundModel, GroundModelAsset } from './models/ground-model-asset';

interface GroundThreatMaterials {
  readonly burned: Material;
  readonly hostile: Material;
  readonly hostileBeam: Material;
  readonly impact: Material;
}

export interface GroundThreatView {
  readonly id: string;
  readonly shadowMeshes: readonly Mesh[];
  muzzlePointAt(
    authoritativeCenter: Readonly<WorldVector3>,
    pose?: ThreatSnapshot['weaponHitBoxes'],
  ): WorldVector3;
  flashDamage(): void;
  markDestroyed(): void;
  update(snapshot: ThreatSnapshot, delta: number, timeSeconds: number): void;
  dispose(): void;
}

/** Apply the rig offset at the firing tick, even when its movement hasn't been rendered yet. */
export function groundMuzzlePoint(
  { root, swivel, weaponAnchor }: GroundModel,
  radius: number,
  center: Readonly<WorldVector3>,
): WorldVector3 {
  root.computeWorldMatrix(true);
  swivel.computeWorldMatrix(true);
  weaponAnchor.computeWorldMatrix(true);
  const ground = root.getAbsolutePosition();
  const muzzle = weaponAnchor.getAbsolutePosition();
  return {
    x: center.x + muzzle.x - ground.x,
    y: center.y + muzzle.y - (ground.y + radius),
    z: center.z + muzzle.z - ground.z,
  };
}

/** Compound targets share the simulation's pose. Legacy rules derive the pose from rendered motion. */
export function createGroundThreatView(
  scene: Scene,
  materials: GroundThreatMaterials,
  definition: Pick<ThreatDefinition, 'id' | 'position' | 'radius' | 'patrol' | 'roadTravel'>,
  asset: GroundModelAsset,
  surfaceHeight: (x: number, z: number) => number | undefined,
  roadRoute?: Readonly<RoadConvoyRouteDefinition>,
): GroundThreatView {
  const model = asset.instantiate(definition.id);
  const { root, swivel, weaponAnchor } = model;
  const { radius, position } = definition;
  root.position.set(position.x, position.y - radius, position.z);
  const waypoint = definition.patrol?.waypoints[1];
  if (waypoint) root.rotation.y = Math.atan2(waypoint.x - position.x, waypoint.z - position.z);
  if (roadRoute && definition.roadTravel) {
    const direction = roadConvoyDirectionAtDistance(roadRoute, definition.roadTravel.initialDistance);
    root.rotation.y = Math.atan2(direction.x, direction.z);
  }
  const beam = CreateBox(`ground-aim-${definition.id}`, { width: 0.055, height: 0.045, depth: 1 }, scene);
  beam.material = materials.hostileBeam;
  beam.isPickable = false;
  beam.setEnabled(false);
  const coil = CreateSphere(`ground-windup-${definition.id}`, { diameter: 0.27, segments: 6 }, scene);
  coil.parent = weaponAnchor;
  coil.material = materials.hostile;
  coil.isPickable = false;
  coil.setEnabled(false);
  let damageFlash = 0;
  let destroyed = false;
  let disposed = false;

  function applyPose(pose: NonNullable<ThreatSnapshot['weaponHitBoxes']>): void {
    root.rotation.y = pose.yaw;
    root.rotation.x = pose.pitch;
    if (swivel !== root) swivel.rotation.y = pose.swivelYaw;
  }

  function markDestroyed(): void {
    if (destroyed || disposed) return;
    destroyed = true;
    beam.setEnabled(false);
    coil.setEnabled(false);
    root.rotation.z = swivel === root ? 1.15 : 0.1;
    if (swivel !== root) swivel.rotation.z = 0.25;
    for (const mesh of model.recolorableParts) mesh.material = materials.burned;
  }

  return {
    id: definition.id,
    shadowMeshes: model.opaqueShadowMeshes,
    muzzlePointAt(authoritativeCenter, pose): WorldVector3 {
      if (disposed) return { ...authoritativeCenter };
      if (pose) applyPose(pose);
      return groundMuzzlePoint(model, radius, authoritativeCenter);
    },
    flashDamage(): void {
      damageFlash = 0.18;
    },
    markDestroyed,
    update(snapshot, delta, timeSeconds): void {
      if (disposed) return;
      const mx = snapshot.position.x - root.position.x;
      const mz = snapshot.position.z - root.position.z;
      const horizontalMovement = Math.hypot(mx, mz);
      const pose = snapshot.weaponHitBoxes;
      // A destruction event can arrive before the last aiming tick is rendered.
      // Keep that final heading on the fallen model, just as on a replay.
      if (pose) {
        applyPose(pose);
      } else if (!destroyed && (definition.patrol || definition.roadTravel) && horizontalMovement > 0.0001) {
        root.rotation.y = Math.atan2(mx, mz);
        if (definition.roadTravel) {
          const rise = snapshot.position.y - radius - root.position.y;
          root.rotation.x = Math.max(-0.35, Math.min(0.35, Math.atan2(-rise, horizontalMovement)));
        }
      }
      root.position.x = snapshot.position.x;
      root.position.z = snapshot.position.z;
      if (snapshot.armor <= 0) markDestroyed();
      root.position.y = destroyed
        ? (surfaceHeight(root.position.x, root.position.z) ?? snapshot.position.y - radius)
        : snapshot.position.y - radius;
      if (destroyed) return;
      damageFlash = Math.max(0, damageFlash - delta);
      const target = snapshot.aimingAt;
      const windingUp = target !== null && snapshot.windupTicksRemaining > 0;
      if (target && windingUp) {
        if (!pose) {
          const heading = Math.atan2(target.x - root.position.x, target.z - root.position.z);
          swivel.rotation.y = swivel === root ? heading : heading - root.rotation.y;
        }
        const next = model.weaponAnchors[snapshot.nextMuzzleIndex ?? 0] ?? weaponAnchor;
        coil.parent = next;
        next.computeWorldMatrix(true);
        setSegment(beam, next.getAbsolutePosition(), target);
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
      root.dispose(false);
    },
  };
}
