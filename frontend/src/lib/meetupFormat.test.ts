import { describe, expect, it } from 'vitest';
import { formatDistance, formatRouteSummary, messageForErrorCode } from './meetupFormat';

describe('formatDistance', () => {
  it('uses meters under 1 km and kilometers from there', () => {
    expect(formatDistance(850)).toBe('850 m');
    expect(formatDistance(999.6)).toBe('1.0 km');
    expect(formatDistance(7400)).toBe('7.4 km');
  });
});

describe('formatRouteSummary', () => {
  it('combines travel time and distance', () => {
    expect(formatRouteSummary(1080, 7400)).toBe('about 18 min, 7.4 km');
  });
});

describe('messageForErrorCode', () => {
  const generic = messageForErrorCode(undefined);

  it('maps every known workflow code to a specific message', () => {
    for (const code of [
      'MEETUP_NOT_OPEN',
      'CANDIDATE_NOT_FOUND',
      'MEETUP_INVALID_TRANSITION',
      'FORBIDDEN',
      'LOCATION_NOT_SET',
      'ROUTE_NOT_FOUND',
      'VENUE_NOT_FOUND',
      'GRAPH_NOT_LOADED',
    ]) {
      expect(messageForErrorCode(code)).not.toBe(generic);
    }
  });

  it('falls back to a generic message for unknown codes', () => {
    expect(messageForErrorCode('NOPE')).toBe(generic);
  });
});
