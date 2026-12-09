import { z } from 'zod';

const MAX_COMMENT_LENGTH = 1000;

const commentSchema = z
  .string()
  .trim()
  .max(MAX_COMMENT_LENGTH, `comment must be at most ${MAX_COMMENT_LENGTH} characters`)
  .transform((value) => (value === '' ? null : value));

export const createReviewSchema = z.object({
  rating: z
    .number()
    .int('rating must be an integer')
    .min(1, 'rating must be between 1 and 5')
    .max(5, 'rating must be between 1 and 5'),
  comment: commentSchema.nullable().optional(),
});

export type CreateReviewInput = z.output<typeof createReviewSchema>;