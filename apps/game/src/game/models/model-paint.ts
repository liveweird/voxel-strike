import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { MissionDefinition } from '@voxel-strike/contracts';

export type ModelPaint = 'original' | MissionDefinition['biome'];

const PAINT_COLORS = {
  desert: { olive: '#ad9059', sand: '#cfb37a' },
  forest: { olive: '#4d6244', sand: '#78674a' },
  arctic: { olive: '#c7d1d1', sand: '#8b9b9d' },
} as const;

const PAINT_SLOTS = new Map<string, 'olive' | 'sand'>([
  ['olive', 'olive'],
  ['sand', 'sand'],
  ['helicopter-olive', 'olive'],
  ['helicopter-sand', 'sand'],
  ['helicopter-trim', 'sand'],
  ['enemy-mi24-olive', 'olive'],
  ['enemy-mi28-olive', 'olive'],
  ['enemy-ka50-olive', 'olive'],
]);

const SKIN_MESH_NAMES = new Set([
  'scout-driver-face-uaz-469',
  'scout-gunner-face-uaz-469',
  'wreck-missile-soldier-head-model',
  'wreck-mortar-team-model-crew-head--1',
  'wreck-mortar-team-model-crew-head-1',
  'rescue-head-model-instance',
]);

/** Bind the named body paint slots of a scene-owned asset and retain their authored colors. */
export function createModelPaint(meshes: readonly AbstractMesh[]): (paint: ModelPaint) => void {
  // Some GLBs share a tan material between skin and equipment. Preserve that material as authored.
  const skinMaterials = new Set(
    meshes.filter((mesh) => SKIN_MESH_NAMES.has(mesh.name)).map((mesh) => mesh.material),
  );
  const bodyPaint = new Map<PBRMaterial, { original: Color3; slot: 'olive' | 'sand' }>();
  for (const mesh of meshes) {
    const material = mesh.material;
    if (
      !(material instanceof PBRMaterial) ||
      skinMaterials.has(material) ||
      material.needAlphaBlendingForMesh(mesh)
    ) {
      continue;
    }
    const slot = PAINT_SLOTS.get(material.name);
    if (slot === undefined) continue;
    bodyPaint.set(material, { original: material.albedoColor.clone(), slot });
  }

  return (paint) => {
    for (const [material, { original, slot }] of bodyPaint) {
      material.albedoColor.copyFrom(
        paint === 'original' ? original : Color3.FromHexString(PAINT_COLORS[paint][slot]).toLinearSpace(true),
      );
    }
  };
}
