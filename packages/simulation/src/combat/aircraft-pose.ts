import {
  SIMULATION_TICKS_PER_SECOND,
  type FlightSnapshot,
  type VehicleHitBoxes,
  type WorldVector3,
} from '@voxel-strike/contracts';

import { clamp, normalizeAngle } from '../math.js';
import type { MutableThreat } from './types.js';

const PLAYER_ATTITUDE_EASING = 1 - Math.exp(-4.5 / SIMULATION_TICKS_PER_SECOND);
const ENEMY_ATTITUDE_EASING = 1 - Math.exp(-5 / SIMULATION_TICKS_PER_SECOND);

/** Match the Apache attitude at the simulation tick rate. */
export function updatePlayerHitPose(pose: VehicleHitBoxes, flight: FlightSnapshot, reset = false): void {
  const { yawRadians, aimRadians, velocity } = flight;
  const sinYaw = Math.sin(yawRadians);
  const cosYaw = Math.cos(yawRadians);
  const lateral = velocity.x * cosYaw - velocity.z * sinYaw;
  const forward = velocity.x * sinYaw + velocity.z * cosYaw;
  const targetBank = clamp(-lateral * 0.04, -0.3, 0.3);
  const targetPitch = clamp(forward * 0.02, -0.18, 0.18);
  const bank = pose.bank ?? 0;
  pose.yaw = yawRadians;
  pose.swivelYaw = normalizeAngle(aimRadians - yawRadians);
  pose.bank = reset ? targetBank : bank + (targetBank - bank) * PLAYER_ATTITUDE_EASING;
  pose.pitch = reset ? targetPitch : pose.pitch + (targetPitch - pose.pitch) * PLAYER_ATTITUDE_EASING;
}

export function initializeAerialHitPose(threat: MutableThreat): void {
  const { weaponHitBoxes: pose, position } = threat;
  const destination = threat.aerial?.waypoints[1];
  if (!pose || !destination) return;
  pose.yaw = Math.atan2(destination.x - position.x, destination.z - position.z);
  pose.pitch = 0;
  pose.bank = 0;
}

/** Match the attack helicopter's heading and attitude after movement and attack planning. */
export function updateAerialHitPose(threat: MutableThreat, previousPosition: WorldVector3): void {
  const { weaponHitBoxes: pose, position, aimingAt } = threat;
  if (!pose) return;
  const movementX = position.x - previousPosition.x;
  const movementZ = position.z - previousPosition.z;
  const horizontalSpeed = Math.hypot(movementX, movementZ) * SIMULATION_TICKS_PER_SECOND;
  const headingX = aimingAt ? aimingAt.x - position.x : movementX;
  const headingZ = aimingAt ? aimingAt.z - position.z : movementZ;
  const desired = Math.hypot(headingX, headingZ) > 0.0001 ? Math.atan2(headingX, headingZ) : pose.yaw;
  const turn = Math.atan2(Math.sin(desired - pose.yaw), Math.cos(desired - pose.yaw));
  const bank = pose.bank ?? 0;
  pose.yaw += turn * ENEMY_ATTITUDE_EASING;
  pose.bank = bank + (clamp(-turn * 0.45, -0.3, 0.3) - bank) * ENEMY_ATTITUDE_EASING;
  pose.pitch += (Math.min(0.13, horizontalSpeed * 0.012) - pose.pitch) * ENEMY_ATTITUDE_EASING;
}
