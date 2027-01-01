import { describe, expect, it } from 'vitest';

import { descriptorForSortieLink, matchesSortieLink, parseSortieLink, writeSortieLink } from './sortie-link';
import {
  LATEST_SORTIE_RULES_VERSION,
  currentSortieDescriptor,
  latestSortieDescriptor,
  legacySortieDescriptor,
} from './sortie-rules';

describe('versioned sortie links', () => {
  it('round-trips exact legacy, published-modern and latest identities with unrelated parameters', () => {
    const descriptors = [
      legacySortieDescriptor(42),
      latestSortieDescriptor(91, 'relaxed', '1.0.0'),
      latestSortieDescriptor(99, 'veteran', '1.1.0'),
      latestSortieDescriptor(7, 'standard', '1.2.0'),
      latestSortieDescriptor(8, 'standard', '1.3.0'),
      latestSortieDescriptor(8, 'standard', '1.4.0'),
      latestSortieDescriptor(8, 'standard', '1.5.0'),
      latestSortieDescriptor(8, 'standard', '1.6.0'),
      latestSortieDescriptor(8, 'standard', '1.7.0'),
      latestSortieDescriptor(8, 'standard', '1.8.0'),
      latestSortieDescriptor(8, 'standard', '1.9.0'),
      latestSortieDescriptor(8, 'standard', '1.10.0'),
      latestSortieDescriptor(8, 'standard', '1.11.0'),
      latestSortieDescriptor(8, 'standard', '1.12.0'),
      latestSortieDescriptor(8, 'standard', '1.13.0'),
      latestSortieDescriptor(8, 'standard', '1.14.0'),
      latestSortieDescriptor(8, 'standard', '1.15.0'),
      latestSortieDescriptor(8, 'standard', '1.16.0'),
      latestSortieDescriptor(8, 'standard', '1.17.0'),
      latestSortieDescriptor(8, 'standard', '1.18.0'),
      latestSortieDescriptor(8, 'standard', '1.19.0'),
      latestSortieDescriptor(8, 'standard', '1.20.0'),
      latestSortieDescriptor(8, 'standard', '1.21.0'),
      latestSortieDescriptor(8, 'standard', '1.22.0'),
      latestSortieDescriptor(8, 'standard', '1.23.0'),
      latestSortieDescriptor(8, 'standard', '1.24.0'),
      latestSortieDescriptor(8, 'standard', '1.25.0'),
      latestSortieDescriptor(8, 'standard', '1.26.0'),
      latestSortieDescriptor(8, 'standard', '1.27.0'),
      latestSortieDescriptor(8, 'standard', '1.28.0'),
      latestSortieDescriptor(8, 'standard', '1.29.0'),
      latestSortieDescriptor(8, 'standard', '1.30.0'),
      latestSortieDescriptor(8, 'standard', '1.31.0'),
      latestSortieDescriptor(8, 'standard', '1.32.0'),
      latestSortieDescriptor(8, 'standard', '1.33.0'),
      latestSortieDescriptor(8, 'standard', '1.34.0'),
      latestSortieDescriptor(8, 'standard', '1.35.0'),
      latestSortieDescriptor(8, 'standard', '1.36.0'),
      latestSortieDescriptor(8, 'standard', '1.37.0'),
      latestSortieDescriptor(8, 'standard', '1.38.0'),
      latestSortieDescriptor(8, 'standard', '1.39.0'),
      latestSortieDescriptor(8, 'standard', '1.40.0'),
      latestSortieDescriptor(8, 'standard', '1.41.0'),
      latestSortieDescriptor(8, 'standard', '1.42.0'),
      latestSortieDescriptor(8, 'standard', '1.43.0'),
      latestSortieDescriptor(8, 'standard', '1.44.0'),
      latestSortieDescriptor(8, 'standard', '1.45.0'),
      latestSortieDescriptor(8, 'standard', '1.46.0'),
      latestSortieDescriptor(8, 'standard', '1.47.0'),
      latestSortieDescriptor(8, 'standard', '1.48.0'),
      latestSortieDescriptor(8, 'standard', '1.49.0'),
      latestSortieDescriptor(8, 'standard', '1.50.0'),
      latestSortieDescriptor(8, 'standard', '1.51.0'),
      latestSortieDescriptor(8, 'standard', '1.52.0'),
      latestSortieDescriptor(8, 'standard', '1.53.0'),
      latestSortieDescriptor(8, 'standard', '1.54.0'),
      latestSortieDescriptor(8, 'standard', '1.55.0'),
      latestSortieDescriptor(8, 'standard', '1.56.0'),
      latestSortieDescriptor(8, 'standard', '1.57.0'),
      latestSortieDescriptor(8, 'standard', '1.58.0'),
      latestSortieDescriptor(8, 'standard', '1.59.0'),
      latestSortieDescriptor(8, 'standard', '1.60.0'),
      latestSortieDescriptor(8, 'standard', '1.61.0'),
      latestSortieDescriptor(8, 'standard', '1.62.0'),
      latestSortieDescriptor(8, 'standard', '1.63.0'),
      latestSortieDescriptor(8, 'standard', '1.64.0'),
      latestSortieDescriptor(8, 'standard', '1.70.0'),
      latestSortieDescriptor(8, 'standard', '1.71.0'),
      latestSortieDescriptor(8, 'standard', '1.72.0'),
      currentSortieDescriptor(8, 'standard', '1.72.0'),
      currentSortieDescriptor(8, 'relaxed', '1.73.0'),
      currentSortieDescriptor(8, 'veteran', '1.74.0'),
      { ...currentSortieDescriptor(8, 'standard', '1.20.0'), rulesVersion: '1.38.0' as const },
      { ...currentSortieDescriptor(8, 'standard', '1.20.0'), rulesVersion: '1.41.0' as const },
      { ...latestSortieDescriptor(8, 'standard', '1.20.0'), rulesVersion: '1.9.0' as const },
      { ...latestSortieDescriptor(8, 'standard', '1.21.0'), rulesVersion: '1.9.0' as const },
    ];
    for (const descriptor of descriptors) {
      const url = writeSortieLink(new URL('http://localhost:5173/?perf=1'), descriptor);
      expect(url.searchParams.get('perf')).toBe('1');
      const link = parseSortieLink(url.search);
      expect(link.issue).toBeUndefined();
      expect(descriptorForSortieLink(link, 0)).toEqual(descriptor);
      expect(matchesSortieLink(link, descriptor)).toBe(true);
    }
  });

  it('defaults seed-only links and new deployments to the current rules', () => {
    const link = parseSortieLink('?seed=42');
    expect(matchesSortieLink(link, legacySortieDescriptor(42))).toBe(true);
    expect(matchesSortieLink(link, latestSortieDescriptor(42, 'relaxed'))).toBe(true);
    expect(matchesSortieLink(link, latestSortieDescriptor(99))).toBe(false);
    expect(descriptorForSortieLink(link, 0)).toEqual(currentSortieDescriptor(42));
    expect(descriptorForSortieLink(link, 0)).toMatchObject({
      generatorVersion: '1.20.0',
      rulesVersion: LATEST_SORTIE_RULES_VERSION,
    });
  });

  it.each([
    ['?generator=1.0.0&difficulty=veteran', '1.0.0', '1.1.0', 'veteran'],
    ['?generator=1.1.0', '1.1.0', '1.1.0', 'standard'],
    ['?generator=1.2.0&difficulty=relaxed', '1.2.0', '1.2.0', 'relaxed'],
    ['?generator=1.3.0&difficulty=veteran', '1.3.0', '1.2.0', 'veteran'],
    ['?generator=1.4.0', '1.4.0', '1.2.0', 'standard'],
    ['?generator=1.5.0', '1.5.0', '1.2.0', 'standard'],
    ['?generator=1.6.0', '1.6.0', '1.4.0', 'standard'],
    ['?generator=1.7.0', '1.7.0', '1.4.0', 'standard'],
    ['?generator=1.8.0', '1.8.0', '1.5.0', 'standard'],
    ['?generator=1.9.0', '1.9.0', '1.5.0', 'standard'],
    ['?generator=1.10.0', '1.10.0', '1.6.0', 'standard'],
    ['?generator=1.11.0', '1.11.0', '1.6.0', 'standard'],
    ['?generator=1.12.0', '1.12.0', '1.7.0', 'standard'],
    ['?generator=1.13.0', '1.13.0', '1.7.0', 'standard'],
    ['?generator=1.14.0', '1.14.0', '1.8.0', 'standard'],
    ['?generator=1.15.0', '1.15.0', '1.8.0', 'standard'],
    ['?generator=1.16.0', '1.16.0', '1.9.0', 'standard'],
    ['?generator=1.17.0', '1.17.0', '1.9.0', 'standard'],
    ['?generator=1.18.0', '1.18.0', '1.9.0', 'standard'],
    ['?generator=1.19.0', '1.19.0', '1.9.0', 'standard'],
    ['?generator=1.20.0', '1.20.0', '1.11.0', 'standard'],
    ['?generator=1.21.0', '1.21.0', '1.11.0', 'standard'],
    ['?generator=1.22.0', '1.22.0', '1.11.0', 'standard'],
    ['?generator=1.23.0', '1.23.0', '1.11.0', 'standard'],
    ['?generator=1.24.0', '1.24.0', '1.11.0', 'standard'],
    ['?generator=1.25.0', '1.25.0', '1.11.0', 'standard'],
    ['?generator=1.26.0', '1.26.0', '1.11.0', 'standard'],
    ['?generator=1.27.0', '1.27.0', '1.11.0', 'standard'],
    ['?generator=1.28.0', '1.28.0', '1.11.0', 'standard'],
    ['?generator=1.29.0', '1.29.0', '1.11.0', 'standard'],
    ['?generator=1.30.0', '1.30.0', '1.11.0', 'standard'],
    ['?generator=1.31.0', '1.31.0', '1.11.0', 'standard'],
    ['?generator=1.32.0', '1.32.0', '1.11.0', 'standard'],
    ['?generator=1.33.0', '1.33.0', '1.11.0', 'standard'],
    ['?generator=1.34.0', '1.34.0', '1.11.0', 'standard'],
    ['?generator=1.35.0', '1.35.0', '1.11.0', 'standard'],
    ['?generator=1.36.0', '1.36.0', '1.12.0', 'standard'],
    ['?generator=1.37.0', '1.37.0', '1.12.0', 'standard'],
    ['?generator=1.38.0', '1.38.0', '1.12.0', 'standard'],
    ['?generator=1.39.0', '1.39.0', '1.12.0', 'standard'],
    ['?generator=1.40.0', '1.40.0', '1.13.0', 'standard'],
    ['?generator=1.41.0', '1.41.0', '1.13.0', 'standard'],
    ['?generator=1.42.0', '1.42.0', '1.13.0', 'standard'],
    ['?generator=1.43.0', '1.43.0', '1.13.0', 'standard'],
    ['?generator=1.44.0', '1.44.0', '1.14.0', 'standard'],
    ['?generator=1.45.0', '1.45.0', '1.14.0', 'standard'],
    ['?generator=1.46.0', '1.46.0', '1.14.0', 'standard'],
    ['?generator=1.47.0', '1.47.0', '1.14.0', 'standard'],
    ['?generator=1.48.0', '1.48.0', '1.15.0', 'standard'],
    ['?generator=1.49.0', '1.49.0', '1.16.0', 'standard'],
    ['?generator=1.50.0', '1.50.0', '1.16.0', 'standard'],
    ['?generator=1.51.0', '1.51.0', '1.16.0', 'standard'],
    ['?generator=1.52.0', '1.52.0', '1.16.0', 'standard'],
    ['?generator=1.53.0', '1.53.0', '1.17.0', 'standard'],
    ['?generator=1.54.0', '1.54.0', '1.17.0', 'standard'],
    ['?generator=1.55.0', '1.55.0', '1.17.0', 'standard'],
    ['?generator=1.56.0', '1.56.0', '1.17.0', 'standard'],
    ['?generator=1.57.0', '1.57.0', '1.18.0', 'standard'],
    ['?generator=1.58.0', '1.58.0', '1.19.0', 'standard'],
    ['?generator=1.59.0', '1.59.0', '1.20.0', 'standard'],
    ['?generator=1.60.0', '1.60.0', '1.21.0', 'standard'],
    ['?generator=1.61.0', '1.61.0', '1.22.0', 'standard'],
    ['?generator=1.65.0', '1.65.0', '1.26.0', 'standard'],
    ['?generator=1.66.0', '1.66.0', '1.27.0', 'standard'],
    ['?generator=1.67.0', '1.67.0', '1.28.0', 'standard'],
    ['?generator=1.68.0', '1.68.0', '1.29.0', 'standard'],
    ['?generator=1.69.0', '1.69.0', '1.30.0', 'standard'],
    ['?generator=1.70.0', '1.70.0', '1.31.0', 'standard'],
    ['?generator=1.71.0', '1.71.0', '1.32.0', 'standard'],
    ['?generator=1.72.0', '1.72.0', '1.33.0', 'standard'],
    ['?generator=1.73.0', '1.73.0', '1.11.0', 'standard'],
    ['?generator=1.74.0&difficulty=veteran', '1.74.0', '1.11.0', 'veteran'],
    ['?generator=1.62.0', '1.62.0', '1.23.0', 'standard'],
    ['?generator=1.63.0', '1.63.0', '1.24.0', 'standard'],
    ['?generator=1.64.0', '1.64.0', '1.25.0', 'standard'],
    ['?generator=1.6.0&rules=1.2.0', '1.6.0', '1.2.0', 'standard'],
    ['?generator=1.7.0&rules=1.2.0', '1.7.0', '1.2.0', 'standard'],
    ['?generator=1.7.0&rules=1.3.0', '1.7.0', '1.3.0', 'standard'],
    ['?rules=1.0.0', '1.0.0', '1.0.0', 'standard'],
    ['?rules=1.1.0&difficulty=veteran', '1.1.0', '1.1.0', 'veteran'],
    ['?rules=1.2.0', '1.2.0', '1.2.0', 'standard'],
    ['?rules=1.3.0', '1.6.0', '1.3.0', 'standard'],
    ['?rules=1.4.0', '1.6.0', '1.4.0', 'standard'],
    ['?rules=1.5.0', '1.8.0', '1.5.0', 'standard'],
    ['?rules=1.6.0', '1.10.0', '1.6.0', 'standard'],
    ['?rules=1.7.0', '1.12.0', '1.7.0', 'standard'],
    ['?rules=1.8.0', '1.14.0', '1.8.0', 'standard'],
    ['?rules=1.9.0', '1.16.0', '1.9.0', 'standard'],
    ['?rules=1.10.0', '1.20.0', '1.10.0', 'standard'],
    ['?rules=1.11.0', '1.20.0', '1.11.0', 'standard'],
    ['?rules=1.12.0', '1.36.0', '1.12.0', 'standard'],
    ['?rules=1.13.0', '1.40.0', '1.13.0', 'standard'],
    ['?rules=1.14.0', '1.44.0', '1.14.0', 'standard'],
    ['?rules=1.15.0', '1.48.0', '1.15.0', 'standard'],
    ['?rules=1.16.0', '1.49.0', '1.16.0', 'standard'],
    ['?rules=1.17.0', '1.53.0', '1.17.0', 'standard'],
    ['?rules=1.18.0', '1.57.0', '1.18.0', 'standard'],
    ['?rules=1.19.0', '1.58.0', '1.19.0', 'standard'],
    ['?rules=1.20.0', '1.59.0', '1.20.0', 'standard'],
    ['?rules=1.21.0', '1.60.0', '1.21.0', 'standard'],
    ['?rules=1.22.0', '1.61.0', '1.22.0', 'standard'],
    ['?rules=1.26.0', '1.65.0', '1.26.0', 'standard'],
    ['?rules=1.27.0', '1.66.0', '1.27.0', 'standard'],
    ['?rules=1.28.0', '1.67.0', '1.28.0', 'standard'],
    ['?rules=1.29.0', '1.68.0', '1.29.0', 'standard'],
    ['?rules=1.30.0', '1.69.0', '1.30.0', 'standard'],
    ['?rules=1.31.0', '1.70.0', '1.31.0', 'standard'],
    ['?rules=1.32.0', '1.71.0', '1.32.0', 'standard'],
    ['?rules=1.33.0', '1.72.0', '1.33.0', 'standard'],
    ['?rules=1.34.0', '1.20.0', '1.34.0', 'standard'],
    ['?rules=1.35.0', '1.20.0', '1.35.0', 'standard'],
    ['?rules=1.36.0', '1.20.0', '1.36.0', 'standard'],
    ['?rules=1.37.0', '1.20.0', '1.37.0', 'standard'],
    ['?rules=1.38.0', '1.20.0', '1.38.0', 'standard'],
    ['?rules=1.39.0', '1.20.0', '1.39.0', 'standard'],
    ['?rules=1.40.0', '1.20.0', '1.40.0', 'standard'],
    ['?rules=1.41.0', '1.20.0', '1.41.0', 'standard'],
    ['?rules=1.42.0', '1.20.0', '1.42.0', 'standard'],
    ['?rules=1.43.0', '1.20.0', '1.43.0', 'standard'],
    ['?rules=1.23.0', '1.62.0', '1.23.0', 'standard'],
    ['?rules=1.24.0', '1.63.0', '1.24.0', 'standard'],
    ['?rules=1.25.0', '1.64.0', '1.25.0', 'standard'],
    ['?generator=1.20.0&rules=1.9.0', '1.20.0', '1.9.0', 'standard'],
  ] as const)(
    'completes partial compatibility identity %s',
    (search, generatorVersion, rulesVersion, difficulty) => {
      const link = parseSortieLink(search);
      expect(link.issue).toBeUndefined();
      expect(descriptorForSortieLink(link, 44)).toMatchObject({
        saveFormatVersion: rulesVersion === '1.0.0' ? '1.0.0' : '2.0.0',
        seed: 44,
        generatorVersion,
        rulesVersion,
        difficulty,
      });
    },
  );

  it('matches only explicitly specified difficulty and generator versions', () => {
    const link = parseSortieLink('?seed=42&difficulty=veteran&generator=1.0.0');
    expect(matchesSortieLink(link, latestSortieDescriptor(42, 'veteran', '1.0.0'))).toBe(true);
    expect(matchesSortieLink(link, latestSortieDescriptor(42, 'standard', '1.0.0'))).toBe(false);
    expect(matchesSortieLink(link, latestSortieDescriptor(42, 'veteran', '1.1.0'))).toBe(false);
  });

  it.each([
    '?generator=9.0.0',
    '?rules=9.0.0',
    '?difficulty=invalid',
    '?rules=1.0.0&difficulty=veteran',
    '?rules=1.0.0&generator=1.1.0',
    '?rules=1.1.0&generator=1.2.0',
    '?rules=1.1.0&generator=1.3.0',
    '?rules=1.2.0&generator=1.0.0',
    '?rules=1.2.0&generator=1.1.0',
    '?rules=1.3.0&generator=1.5.0',
    '?rules=1.4.0&generator=1.5.0',
    '?rules=1.5.0&generator=1.7.0',
    '?rules=1.4.0&generator=1.8.0',
    '?rules=1.5.0&generator=1.10.0',
    '?rules=1.6.0&generator=1.9.0',
    '?rules=1.6.0&generator=1.12.0',
    '?rules=1.7.0&generator=1.11.0',
    '?rules=1.8.0&generator=1.12.0',
    '?rules=1.7.0&generator=1.14.0',
    '?rules=1.9.0&generator=1.14.0',
    '?rules=1.8.0&generator=1.16.0',
    '?rules=1.10.0&generator=1.19.0',
    '?rules=1.9.0&generator=1.22.0',
    '?rules=1.10.0&generator=1.23.0',
    '?rules=1.10.0&generator=1.24.0',
    '?rules=1.9.0&generator=1.25.0',
    '?rules=1.10.0&generator=1.26.0',
    '?rules=1.9.0&generator=1.27.0',
    '?rules=1.14.0&generator=1.48.0',
    '?rules=1.15.0&generator=1.44.0',
    '?rules=1.14.0&generator=1.49.0',
    '?rules=1.16.0&generator=1.44.0',
    '?rules=1.16.0&generator=1.48.0',
    '?rules=1.15.0&generator=1.57.0',
    '?rules=1.18.0&generator=1.48.0',
    '?rules=1.17.0&generator=1.57.0',
    '?rules=1.18.0&generator=1.58.0',
    '?rules=1.19.0&generator=1.57.0',
    '?rules=1.19.0&generator=1.59.0',
    '?rules=1.20.0&generator=1.58.0',
    '?rules=1.20.0&generator=1.60.0',
    '?rules=1.21.0&generator=1.59.0',
    '?rules=1.17.0&generator=1.61.0',
    '?rules=1.22.0&generator=1.53.0',
    '?rules=1.17.0&generator=1.62.0',
    '?rules=1.23.0&generator=1.55.0',
    '?rules=1.23.0&generator=1.61.0',
    '?rules=1.17.0&generator=1.63.0',
    '?rules=1.24.0&generator=1.54.0',
    '?rules=1.24.0&generator=1.62.0',
  ])('reports and refuses unsupported or incompatible source links %s', (search) => {
    const link = parseSortieLink(search);
    expect(link.issue).toBeTruthy();
    expect(matchesSortieLink(link, latestSortieDescriptor(42))).toBe(false);
    expect(() => descriptorForSortieLink(link, 42)).toThrow();
  });

  it('rejects invalid explicit seeds and accepts uint32 boundary seeds', () => {
    for (const search of ['?seed=invalid', '?seed=4294967296', '?seed=-1', '?seed=']) {
      const link = parseSortieLink(search);
      expect(link.seed).toBeUndefined();
      expect(link.issue).toContain('invalid seed');
      expect(() => descriptorForSortieLink(link, 42)).toThrow();
    }
    expect(parseSortieLink('?seed=4294967295').seed).toBe(0xffff_ffff);
    expect(parseSortieLink('?seed=0').seed).toBe(0);
  });

  it('keeps rules-only 1.2 links on historical generator 1.2 while matching a local 1.3 save', () => {
    const link = parseSortieLink('?seed=42&rules=1.2.0');
    expect(descriptorForSortieLink(link, 0)).toEqual(latestSortieDescriptor(42, 'standard', '1.2.0'));
    expect(matchesSortieLink(link, latestSortieDescriptor(42, 'standard', '1.3.0'))).toBe(true);
  });
});
