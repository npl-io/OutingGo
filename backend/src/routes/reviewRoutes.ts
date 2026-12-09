import { Router } from 'express';
import { createReview } from '../controllers/reviewController';
import { authenticate } from '../middlewares/authenticate';
import { validate } from '../middlewares/validate';
import { meetupIdParamsSchema } from '../schemas/meetup.schema';
import { createReviewSchema } from '../schemas/review.schema';

export const reviewRoutes = Router();

reviewRoutes.post(
  '/meetups/:id/reviews',
  authenticate,
  validate({ params: meetupIdParamsSchema, body: createReviewSchema }),
  createReview,
);