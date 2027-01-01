import type { Scene } from '@babylonjs/core/scene.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { GroundEquipmentId } from '@voxel-strike/generation';

import { GROUND_EQUIPMENT_PRESENTATION } from './game/equipment-presentation';
import type { EnemyHelicopterVariant } from './game/models/enemy-helicopters';
import type { ModelPaint } from './game/models/model-paint';

export type ViewerModelId = 'apache' | EnemyHelicopterVariant | GroundEquipmentId;

interface ViewerModelEntry {
  id: ViewerModelId;
  name: string;
  category: 'aircraft' | 'ground';
}

export const VIEWER_MODELS: readonly ViewerModelEntry[] = [
  { id: 'apache', name: 'AH-64D Longbow', category: 'aircraft' },
  { id: 'mi-24', name: 'Mi-24 Hind', category: 'aircraft' },
  { id: 'mi-28', name: 'Mi-28 Havoc', category: 'aircraft' },
  { id: 'ka-50', name: 'Ka-50 Black Shark', category: 'aircraft' },
  ...Object.keys(GROUND_EQUIPMENT_PRESENTATION).map((id) => {
    const equipment = id as GroundEquipmentId;
    return {
      id: equipment,
      name: GROUND_EQUIPMENT_PRESENTATION[equipment].name,
      category: 'ground' as const,
    };
  }),
];

export interface ViewerAsset {
  instantiate(): { root: TransformNode; muzzles: readonly TransformNode[] };
  applyPaint(paint: ModelPaint): void;
  dispose(): void;
}

/** Reuse the game's loaders so the viewer follows the same GLB assets and rig conventions. */
export async function loadViewerAsset(
  scene: Scene,
  id: ViewerModelId,
  source?: ArrayBufferView,
): Promise<ViewerAsset> {
  switch (id) {
    case 'apache': {
      const { loadApacheAsset } = await import('./game/models/apache-asset');
      const asset = await loadApacheAsset(scene, source);
      return {
        instantiate: () => {
          const { root, cannonMuzzle, missileLaunch } = asset.instantiate();
          for (const mesh of root.getChildMeshes()) {
            if (/^helicopter-rotor-(blur|edge|sweep)$/.test(mesh.material?.name ?? '')) {
              mesh.setEnabled(false);
            }
          }
          return { root, muzzles: [cannonMuzzle, missileLaunch] };
        },
        applyPaint: asset.applyPaint,
        dispose: asset.dispose,
      };
    }
    case 'mi-24':
    case 'mi-28':
    case 'ka-50': {
      const { loadEnemyHelicopterAsset } = await import('./game/models/enemy-helicopter-asset');
      const asset = await loadEnemyHelicopterAsset(scene, id, source);
      return {
        instantiate: () => {
          const { root, rotorBlurMeshes, weaponAnchor } = asset.instantiate('viewer');
          for (const mesh of rotorBlurMeshes) mesh.setEnabled(false);
          return { root, muzzles: [weaponAnchor] };
        },
        applyPaint: asset.applyPaint,
        dispose: asset.dispose,
      };
    }
    default: {
      const { loadGroundModelAsset } = await import('./game/models/ground-model-asset');
      const asset = await loadGroundModelAsset(scene, id, source);
      return {
        instantiate: () => {
          const { root, swivel, weaponAnchor } = asset.instantiate('viewer');
          // Only the primary node carries the ground-muzzle tag. The other barrels
          // and vertical canisters retain their original rig names in the GLB.
          const secondary = swivel.getChildTransformNodes(
            false,
            (node) =>
              node !== weaponAnchor &&
              (node.name.endsWith('-muzzle') || node.name.includes('-canister-tip-')),
          );
          return { root, muzzles: [weaponAnchor, ...secondary] };
        },
        applyPaint: asset.applyPaint,
        dispose: asset.dispose,
      };
    }
  }
}
