import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';

export type ViewerPaint = 'original' | 'desert' | 'forest' | 'arctic';

const PAINT_COLORS = {
  desert: { olive: '#ad9059', sand: '#cfb37a' },
  forest: { olive: '#4d6244', sand: '#78674a' },
  arctic: { olive: '#c7d1d1', sand: '#8b9b9d' },
} as const;

/** Only the named body paint slots are recolored. The viewer owns its loaded materials. */
export function createModelPaint(meshes: readonly AbstractMesh[]): (paint: ViewerPaint) => void {
  const bodyPaint = new Map<PBRMaterial, { original: Color3; slot: 'olive' | 'sand' }>();
  for (const mesh of meshes) {
    const material = mesh.material;
    if (!(material instanceof PBRMaterial) || material.needAlphaBlendingForMesh(mesh)) continue;
    const slot =
      material.name === 'helicopter-trim'
        ? 'sand'
        : /^(?:(?:helicopter|enemy-mi24|enemy-mi28|enemy-ka50)-)?(olive|sand)$/.exec(material.name)?.[1];
    if (slot !== 'olive' && slot !== 'sand') continue;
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
