import type { MeetupObjective } from '../api/types';

const VIETNAM_TIME_ZONE = 'Asia/Ho_Chi_Minh';

const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: VIETNAM_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: VIETNAM_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** dd/MM/yyyy HH:mm in Vietnam time. */
export function formatVietnamTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const parts = Object.fromEntries(
    dateTimeFormat.formatToParts(date).map((p) => [p.type, p.value]),
  );
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

/** dd/MM/yyyy in Vietnam time. */
export function formatVietnamDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : dateFormat.format(date);
}

export const OBJECTIVE_LABELS: Record<MeetupObjective, string> = {
  MIN_TOTAL: 'Least total travel time',
  MIN_SPREAD: 'Fairest — most similar travel times',
};

/** Whole minutes: "18 min", or "1 h 05 min" from 60 minutes up. */
export function formatMinutes(seconds: number): string {
  const total = Math.max(0, Math.round(seconds / 60));
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  const minutes = String(total % 60).padStart(2, '0');
  return `${hours} h ${minutes} min`;
}

/** "850 m" under 1 km, otherwise "7.4 km". */
export function formatDistance(meters: number): string {
  const rounded = Math.max(0, Math.round(meters));
  return rounded < 1000 ? `${rounded} m` : `${(rounded / 1000).toFixed(1)} km`;
}

/** "about 18 min, 7.4 km". */
export function formatRouteSummary(seconds: number, meters: number): string {
  return `about ${formatMinutes(seconds)}, ${formatDistance(meters)}`;
}

const ERROR_MESSAGES: Record<string, string> = {
  OUT_OF_COVERAGE: 'This spot is too far from a mapped road. Pick a point closer to a street.',
  NOT_ENOUGH_MEMBERS: 'At least 2 members must pin a location before searching for venues.',
  NO_VENUE_AVAILABLE: 'No venue of this category is open at the meeting time.',
  MEETUP_NOT_OPEN: 'This meetup is no longer open.',
  FORBIDDEN: 'Only the meetup leader can do this.',
  CANDIDATE_NOT_FOUND: 'That venue is no longer in the list. Refresh and try again.',
  MEETUP_INVALID_TRANSITION: 'This meetup cannot move to that status from its current state.',
  LOCATION_NOT_SET: 'Pin your location first.',
  ROUTE_NOT_FOUND: 'No route could be found for this venue.',
  VENUE_NOT_FOUND: 'That venue is no longer part of this meetup. Refresh and try again.',
  GRAPH_NOT_LOADED: 'The service is temporarily unavailable. Please try again later.',
};

/** Shown on the meetup page when a saved start point is too far from the road graph. */
export const OUT_OF_COVERAGE_MESSAGE =
  'This point is too far from the mapped roads in Ho Chi Minh City, try another place';

const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.';

/** Friendly text for an API error code; unknown codes get a generic message. */
export function messageForErrorCode(code: string | undefined): string {
  return (code && ERROR_MESSAGES[code]) || GENERIC_ERROR_MESSAGE;
}
