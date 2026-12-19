import { describe, expect, it } from 'vitest';

import { descriptorForSortieLink, matchesSortieLink, parseSortieLink, writeSortieLink } from './sortie-link';
import { latestSortieDescriptor, legacySortieDescriptor } from './sortie-rules';

describe('versioned sortie links', () => {
  it('round-trips the complete legacy and current identities alongside unrelated parameters', () => {
    for (const descriptor of [legacySortieDescriptor(42), latestSortieDescriptor(99, 'veteran')]) {
      const url = writeSortieLink(new URL('http://localhost:5173/?perf=1'), descriptor);
      expect(url.searchParams.get('perf')).toBe('1');
      const link = parseSortieLink(url.search);
      expect(link.issue).toBeUndefined();
      expect(descriptorForSortieLink(link, 0)).toEqual(descriptor);
      expect(matchesSortieLink(link, descriptor)).toBe(true);
    }
  });

  it('matches old seed-only links with either supported format and defaults new deployments to current rules', () => {
    const link = parseSortieLink('?seed=42');
    expect(matchesSortieLink(link, legacySortieDescriptor(42))).toBe(true);
    expect(matchesSortieLink(link, latestSortieDescriptor(42, 'relaxed'))).toBe(true);
    expect(matchesSortieLink(link, latestSortieDescriptor(99))).toBe(false);
    expect(descriptorForSortieLink(link, 0)).toEqual(latestSortieDescriptor(42));
  });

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
  ])('reports unsupported or incompatible source links %s', (search) => {
    const link = parseSortieLink(search);
    expect(link.issue).toBeTruthy();
    expect(descriptorForSortieLink(link, 42).rulesVersion).toBe('1.1.0');
  });

  it('treats an invalid seed as unspecified and accepts uint32 boundary seeds', () => {
    expect(parseSortieLink('?seed=invalid').seed).toBeUndefined();
    expect(parseSortieLink('?seed=4294967296').seed).toBeUndefined();
    expect(parseSortieLink('?seed=4294967295').seed).toBe(0xffff_ffff);
    expect(parseSortieLink('?seed=0').seed).toBe(0);
  });
});
