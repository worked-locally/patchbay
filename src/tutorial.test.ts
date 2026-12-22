import { describe, expect, it } from 'vitest';
import { LESSONS, type Start } from './ui/tutorial';

describe('tutorial lessons', () => {
  it('cables every practice page as drawn', () => {
    const cables = Object.fromEntries(LESSONS.map((l) => [l.id, l.page().links.length]));
    expect(cables).toEqual({ build: 0, cable: 0, lens: 2, tunnel: 2, zones: 2, present: 2 });
  });
  it('starts each lesson with its first step still to do', () => {
    for (const l of LESSONS) {
      const s = { diagram: l.page(), libraryOpen: false, tool: 'select', lens: 'logical', selection: null, presenting: false } as unknown as Start;
      expect(l.steps[0].done?.(s, s), l.id).toBe(false);
    }
  });
});
