import { type AssetContainer } from '@babylonjs/core/assetContainer.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import apacheAssetUrl from '../../assets/models/apache.glb?url';
import type { ApacheModel } from './apache.js';
import { wrapAssetPivot } from './glb-pivot.js';
import { apacheMissileLaunchNames, apacheRocketLaunchNames } from './helicopter-launches.js';
import { createModelPaint, type ModelPaint } from './model-paint.js';

const ROOT = 'helicopter-root';
const ATTITUDE = 'helicopter-attitude';
const MAIN_ROTOR = 'main-rotor';
const TAIL_ROTOR = 'tail-rotor';
const TURRET = 'nose-turret';
const CANNON_MUZZLE = 'helicopter-cannon-muzzle';

export interface ApacheAsset {
  instantiate(): ApacheModel;
  dispose(): void;
}

/** Load the editable Apache model once for the lifetime of the scene. */
export async function loadApacheAsset(
  scene: Scene,
  source: string | ArrayBufferView = apacheAssetUrl,
): Promise<ApacheAsset & { applyPaint(paint: ModelPaint): void }> {
  await Promise.all([
    import('@babylonjs/loaders/glTF/glTFFileLoader.js'),
    import('@babylonjs/loaders/glTF/2.0/index.js'),
  ]);
  const container = await LoadAssetContainerAsync(source, scene, { pluginExtension: '.glb' });
  try {
    const nodes = [...container.transformNodes, ...container.meshes];
    const root = namedNode(nodes, ROOT);
    const attitude = namedNode(nodes, ATTITUDE);
    const turret = namedNode(nodes, TURRET);
    if (
      attitude.parent !== root ||
      [MAIN_ROTOR, TAIL_ROTOR, TURRET].some((name) => namedNode(nodes, name).parent !== attitude) ||
      !namedNode(nodes, CANNON_MUZZLE).isDescendantOf(turret) ||
      [...apacheRocketLaunchNames, ...apacheMissileLaunchNames].some(
        (name) => !namedNode(nodes, name).isDescendantOf(attitude),
      ) ||
      !container.meshes.some((mesh) => mesh.getTotalVertices() > 0 && mesh.isDescendantOf(root)) ||
      container.animationGroups.length > 0 ||
      container.skeletons.length > 0
    ) {
      throw new Error(
        'The Apache GLB requires rigid geometry, rotor and turret pivots, and its weapon launch anchors.',
      );
    }
    return {
      instantiate: () => instantiateApache(container, scene),
      applyPaint: createModelPaint(container.meshes),
      dispose: () => container.dispose(),
    };
  } catch (error) {
    container.dispose();
    throw error;
  }
}

function instantiateApache(container: AssetContainer, scene: Scene): ApacheModel {
  const { rootNodes } = container.instantiateModelsToScene((name) => name, false, {
    doNotInstantiate: true,
  });
  const nodes = rootNodes
    .flatMap((node) => [node, ...node.getDescendants()])
    .filter((node) => node instanceof TransformNode);
  const assetRoot = namedNode(nodes, ROOT);
  const shadowMeshes = nodes.filter(
    (node): node is Mesh =>
      node instanceof Mesh &&
      node.isDescendantOf(assetRoot) &&
      node.getTotalVertices() > 0 &&
      !node.material?.needAlphaBlendingForMesh(node),
  );
  const root = new TransformNode(ROOT, scene);
  assetRoot.name += '-asset';
  for (const node of rootNodes) node.parent = root;

  const attitude = wrapAssetPivot(namedNode(nodes, ATTITUDE), root);
  const mainRotor = wrapAssetPivot(namedNode(nodes, MAIN_ROTOR), attitude);
  const tailRotor = wrapAssetPivot(namedNode(nodes, TAIL_ROTOR), attitude);
  const turret = wrapAssetPivot(namedNode(nodes, TURRET), attitude);
  const cannonMuzzle = namedNode(nodes, CANNON_MUZZLE);
  const rocketLaunches = apacheRocketLaunchNames.map((name) => namedNode(nodes, name));
  const missileLaunches = apacheMissileLaunchNames.map((name) => namedNode(nodes, name));
  return {
    root,
    attitude,
    mainRotor,
    tailRotor,
    turret,
    cannonMuzzle,
    missileLaunch: rocketLaunches[0]!,
    rocketLaunches,
    missileLaunches,
    shadowMeshes,
    dispose: () => root.dispose(false),
  };
}

function namedNode(nodes: readonly TransformNode[], name: string): TransformNode {
  const named = nodes.filter((node) => node.name === name);
  if (named.length !== 1) throw new Error(`The Apache GLB must contain one node named ${name}.`);
  return named[0]!;
}
