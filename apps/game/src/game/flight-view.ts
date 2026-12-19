import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
// Pointer targeting requires Babylon's scene picking registration.
import '@babylonjs/core/Culling/ray.js';
import { Camera } from '@babylonjs/core/Cameras/camera.js';
import type { Engine } from '@babylonjs/core/Engines/engine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { FlightSnapshot, WorldVector2, WorldVector3 } from '@voxel-strike/contracts';
import { createTerrainGrainTexture } from './terrain-material';

export interface FlightCameraBasis {
  right: WorldVector2;
  forward: WorldVector2;
}

export interface GroundShadowView {
  node: Mesh;
  material: StandardMaterial;
}

export type SurfaceHeightQuery = (x: number, z: number) => number | undefined;

export function configureDesertScene(scene: Scene): void {
  scene.useRightHandedSystem = true;
  scene.clearColor = new Color4(0.71, 0.64, 0.48, 1);
  scene.ambientColor = Color3.FromHexString('#51493f');
  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogColor = Color3.FromHexString('#b5a378');
  scene.fogStart = 72;
  scene.fogEnd = 145;
  scene.imageProcessingConfiguration.contrast = 1.18;
  scene.imageProcessingConfiguration.exposure = 1;
}

export function createFlightCamera(scene: Scene, spawn: WorldVector3): ArcRotateCamera {
  const camera = new ArcRotateCamera(
    'flight-camera',
    -Math.PI / 4,
    Math.PI / 3.25,
    70,
    new Vector3(spawn.x, spawn.y, spawn.z),
    scene,
  );
  camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
  camera.minZ = 0.1;
  camera.maxZ = 320;
  camera.inputs.clear();
  return camera;
}

export function getCameraBasis(camera: ArcRotateCamera): FlightCameraBasis {
  const cameraPosition = camera.globalPosition;
  const forwardX = camera.target.x - cameraPosition.x;
  const forwardZ = camera.target.z - cameraPosition.z;
  const magnitude = Math.hypot(forwardX, forwardZ) || 1;
  const forward = { x: forwardX / magnitude, z: forwardZ / magnitude };
  return { forward, right: { x: -forward.z, z: forward.x } };
}

export function updateFollowCamera(
  camera: ArcRotateCamera,
  snapshot: FlightSnapshot,
  frameSeconds: number,
): void {
  const target = new Vector3(snapshot.position.x, snapshot.position.y - 1.5, snapshot.position.z);
  const easing = 1 - Math.exp(-frameSeconds * 4.5);
  camera.setTarget(Vector3.Lerp(camera.target, target, easing), false, true, true);
}

export function snapCameraTo(camera: ArcRotateCamera, snapshot: FlightSnapshot): void {
  camera.setTarget(
    new Vector3(snapshot.position.x, snapshot.position.y - 1.5, snapshot.position.z),
    false,
    true,
    true,
  );
}

export function resizeFlightCamera(engine: Engine, camera: ArcRotateCamera, viewHeight: number): void {
  engine.resize();
  const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
  camera.orthoTop = viewHeight / 2;
  camera.orthoBottom = -viewHeight / 2;
  camera.orthoLeft = (-viewHeight * aspect) / 2;
  camera.orthoRight = (viewHeight * aspect) / 2;
}

export function createDesertLights(scene: Scene): ShadowGenerator {
  const sky = new HemisphericLight('desert-sky', new Vector3(0.25, 1, -0.18), scene);
  sky.intensity = 0.68;
  sky.diffuse = Color3.FromHexString('#fff0dd');
  sky.groundColor = Color3.FromHexString('#665f5a');

  const sun = new DirectionalLight('desert-sun', new Vector3(-0.72, -1.2, 0.48), scene);
  sun.position.set(45, 80, 16);
  sun.intensity = 1.42;
  sun.diffuse = Color3.FromHexString('#ffd39a');
  sun.specular = Color3.FromHexString('#ffe8c8');

  const shadows = new ShadowGenerator(2048, sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.bias = 0.001;
  shadows.normalBias = 0.015;
  // Babylon defines 0 as the strongest shadow and 1 as no shadow.
  shadows.setDarkness(0.22);
  return shadows;
}

export function createTerrainMaterial(scene: Scene): StandardMaterial {
  const material = new StandardMaterial('desert-voxel-material', scene);
  material.diffuseColor = Color3.White();
  material.diffuseTexture = createTerrainGrainTexture(scene);
  material.specularColor = Color3.FromHexString('#17140e');
  material.specularPower = 24;
  material.ambientColor = Color3.FromHexString('#6b5438');
  return material;
}

export function createGroundShadow(scene: Scene): GroundShadowView {
  const material = new StandardMaterial('helicopter-ground-shadow-material', scene);
  material.diffuseColor = Color3.FromHexString('#17170f');
  material.emissiveColor = Color3.FromHexString('#17170f');
  material.specularColor = Color3.Black();
  material.alpha = 0.22;
  material.disableLighting = true;
  material.backFaceCulling = false;
  material.zOffset = -2;
  const node = CreateDisc('helicopter-ground-shadow', { radius: 2.5, tessellation: 32 }, scene);
  node.rotation.x = Math.PI / 2;
  node.scaling.set(1.2, 0.68, 1);
  node.material = material;
  node.isPickable = false;
  return { node, material };
}

export function updateGroundShadow(
  shadow: GroundShadowView,
  snapshot: FlightSnapshot,
  surfaceHeight: SurfaceHeightQuery,
): void {
  const surface = surfaceHeight(snapshot.position.x, snapshot.position.z) ?? 0;
  const clearance = Math.max(0, snapshot.position.y - surface);
  shadow.node.position.set(snapshot.position.x, surface + 0.04, snapshot.position.z);
  const scale = 1 + Math.min(clearance, 14) * 0.035;
  shadow.node.scaling.x = scale * 1.2;
  shadow.node.scaling.y = scale * 0.68;
  shadow.material.alpha = Math.max(0.08, 0.25 - clearance * 0.01);
}

export function interpolateFlightSnapshot(
  from: FlightSnapshot,
  to: FlightSnapshot,
  amount: number,
): FlightSnapshot {
  const t = Math.min(Math.max(amount, 0), 1);
  return {
    ...to,
    position: {
      x: lerp(from.position.x, to.position.x, t),
      y: lerp(from.position.y, to.position.y, t),
      z: lerp(from.position.z, to.position.z, t),
    },
    velocity: {
      x: lerp(from.velocity.x, to.velocity.x, t),
      y: lerp(from.velocity.y, to.velocity.y, t),
      z: lerp(from.velocity.z, to.velocity.z, t),
    },
    yawRadians: interpolateAngle(from.yawRadians, to.yawRadians, t),
    aimRadians: interpolateAngle(from.aimRadians, to.aimRadians, t),
  };
}

export function horizontalSpeed(snapshot: FlightSnapshot): number {
  return Math.hypot(snapshot.velocity.x, snapshot.velocity.z);
}

function interpolateAngle(from: number, to: number, amount: number): number {
  const difference = normalizeAngle(to - from);
  return normalizeAngle(from + difference * amount);
}

function normalizeAngle(angle: number): number {
  const fullTurn = Math.PI * 2;
  return ((((angle + Math.PI) % fullTurn) + fullTurn) % fullTurn) - Math.PI;
}

function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}
