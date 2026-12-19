import type { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import type { Engine } from '@babylonjs/core/Engines/engine.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { ThreatSnapshot } from '@voxel-strike/contracts';
import type { SortiePresentation, SortieTerrainView } from './sortie-replay';

interface TargetView {
  element: HTMLElement;
  bar: HTMLElement;
  capacity: number;
}

/** World-space threat feedback projected onto the canvas; cover hides occluded markers. */
export class TargetIndicators {
  readonly #views = new Map<string, TargetView>();

  constructor(
    private readonly container: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
  ) {}

  reset(generated: SortiePresentation): void {
    this.#views.clear();
    this.container.replaceChildren();
    for (const threat of generated.combat.threats ?? []) {
      const element = document.createElement('span');
      element.className = 'target-indicator';
      element.dataset.threatId = threat.id;
      element.hidden = true;
      const bar = document.createElement('i');
      element.append(bar);
      this.container.append(element);
      this.#views.set(threat.id, { element, bar, capacity: threat.armor });
    }
  }

  update(
    threats: readonly ThreatSnapshot[],
    terrain: SortieTerrainView,
    scene: Scene,
    camera: ArcRotateCamera,
    engine: Engine,
  ): void {
    const width = engine.getRenderWidth();
    const height = engine.getRenderHeight();
    const viewport = camera.viewport.toGlobal(width, height);
    for (const threat of threats) {
      const view = this.#views.get(threat.id);
      if (!view) continue;
      const projected = Vector3.Project(
        new Vector3(threat.position.x, threat.position.y, threat.position.z),
        Matrix.Identity(),
        scene.getTransformMatrix(),
        viewport,
      );
      const visible =
        threat.armor > 0 &&
        projected.z >= 0 &&
        projected.z <= 1 &&
        projected.x > 0 &&
        projected.x < width &&
        projected.y > 0 &&
        projected.y < height;
      if (!visible || terrain.traceTerrain(camera.globalPosition, threat.position)) {
        view.element.hidden = true;
        continue;
      }
      const x = (projected.x * this.canvas.clientWidth) / width;
      const y = (projected.y * this.canvas.clientHeight) / height;
      view.element.hidden = false;
      view.element.style.left = `${x}px`;
      view.element.style.top = `${y}px`;
      view.element.dataset.armor = String(threat.armor);
      view.bar.style.width = `${(100 * threat.armor) / Math.max(1, view.capacity)}%`;
    }
  }
}
