import type { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import type { Engine } from '@babylonjs/core/Engines/engine.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { ThreatSnapshot } from '@voxel-strike/contracts';
import type { SortiePresentation, SortieTerrainView } from './sortie-replay';
import { enemyHelicopterName } from './aerial-threat-view';
import { GROUND_EQUIPMENT_PRESENTATION } from './equipment-presentation';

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
      const mobile = threat.patrol?.kind === 'scout-loop';
      const aerial = threat.aerial !== undefined;
      const equipment = generated.equipment?.[threat.id];
      element.dataset.threatKind = aerial
        ? 'helicopter'
        : equipment
          ? mobile
            ? 'patrol'
            : 'ground'
          : mobile
            ? 'scout'
            : 'turret';
      if (equipment) element.dataset.equipment = equipment;
      element.title = aerial
        ? enemyHelicopterName(generated.mission.seed)
        : equipment
          ? GROUND_EQUIPMENT_PRESENTATION[equipment].name
          : mobile
            ? 'Mobile scout'
            : 'Defense turret';
      element.setAttribute('aria-label', element.title);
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
    lockedAirThreatId?: string,
  ): void {
    const width = engine.getRenderWidth();
    const height = engine.getRenderHeight();
    const viewport = camera.viewport.toGlobal(width, height);
    for (const threat of threats) {
      const view = this.#views.get(threat.id);
      if (!view) continue;
      view.element.dataset.armor = String(threat.armor);
      view.element.toggleAttribute('data-air-lock', lockedAirThreatId === threat.id && threat.armor > 0);
      view.element.dataset.worldPosition = [threat.position.x, threat.position.y, threat.position.z]
        .map((coordinate) => coordinate.toFixed(3))
        .join(',');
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
      view.bar.style.width = `${(100 * threat.armor) / Math.max(1, view.capacity)}%`;
    }
  }
}
