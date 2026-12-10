import type { MeetupObjective } from '../api/types';

export const MAX_TITLE_LENGTH = 120;
const VIETNAM_OFFSET = '+07:00';
const LOCAL_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

export interface MeetupFormValues {
  title: string;
  meetingTime: string;
  categoryId: string;
  objective: MeetupObjective;
}

export interface MeetupFormErrors {
  title?: string;
  meetingTime?: string;
  categoryId?: string;
}

/** Turns a datetime-local value into an ISO string pinned to Vietnam time, whatever the browser zone. */
export function toVietnamIso(localDateTime: string): string {
  const value = localDateTime.trim();
  const withSeconds = value.length === 16 ? `${value}:00` : value;
  return `${withSeconds}${VIETNAM_OFFSET}`;
}

export function validateMeetupForm(
  values: MeetupFormValues,
  now: Date = new Date(),
): MeetupFormErrors {
  const errors: MeetupFormErrors = {};

  const title = values.title.trim();
  if (title.length === 0) {
    errors.title = 'Title is required';
  } else if (title.length > MAX_TITLE_LENGTH) {
    errors.title = `Title must be at most ${MAX_TITLE_LENGTH} characters`;
  }

  if (!LOCAL_DATETIME_REGEX.test(values.meetingTime.trim())) {
    errors.meetingTime = 'Choose a date and time';
  } else {
    const time = Date.parse(toVietnamIso(values.meetingTime));
    if (Number.isNaN(time)) {
      errors.meetingTime = 'Choose a valid date and time';
    } else if (time <= now.getTime()) {
      errors.meetingTime = 'Meeting time must be in the future';
    }
  }

  const categoryId = Number(values.categoryId);
  if (values.categoryId === '' || !Number.isInteger(categoryId) || categoryId < 1) {
    errors.categoryId = 'Choose a category';
  }

  return errors;
}
