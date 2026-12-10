import { describe, expect, it } from 'vitest';
import { toVietnamIso, validateMeetupForm } from '../src/lib/meetupForm';
import type { MeetupFormValues } from '../src/lib/meetupForm';

const NOW = new Date('2026-12-10T00:00:00Z');

const valid: MeetupFormValues = {
  title: 'Friday dinner',
  meetingTime: '2026-12-20T19:00',
  categoryId: '3',
  objective: 'MIN_TOTAL',
};

describe('validateMeetupForm', () => {
  it('accepts a valid form', () => {
    expect(validateMeetupForm(valid, NOW)).toEqual({});
  });

  it('rejects an empty title', () => {
    expect(validateMeetupForm({ ...valid, title: '   ' }, NOW).title).toBe('Title is required');
  });

  it('rejects a title over 120 characters but accepts exactly 120', () => {
    expect(validateMeetupForm({ ...valid, title: 'a'.repeat(121) }, NOW).title).toBeDefined();
    expect(validateMeetupForm({ ...valid, title: 'a'.repeat(120) }, NOW).title).toBeUndefined();
  });

  it('requires a category', () => {
    expect(validateMeetupForm({ ...valid, categoryId: '' }, NOW).categoryId).toBe(
      'Choose a category',
    );
  });

  it('requires a meeting time that is in the future (Vietnam time)', () => {
    expect(validateMeetupForm({ ...valid, meetingTime: '' }, NOW).meetingTime).toBeDefined();
    expect(validateMeetupForm({ ...valid, meetingTime: '2026-12-01T10:00' }, NOW).meetingTime).toBe(
      'Meeting time must be in the future',
    );
    // 2026-12-10T06:00+07:00 is 2026-12-09T23:00Z, i.e. before NOW.
    expect(
      validateMeetupForm({ ...valid, meetingTime: '2026-12-10T06:00' }, NOW).meetingTime,
    ).toBeDefined();
    expect(
      validateMeetupForm({ ...valid, meetingTime: '2026-12-10T08:00' }, NOW).meetingTime,
    ).toBeUndefined();
  });
});

describe('toVietnamIso', () => {
  it('pins the input to UTC+07:00', () => {
    expect(toVietnamIso('2026-12-20T19:00')).toBe('2026-12-20T19:00:00+07:00');
    expect(toVietnamIso('2026-12-20T19:00:30')).toBe('2026-12-20T19:00:30+07:00');
  });

  it('is independent of the machine time zone', () => {
    const original = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    try {
      expect(toVietnamIso('2026-12-20T19:00')).toBe('2026-12-20T19:00:00+07:00');
      expect(new Date(toVietnamIso('2026-12-20T19:00')).toISOString()).toBe(
        '2026-12-20T12:00:00.000Z',
      );
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });
});
