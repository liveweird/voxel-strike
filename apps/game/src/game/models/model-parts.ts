import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

export interface ModelPartOptions {
  parent?: TransformNode;
  castsShadow?: boolean;
}

export interface ModelPartRegistry {
  readonly opaqueShadowMeshes: readonly Mesh[];
  register<T extends Mesh>(mesh: T, options?: ModelPartOptions): T;
}

/** Parents procedural model parts and records only the opaque shadow casters. */
export function createModelPartRegistry(defaultParent: TransformNode): ModelPartRegistry {
  const opaqueShadowMeshes: Mesh[] = [];

  return {
    opaqueShadowMeshes,
    register<T extends Mesh>(mesh: T, options: ModelPartOptions = {}): T {
      mesh.parent = options.parent ?? defaultParent;
      if (options.castsShadow ?? true) opaqueShadowMeshes.push(mesh);
      return mesh;
    },
  };
}
