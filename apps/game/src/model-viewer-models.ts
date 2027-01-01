import type { Scene } from '@babylonjs/core/scene.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { GroundEquipmentId } from '@voxel-strike/generation';

import { GROUND_EQUIPMENT_PRESENTATION } from './game/equipment-presentation';
import type { EnemyHelicopterVariant } from './game/models/enemy-helicopters';
import type { ModelPaint } from './game/models/model-paint';
import { groundViewerWeapons } from './model-viewer-weapons';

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

export interface ViewerWeapon {
  readonly label: string;
  readonly kind: 'gun' | 'shell' | 'rocket' | 'missile' | 'mortar';
  readonly muzzles: readonly TransformNode[];
  /** Radians upward from the model's local +Z axis. */
  readonly elevation: number;
}

interface ViewerModel {
  root: TransformNode;
  muzzles: readonly TransformNode[];
  weapons: readonly ViewerWeapon[];
}

export interface ViewerAsset {
  instantiate(): ViewerModel;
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
          const { root, cannonMuzzle, rocketLaunches, missileLaunches } = asset.instantiate();
          for (const mesh of root.getChildMeshes()) {
            if (/^helicopter-rotor-(blur|edge|sweep)$/.test(mesh.material?.name ?? '')) {
              mesh.setEnabled(false);
            }
          }
          return viewerModel(root, aircraftWeapons(cannonMuzzle, rocketLaunches, missileLaunches));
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
          const { root, rotorBlurMeshes, weaponAnchor, rocketLaunches, missileLaunches } =
            asset.instantiate('viewer');
          for (const mesh of rotorBlurMeshes) mesh.setEnabled(false);
          return viewerModel(root, aircraftWeapons(weaponAnchor, rocketLaunches, missileLaunches));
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
          const { root, swivel, weaponAnchors } = asset.instantiate('viewer');
          return viewerModel(root, groundViewerWeapons(id, swivel, weaponAnchors));
        },
        applyPaint: asset.applyPaint,
        dispose: asset.dispose,
      };
    }
  }
}

function aircraftWeapons(
  cannon: TransformNode,
  rockets: readonly TransformNode[],
  missiles: readonly TransformNode[],
): readonly ViewerWeapon[] {
  return [
    { label: 'Cannon', kind: 'gun', muzzles: [cannon], elevation: 0 },
    { label: 'Rockets', kind: 'rocket', muzzles: rockets, elevation: 0 },
    { label: 'Missiles', kind: 'missile', muzzles: missiles, elevation: 0 },
  ];
}

function viewerModel(root: TransformNode, weapons: readonly ViewerWeapon[]): ViewerModel {
  return { root, weapons, muzzles: weapons.flatMap(({ muzzles }) => muzzles) };
}
