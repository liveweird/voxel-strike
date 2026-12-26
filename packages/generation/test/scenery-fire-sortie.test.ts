import { describe, expect, it } from 'vitest';

import {
  EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION,
  SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION,
  generateSortie,
  isExpandedGenerator,
  isForestGenerator,
  isSceneryFireGenerator,
} from '../src/index.js';

describe('generator 1.66 scenery-fire ownership', () => {
  it('marks owned forest trees and the timber portion of one barracks explicitly', () => {
    const sortie = generateSortie(42, SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION);
    const vegetation = sortie.structures.filter(({ sceneryFire }) => sceneryFire?.kind === 'vegetation');
    const timber = sortie.structures.find(({ sceneryFire }) => sceneryFire?.kind === 'timber');

    expect(sortie.mission.id).toBe('forest-sortie-v166-0000002a');
    expect(sortie.mission.source).toMatchObject({ generatorVersion: '1.66.0' });
    expect(vegetation.length).toBeGreaterThan(0);
    expect(vegetation.every(({ id }) => id.startsWith('forest-tree-'))).toBe(true);
    expect(vegetation.every(({ sceneryFire, cells }) => sceneryFire?.cells.length === cells.length)).toBe(
      true,
    );
    expect(timber?.id).toBe('installation-base-barracks-1');
    expect(timber?.sceneryFire?.cells.length).toBeGreaterThan(0);
    expect(timber?.sceneryFire?.cells.every(({ x, y, z }) => sortie.world.getVoxel(x, y, z) === 6)).toBe(
      true,
    );
    expect(
      sortie.structures.find(({ id }) => id === 'installation-base-command-1')?.sceneryFire,
    ).toBeUndefined();
  });

  it('preserves the published 1.62 profile while exposing a precise version guard', () => {
    const published = generateSortie(42, EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION);

    expect(published.structures.every(({ sceneryFire }) => sceneryFire === undefined)).toBe(true);
    expect(isSceneryFireGenerator(SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isExpandedGenerator(SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isForestGenerator(SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isSceneryFireGenerator(EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION)).toBe(false);
  });
});
