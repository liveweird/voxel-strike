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
import { Scene } from '@babylonjs/core/scene.js';
import type { FlightSnapshot, MissionDefinition, WorldVector2, WorldVector3 } from '@voxel-strike/contracts';
import { createTerrainGrainTexture } from './terrain-material';

export interface FlightCameraBasis {
  right: WorldVector2;
  forward: WorldVector2;
}

export interface FlightLighting {
  readonly sky: HemisphericLight;
  readonly sun: DirectionalLight;
  readonly shadows: ShadowGenerator;
}

export function configureDesertScene(scene: Scene): void {
  configureFlightScene(scene, 'desert');
}

export function configureFlightScene(scene: Scene, biome: MissionDefinition['biome']): void {
  scene.useRightHandedSystem = true;
  scene.fogMode = Scene.FOGMODE_LINEAR;
  if (biome === 'forest') {
    scene.clearColor = new Color4(0.63, 0.71, 0.68, 1);
    scene.ambientColor = Color3.FromHexString('#526756');
    scene.fogColor = Color3.FromHexString('#94aaa0');
    scene.fogStart = 74;
    scene.fogEnd = 145;
    scene.imageProcessingConfiguration.contrast = 1.16;
    scene.imageProcessingConfiguration.exposure = 1.06;
  } else {
    scene.clearColor = new Color4(0.71, 0.64, 0.48, 1);
    scene.ambientColor = Color3.FromHexString('#51493f');
    scene.fogColor = Color3.FromHexString('#b5a378');
    scene.fogStart = 72;
    scene.fogEnd = 145;
    scene.imageProcessingConfiguration.contrast = 1.18;
    scene.imageProcessingConfiguration.exposure = 1;
  }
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
  return createFlightLighting(scene).shadows;
}

export function createFlightLighting(scene: Scene): FlightLighting {
  const sky = new HemisphericLight('desert-sky', new Vector3(0.25, 1, -0.18), scene);
  const sun = new DirectionalLight('desert-sun', new Vector3(-0.72, -1.2, 0.48), scene);
  sun.position.set(45, 80, 16);
  const shadows = new ShadowGenerator(2048, sun);
  shadows.usePercentageCloserFiltering = true;
  // Keep the low-poly airframe and rotor silhouette readable at the full-world shadow extent.
  shadows.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
  shadows.bias = 0.001;
  shadows.normalBias = 0.015;
  // Babylon defines 0 as the strongest shadow and 1 as no shadow.
  shadows.setDarkness(0.04);
  const lighting = { sky, sun, shadows };
  configureFlightLighting(lighting, 'desert');
  return lighting;
}

export function configureFlightLighting(lighting: FlightLighting, biome: MissionDefinition['biome']): void {
  const { sky, sun } = lighting;
  if (biome === 'forest') {
    sky.intensity = 0.9;
    sky.diffuse = Color3.FromHexString('#e2eee6');
    sky.groundColor = Color3.FromHexString('#586050');
    sun.intensity = 1.38;
    sun.diffuse = Color3.FromHexString('#f6edce');
    sun.specular = Color3.FromHexString('#e9eee2');
  } else {
    sky.intensity = 0.68;
    sky.diffuse = Color3.FromHexString('#fff0dd');
    sky.groundColor = Color3.FromHexString('#665f5a');
    sun.intensity = 1.42;
    sun.diffuse = Color3.FromHexString('#ffd39a');
    sun.specular = Color3.FromHexString('#ffe8c8');
  }
}

export function createTerrainMaterial(scene: Scene): StandardMaterial {
  const material = new StandardMaterial('desert-voxel-material', scene);
  material.diffuseColor = Color3.White();
  material.diffuseTexture = createTerrainGrainTexture(scene);
  configureTerrainAppearance(material, 'desert');
  return material;
}

export function configureTerrainAppearance(
  material: StandardMaterial,
  biome: MissionDefinition['biome'],
): void {
  material.specularColor = Color3.FromHexString(biome === 'forest' ? '#141d18' : '#17140e');
  material.specularPower = biome === 'forest' ? 18 : 24;
  material.ambientColor = Color3.FromHexString(biome === 'forest' ? '#687f60' : '#6b5438');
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
