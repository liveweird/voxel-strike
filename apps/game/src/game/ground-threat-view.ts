import type { Material } from '@babylonjs/core/Materials/material.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { ThreatSnapshot, WorldVector3 } from '@voxel-strike/contracts';
import type { GroundEquipmentId } from '@voxel-strike/generation';
import {
  roadConvoyDirectionAtDistance,
  type RoadConvoyRouteDefinition,
  type ThreatDefinition,
} from '@voxel-strike/simulation';
import { setSegment } from './mesh-segment';
import {
  createGroundEquipment,
  type GroundEquipmentMaterials,
  type GroundEquipmentModel,
} from './models/ground-equipment';
import { createScoutVehicle } from './models/scout-vehicles';
import { createShoulderFiredSoldier } from './models/shoulder-fired-soldier';
import { createMortarTeam } from './models/mortar-team';
import { createStrategicEquipment } from './models/strategic-equipment';
import type { UazAsset } from './models/uaz-asset';

interface GroundThreatMaterials extends GroundEquipmentMaterials {
  readonly burned: Material;
  readonly hostile: Material;
  readonly hostileBeam: Material;
  readonly impact: Material;
}

export interface GroundThreatView {
  readonly id: string;
  readonly shadowMeshes: readonly Mesh[];
  muzzlePointAt(authoritativeCenter: Readonly<WorldVector3>): WorldVector3;
  flashDamage(): void;
  markDestroyed(): void;
  update(snapshot: ThreatSnapshot, delta: number, timeSeconds: number): void;
  dispose(): void;
}

function createAuthoredEquipment(
  scene: Scene,
  materials: GroundEquipmentMaterials,
  id: string,
  variant: GroundEquipmentId,
  uazAsset?: UazAsset,
): GroundEquipmentModel<GroundEquipmentId> {
  if (variant === 'uaz-469' || variant === 'btr-80') {
    const model = createScoutVehicle(scene, materials, id, variant, uazAsset);
    return {
      variant,
      root: model.root,
      swivel: model.swivel,
      weaponAnchors: [model.weaponAnchor],
      primaryWeaponAnchor: model.weaponAnchor,
      recolorableParts: model.armoredParts,
      opaqueShadowMeshes: model.opaqueShadowMeshes,
      dispose: () => {
        if (!model.root.isDisposed()) model.root.dispose(false);
      },
    };
  }
  if (variant === 'igla' || variant === 'strela') {
    const model = createShoulderFiredSoldier(scene, materials, id, variant);
    return {
      variant,
      root: model.root,
      swivel: model.root,
      weaponAnchors: [model.weaponAnchor],
      primaryWeaponAnchor: model.weaponAnchor,
      recolorableParts: model.armoredParts,
      opaqueShadowMeshes: model.opaqueShadowMeshes,
      dispose: () => {
        if (!model.root.isDisposed()) model.root.dispose(false);
      },
    };
  }
  if (variant === 'mortar-team') {
    const model = createMortarTeam(scene, materials, id);
    return {
      variant,
      root: model.root,
      swivel: model.root,
      weaponAnchors: [model.weaponAnchor],
      primaryWeaponAnchor: model.weaponAnchor,
      recolorableParts: model.recolorableParts,
      opaqueShadowMeshes: model.opaqueShadowMeshes,
      dispose: model.dispose,
    };
  }
  if (
    variant === '9k33-osa' ||
    variant === '9k37-buk' ||
    variant === 's-300ps' ||
    variant === 'scud-b' ||
    variant === 'bm-21-grad'
  ) {
    return createStrategicEquipment(scene, materials, id, variant);
  }
  return createGroundEquipment(scene, materials, id, variant);
}

/** Ground equipment consumes authoritative position and attack state; derived weapon pose is visual. */
export function createGroundThreatView(
  scene: Scene,
  materials: GroundThreatMaterials,
  definition: ThreatDefinition,
  equipment: GroundEquipmentId,
  surfaceHeight: (x: number, z: number) => number | undefined,
  roadRoute?: Readonly<RoadConvoyRouteDefinition>,
  uazAsset?: UazAsset,
): GroundThreatView {
  const model = createAuthoredEquipment(scene, materials, definition.id, equipment, uazAsset);
  const { root, swivel, primaryWeaponAnchor } = model;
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
  coil.parent = primaryWeaponAnchor;
  coil.material = materials.hostile;
  coil.isPickable = false;
  coil.setEnabled(false);
  let damageFlash = 0;
  let destroyed = false;
  let disposed = false;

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
    muzzlePointAt(authoritativeCenter): WorldVector3 {
      if (disposed) return { ...authoritativeCenter };
      root.computeWorldMatrix(true);
      swivel.computeWorldMatrix(true);
      primaryWeaponAnchor.computeWorldMatrix(true);
      const ground = root.getAbsolutePosition();
      const muzzle = primaryWeaponAnchor.getAbsolutePosition();
      return {
        x: authoritativeCenter.x + muzzle.x - ground.x,
        y: authoritativeCenter.y + muzzle.y - (ground.y + radius),
        z: authoritativeCenter.z + muzzle.z - ground.z,
      };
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
      if (!destroyed && (definition.patrol || definition.roadTravel) && horizontalMovement > 0.0001) {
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
        const heading = Math.atan2(target.x - root.position.x, target.z - root.position.z);
        swivel.rotation.y = swivel === root ? heading : heading - root.rotation.y;
        primaryWeaponAnchor.computeWorldMatrix(true);
        setSegment(beam, primaryWeaponAnchor.getAbsolutePosition(), target);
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
