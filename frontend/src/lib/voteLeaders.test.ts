import { describe, expect, it } from 'vitest';
import type { ResultCandidate } from '../api/types';
import { findLeaders } from './voteLeaders';

function cand(candidateId: number, voteCount: number): ResultCandidate {
  return {
    candidateId,
    rank: candidateId,
    venue: { id: candidateId, name: `V${candidateId}`, address: 'a', district: null },
    voteCount,
    voters: [],
  };
}

describe('findLeaders', () => {
  it('has no leader without candidates or votes', () => {
    expect(findLeaders([])).toEqual({ leaders: [], isTie: false });
    expect(findLeaders([cand(1, 0), cand(2, 0)])).toEqual({ leaders: [], isTie: false });
  });

  it('returns the single leader', () => {
    const result = findLeaders([cand(1, 1), cand(2, 3), cand(3, 2)]);
    expect(result.leaders.map((c) => c.candidateId)).toEqual([2]);
    expect(result.isTie).toBe(false);
  });

  it('flags a tie for the top count', () => {
    const result = findLeaders([cand(1, 2), cand(2, 2), cand(3, 1)]);
    expect(result.leaders.map((c) => c.candidateId)).toEqual([1, 2]);
    expect(result.isTie).toBe(true);
  });
});
