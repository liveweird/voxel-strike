import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { GroundEquipmentId } from '@voxel-strike/generation';

import { MORTAR_LAYOUT } from './game/models/mortar-layout';
import type { ViewerWeapon } from './model-viewer-models';

// Elevations follow the neutral axes authored in game/models.
const gradElevation = 0.15;
const groundWeapons: Readonly<Record<GroundEquipmentId, Omit<ViewerWeapon, 'muzzles'>>> = {
  'uaz-469': { label: 'Machine gun', kind: 'gun', elevation: 0 },
  'btr-80': { label: 'Machine gun', kind: 'gun', elevation: 0 },
  igla: { label: 'Missiles', kind: 'missile', elevation: 0 },
  strela: { label: 'Missiles', kind: 'missile', elevation: 0 },
  'mortar-team': { label: 'Mortar', kind: 'mortar', elevation: Math.PI / 2 - MORTAR_LAYOUT.tube.pitch },
  'bmp-2': { label: 'Autocannon', kind: 'gun', elevation: 0 },
  't-72': { label: 'Tank gun', kind: 'shell', elevation: 0 },
  't-80': { label: 'Tank gun', kind: 'shell', elevation: 0 },
  'zsu-23-4': { label: 'Autocannon', kind: 'gun', elevation: 0 },
  '2k22-tunguska-m': { label: 'Autocannon', kind: 'gun', elevation: 0 },
  '9k33-osa': { label: 'Missiles', kind: 'missile', elevation: 0.105 },
  '9k37-buk': { label: 'Missiles', kind: 'missile', elevation: 0.405 },
  's-300ps': { label: 'Missiles', kind: 'missile', elevation: Math.PI / 2 },
  'scud-b': { label: 'Missile', kind: 'missile', elevation: 0.516 },
  'bm-21-grad': { label: 'Rockets', kind: 'rocket', elevation: gradElevation },
};

/** Reuse gameplay anchors in firing order and add viewer points for decorative mounts. */
export function groundViewerWeapons(
  id: GroundEquipmentId,
  swivel: TransformNode,
  anchors: readonly TransformNode[],
): readonly ViewerWeapon[] {
  const primary = {
    ...groundWeapons[id],
    muzzles: id === 'bm-21-grad' ? gradMuzzles(swivel, anchors[0]!) : anchors,
  };
  if (id === '2k22-tunguska-m') {
    // tunguska.ts places two rows of canisters on each side. The front caps project past the tubes.
    const muzzles = [0.727, 0.903].flatMap((column) =>
      [0.204, 0.38].flatMap((y) =>
        [-1, 1].map((side) =>
          previewMuzzle(swivel, `missile-${side}-${column}-${y}`, side * column, y, 0.562 + 0.022 / 2),
        ),
      ),
    );
    return [primary, { label: 'Missiles', kind: 'missile', muzzles, elevation: 0 }];
  }
  if (id === 'bmp-2') {
    // bmp-2.ts places the forward cap of the turret-roof canister at this center and depth.
    const muzzles = [previewMuzzle(swivel, 'roof-missile', -0.122, 0.409, 0.288 + 0.019 / 2)];
    return [primary, { label: 'Missile', kind: 'missile', muzzles, elevation: 0 }];
  }
  if (id === 't-72' || id === 't-80') {
    // The roof guns' dark bore faces extend just beyond the steel collars.
    const bore: readonly [number, number, number] =
      id === 't-72' ? [-0.209, 0.598, 0.397 + 0.013 / 2] : [-0.217, 0.626, 0.416 + 0.012 / 2];
    const muzzles = [previewMuzzle(swivel, 'roof-machine-gun', ...bore)];
    return [primary, { label: 'Machine gun', kind: 'gun', muzzles, elevation: 0 }];
  }
  return [primary];
}

function gradMuzzles(swivel: TransformNode, first: TransformNode): readonly TransformNode[] {
  const top = Vector3.TransformCoordinates(
    first.getAbsolutePosition(),
    swivel.computeWorldMatrix(true).clone().invert(),
  );
  // bm-21-grad.ts places the first anchor on the upper inner-left lip. The tubes share an
  // inclined plane with 0.116 spacing and an extra 0.018 gap at the center brace.
  const spacing = 0.116;
  const muzzles: TransformNode[] = [];
  for (let pair = 0; pair < 5; pair++) {
    const x = pair * spacing - top.x;
    for (let row = 0; row < 4; row++) {
      const down = row * spacing;
      const y = top.y - down * Math.cos(gradElevation);
      const z = top.z + down * Math.sin(gradElevation);
      muzzles.push(
        pair === 0 && row === 0 ? first : previewMuzzle(swivel, `rocket-${pair}-${row}-left`, -x, y, z),
        previewMuzzle(swivel, `rocket-${pair}-${row}-right`, x, y, z),
      );
    }
  }
  return muzzles;
}

function previewMuzzle(swivel: TransformNode, mount: string, x: number, y: number, z: number): TransformNode {
  const node = new TransformNode(`${swivel.name}-preview-${mount}`, swivel.getScene());
  node.parent = swivel;
  node.position.set(x, y, z);
  return node;
}
