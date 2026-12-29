import { describe, expect, it } from 'vitest';

import { rotorWashDustProfile, rotorWashEmission, type RotorWashPolicyInput } from './rotor-wash.js';

const LOW_HOVER: RotorWashPolicyInput = {
  active: true,
  hoverActive: true,
  surfaceAvailable: true,
  clearance: 3.25,
  horizontalSpeed: 0,
  verticalSpeed: 0,
};

describe('rotor wash emission policy', () => {
  it.each([
    ['paused', { active: false }],
    ['cruise flight', { hoverActive: false }],
    ['missing terrain', { surfaceAvailable: false }],
    ['high clearance', { clearance: 8 }],
    ['invalid clearance', { clearance: Number.NaN }],
    ['invalid speed', { horizontalSpeed: Number.POSITIVE_INFINITY }],
  ])('emits nothing for %s', (_label, change) => {
    expect(rotorWashEmission({ ...LOW_HOVER, ...change })).toEqual({
      emitRate: 0,
      radius: 0,
      power: 0,
      alpha: 0,
    });
  });

  it('scales density and opacity smoothly with actual clearance', () => {
    const close = rotorWashEmission({ ...LOW_HOVER, clearance: 2.2 });
    const normal = rotorWashEmission(LOW_HOVER);
    const distant = rotorWashEmission({ ...LOW_HOVER, clearance: 6.5 });

    expect(close.emitRate).toBeGreaterThan(normal.emitRate);
    expect(normal.emitRate).toBeGreaterThan(distant.emitRate);
    expect(close.alpha).toBeGreaterThan(normal.alpha);
    expect(normal.alpha).toBeGreaterThan(distant.alpha);
    expect(close.radius).toBeGreaterThan(distant.radius);
  });

  it('spreads but thins the wash as horizontal and vertical motion increase', () => {
    const settled = rotorWashEmission(LOW_HOVER);
    const moving = rotorWashEmission({
      ...LOW_HOVER,
      horizontalSpeed: 6,
      verticalSpeed: 2,
    });

    expect(moving.radius).toBeGreaterThan(settled.radius);
    expect(moving.emitRate).toBeLessThan(settled.emitRate);
    expect(moving.alpha).toBeLessThan(settled.alpha);
    expect(moving.power).toBeGreaterThan(settled.power);
  });

  it('keeps the maximum low-hover effect subtle and bounded', () => {
    const maximum = rotorWashEmission({ ...LOW_HOVER, clearance: 0 });
    expect(maximum.emitRate).toBeLessThanOrEqual(450);
    expect(maximum.radius).toBeLessThanOrEqual(6);
    expect(maximum.power).toBeLessThanOrEqual(8.1);
    expect(maximum.alpha).toBeLessThanOrEqual(0.17);
  });
});

describe('rotor wash biome presentation', () => {
  it('keeps forest wash equally subtle while removing the desert-yellow cast', () => {
    const desert = rotorWashDustProfile();
    const forest = rotorWashDustProfile('forest');
    const desertWarmth = desert.color1[0] - desert.color1[2];
    const forestWarmth = forest.color1[0] - forest.color1[2];

    expect(forestWarmth).toBeLessThan(desertWarmth);
    expect(forest.color1[0] - forest.color1[1]).toBeLessThan(desert.color1[0] - desert.color1[1]);
    expect(forest.color1[3]).toBe(desert.color1[3]);
    expect(forest.color2[3]).toBe(desert.color2[3]);
    expect(forest.textureStops).toHaveLength(desert.textureStops.length);
  });

  it('gives Arctic Tundra a cool snow plume at the existing wash opacity', () => {
    const snow = rotorWashDustProfile('arctic');
    const desert = rotorWashDustProfile();

    expect(snow.color1[2]).toBeGreaterThan(snow.color1[0]);
    expect(snow.color2[2]).toBeGreaterThan(snow.color2[0]);
    expect(snow.color1[3]).toBe(desert.color1[3]);
    expect(snow.color2[3]).toBe(desert.color2[3]);
  });
});
