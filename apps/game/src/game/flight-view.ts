import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
// Pointer targeting requires Babylon's scene picking registration.
import '@babylonjs/core/Culling/ray.js';
import { Camera } from '@babylonjs/core/Cameras/camera.js';
import type { Engine } from '@babylonjs/core/Engines/engine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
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

const TERRAIN_SHADOW_ACTOR_CLEARANCE = 24;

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
  } else if (biome === 'arctic') {
    scene.clearColor = new Color4(0.65, 0.73, 0.8, 1);
    scene.ambientColor = Color3.FromHexString('#546779');
    scene.fogColor = Color3.FromHexString('#a6b8c5');
    scene.fogStart = 77;
    scene.fogEnd = 145;
    scene.imageProcessingConfiguration.contrast = 1.12;
    scene.imageProcessingConfiguration.exposure = 0.94;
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

/**
 * Returns the orthographic ground footprint required for terrain rendering. The
 * upper plane accounts for elevated terrain while the translated copy includes
 * upstream shadow casters whose shadows can enter the visible footprint.
 */
export function getTerrainCameraBounds(
  camera: ArcRotateCamera,
  worldHeight: number,
  sunDirection: { x: number; y: number; z: number },
): { minX: number; maxX: number; minZ: number; maxZ: number } {
  if (!Number.isFinite(worldHeight) || worldHeight < 0) {
    throw new RangeError('worldHeight must be a non-negative finite number');
  }
  if (
    !Number.isFinite(sunDirection.x) ||
    !Number.isFinite(sunDirection.y) ||
    !Number.isFinite(sunDirection.z) ||
    sunDirection.y >= -Number.EPSILON
  ) {
    throw new RangeError('sunDirection must be finite and point downwards');
  }

  const engine = camera.getEngine();
  const renderWidth = Math.max(1, engine.getRenderWidth());
  const renderHeight = Math.max(1, engine.getRenderHeight());
  const view = camera.getViewMatrix(true);
  const projection = camera.getProjectionMatrix(true);
  const world = Matrix.Identity();
  const bounds = {
    minX: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    minZ: Number.POSITIVE_INFINITY,
    maxZ: Number.NEGATIVE_INFINITY,
  };

  for (const screenX of [0, renderWidth]) {
    for (const screenY of [0, renderHeight]) {
      const near = Vector3.Unproject(
        new Vector3(screenX, screenY, 0),
        renderWidth,
        renderHeight,
        world,
        view,
        projection,
      );
      const far = Vector3.Unproject(
        new Vector3(screenX, screenY, 1),
        renderWidth,
        renderHeight,
        world,
        view,
        projection,
      );
      const direction = far.subtract(near);
      if (Math.abs(direction.y) <= Number.EPSILON) {
        throw new Error('Flight camera rays must intersect horizontal terrain planes');
      }
      for (const planeY of [0, worldHeight]) {
        const distance = (planeY - near.y) / direction.y;
        const x = near.x + direction.x * distance;
        const z = near.z + direction.z * distance;
        bounds.minX = Math.min(bounds.minX, x);
        bounds.maxX = Math.max(bounds.maxX, x);
        bounds.minZ = Math.min(bounds.minZ, z);
        bounds.maxZ = Math.max(bounds.maxZ, z);
      }
    }
  }

  const shadowTravel = worldHeight / -sunDirection.y;
  const upstreamX = -sunDirection.x * shadowTravel;
  const upstreamZ = -sunDirection.z * shadowTravel;
  bounds.minX = Math.min(bounds.minX, bounds.minX + upstreamX);
  bounds.maxX = Math.max(bounds.maxX, bounds.maxX + upstreamX);
  bounds.minZ = Math.min(bounds.minZ, bounds.minZ + upstreamZ);
  bounds.maxZ = Math.max(bounds.maxZ, bounds.maxZ + upstreamZ);
  return bounds;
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

/** Pins Babylon's directional shadow projection to the whole world. */
export function configureTerrainShadowExtent(
  lighting: FlightLighting,
  worldSize: { x: number; y: number; z: number },
): void {
  if (
    !Number.isFinite(worldSize.x) ||
    !Number.isFinite(worldSize.y) ||
    !Number.isFinite(worldSize.z) ||
    worldSize.x <= 0 ||
    worldSize.y < 0 ||
    worldSize.z <= 0
  ) {
    throw new RangeError('worldSize must contain positive finite horizontal extents');
  }

  const coveredHeight = worldSize.y + TERRAIN_SHADOW_ACTOR_CLEARANCE;
  const target = new Vector3(worldSize.x / 2, coveredHeight / 2, worldSize.z / 2);
  const frustumSize = Math.hypot(worldSize.x, coveredHeight, worldSize.z);
  const direction = lighting.sun.direction.normalizeToNew();
  lighting.sun.position.copyFrom(target.subtract(direction.scale(frustumSize)));
  lighting.sun.shadowFrustumSize = frustumSize;
  lighting.sun.shadowMinZ = 0.1;
  lighting.sun.shadowMaxZ = frustumSize * 2;
  lighting.sun.autoUpdateExtends = false;
  lighting.sun.autoCalcShadowZBounds = false;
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
  } else if (biome === 'arctic') {
    sky.intensity = 0.88;
    sky.diffuse = Color3.FromHexString('#dcecfb');
    sky.groundColor = Color3.FromHexString('#697d90');
    sun.intensity = 1.16;
    sun.diffuse = Color3.FromHexString('#eef3fc');
    sun.specular = Color3.FromHexString('#e2edfb');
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
  if (biome === 'arctic') {
    material.specularColor = Color3.FromHexString('#19202b');
    material.specularPower = 16;
    material.ambientColor = Color3.FromHexString('#536777');
  } else {
    material.specularColor = Color3.FromHexString(biome === 'forest' ? '#141d18' : '#17140e');
    material.specularPower = biome === 'forest' ? 18 : 24;
    material.ambientColor = Color3.FromHexString(biome === 'forest' ? '#687f60' : '#6b5438');
  }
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
