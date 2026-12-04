import type { MeetupStatus } from '../repositories/meetupRepository';

const ALL_STATUSES: readonly MeetupStatus[] = ['OPEN', 'CONFIRMED', 'COMPLETED', 'CANCELLED'];

/** Single source of truth for the meetup lifecycle (docs/PLAN.md section 4). */
const ALLOWED: Record<MeetupStatus, readonly MeetupStatus[]> = {
  OPEN: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransition(from: MeetupStatus, to: MeetupStatus): boolean {
  return ALLOWED[from].includes(to);
}

/** The statuses a meetup may be in for a move to `to`; used as the SQL guard. */
export function sourcesFor(to: MeetupStatus): MeetupStatus[] {
  return ALL_STATUSES.filter((from) => canTransition(from, to));
}
