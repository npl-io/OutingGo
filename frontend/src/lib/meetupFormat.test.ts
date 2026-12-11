import { describe, expect, it } from 'vitest';
import { messageForErrorCode } from './meetupFormat';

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
    ]) {
      expect(messageForErrorCode(code)).not.toBe(generic);
    }
  });

  it('falls back to a generic message for unknown codes', () => {
    expect(messageForErrorCode('NOPE')).toBe(generic);
  });
});
