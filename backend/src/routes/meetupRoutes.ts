import { Router } from 'express';
import { env } from '../config/env';
import {
  createMeetup,
  getMeetup,
  joinMeetup,
  leaveMeetup,
  listMeetups,
  removeParticipant,
  updateMeetup,
} from '../controllers/meetupController';
import { authenticate } from '../middlewares/authenticate';
import { createAuthRateLimiter } from '../middlewares/rateLimiters';
import { validate } from '../middlewares/validate';
import {
  createMeetupSchema,
  joinMeetupSchema,
  meetupIdParamsSchema,
  meetupListQuerySchema,
  meetupParticipantParamsSchema,
  updateMeetupSchema,
} from '../schemas/meetup.schema';

// Invite codes are short enough to be guessed, so join gets its own budget.
const joinRateLimiter = createAuthRateLimiter({
  windowMs: env.JOIN_RATE_LIMIT_WINDOW_MS,
  max: env.JOIN_RATE_LIMIT_MAX,
});

export const meetupRoutes = Router();

meetupRoutes.post('/meetups', authenticate, validate({ body: createMeetupSchema }), createMeetup);
meetupRoutes.get('/meetups', authenticate, validate({ query: meetupListQuerySchema }), listMeetups);
meetupRoutes.post(
  '/meetups/join',
  authenticate,
  joinRateLimiter,
  validate({ body: joinMeetupSchema }),
  joinMeetup,
);
meetupRoutes.get(
  '/meetups/:id',
  authenticate,
  validate({ params: meetupIdParamsSchema }),
  getMeetup,
);
meetupRoutes.patch(
  '/meetups/:id',
  authenticate,
  validate({ params: meetupIdParamsSchema, body: updateMeetupSchema }),
  updateMeetup,
);
// "members/me" must be registered before ":userId", which would match "me".
meetupRoutes.delete(
  '/meetups/:id/members/me',
  authenticate,
  validate({ params: meetupIdParamsSchema }),
  leaveMeetup,
);
meetupRoutes.delete(
  '/meetups/:id/members/:userId',
  authenticate,
  validate({ params: meetupParticipantParamsSchema }),
  removeParticipant,
);
