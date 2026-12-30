import type { AssetContainer } from '@babylonjs/core/assetContainer.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import alliedRelayUrl from '../../assets/models/allied-relay.glb?url&no-inline';
import legacyTurretUrl from '../../assets/models/legacy-turret.glb?url&no-inline';
import rescuePersonUrl from '../../assets/models/rescue-person.glb?url&no-inline';
import retrieveCaseUrl from '../../assets/models/retrieve-case.glb?url&no-inline';
import supplyCrateUrl from '../../assets/models/supply-crate.glb?url&no-inline';
import supplyParachuteUrl from '../../assets/models/supply-parachute.glb?url&no-inline';
import waveRaiderUrl from '../../assets/models/wave-raider.glb?url&no-inline';
import { wrapAssetPivot } from './glb-pivot.js';
import { createModelPaint, type ModelPaint } from './model-paint.js';

const assetUrls = {
  'allied-relay': alliedRelayUrl,
  'legacy-turret': legacyTurretUrl,
  'rescue-person': rescuePersonUrl,
  'retrieve-case': retrieveCaseUrl,
  'supply-crate': supplyCrateUrl,
  'supply-parachute': supplyParachuteUrl,
  'wave-raider': waveRaiderUrl,
} as const;

export type SortieModelId = keyof typeof assetUrls;

export interface SortieModelInstance {
  readonly root: TransformNode;
  readonly parts: readonly Mesh[];
  readonly swivel?: TransformNode;
  readonly signal?: Mesh;
}

export interface SortieModelAsset {
  instantiate(id: string): SortieModelInstance;
  applyPaint(paint: ModelPaint): void;
  dispose(): void;
}

const ROOT = 'asset-root';
const INSTANCE = 'model-instance';
const TURRET_SWIVEL = `turret-swivel-${INSTANCE}`;
const RELAY_PANEL = 'allied-relay-panel';

const instanceRootNames: Record<SortieModelId, string> = {
  'allied-relay': 'allied-relay',
  'legacy-turret': `turret-${INSTANCE}`,
  'rescue-person': `objective-subject-${INSTANCE}`,
  'retrieve-case': `objective-subject-${INSTANCE}`,
  'supply-crate': `supply-crate-${INSTANCE}`,
  'supply-parachute': `supply-parachute-${INSTANCE}`,
  'wave-raider': INSTANCE,
};

/** Load a scene-owned template for a legacy actor or mission prop. */
export async function loadSortieModelAsset(
  scene: Scene,
  model: SortieModelId,
  source: string | ArrayBufferView = assetUrls[model],
): Promise<SortieModelAsset> {
  await Promise.all([
    import('@babylonjs/loaders/glTF/glTFFileLoader.js'),
    import('@babylonjs/loaders/glTF/2.0/index.js'),
  ]);
  const container = await LoadAssetContainerAsync(source, scene, { pluginExtension: '.glb' });
  try {
    const nodes = [...container.transformNodes, ...container.meshes];
    const root = namedNode(nodes, ROOT, model);
    const parts = container.meshes.filter(isPart);
    if (
      !parts.length ||
      !parts.every((part) => part.isDescendantOf(root)) ||
      container.animationGroups.length > 0 ||
      container.skeletons.length > 0
    ) {
      throw new Error(`The ${model} GLB requires rigid geometry below ${ROOT}.`);
    }
    if (model === 'legacy-turret' && !namedNode(nodes, TURRET_SWIVEL, model).isDescendantOf(root)) {
      throw new Error(`The ${model} GLB requires ${TURRET_SWIVEL} below ${ROOT}.`);
    }
    if (model === 'allied-relay') namedNode(parts, RELAY_PANEL, model);
    return {
      instantiate: (id) => instantiate(container, scene, model, id),
      applyPaint: createModelPaint(parts),
      dispose: () => container.dispose(),
    };
  } catch (error) {
    container.dispose();
    throw error;
  }
}

function instantiate(
  container: AssetContainer,
  scene: Scene,
  model: SortieModelId,
  id: string,
): SortieModelInstance {
  const { rootNodes } = container.instantiateModelsToScene((name) => name.replace(INSTANCE, id), false, {
    doNotInstantiate: true,
  });
  const nodes = rootNodes
    .flatMap((node) => [node, ...node.getDescendants()])
    .filter((node) => node instanceof TransformNode);
  const source = namedNode(nodes, ROOT, model);
  const root = new TransformNode(instanceRootNames[model].replace(INSTANCE, id), scene);
  source.name = `${root.name}-asset`;
  // Keep the imported pose while dropping the loader's geometry-free Mesh wrapper.
  source.setParent(root, true);
  for (const originalRoot of rootNodes) {
    if (originalRoot !== source) originalRoot.dispose(false);
  }
  const parts = nodes.filter(isPart);
  if (model === 'legacy-turret') {
    const importedSwivel = namedNode(nodes, TURRET_SWIVEL.replace(INSTANCE, id), model);
    return { root, parts, swivel: wrapAssetPivot(importedSwivel, root) };
  }
  if (model === 'allied-relay') return { root, parts, signal: namedNode(parts, RELAY_PANEL, model) };
  return { root, parts };
}

function isPart(node: unknown): node is Mesh {
  return node instanceof Mesh && node.getTotalVertices() > 0;
}

function namedNode<T extends TransformNode>(nodes: readonly T[], name: string, model: SortieModelId): T {
  const named = nodes.filter((node) => node.name === name);
  if (named.length !== 1) throw new Error(`The ${model} GLB must contain one node named ${name}.`);
  return named[0]!;
}
