import { z } from 'zod';
import { RECOMMEND_DEFAULT_TOP_N, RECOMMEND_MAX_TOP_N } from '../config/constants';
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from './venue.schema';

export const MEETUP_STATUSES = ['OPEN', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] as const;
export const MEETUP_OBJECTIVES = ['MIN_TOTAL', 'MIN_SPREAD'] as const;

const MAX_TITLE_LENGTH = 120;
const MAX_Q_LENGTH = 100;
const MAX_INVITE_CODE_LENGTH = 20;

// Query-string params that are present but empty ("?q=") count as absent.
function emptyToUndefined(value: unknown): unknown {
  return value === '' ? undefined : value;
}

const positiveIntString = z
  .string()
  .regex(/^\d+$/, 'Must be a positive integer')
  .transform((value) => Number(value))
  .refine((value) => Number.isSafeInteger(value) && value >= 1, 'Must be a positive integer');

const titleSchema = z
  .string()
  .trim()
  .min(1, 'title must not be empty')
  .max(MAX_TITLE_LENGTH, `title must be at most ${MAX_TITLE_LENGTH} characters`);

const meetingTimeSchema = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'meetingTime must be an ISO 8601 date-time')
  .refine((value) => Date.parse(value) > Date.now(), 'meetingTime must be in the future')
  .transform((value) => new Date(value));

const categoryIdSchema = z.number().int().positive('categoryId must be a positive integer');

export const createMeetupSchema = z.object({
  title: titleSchema,
  meetingTime: meetingTimeSchema,
  categoryId: categoryIdSchema,
  objective: z.enum(MEETUP_OBJECTIVES).optional(),
});

export const updateMeetupSchema = z
  .object({
    title: titleSchema.optional(),
    meetingTime: meetingTimeSchema.optional(),
    categoryId: categoryIdSchema.optional(),
    objective: z.enum(MEETUP_OBJECTIVES).optional(),
  })
  .refine(
    (body) => Object.values(body).some((value) => value !== undefined),
    'At least one of title, meetingTime, categoryId, objective is required',
  );

export const joinMeetupSchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .min(1, 'inviteCode is required')
    .max(MAX_INVITE_CODE_LENGTH, `inviteCode must be at most ${MAX_INVITE_CODE_LENGTH} characters`)
    // Codes are stored uppercase; accept what people type or copy.
    .transform((value) => value.toUpperCase()),
});

export const meetupListQuerySchema = z.object({
  status: z.preprocess(emptyToUndefined, z.enum(MEETUP_STATUSES).optional()),
  q: z.preprocess(emptyToUndefined, z.string().trim().max(MAX_Q_LENGTH).optional()),
  page: z.preprocess(emptyToUndefined, positiveIntString.default(1)),
  pageSize: z.preprocess(
    emptyToUndefined,
    positiveIntString
      .refine(
        (value) => PAGE_SIZES.includes(value),
        `pageSize must be one of ${PAGE_SIZES.join(', ')}`,
      )
      .default(DEFAULT_PAGE_SIZE),
  ),
});

  export const meetupListQuerySchema = z.object({
  status: z.preprocess(emptyToUndefined, z.enum(MEETUP_STATUSES).optional()),
  categoryId: z.preprocess(emptyToUndefined, positiveIntString.optional()),
  q: z.preprocess(emptyToUndefined, z.string().trim().max(MAX_Q_LENGTH).optional()),
  page: z.preprocess(emptyToUndefined, positiveIntString.default(1)),
  pageSize: z.preprocess(
    emptyToUndefined,
    positiveIntString
      .refine(
        (value) => PAGE_SIZES.includes(value),
        `pageSize must be one of ${PAGE_SIZES.join(', ')}`,
      )
      .default(DEFAULT_PAGE_SIZE),
  ),
});


export const meetupIdParamsSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, 'id must be a positive integer')
    .refine(
      (value) => Number.isSafeInteger(Number(value)) && Number(value) >= 1,
      'id must be a positive integer',
    ),
});

export const meetupParticipantParamsSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, 'id must be a positive integer')
    .refine(
      (value) => Number.isSafeInteger(Number(value)) && Number(value) >= 1,
      'id must be a positive integer',
    ),
  userId: z
    .string()
    .regex(/^\d+$/, 'userId must be a positive integer')
    .refine(
      (value) => Number.isSafeInteger(Number(value)) && Number(value) >= 1,
      'userId must be a positive integer',
    ),
});

export const setLocationSchema = z.object({
  lat: z.number().min(-90, 'lat must be between -90 and 90').max(90, 'lat must be between -90 and 90'),
  lng: z
    .number()
    .min(-180, 'lng must be between -180 and 180')
    .max(180, 'lng must be between -180 and 180'),
});

// The body is optional: an empty POST means "use the defaults".
export const recommendSchema = z
  .object({
    topN: z
      .number()
      .int('topN must be an integer')
      .min(1, 'topN must be at least 1')
      .max(RECOMMEND_MAX_TOP_N, `topN must be at most ${RECOMMEND_MAX_TOP_N}`)
      .optional(),
  })
  .optional()
  .transform((body) => ({ topN: body?.topN ?? RECOMMEND_DEFAULT_TOP_N }));

const MAX_REASON_LENGTH = 300;

export const voteSchema = z.object({
  candidateId: z.number().int('candidateId must be an integer').positive('candidateId must be positive'),
});

export const confirmSchema = voteSchema;

// The reason is validated but not stored: the schema has no column for it.
export const cancelSchema = z
  .object({
    reason: z
      .string()
      .max(MAX_REASON_LENGTH, `reason must be at most ${MAX_REASON_LENGTH} characters`)
      .optional(),
  })
  .optional();

export type VoteInput = z.output<typeof voteSchema>;
export type SetLocationInput = z.output<typeof setLocationSchema>;
export type RecommendInput = z.output<typeof recommendSchema>;
export type CreateMeetupInput = z.output<typeof createMeetupSchema>;
export type UpdateMeetupInput = z.output<typeof updateMeetupSchema>;
export type JoinMeetupInput = z.output<typeof joinMeetupSchema>;
export type MeetupListQuery = z.output<typeof meetupListQuerySchema>;
