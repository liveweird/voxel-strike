import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { FlightSnapshot, MissionDefinition } from '@voxel-strike/contracts';
import type { WaterBody, WaterSpan } from '@voxel-strike/generation';

export interface WaterViewUpdate {
  readonly flight: Readonly<FlightSnapshot>;
  readonly waterSurfaceY: number | undefined;
  readonly active: boolean;
}

export interface WaterView {
  diagnostics(): WaterViewDiagnostics;
  update(input: WaterViewUpdate, frameSeconds: number): void;
  reset(): void;
  dispose(): void;
}

export interface WaterViewDiagnostics {
  readonly bodyCount: number;
  readonly meshCount: number;
  readonly surfaceVertices: number;
  readonly surfaceIndices: number;
  /** Position, normal, UV and color buffers owned by water surfaces. */
  readonly surfaceVertexBufferBytes: number;
  readonly surfaceIndexBufferBytes: number;
  readonly surfaceGeometryBytes: number;
}

export interface WaterGeometry {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly colors: Float32Array;
}

export interface WaterWashState {
  readonly visible: boolean;
  readonly radius: number;
  readonly alpha: number;
}

const WATER_RENDER_OFFSET = 0.035;
const WATER_TEXTURE_SCALE = 12;
const WATER_TEXTURE_SIZE = 96;
const MAX_WATER_WASH_CLEARANCE = 8;
const NO_WATER_WASH = Object.freeze({ visible: false, radius: 0, alpha: 0 });
const EMPTY_WATER_DIAGNOSTICS: WaterViewDiagnostics = Object.freeze({
  bodyCount: 0,
  meshCount: 0,
  surfaceVertices: 0,
  surfaceIndices: 0,
  surfaceVertexBufferBytes: 0,
  surfaceIndexBufferBytes: 0,
  surfaceGeometryBytes: 0,
});

/** Creates one shoreline-shaded grid per authored row span, merged into one body mesh. */
export function buildWaterGeometry(body: Readonly<WaterBody>): WaterGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const y = body.level + WATER_RENDER_OFFSET;
  for (const span of body.spans) {
    if (
      !Number.isSafeInteger(span.z) ||
      !Number.isSafeInteger(span.minX) ||
      !Number.isSafeInteger(span.maxX) ||
      span.maxX <= span.minX
    ) {
      throw new RangeError(`Water body ${body.id} contains an invalid row span.`);
    }
    appendSpanGeometry(body.spans, span, y, positions, indices, uvs, colors);
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals, { useRightHandedSystem: true });
  return {
    positions: Float32Array.from(positions),
    indices: Uint32Array.from(indices),
    normals: Float32Array.from(normals),
    uvs: Float32Array.from(uvs),
    colors: Float32Array.from(colors),
  };
}

/** Bounded visual response for low hover above a visible water surface. */
export function waterWashState(input: WaterViewUpdate): WaterWashState {
  if (
    !input.active ||
    !input.flight.hoverActive ||
    input.waterSurfaceY === undefined ||
    !Number.isFinite(input.waterSurfaceY)
  ) {
    return NO_WATER_WASH;
  }
  const clearance = input.flight.position.y - input.waterSurfaceY;
  if (clearance < 0 || clearance >= MAX_WATER_WASH_CLEARANCE) return NO_WATER_WASH;
  const proximity = 1 - clearance / MAX_WATER_WASH_CLEARANCE;
  const motion = Math.min(1, Math.hypot(input.flight.velocity.x, input.flight.velocity.z) / 8);
  return {
    visible: true,
    radius: 2.2 + proximity * 3.2 + motion * 1.1,
    alpha: 0.2 + proximity * 0.34,
  };
}

/** Lightweight water presentation with shared material and one mesh per generated body. */
export function createWaterView(
  scene: Scene,
  bodies: readonly Readonly<WaterBody>[] = [],
  biome: MissionDefinition['biome'] = 'desert',
): WaterView {
  if (bodies.length === 0) return EMPTY_WATER_VIEW;
  const texture = createWaterTexture(scene);
  const material = createWaterMaterial(scene, texture, biome);
  const emissiveBase = biome === 'forest' ? { r: 0.06, g: 0.18, b: 0.19 } : { r: 0.08, g: 0.24, b: 0.25 };
  const surfaces = bodies.map((body) => {
    const geometry = buildWaterGeometry(body);
    return { mesh: createBodyMesh(scene, body, geometry, material), geometry };
  });
  const surfaceVertexBufferBytes = surfaces.reduce(
    (total, { geometry }) =>
      total +
      geometry.positions.byteLength +
      geometry.normals.byteLength +
      geometry.uvs.byteLength +
      geometry.colors.byteLength,
    0,
  );
  const surfaceIndexBufferBytes = surfaces.reduce(
    (total, { geometry }) => total + geometry.indices.byteLength,
    0,
  );
  const diagnostics: WaterViewDiagnostics = Object.freeze({
    bodyCount: bodies.length,
    meshCount: surfaces.length,
    surfaceVertices: surfaces.reduce((total, { geometry }) => total + geometry.positions.length / 3, 0),
    surfaceIndices: surfaces.reduce((total, { geometry }) => total + geometry.indices.length, 0),
    surfaceVertexBufferBytes,
    surfaceIndexBufferBytes,
    surfaceGeometryBytes: surfaceVertexBufferBytes + surfaceIndexBufferBytes,
  });
  const rippleMaterial = createRippleMaterial(scene);
  const ripple = CreateTorus('water-rotor-ripple', { diameter: 2, thickness: 0.08, tessellation: 40 }, scene);
  ripple.material = rippleMaterial;
  ripple.isPickable = false;
  ripple.checkCollisions = false;
  ripple.alphaIndex = 21;
  ripple.setEnabled(false);
  let elapsedSeconds = 0;
  let disposed = false;

  return {
    diagnostics: (): WaterViewDiagnostics => (disposed ? EMPTY_WATER_DIAGNOSTICS : diagnostics),
    update(input, frameSeconds): void {
      if (disposed) return;
      elapsedSeconds += Math.max(0, frameSeconds);
      texture.uOffset = (elapsedSeconds * 0.012) % 1;
      texture.vOffset = (elapsedSeconds * -0.006) % 1;
      material.emissiveColor.set(
        emissiveBase.r,
        emissiveBase.g + Math.sin(elapsedSeconds * 0.65) * 0.012,
        emissiveBase.b,
      );
      const wash = waterWashState(input);
      ripple.setEnabled(wash.visible);
      if (!wash.visible || input.waterSurfaceY === undefined) return;
      const pulse = 0.88 + ((elapsedSeconds * 0.75) % 1) * 0.24;
      ripple.position.set(input.flight.position.x, input.waterSurfaceY + 0.065, input.flight.position.z);
      ripple.scaling.setAll(wash.radius * pulse);
      rippleMaterial.alpha = wash.alpha * (1.35 - pulse);
    },
    reset(): void {
      if (disposed) return;
      elapsedSeconds = 0;
      texture.uOffset = 0;
      texture.vOffset = 0;
      ripple.setEnabled(false);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      ripple.dispose(false, false);
      for (const { mesh } of surfaces) mesh.dispose(false, false);
      rippleMaterial.dispose();
      material.dispose(false, false);
      texture.dispose();
    },
  };
}

function createBodyMesh(
  scene: Scene,
  body: Readonly<WaterBody>,
  geometry: Readonly<WaterGeometry>,
  material: StandardMaterial,
): Mesh {
  const mesh = new Mesh(`water-${body.id}`, scene);
  const vertexData = new VertexData();
  vertexData.positions = geometry.positions;
  vertexData.indices = geometry.indices;
  vertexData.normals = geometry.normals;
  vertexData.uvs = geometry.uvs;
  vertexData.colors = geometry.colors;
  vertexData.applyToMesh(mesh, false);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.checkCollisions = false;
  mesh.receiveShadows = true;
  mesh.alphaIndex = 20;
  return mesh;
}

function createWaterMaterial(
  scene: Scene,
  texture: RawTexture,
  biome: MissionDefinition['biome'],
): StandardMaterial {
  const profile =
    biome === 'forest'
      ? { diffuse: '#82c8c0', emissive: '#0f4a4d', specular: '#e8fff7' }
      : { diffuse: '#a7e6df', emissive: '#146269', specular: '#f4fff8' };
  const material = new StandardMaterial('battlefield-water', scene);
  material.diffuseColor = Color3.FromHexString(profile.diffuse);
  material.emissiveColor = Color3.FromHexString(profile.emissive);
  material.specularColor = Color3.FromHexString(profile.specular);
  material.specularPower = 128;
  material.alpha = 0.9;
  material.diffuseTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  material.needDepthPrePass = true;
  // Water stays visible from the elevated right-handed camera regardless of authored winding.
  material.backFaceCulling = false;
  return material;
}

function appendSpanGeometry(
  spans: readonly WaterSpan[],
  span: Readonly<WaterSpan>,
  y: number,
  positions: number[],
  indices: number[],
  uvs: number[],
  colors: number[],
): void {
  const shoreWidth = Math.min(0.25, (span.maxX - span.minX) / 3);
  const xs = [span.minX, span.minX + shoreWidth, span.maxX - shoreWidth, span.maxX];
  const zs = [span.z, span.z + 0.22, span.z + 0.78, span.z + 1];
  const offset = positions.length / 3;
  for (let row = 0; row < zs.length; row += 1) {
    for (let column = 0; column < xs.length; column += 1) {
      const x = xs[column]!;
      const z = zs[row]!;
      positions.push(x, y, z);
      uvs.push(x / WATER_TEXTURE_SCALE, z / WATER_TEXTURE_SCALE);
      const sideShore = column === 0 || column === xs.length - 1;
      const northShore = row === 0 && !rowContains(spans, span.z - 1, x);
      const southShore = row === zs.length - 1 && !rowContains(spans, span.z + 1, x);
      colors.push(...(sideShore || northShore || southShore ? [1, 1, 1, 1] : [0.72, 0.9, 1, 1]));
    }
  }
  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      const topLeft = offset + row * 4 + column;
      const topRight = topLeft + 1;
      const bottomLeft = topLeft + 4;
      const bottomRight = bottomLeft + 1;
      // Counter-clockwise from above in the game's right-handed scene.
      indices.push(topLeft, bottomRight, topRight, topLeft, bottomLeft, bottomRight);
    }
  }
}

function rowContains(spans: readonly WaterSpan[], z: number, x: number): boolean {
  return spans.some((candidate) => candidate.z === z && x >= candidate.minX && x <= candidate.maxX);
}

function createRippleMaterial(scene: Scene): StandardMaterial {
  const material = new StandardMaterial('water-rotor-ripple-material', scene);
  material.diffuseColor = Color3.FromHexString('#c9f4ed');
  material.emissiveColor = Color3.FromHexString('#5aaeb2');
  material.alpha = 0.42;
  material.disableLighting = true;
  return material;
}

function createWaterTexture(scene: Scene): RawTexture {
  const data = generateWaterTextureData();
  const texture = RawTexture.CreateRGBATexture(
    data,
    WATER_TEXTURE_SIZE,
    WATER_TEXTURE_SIZE,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  texture.name = 'water-ripple-texture';
  texture.hasAlpha = true;
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 4;
  return texture;
}

/** Deterministic tileable cyan water with curved, locally broken sky glints. */
export function generateWaterTextureData(): Uint8Array {
  const data = new Uint8Array(WATER_TEXTURE_SIZE * WATER_TEXTURE_SIZE * 4);
  const radians = Math.PI * 2;
  for (let y = 0; y < WATER_TEXTURE_SIZE; y += 1) {
    for (let x = 0; x < WATER_TEXTURE_SIZE; x += 1) {
      const offset = (y * WATER_TEXTURE_SIZE + x) * 4;
      const curve = Math.sin((x / 48) * radians) * 2.8 + Math.sin((x / 24) * radians + 0.7) * 0.9;
      const band = (((y - curve) % 24) + 24) % 24;
      const distance = Math.min(band, 24 - band);
      const narrowGlint = Math.max(0, 1 - distance / 1.45);
      const stagger = (x + Math.floor(y / 24) * 12) % 48;
      const localStrength = 0.16 + Math.max(0, Math.cos((stagger / 48) * radians)) ** 4 * 0.84;
      const softVariation = Math.sin((x / 32) * radians + 0.35) * Math.sin((y / 48) * radians + 1.1) * 4;
      const highlight = narrowGlint * (18 + localStrength * 14);
      data[offset] = Math.round(132 + softVariation + highlight);
      data[offset + 1] = Math.round(188 + softVariation + highlight);
      data[offset + 2] = Math.round(194 + softVariation + highlight);
      data[offset + 3] = 242;
    }
  }
  return data;
}

const EMPTY_WATER_VIEW: WaterView = Object.freeze({
  diagnostics: (): WaterViewDiagnostics => EMPTY_WATER_DIAGNOSTICS,
  update: (): void => {},
  reset: (): void => {},
  dispose: (): void => {},
});
