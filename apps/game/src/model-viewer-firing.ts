import type { Vector3 } from '@babylonjs/core/Maths/math.vector.js';

import type { ViewerWeapon } from './model-viewer-models';
import { createViewerShot } from './model-viewer-shot';

// Deliberately slower than combat so consecutive barrels are distinguishable.
const INTERVAL = { gun: 0.42, shell: 0.85, rocket: 0.6, missile: 0.95, mortar: 1.1 } as const;

export class FiringPreview {
  readonly #counts: number[];
  #index = 0;
  #automatic = false;
  #elapsed = 0;
  #shot?: ReturnType<typeof createViewerShot>;

  constructor(
    readonly weapons: readonly ViewerWeapon[],
    private readonly onChange: (preview: FiringPreview) => void,
  ) {
    this.#counts = weapons.map(() => 0);
  }

  get weapon(): ViewerWeapon {
    return this.weapons[this.#index]!;
  }

  get automatic(): boolean {
    return this.#automatic;
  }

  get count(): number {
    return this.#counts[this.#index]!;
  }

  get lastIndex(): number {
    return (this.count - 1) % this.weapon.muzzles.length;
  }

  select(index: number): void {
    if (!this.weapons[index] || this.#index === index) return;
    this.#index = index;
    this.#shot?.clear();
    if (this.#automatic) this.fire();
    else {
      if (this.count) this.#shot?.mark(this.weapon.muzzles[this.lastIndex]!);
      this.onChange(this);
    }
  }

  setAutomatic(enabled: boolean): void {
    if (enabled === this.#automatic) return;
    this.#automatic = enabled;
    if (enabled) this.fire();
    else this.onChange(this);
  }

  reset(): void {
    this.#automatic = false;
    this.#counts.fill(0);
    this.#shot?.clear();
    this.onChange(this);
  }

  fire(): void {
    const weapon = this.weapon;
    this.#counts[this.#index] = this.count + 1;
    const muzzle = weapon.muzzles[this.lastIndex]!;
    this.#shot ??= createViewerShot(muzzle.getScene());
    this.#shot.launch(muzzle, weapon);
    this.#elapsed = 0;
    this.onChange(this);
  }

  update(seconds: number, camera: Vector3, unitsPerPixel: number): void {
    if (!this.#shot) return;
    // A slow frame or background tab should never skip a mount or queue a burst.
    const delta = Math.min(0.08, seconds);
    this.#elapsed += delta;
    if (this.#automatic && this.#elapsed >= INTERVAL[this.weapon.kind]) this.fire();
    this.#shot.update(delta, camera, unitsPerPixel);
  }

  dispose(): void {
    this.#automatic = false;
    this.#shot?.dispose();
    this.#shot = undefined;
  }
}
