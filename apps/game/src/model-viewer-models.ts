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
  instantiate(): { root: TransformNode; muzzle?: TransformNode };
  applyPaint(paint: ModelPaint): void;
  dispose(): void;
}

/** Reuse the game's loaders so the viewer follows the same GLB assets and rig conventions. */
export async function loadViewerAsset(scene: Scene, id: ViewerModelId): Promise<ViewerAsset> {
  switch (id) {
    case 'apache': {
      const { loadApacheAsset } = await import('./game/models/apache-asset');
      const asset = await loadApacheAsset(scene);
      return {
        instantiate: () => {
          const { root } = asset.instantiate();
          for (const mesh of root.getChildMeshes()) {
            if (/^helicopter-rotor-(blur|edge|sweep)$/.test(mesh.material?.name ?? '')) {
              mesh.setEnabled(false);
            }
          }
          return { root };
        },
        applyPaint: asset.applyPaint,
        dispose: asset.dispose,
      };
    }
    case 'mi-24':
    case 'mi-28':
    case 'ka-50': {
      const { loadEnemyHelicopterAsset } = await import('./game/models/enemy-helicopter-asset');
      const asset = await loadEnemyHelicopterAsset(scene, id);
      return {
        instantiate: () => {
          const { root, rotorBlurMeshes } = asset.instantiate('viewer');
          for (const mesh of rotorBlurMeshes) mesh.setEnabled(false);
          return { root };
        },
        applyPaint: asset.applyPaint,
        dispose: asset.dispose,
      };
    }
    default: {
      const { loadGroundModelAsset } = await import('./game/models/ground-model-asset');
      const asset = await loadGroundModelAsset(scene, id);
      return {
        instantiate: () => {
          const { root, weaponAnchor } = asset.instantiate('viewer');
          return id === 'mortar-team' ? { root, muzzle: weaponAnchor } : { root };
        },
        applyPaint: asset.applyPaint,
        dispose: asset.dispose,
      };
    }
  }
}
