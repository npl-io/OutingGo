import { describe, expect, it } from 'vitest';
import { countPinned } from './pinnedCount';

describe('countPinned', () => {
  it('counts participants with a location', () => {
    expect(countPinned([])).toBe(0);
    expect(countPinned([{ hasLocation: false }, { hasLocation: false }])).toBe(0);
    expect(countPinned([{ hasLocation: true }, { hasLocation: false }, { hasLocation: true }])).toBe(2);
  });
});
