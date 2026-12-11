import { describe, expect, it } from 'vitest';
import { formatMinutes, messageForErrorCode } from '../src/lib/meetupFormat';

describe('formatMinutes', () => {
  it('formats under an hour', () => {
    expect(formatMinutes(1080)).toBe('18 min');
    expect(formatMinutes(0)).toBe('0 min');
    expect(formatMinutes(89)).toBe('1 min');
  });
  it('formats an hour or more with padded minutes', () => {
    expect(formatMinutes(3900)).toBe('1 h 05 min');
    expect(formatMinutes(3600)).toBe('1 h 00 min');
    expect(formatMinutes(7500)).toBe('2 h 05 min');
  });
});

describe('messageForErrorCode', () => {
  it('maps known codes to friendly text', () => {
    expect(messageForErrorCode('OUT_OF_COVERAGE')).toMatch(/mapped road/);
    expect(messageForErrorCode('NOT_ENOUGH_MEMBERS')).toMatch(/2 members/);
    expect(messageForErrorCode('NO_VENUE_AVAILABLE')).toMatch(/open at the meeting time/);
    expect(messageForErrorCode('MEETUP_NOT_OPEN')).toMatch(/no longer open/);
    expect(messageForErrorCode('FORBIDDEN')).toMatch(/leader/);
    expect(messageForErrorCode('GRAPH_NOT_LOADED')).toMatch(/temporarily unavailable/);
  });
  it('falls back for unknown or missing codes', () => {
    expect(messageForErrorCode('WHATEVER')).toBe('Something went wrong. Please try again.');
    expect(messageForErrorCode(undefined)).toBe('Something went wrong. Please try again.');
  });
});
