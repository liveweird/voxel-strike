import { describe, expect, it } from 'vitest';

import { cargoMapCue } from './tactical-map.js';

describe('cargo tactical-map cues', () => {
  it('distinguishes the active carrier and every terminal cargo outcome', () => {
    expect(cargoMapCue('carrying')).toEqual({ color: '#f7d686', label: 'C', filled: true });
    expect(cargoMapCue('available')).toEqual({ color: '#b8fff0', label: 'A', filled: false });
    expect(cargoMapCue('collected')).toEqual({ color: '#8fb98a', label: '✓', filled: false });
    expect(cargoMapCue('lost')).toEqual({ color: '#d27d6d', label: '×', filled: false });
  });
});
