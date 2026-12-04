import { describe, expect, it } from 'vitest';
import type { MeetupStatus } from '../src/repositories/meetupRepository';
import { canTransition, sourcesFor } from '../src/services/meetupStatus';

const STATUSES: MeetupStatus[] = ['OPEN', 'CONFIRMED', 'COMPLETED', 'CANCELLED'];
const ALLOWED = new Set([
  'OPEN>CONFIRMED',
  'OPEN>CANCELLED',
  'CONFIRMED>COMPLETED',
  'CONFIRMED>CANCELLED',
]);

const pairs = STATUSES.flatMap((from) => STATUSES.map((to) => [from, to] as const));

describe('meetup status machine', () => {
  it.each(pairs)('%s -> %s', (from, to) => {
    expect(canTransition(from, to)).toBe(ALLOWED.has(`${from}>${to}`));
  });

  it('allows exactly 4 of the 16 pairs', () => {
    expect(pairs).toHaveLength(16);
    expect(pairs.filter(([from, to]) => canTransition(from, to))).toHaveLength(4);
  });

  it('sourcesFor lists the statuses that may reach a target', () => {
    expect(sourcesFor('CONFIRMED')).toEqual(['OPEN']);
    expect(sourcesFor('CANCELLED')).toEqual(['OPEN', 'CONFIRMED']);
    expect(sourcesFor('COMPLETED')).toEqual(['CONFIRMED']);
    expect(sourcesFor('OPEN')).toEqual([]);
  });
});
