import { type AssetContainer } from '@babylonjs/core/assetContainer.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { type Scene } from '@babylonjs/core/scene.js';

import uazAssetUrl from '../../assets/models/uaz-469.glb?url';
import { createModelPaint, type ModelPaint } from './model-paint.js';
import { type ScoutVehicleModel } from './scout-vehicles.js';

const ASSET_ID = 'uaz-469';
const ROOT = `scout-${ASSET_ID}`;
const SWIVEL = `scout-swivel-${ASSET_ID}`;
const MUZZLE = `scout-weapon-anchor-${ASSET_ID}`;
const WINDUP = `scout-windup-anchor-${ASSET_ID}`;

export interface UazAsset {
  instantiate(id: string): ScoutVehicleModel;
  applyPaint(paint: ModelPaint): void;
  dispose(): void;
}

/** Load the scene-owned asset template. Each deployed scout clones from this template. */
export async function loadUazAsset(
  scene: Scene,
  source: string | ArrayBufferView = uazAssetUrl,
): Promise<UazAsset> {
  await Promise.all([
    import('@babylonjs/loaders/glTF/glTFFileLoader.js'),
    import('@babylonjs/loaders/glTF/2.0/index.js'),
  ]);
  const container = await LoadAssetContainerAsync(source, scene, { pluginExtension: '.glb' });
  try {
    const nodes = [...container.transformNodes, ...container.meshes];
    const root = namedNode(nodes, ROOT);
    const swivel = namedNode(nodes, SWIVEL);
    if (
      !swivel.isDescendantOf(root) ||
      !namedNode(nodes, MUZZLE).isDescendantOf(swivel) ||
      !namedNode(nodes, WINDUP).isDescendantOf(swivel) ||
      !container.meshes.some((mesh) => mesh.getTotalVertices() > 0 && mesh.isDescendantOf(root)) ||
      container.animationGroups.length > 0 ||
      container.skeletons.length > 0
    ) {
      throw new Error(
        'The UAZ GLB requires rigid scout geometry and both weapon anchors under its swivel pivot.',
      );
    }
    return {
      instantiate: (id) => instantiateUaz(container, scene, id),
      applyPaint: createModelPaint(container.meshes),
      dispose: () => container.dispose(),
    };
  } catch (error) {
    container.dispose();
    throw error;
  }
}

function instantiateUaz(container: AssetContainer, scene: Scene, id: string): ScoutVehicleModel {
  // Clone meshes so the existing wreck adapter can replace an individual scout's materials.
  const { rootNodes } = container.instantiateModelsToScene((name) => name.replace(ASSET_ID, id), false, {
    doNotInstantiate: true,
  });
  const nodes = rootNodes.flatMap((node) => [node, ...node.getDescendants()]).filter(isTransformNode);
  const originalSwivel = namedNode(nodes, `scout-swivel-${id}`);
  const weaponAnchor = namedNode(nodes, `scout-weapon-anchor-${id}`);
  const windupAnchor = namedNode(nodes, `scout-windup-anchor-${id}`);
  const armoredParts = nodes.filter(
    (node): node is Mesh => node instanceof Mesh && node.getTotalVertices() > 0,
  );
  const opaqueShadowMeshes = armoredParts.filter((mesh) => !mesh.material?.needAlphaBlendingForMesh(mesh));
  const root = new TransformNode(`scout-${id}`, scene);
  const swivel = new TransformNode(`scout-swivel-${id}`, scene);
  namedNode(nodes, root.name).name += '-asset';
  originalSwivel.name += '-asset';

  // Keep the game pivots in Babylon coordinates and let the loader's handedness conversion
  // stay on the asset nodes. World-preserving parenting also preserves Blender-authored pivots.
  for (const node of rootNodes) node.parent = root;
  swivel.position.copyFrom(originalSwivel.getAbsolutePosition());
  swivel.parent = root;
  originalSwivel.setParent(swivel);

  const weaponHeight = weaponAnchor.getAbsolutePosition().y;
  const windupPosition = windupAnchor.getAbsolutePosition().subtract(swivel.getAbsolutePosition());
  return { root, swivel, weaponAnchor, armoredParts, opaqueShadowMeshes, weaponHeight, windupPosition };
}

function isTransformNode(node: unknown): node is TransformNode {
  return node instanceof TransformNode;
}

function namedNode(nodes: readonly TransformNode[], name: string): TransformNode {
  const named = nodes.filter((node) => node.name === name);
  if (named.length !== 1) throw new Error(`The UAZ GLB must contain one node named ${name}.`);
  return named[0]!;
}
