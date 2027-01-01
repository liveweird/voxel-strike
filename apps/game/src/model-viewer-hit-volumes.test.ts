import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import { expect, it } from 'vitest';

import { glbBytes } from './game/sortie-model-test-helpers';
import { createHitVolumeOverlay, createMuzzleMarkers, hitVolumeCorners } from './model-viewer-hit-volumes';
import { loadViewerAsset, VIEWER_MODELS } from './model-viewer-models';

it.each(VIEWER_MODELS)(
  'marks every viewer firing point on $id independently of hit boxes',
  async ({ id }) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadViewerAsset(scene, id, await glbBytes(id));
      const { root, muzzles } = asset.instantiate();
      const counts: Partial<Record<typeof id, number>> = {
        apache: 25,
        'mi-24': 23,
        'mi-28': 27,
        'ka-50': 27,
        'zsu-23-4': 4,
        '2k22-tunguska-m': 12,
        'bm-21-grad': 40,
        'bmp-2': 2,
        't-72': 2,
        't-80': 2,
        's-300ps': 4,
        '9k33-osa': 6,
        '9k37-buk': 4,
      };
      const expected = counts[id] ?? 1;
      expect(new Set(muzzles).size).toBe(expected);
      const overlay = createHitVolumeOverlay(root, hitVolumeCorners(id));
      overlay.setEnabled(false);
      const markers = createMuzzleMarkers(root, muzzles);
      expect(markers).toHaveLength(expected);
      for (const [index, marker] of markers.entries()) {
        marker.computeWorldMatrix(true);
        expect(marker.getAbsolutePosition().equalsWithEpsilon(muzzles[index]!.getAbsolutePosition())).toBe(
          true,
        );
        expect(marker.isEnabled()).toBe(true);
        marker.setEnabled(false);
      }
      overlay.setEnabled(true);
      expect(markers.every((marker) => !marker.isEnabled())).toBe(true);
      root.dispose();
      asset.dispose();
      expect(scene.meshes).toHaveLength(0);
      expect(markers.every((marker) => marker.isDisposed())).toBe(true);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  },
);

it('draws the 164 compound boxes in the neutral pose and releases both passes with each model', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    let boxes = 0;
    for (const { id } of VIEWER_MODELS) {
      const root = new TransformNode(id, scene);
      const overlay = createHitVolumeOverlay(root, hitVolumeCorners(id));
      const passes = overlay.getChildMeshes();
      expect(passes).toHaveLength(2);
      const [visible, hidden] = passes;
      expect(visible.getTotalIndices()).toBe(hidden.getTotalIndices());
      expect(visible.getTotalIndices()).toBeGreaterThan(0);
      boxes += visible.getTotalIndices() / (12 * 2);
      if (id === 'scud-b') {
        // The missile rises toward the nose. A level or reversed box misses this corner.
        const positions = visible.getVerticesData('position')!;
        expect(Array.from(positions).some((y, i) => i % 3 === 1 && y > 3 && positions[i + 1] > 1.5)).toBe(
          true,
        );
      }
      root.dispose();
      expect(scene.meshes).toHaveLength(0);
      expect(scene.materials).toHaveLength(0);
    }
    expect(boxes).toBe(164);
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
