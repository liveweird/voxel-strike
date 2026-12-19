const UINT32_MAX = 0xffff_ffff;

/** Small reproducible unsigned-32 generator with no platform-dependent math. */
export class SeededRandom {
  #state: number;

  constructor(seed: number) {
    assertSeed(seed);
    // Xorshift's all-zero state is absorbing, so retain a fixed nonzero fallback.
    this.#state = mix32(seed ^ 0x9e37_79b9) || 0x6d2b_79f5;
  }

  nextUint32(): number {
    let value = this.#state;
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    this.#state = value >>> 0;
    return this.#state;
  }

  integer(minimum: number, maximum: number): number {
    if (!Number.isSafeInteger(minimum) || !Number.isSafeInteger(maximum) || minimum > maximum) {
      throw new RangeError('Random integer bounds must be ordered safe integers.');
    }
    const range = maximum - minimum + 1;
    if (!Number.isSafeInteger(range) || range <= 0 || range > 0x1_0000_0000) {
      throw new RangeError('Random integer range must fit in an unsigned 32-bit sample.');
    }
    return minimum + Math.floor((this.nextUint32() / 0x1_0000_0000) * range);
  }

  boolean(): boolean {
    return (this.nextUint32() & 1) === 1;
  }
}

export function assertSeed(seed: number): void {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > UINT32_MAX) {
    throw new RangeError('Sortie seed must be an unsigned 32-bit integer.');
  }
}

/** Stable coordinate hash for terrain detail that does not consume PRNG state. */
export function coordinateNoise(seed: number, x: number, z: number): number {
  return mix32(seed ^ Math.imul(x, 0x1f12_3bb5) ^ Math.imul(z, 0x5f35_6495)) / 0x1_0000_0000;
}

function mix32(input: number): number {
  let value = input >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x21f0_aaad);
  value = Math.imul(value ^ (value >>> 15), 0x735a_2d97);
  return (value ^ (value >>> 15)) >>> 0;
}
