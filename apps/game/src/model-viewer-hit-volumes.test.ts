import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import { expect, it } from 'vitest';

import { createHitVolumeOverlay, hitVolumeCorners } from './model-viewer-hit-volumes';
import { VIEWER_MODELS } from './model-viewer-models';

it('marks the loaded muzzle anchor and hides the marker with the mortar overlay', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const root = new TransformNode('mortar', scene);
    const muzzle = new TransformNode('anchor', scene);
    muzzle.parent = root;
    // Deliberately offset the marker from the nominal geometry to detect a hard-coded position.
    muzzle.position.set(0.01, 0.92, 0.44);
    const overlay = createHitVolumeOverlay(root, hitVolumeCorners('mortar-team'), muzzle);
    const marker = scene.getMeshByName('muzzle-marker')!;
    marker.computeWorldMatrix(true);
    expect(marker.getAbsolutePosition().equalsWithEpsilon(muzzle.getAbsolutePosition())).toBe(true);
    overlay.setEnabled(false);
    expect(marker.isEnabled()).toBe(false);
    root.dispose();
    expect(scene.meshes).toHaveLength(0);
    expect(scene.materials).toHaveLength(0);
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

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
