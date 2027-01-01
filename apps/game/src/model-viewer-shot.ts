import { Constants } from '@babylonjs/core/Engines/constants.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { ViewerWeapon } from './model-viewer-models';

const FLIGHT = {
  gun: { duration: 0.32, distance: 2.5, size: 0.8 },
  shell: { duration: 0.5, distance: 2.8, size: 1.25 },
  rocket: { duration: 0.52, distance: 2.4, size: 0.78 },
  missile: { duration: 0.75, distance: 2.5, size: 1.1 },
  mortar: { duration: 0.9, distance: 1.7, size: 0.8 },
} as const;

// Reuse a single short-lived effect and a persistent locator, independent of both inspection overlays.
export function createViewerShot(scene: Scene) {
  const origin = new TransformNode('preview-origin', scene);
  const materials: StandardMaterial[] = [];
  function material(name: string, color: string) {
    const value = new StandardMaterial(name, scene);
    value.disableLighting = true;
    value.emissiveColor = Color3.FromHexString(color);
    value.disableDepthWrite = true;
    materials.push(value);
    return value;
  }
  const fire = material('preview-fire', '#ff9429');
  const core = material('preview-core', '#fff8c6');
  const smoke = material('preview-smoke', '#d2cfc0');
  const bodyPaint = material('preview-body', '#ded8b7');
  const trim = material('preview-trim', '#565b42');
  const flare = CreateSphere('preview-flash', { segments: 6, diameter: 1 }, scene);
  flare.parent = origin;
  flare.material = fire;
  const streak = CreateSphere('preview-streak', { segments: 5, diameter: 1 }, scene);
  streak.parent = origin;
  streak.material = core;
  const round = new TransformNode('preview-round', scene);
  round.parent = origin;
  const body = CreateCylinder('preview-casing', { diameter: 0.096, height: 0.36, tessellation: 12 }, scene);
  body.rotation.x = Math.PI / 2;
  body.position.z = 0.18;
  body.parent = round;
  body.material = bodyPaint;
  const nose = CreateCylinder(
    'preview-nose',
    { diameterBottom: 0.096, diameterTop: 0.012, height: 0.135, tessellation: 12 },
    scene,
  );
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 0.4275;
  nose.parent = round;
  nose.material = trim;
  for (const roll of [0, Math.PI / 2]) {
    const fin = CreateBox('preview-fin', { width: 0.18, height: 0.014, depth: 0.085 }, scene);
    fin.parent = round;
    fin.material = trim;
    fin.rotation.z = roll;
    fin.position.z = 0.05;
  }
  const trail = Array.from({ length: 9 }, (_, i) => {
    const puff = CreateSphere('preview-vapour', { diameter: 1, segments: 4 }, scene);
    puff.parent = origin;
    puff.material = smoke;
    puff.rotation.z = i * 0.7;
    return puff;
  });
  for (const mesh of origin.getChildMeshes()) {
    mesh.isPickable = false;
    // Draw translucent exhaust before the overlay crosses and the last-shot ring.
    mesh.alphaIndex = 0;
  }

  // Broken white ring with a center point. It stays at the outlet even when
  // viewed head-on, when the projectile would otherwise hide the active tube.
  const lines: Vector3[][] = [];
  for (let quarter = 0; quarter < 4; quarter++) {
    for (const radius of [0.92, 1]) {
      lines.push(
        Array.from({ length: 10 }, (_, i) => {
          const angle = (quarter * Math.PI) / 2 + 0.26 + i * 0.116;
          return new Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
        }),
      );
    }
    const angle = (quarter * Math.PI) / 2;
    lines.push([0, 0.18].map((r) => new Vector3(Math.cos(angle) * r, Math.sin(angle) * r, 0)));
  }
  const locator = CreateLineSystem('preview-locator', { lines, useVertexAlpha: true }, scene);
  locator.color = Color3.FromHexString('#fffbe5');
  locator.isPickable = false;
  locator.alphaIndex = 2;
  locator.material!.depthFunction = Constants.ALWAYS;
  locator.material!.disableDepthWrite = true;
  locator.billboardMode = TransformNode.BILLBOARDMODE_ALL;

  let age = 0;
  let kind: ViewerWeapon['kind'] = 'gun';
  function clear(): void {
    origin.setEnabled(false);
    locator.setEnabled(false);
  }
  function mark(muzzle: TransformNode): void {
    muzzle.computeWorldMatrix(true);
    locator.position.copyFrom(muzzle.getAbsolutePosition());
    locator.setEnabled(true);
  }
  clear();

  return {
    clear,
    mark,
    launch(muzzle: TransformNode, weapon: ViewerWeapon): void {
      mark(muzzle);
      kind = weapon.kind;
      age = 0;
      origin.position.copyFrom(locator.position);
      origin.rotation.x = -weapon.elevation;
      origin.setEnabled(true);
    },
    update(delta: number, camera: Vector3, unitsPerPixel: number): void {
      if (!locator.isEnabled()) return;
      const active = origin.isEnabled();
      const pixel = unitsPerPixel * Vector3.Distance(camera, locator.position);
      locator.scaling.setAll(pixel * (12 + (active ? 9 * Math.max(0, 1 - age / 0.24) : 0)));
      if (!active) return;
      const { duration, distance, size } = FLIGHT[kind];
      const t = age / duration;
      age += delta;
      if (t >= 1) {
        origin.setEnabled(false);
        return;
      }
      const propelled = kind === 'missile' || kind === 'rocket';
      const ballistic = kind === 'mortar';
      const progress = propelled ? t * (0.45 + 0.55 * t) : t;
      const travel = distance * progress;
      const fade = Math.min(1, (1 - t) * 4);
      const flash = Math.max(0, 1 - t * 3);
      const width = Math.max(0.13 * size, pixel * 8);
      const diameter = width * (1.4 + Math.sin(Math.min(1, t * 3) * Math.PI));
      flare.scaling.set(diameter, diameter, diameter * 1.75);
      flare.position.z = diameter * 0.45;
      fire.alpha = flash * 0.86;
      core.alpha = fade;
      bodyPaint.alpha = trim.alpha = fade;
      const length = Math.min(travel, (propelled ? 0.43 : 0.72) * size);
      streak.scaling.set(width * 0.45, width * 0.45, length + 0.085);
      streak.position.z = travel - length * 0.5;
      streak.setEnabled(!ballistic || t < 0.14);
      round.setEnabled(propelled || ballistic);
      // The mortar bomb leaves along the bore, then curves down under gravity.
      round.position.z = travel;
      round.position.y = 0;
      round.rotation.x = 0;
      round.scaling.setAll(size * Math.min(1, t * 6));
      if (ballistic) {
        const elevation = -origin.rotation.x;
        const drop = 1.25 * t * t;
        round.position.y -= drop * Math.cos(elevation);
        round.position.z -= drop * Math.sin(elevation);
        round.rotation.x =
          elevation - Math.atan2(distance * Math.sin(elevation) - 2.5 * t, distance * Math.cos(elevation));
        round.scaling.z *= 0.55;
      }
      smoke.alpha = (propelled ? 0.33 : 0.17) * (1 - t);
      for (const [i, puff] of trail.entries()) {
        const f = i / trail.length;
        const r = width * (0.7 + (1 - f) * (0.75 + t * 1.4));
        puff.setEnabled(propelled || i < 4);
        puff.scaling.set(r, r, r * 1.3);
        puff.position.set(Math.sin(i * 3) * r * 0.17, t * r * 0.5, (propelled ? travel : 0.9 * t) * f);
      }
    },
    dispose(): void {
      origin.dispose();
      locator.dispose(false, true);
      for (const value of materials) value.dispose();
    },
  };
}
