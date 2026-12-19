import type { SortieEvent } from '@voxel-strike/contracts';

const MAX_INTENSITY = 0.72;
const REDUCED_MOTION_MAX_INTENSITY = 0.38;
const MIN_HIT_INTENSITY = 0.16;
const MAX_HIT_INTENSITY = 0.44;
const DECAY_PER_SECOND = 0.6;

export type DamageFeedbackMode = 'active' | 'paused' | 'terminal';

/** Pure, presentation-only policy driven by authoritative sortie events. */
export class DamageFeedbackPolicy {
  #intensity = 0;

  get intensity(): number {
    return this.#intensity;
  }

  consumeEvents(events: readonly SortieEvent[], playerId: string): void {
    for (const event of events) {
      if (event.type !== 'damage-applied' || event.targetId !== playerId || event.amount <= 0) continue;
      const hitIntensity = clamp(event.amount / 50, MIN_HIT_INTENSITY, MAX_HIT_INTENSITY);
      this.#intensity = Math.min(MAX_INTENSITY, this.#intensity + hitIntensity);
    }
  }

  advance(deltaSeconds: number, mode: DamageFeedbackMode): void {
    if (mode === 'terminal') {
      this.reset();
      return;
    }
    if (mode === 'paused' || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    this.#intensity = Math.max(0, this.#intensity - deltaSeconds * DECAY_PER_SECOND);
  }

  reset(): void {
    this.#intensity = 0;
  }
}

/** DOM adapter kept separate from game state and simulation rules. */
export class PlayerDamageFeedback {
  readonly #policy = new DamageFeedbackPolicy();
  #renderedIntensity = -1;

  constructor(
    private readonly element: HTMLElement,
    private readonly prefersReducedMotion = () =>
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  ) {
    this.#render();
  }

  consumeEvents(events: readonly SortieEvent[], playerId: string): void {
    this.#policy.consumeEvents(events, playerId);
    this.#render();
  }

  update(deltaSeconds: number, mode: DamageFeedbackMode): void {
    this.#policy.advance(deltaSeconds, mode);
    this.#render();
  }

  reset(): void {
    this.#policy.reset();
    this.#render();
  }

  #render(): void {
    if (this.#policy.intensity === 0 && this.#renderedIntensity === 0) return;
    const maximum = this.prefersReducedMotion() ? REDUCED_MOTION_MAX_INTENSITY : MAX_INTENSITY;
    const intensity = Math.min(this.#policy.intensity, maximum);
    if (intensity === this.#renderedIntensity) return;
    this.element.style.opacity = intensity.toFixed(3);
    this.#renderedIntensity = intensity;
  }
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
