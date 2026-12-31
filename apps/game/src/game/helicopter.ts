import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { FlightSnapshot, VehicleHitBoxes, WorldVector3 } from '@voxel-strike/contracts';

import type { ApacheAsset } from './models/apache-asset.js';

const MAX_BANK_RADIANS = 0.3;
const MAX_PITCH_RADIANS = 0.18;
const BANK_PER_LATERAL_SPEED = 0.04;
const PITCH_PER_FORWARD_SPEED = 0.02;
const ATTITUDE_RESPONSE_PER_SECOND = 4.5;

type Attitude = Pick<VehicleHitBoxes, 'pitch' | 'bank'>;

export interface HelicopterView {
  root: TransformNode;
  shadowMeshes: readonly AbstractMesh[];
  reset(snapshot: FlightSnapshot, pose?: Attitude): void;
  update(snapshot: FlightSnapshot, deltaSeconds: number, pose?: Attitude): void;
  weaponOriginAt(weapon: 'cannon' | 'missile', snapshot: Readonly<FlightSnapshot>): WorldVector3;
  dispose(): void;
}

/**
 * Creates the player's miniature Apache. The model faces +Z at yaw zero;
 * its under-nose turret follows the snapshot's independent aim heading.
 */
export function createHelicopter(asset: ApacheAsset): HelicopterView {
  const model = asset.instantiate();
  const { root, attitude, mainRotor, tailRotor, turret, cannonMuzzle, missileLaunch } = model;
  const muzzleInTurret = positionInPivot(cannonMuzzle, turret);
  const launchInAttitude = positionInPivot(missileLaunch, attitude);
  let rotorPhase = 0;
  let tailRotorPhase = 0;
  let visualBank = 0;
  let visualPitch = 0;
  let disposed = false;

  return {
    root,
    shadowMeshes: model.shadowMeshes,
    reset(snapshot, pose): void {
      if (disposed) return;
      root.position.set(snapshot.position.x, snapshot.position.y, snapshot.position.z);
      root.rotation.y = snapshot.yawRadians;
      const target = pose ?? targetAttitude(snapshot);
      visualBank = target.bank ?? 0;
      visualPitch = target.pitch;
      attitude.rotation.z = visualBank;
      attitude.rotation.x = visualPitch;
      turret.rotation.y = normalizeAngle(snapshot.aimRadians - snapshot.yawRadians);
      rotorPhase = 0;
      tailRotorPhase = 0;
      mainRotor.rotation.y = 0;
      tailRotor.rotation.x = 0;
    },
    update(snapshot, deltaSeconds, pose): void {
      if (disposed) return;
      const delta = Number.isFinite(deltaSeconds) ? Math.min(Math.max(deltaSeconds, 0), 0.1) : 0;
      root.position.set(snapshot.position.x, snapshot.position.y, snapshot.position.z);
      root.rotation.y = snapshot.yawRadians;

      if (pose) {
        visualBank = pose.bank ?? 0;
        visualPitch = pose.pitch;
      } else if (delta > 0) {
        const target = targetAttitude(snapshot);
        const easing = 1 - Math.exp(-delta * ATTITUDE_RESPONSE_PER_SECOND);
        visualBank += (target.bank - visualBank) * easing;
        visualPitch += (target.pitch - visualPitch) * easing;
      }
      attitude.rotation.z = visualBank;
      attitude.rotation.x = visualPitch;

      turret.rotation.y = normalizeAngle(snapshot.aimRadians - snapshot.yawRadians);
      rotorPhase = (rotorPhase + delta * (snapshot.hoverActive ? 34 : 31)) % (Math.PI * 2);
      tailRotorPhase = (tailRotorPhase + delta * 68) % (Math.PI * 2);
      mainRotor.rotation.y = rotorPhase;
      tailRotor.rotation.x = tailRotorPhase;
    },
    weaponOriginAt(weapon, snapshot): WorldVector3 {
      if (disposed) return { ...snapshot.position };
      const launch =
        weapon === 'cannon'
          ? Vector3.TransformCoordinates(
              muzzleInTurret,
              Matrix.RotationY(normalizeAngle(snapshot.aimRadians - snapshot.yawRadians)),
            ).addInPlace(turret.position)
          : launchInAttitude;
      const posedLaunch = Vector3.TransformCoordinates(
        launch,
        Matrix.RotationYawPitchRoll(0, visualPitch, visualBank),
      ).addInPlace(attitude.position);
      const worldOffset = Vector3.TransformCoordinates(posedLaunch, Matrix.RotationY(snapshot.yawRadians));
      return {
        x: snapshot.position.x + worldOffset.x,
        y: snapshot.position.y + worldOffset.y,
        z: snapshot.position.z + worldOffset.z,
      };
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      model.dispose();
    },
  };
}

function positionInPivot(node: TransformNode, pivot: TransformNode): Vector3 {
  node.computeWorldMatrix(true);
  return Vector3.TransformCoordinates(
    node.getAbsolutePosition(),
    pivot.computeWorldMatrix(true).clone().invert(),
  );
}

function targetAttitude(snapshot: FlightSnapshot): { bank: number; pitch: number } {
  const sinYaw = Math.sin(snapshot.yawRadians);
  const cosYaw = Math.cos(snapshot.yawRadians);
  const localLateral = snapshot.velocity.x * cosYaw - snapshot.velocity.z * sinYaw;
  const localForward = snapshot.velocity.x * sinYaw + snapshot.velocity.z * cosYaw;
  return {
    bank: clamp(-localLateral * BANK_PER_LATERAL_SPEED, -MAX_BANK_RADIANS, MAX_BANK_RADIANS),
    pitch: clamp(localForward * PITCH_PER_FORWARD_SPEED, -MAX_PITCH_RADIANS, MAX_PITCH_RADIANS),
  };
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

function normalizeAngle(angle: number): number {
  const fullTurn = Math.PI * 2;
  return ((((angle + Math.PI) % fullTurn) + fullTurn) % fullTurn) - Math.PI;
}
