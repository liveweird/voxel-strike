import { type AssetContainer } from '@babylonjs/core/assetContainer.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { GroundEquipmentId } from '@voxel-strike/generation';

import btr80Url from '../../assets/models/btr-80.glb?url&no-inline';
import iglaUrl from '../../assets/models/igla.glb?url&no-inline';
import strelaUrl from '../../assets/models/strela.glb?url&no-inline';
import mortarTeamUrl from '../../assets/models/mortar-team.glb?url&no-inline';
import bmp2Url from '../../assets/models/bmp-2.glb?url&no-inline';
import t72Url from '../../assets/models/t-72.glb?url&no-inline';
import t80Url from '../../assets/models/t-80.glb?url&no-inline';
import shilkaUrl from '../../assets/models/zsu-23-4.glb?url&no-inline';
import tunguskaUrl from '../../assets/models/2k22-tunguska-m.glb?url&no-inline';
import osaUrl from '../../assets/models/9k33-osa.glb?url&no-inline';
import bukUrl from '../../assets/models/9k37-buk.glb?url&no-inline';
import s300Url from '../../assets/models/s-300ps.glb?url&no-inline';
import scudUrl from '../../assets/models/scud-b.glb?url&no-inline';
import gradUrl from '../../assets/models/bm-21-grad.glb?url&no-inline';
import { wrapAssetPivot } from './glb-pivot';
import { GROUND_MUZZLE_LAYOUTS } from './ground-muzzle-layout';
import { createModelPaint, type ModelPaint } from './model-paint';
import { loadUazAsset } from './uaz-asset';

const urls: Readonly<Record<Exclude<GroundEquipmentId, 'uaz-469'>, string>> = {
  'btr-80': btr80Url,
  igla: iglaUrl,
  strela: strelaUrl,
  'mortar-team': mortarTeamUrl,
  'bmp-2': bmp2Url,
  't-72': t72Url,
  't-80': t80Url,
  'zsu-23-4': shilkaUrl,
  '2k22-tunguska-m': tunguskaUrl,
  '9k33-osa': osaUrl,
  '9k37-buk': bukUrl,
  's-300ps': s300Url,
  'scud-b': scudUrl,
  'bm-21-grad': gradUrl,
};

export interface GroundModel {
  readonly root: TransformNode;
  readonly swivel: TransformNode;
  readonly weaponAnchor: TransformNode;
  /** Firing order, starting at weaponAnchor, with every node under the swivel. */
  readonly weaponAnchors: readonly TransformNode[];
  readonly recolorableParts: readonly Mesh[];
  readonly opaqueShadowMeshes: readonly Mesh[];
  readonly windupPosition?: Vector3;
}

export interface GroundModelAsset {
  instantiate(id: string): GroundModel;
  applyPaint(paint: ModelPaint): void;
  dispose(): void;
}

/** Each GLB is loaded once per scene and its rigid parts are cloned per actor. */
export async function loadGroundModelAsset(
  scene: Scene,
  variant: GroundEquipmentId,
  source?: string | ArrayBufferView,
): Promise<GroundModelAsset> {
  if (variant === 'uaz-469') {
    const asset = await loadUazAsset(scene, source);
    return {
      instantiate(id) {
        const model = asset.instantiate(id);
        return { ...model, weaponAnchors: [model.weaponAnchor], recolorableParts: model.armoredParts };
      },
      applyPaint: asset.applyPaint,
      dispose: asset.dispose,
    };
  }
  await Promise.all([
    import('@babylonjs/loaders/glTF/glTFFileLoader.js'),
    import('@babylonjs/loaders/glTF/2.0/index.js'),
  ]);
  const container = await LoadAssetContainerAsync(source ?? urls[variant], scene, {
    pluginExtension: '.glb',
  });
  try {
    const nodes = [...container.transformNodes, ...container.meshes];
    const root = rigNode(nodes, 'root');
    const aimsAtRoot = variant === 'igla' || variant === 'strela' || variant === 'mortar-team';
    const swivel = aimsAtRoot ? root : rigNode(nodes, 'swivel');
    const muzzleCount = GROUND_MUZZLE_LAYOUTS[variant].points.length;
    const muzzles = muzzleNodes(nodes, muzzleCount);
    const windup =
      variant === 'btr-80'
        ? uniqueNode(nodes, (node) => node.name === 'ground-windup', 'ground-windup')
        : undefined;
    if (
      (!aimsAtRoot && !swivel.isDescendantOf(root)) ||
      !muzzles.every((muzzle) => muzzle.isDescendantOf(swivel)) ||
      (windup && !windup.isDescendantOf(swivel)) ||
      !container.meshes.some(
        (mesh) => mesh.getTotalVertices() > 0 && mesh.isDescendantOf(root) && mesh.name.startsWith('wreck-'),
      ) ||
      container.animationGroups.length > 0 ||
      container.skeletons.length > 0
    ) {
      throw new Error(`The ${variant} GLB requires rigid ground geometry and its weapon rig.`);
    }

    return {
      instantiate: (id) => instantiateGroundModel(container, scene, id, aimsAtRoot, muzzleCount),
      applyPaint: createModelPaint(container.meshes),
      dispose: () => container.dispose(),
    };
  } catch (error) {
    container.dispose();
    throw error;
  }
}

function instantiateGroundModel(
  container: AssetContainer,
  scene: Scene,
  id: string,
  aimsAtRoot: boolean,
  muzzleCount: number,
): GroundModel {
  const { rootNodes } = container.instantiateModelsToScene(
    (name) => name.replace(/-model(?=[-:]|$)/, () => `-${id}`),
    false,
    { doNotInstantiate: true },
  );
  const nodes = rootNodes
    .flatMap((node) => [node, ...node.getDescendants()])
    .filter((node) => node instanceof TransformNode);
  const assetRoot = rigNode(nodes, 'root');
  const assetSwivel = aimsAtRoot ? assetRoot : rigNode(nodes, 'swivel');
  const weaponAnchors = muzzleNodes(nodes, muzzleCount);
  const windup = nodes.find(({ name }) => name === 'ground-windup');
  const parts = nodes.filter((node): node is Mesh => node instanceof Mesh && node.getTotalVertices() > 0);
  const recolorableParts = parts.filter(({ name }) => name.startsWith('wreck-'));

  for (const node of [assetRoot, assetSwivel, ...weaponAnchors]) node.name = node.name.split(':')[0]!;
  for (const mesh of recolorableParts) mesh.name = mesh.name.slice('wreck-'.length);
  const root = new TransformNode(assetRoot.name, scene);
  assetRoot.name += '-asset';
  for (const node of rootNodes) node.parent = root;
  const swivel = aimsAtRoot ? root : wrapAssetPivot(assetSwivel, root);
  const windupPosition = windup?.getAbsolutePosition().subtract(swivel.getAbsolutePosition());
  return {
    root,
    swivel,
    weaponAnchor: weaponAnchors[0]!,
    weaponAnchors,
    recolorableParts,
    opaqueShadowMeshes: parts.filter((mesh) => !mesh.material?.needAlphaBlendingForMesh(mesh)),
    ...(windupPosition ? { windupPosition } : {}),
  };
}

function muzzleNodes(nodes: readonly TransformNode[], count: number): readonly TransformNode[] {
  return Array.from({ length: count }, (_, index) =>
    rigNode(nodes, index === 0 ? 'muzzle' : `muzzle-${index + 1}`),
  );
}

function rigNode(
  nodes: readonly TransformNode[],
  role: 'root' | 'swivel' | 'muzzle' | `muzzle-${number}`,
): TransformNode {
  const tag = `ground-${role}`;
  return uniqueNode(nodes, (node) => node.name.endsWith(`:${tag}`), tag);
}

function uniqueNode(
  nodes: readonly TransformNode[],
  matches: (node: TransformNode) => boolean,
  label: string,
): TransformNode {
  const named = nodes.filter(matches);
  if (named.length !== 1) throw new Error(`The ground GLB must contain one ${label} node.`);
  return named[0]!;
}
