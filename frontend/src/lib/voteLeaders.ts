import type { ResultCandidate } from '../api/types';

/** Candidates holding the highest vote count; none while nobody has voted. */
export function findLeaders(candidates: ResultCandidate[]): {
  leaders: ResultCandidate[];
  isTie: boolean;
} {
  const top = Math.max(0, ...candidates.map((c) => c.voteCount));
  if (top === 0) return { leaders: [], isTie: false };
  const leaders = candidates.filter((c) => c.voteCount === top);
  return { leaders, isTie: leaders.length > 1 };
}
