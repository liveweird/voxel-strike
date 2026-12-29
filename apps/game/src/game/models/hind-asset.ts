import type { AssetContainer } from '@babylonjs/core/assetContainer.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import hindAssetUrl from '../../assets/models/mi-24.glb?url';
import { createEnemyRotorAnimation, type EnemyHelicopterModel } from './enemy-helicopters.js';
import { wrapAssetPivot } from './glb-pivot.js';

const SOURCE_PREFIX = 'enemy-mi24-';
const BODY = 'body';
const MAIN_ROTOR = 'mi24-main-rotor';
const TAIL_ROTOR = 'mi24-tail-rotor';
const WEAPON = 'weapon-anchor';

export interface HindAsset {
  instantiate(id: string): EnemyHelicopterModel;
  dispose(): void;
}

/** Loads one scene-owned Hind template for successive sorties and their separate aircraft. */
export async function loadHindAsset(
  scene: Scene,
  source: string | ArrayBufferView = hindAssetUrl,
): Promise<HindAsset> {
  await Promise.all([
    import('@babylonjs/loaders/glTF/glTFFileLoader.js'),
    import('@babylonjs/loaders/glTF/2.0/index.js'),
  ]);
  const container = await LoadAssetContainerAsync(source, scene, { pluginExtension: '.glb' });
  try {
    const nodes = [...container.transformNodes, ...container.meshes];
    const root = namedNode(nodes, SOURCE_PREFIX, 'root');
    const body = namedNode(nodes, SOURCE_PREFIX, BODY);
    const mainRotor = namedNode(nodes, SOURCE_PREFIX, MAIN_ROTOR);
    const tailRotor = namedNode(nodes, SOURCE_PREFIX, TAIL_ROTOR);
    const geometry = nodes.filter(isModelMesh);
    if (
      body.parent !== root ||
      mainRotor.parent !== body ||
      tailRotor.parent !== body ||
      !namedNode(nodes, SOURCE_PREFIX, WEAPON).isDescendantOf(body) ||
      !namedNode(geometry, SOURCE_PREFIX, `${MAIN_ROTOR}-blur`).isDescendantOf(mainRotor) ||
      !namedNode(geometry, SOURCE_PREFIX, `${TAIL_ROTOR}-blur`).isDescendantOf(tailRotor) ||
      !geometry.every((mesh) => mesh.isDescendantOf(body)) ||
      container.animationGroups.length > 0 ||
      container.skeletons.length > 0
    ) {
      throw new Error(
        'The Mi-24 GLB requires rigid geometry, rotor pivots and blur, and a weapon anchor under its body.',
      );
    }
    return {
      instantiate: (id) => instantiateHind(container, scene, id),
      dispose: () => container.dispose(),
    };
  } catch (error) {
    container.dispose();
    throw error;
  }
}

function instantiateHind(container: AssetContainer, scene: Scene, id: string): EnemyHelicopterModel {
  const prefix = `enemy-${id}-`;
  // Clone each mesh so wreck materials can be replaced without affecting other aircraft.
  const { rootNodes } = container.instantiateModelsToScene(
    (name) => (name.startsWith(SOURCE_PREFIX) ? prefix + name.slice(SOURCE_PREFIX.length) : name),
    false,
    { doNotInstantiate: true },
  );
  const nodes = rootNodes
    .flatMap((node) => [node, ...node.getDescendants()])
    .filter((node) => node instanceof TransformNode);
  const meshes = nodes.filter(isModelMesh);
  const rotorBlurMeshes = [
    namedNode(meshes, prefix, `${MAIN_ROTOR}-blur`),
    namedNode(meshes, prefix, `${TAIL_ROTOR}-blur`),
  ];
  for (const blur of rotorBlurMeshes) blur.isPickable = false;
  const opaqueShadowMeshes = meshes.filter(
    (mesh) => !rotorBlurMeshes.includes(mesh) && !mesh.material?.needAlphaBlendingForMesh(mesh),
  );
  const root = new TransformNode(`${prefix}root`, scene);
  namedNode(nodes, prefix, 'root').name += '-asset';
  for (const node of rootNodes) node.parent = root;
  const body = wrapAssetPivot(namedNode(nodes, prefix, BODY), root);
  const mainRotors = [wrapAssetPivot(namedNode(nodes, prefix, MAIN_ROTOR), body)];
  const tailRotor = wrapAssetPivot(namedNode(nodes, prefix, TAIL_ROTOR), body);
  const weaponAnchor = namedNode(nodes, prefix, WEAPON);
  const animateRotors = createEnemyRotorAnimation(mainRotors, tailRotor);
  return {
    variant: 'mi-24',
    root,
    body,
    mainRotors,
    tailRotor,
    weaponAnchor,
    opaqueShadowMeshes,
    rotorBlurMeshes,
    animateRotors: (deltaSeconds) => {
      if (!root.isDisposed()) animateRotors(deltaSeconds);
    },
    dispose: () => root.dispose(false),
  };
}

function isModelMesh(node: TransformNode): node is Mesh {
  return node instanceof Mesh && node.getTotalVertices() > 0;
}

function namedNode<T extends TransformNode>(nodes: readonly T[], prefix: string, localName: string): T {
  const name = prefix + localName;
  const matching = nodes.filter((node) => node.name === name);
  if (matching.length !== 1) throw new Error(`The Mi-24 GLB must contain one node named ${name}.`);
  return matching[0]!;
}
