import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin.js';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { geometryByteLength, shadeVoxelColors } from './chunk-geometry';
import type { ChunkMesh } from './voxel-world';

export interface ChunkGeometrySource {
  getChunks(): readonly string[];
  meshChunk(key: string): ChunkMesh;
}

export interface ChunkRenderTiming {
  meshGenerationMs: number;
  meshUpdateMs: number;
  colliderRebuildMs: number;
}

interface ChunkView {
  mesh: Mesh;
  collider: PhysicsAggregate | undefined;
  geometryBytes: number;
}

export interface ChunkRendererOptions {
  physicsColliders?: boolean;
  shadeVoxelColors?: boolean;
}

/** Synchronous presentation adapter. Geometry and optional colliders change together. */
export class ChunkRenderer {
  private readonly chunks = new Map<string, ChunkView>();

  constructor(
    private readonly scene: Scene,
    private readonly material: StandardMaterial,
    private readonly shadows: ShadowGenerator,
    private readonly options: ChunkRendererOptions = {},
  ) {}

  rebuildAll(source: ChunkGeometrySource): void {
    this.dispose();
    for (const key of source.getChunks()) this.rebuildChunk(source, key);
  }

  rebuildChunk(source: ChunkGeometrySource, key: string): ChunkRenderTiming {
    const generatedAt = performance.now();
    const geometry = source.meshChunk(key);
    let meshGenerationMs = performance.now() - generatedAt;
    let meshUpdateMs = 0;
    let colliderRebuildMs = 0;
    const old = this.chunks.get(key);

    if (old) {
      const colliderStartedAt = performance.now();
      old.collider?.dispose();
      if (old.collider) colliderRebuildMs += performance.now() - colliderStartedAt;
      const updateStartedAt = performance.now();
      this.shadows.removeShadowCaster(old.mesh);
      old.mesh.dispose();
      this.chunks.delete(key);
      meshUpdateMs += performance.now() - updateStartedAt;
    }

    if (geometry.indices.length === 0) {
      return { meshGenerationMs, meshUpdateMs, colliderRebuildMs };
    }

    const normalsStartedAt = performance.now();
    const normals = new Float32Array(geometry.positions.length);
    VertexData.ComputeNormals(geometry.positions, geometry.indices, normals, {
      useRightHandedSystem: this.scene.useRightHandedSystem,
    });
    const colors = this.options.shadeVoxelColors ? shadeVoxelColors(geometry, normals) : geometry.colors;
    meshGenerationMs += performance.now() - normalsStartedAt;

    const updateStartedAt = performance.now();
    const mesh = new Mesh(`voxel-chunk-${key}`, this.scene);
    // The core emits outward CCW triangles in right-handed world coordinates.
    mesh.sideOrientation = Material.CounterClockWiseSideOrientation;
    const vertexData = new VertexData();
    vertexData.positions = geometry.positions;
    vertexData.indices = geometry.indices;
    vertexData.colors = colors;
    vertexData.normals = normals;
    vertexData.applyToMesh(mesh, false);
    mesh.material = this.material;
    mesh.receiveShadows = true;
    mesh.isPickable = true;
    this.shadows.addShadowCaster(mesh);
    meshUpdateMs += performance.now() - updateStartedAt;

    let collider: PhysicsAggregate | undefined;
    if (this.options.physicsColliders) {
      const colliderStartedAt = performance.now();
      collider = new PhysicsAggregate(mesh, PhysicsShapeType.MESH, { mass: 0 }, this.scene);
      colliderRebuildMs += performance.now() - colliderStartedAt;
    }

    this.chunks.set(key, {
      mesh,
      collider,
      geometryBytes: geometryByteLength(geometry, normals),
    });
    return { meshGenerationMs, meshUpdateMs, colliderRebuildMs };
  }

  get trackedGeometryBytes(): number {
    let bytes = 0;
    for (const chunk of this.chunks.values()) bytes += chunk.geometryBytes;
    return bytes;
  }

  dispose(): void {
    for (const { collider, mesh } of this.chunks.values()) {
      collider?.dispose();
      this.shadows.removeShadowCaster(mesh);
      mesh.dispose();
    }
    this.chunks.clear();
  }
}
