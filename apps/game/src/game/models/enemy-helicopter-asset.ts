import type { AssetContainer } from '@babylonjs/core/assetContainer.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import {
  createEnemyRotorAnimation,
  type EnemyHelicopterModel,
  type EnemyHelicopterVariant,
} from './enemy-helicopters.js';
import { wrapAssetPivot } from './glb-pivot.js';
import { enemyLaunchName, enemyMissileLaunchPoints, enemyRocketLaunchPoints } from './helicopter-launches.js';
import { createModelPaint, type ModelPaint } from './model-paint.js';

const BODY = 'body';
const WEAPON = 'weapon-anchor';

interface EnemyHelicopterRig {
  readonly prefix: string;
  readonly mainRotors: readonly string[];
  readonly tailRotor?: string;
  loadUrl(): Promise<string>;
}

const rigs: Readonly<Record<EnemyHelicopterVariant, EnemyHelicopterRig>> = {
  'mi-24': {
    prefix: 'enemy-mi24-',
    mainRotors: ['mi24-main-rotor'],
    tailRotor: 'mi24-tail-rotor',
    loadUrl: () => import('../../assets/models/mi-24.glb?url').then((module) => module.default),
  },
  'mi-28': {
    prefix: 'enemy-mi28-',
    mainRotors: ['mi28-main-rotor'],
    tailRotor: 'mi28-tail-rotor',
    loadUrl: () => import('../../assets/models/mi-28.glb?url').then((module) => module.default),
  },
  'ka-50': {
    prefix: 'enemy-ka50-',
    mainRotors: ['ka50-main-rotor-lower', 'ka50-main-rotor-upper'],
    loadUrl: () => import('../../assets/models/ka-50.glb?url').then((module) => module.default),
  },
};

export interface EnemyHelicopterAsset {
  readonly variant: EnemyHelicopterVariant;
  instantiate(id: string): EnemyHelicopterModel;
  applyPaint(paint: ModelPaint): void;
  dispose(): void;
}

/** Loads one scene-owned template for successive sorties and their separate aircraft. */
export async function loadEnemyHelicopterAsset(
  scene: Scene,
  variant: EnemyHelicopterVariant,
  source?: string | ArrayBufferView,
): Promise<EnemyHelicopterAsset> {
  const rig = rigs[variant];
  const [assetSource] = await Promise.all([
    source ?? rig.loadUrl(),
    import('@babylonjs/loaders/glTF/glTFFileLoader.js'),
    import('@babylonjs/loaders/glTF/2.0/index.js'),
  ]);
  const container = await LoadAssetContainerAsync(assetSource, scene, { pluginExtension: '.glb' });
  try {
    const { prefix } = rig;
    const nodes = [...container.transformNodes, ...container.meshes];
    const root = namedNode(nodes, prefix, 'root');
    const body = namedNode(nodes, prefix, BODY);
    const geometry = nodes.filter(isModelMesh);
    if (
      body.parent !== root ||
      !namedNode(nodes, prefix, WEAPON).isDescendantOf(body) ||
      !launchNodes(nodes, prefix, variant, 'rocket').every((launch) => launch.isDescendantOf(body)) ||
      !launchNodes(nodes, prefix, variant, 'missile').every((launch) => launch.isDescendantOf(body)) ||
      !rotorNames(rig).every((name) => {
        const pivot = namedNode(nodes, prefix, name);
        return pivot.parent === body && namedNode(geometry, prefix, `${name}-blur`).isDescendantOf(pivot);
      }) ||
      !geometry.every((mesh) => mesh.isDescendantOf(body)) ||
      container.animationGroups.length > 0 ||
      container.skeletons.length > 0
    ) {
      throw new Error(
        `The ${variant} GLB requires rigid geometry, rotor pivots and blur, and weapon anchors under its body.`,
      );
    }
    return {
      variant,
      instantiate: (id) => instantiateEnemyHelicopter(container, scene, id, variant, rig),
      applyPaint: createModelPaint(geometry),
      dispose: () => container.dispose(),
    };
  } catch (error) {
    container.dispose();
    throw error;
  }
}

function instantiateEnemyHelicopter(
  container: AssetContainer,
  scene: Scene,
  id: string,
  variant: EnemyHelicopterVariant,
  rig: EnemyHelicopterRig,
): EnemyHelicopterModel {
  const prefix = `enemy-${id}-`;
  // Clone each mesh so wreck materials can be replaced without affecting other aircraft.
  const { rootNodes } = container.instantiateModelsToScene(
    (name) => (name.startsWith(rig.prefix) ? prefix + name.slice(rig.prefix.length) : name),
    false,
    { doNotInstantiate: true },
  );
  const nodes = rootNodes
    .flatMap((node) => [node, ...node.getDescendants()])
    .filter((node) => node instanceof TransformNode);
  const meshes = nodes.filter(isModelMesh);
  const rotorBlurMeshes = rotorNames(rig).map((name) => namedNode(meshes, prefix, `${name}-blur`));
  for (const blur of rotorBlurMeshes) blur.isPickable = false;
  const opaqueShadowMeshes = meshes.filter(
    (mesh) => !rotorBlurMeshes.includes(mesh) && !mesh.material?.needAlphaBlendingForMesh(mesh),
  );
  const root = new TransformNode(`${prefix}root`, scene);
  namedNode(nodes, prefix, 'root').name += '-asset';
  for (const node of rootNodes) node.parent = root;
  const body = wrapAssetPivot(namedNode(nodes, prefix, BODY), root);
  const mainRotors = rig.mainRotors.map((name) => wrapAssetPivot(namedNode(nodes, prefix, name), body));
  const tailRotor = rig.tailRotor ? wrapAssetPivot(namedNode(nodes, prefix, rig.tailRotor), body) : null;
  const weaponAnchor = namedNode(nodes, prefix, WEAPON);
  const rocketLaunches = launchNodes(nodes, prefix, variant, 'rocket');
  const missileLaunches = launchNodes(nodes, prefix, variant, 'missile');
  const animateRotors = createEnemyRotorAnimation(mainRotors, tailRotor);
  return {
    variant,
    root,
    body,
    mainRotors,
    tailRotor,
    weaponAnchor,
    rocketLaunches,
    missileLaunches,
    opaqueShadowMeshes,
    rotorBlurMeshes,
    animateRotors: (deltaSeconds) => {
      if (!root.isDisposed()) animateRotors(deltaSeconds);
    },
    dispose: () => root.dispose(false),
  };
}

function launchNodes(
  nodes: readonly TransformNode[],
  prefix: string,
  variant: EnemyHelicopterVariant,
  weapon: 'rocket' | 'missile',
): readonly TransformNode[] {
  const points = weapon === 'rocket' ? enemyRocketLaunchPoints[variant] : enemyMissileLaunchPoints[variant];
  return points.map((_, index) => namedNode(nodes, prefix, enemyLaunchName(weapon, index)));
}

function rotorNames(rig: EnemyHelicopterRig): readonly string[] {
  return rig.tailRotor ? [...rig.mainRotors, rig.tailRotor] : rig.mainRotors;
}

function isModelMesh(node: TransformNode): node is Mesh {
  return node instanceof Mesh && node.getTotalVertices() > 0;
}

function namedNode<T extends TransformNode>(nodes: readonly T[], prefix: string, localName: string): T {
  const name = prefix + localName;
  const matching = nodes.filter((node) => node.name === name);
  if (matching.length !== 1) throw new Error(`The enemy helicopter GLB must contain one node named ${name}.`);
  return matching[0]!;
}
