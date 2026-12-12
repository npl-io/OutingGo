import { Router } from 'express';
import { env } from '../config/env';
import {
  cancelMeetup,
  completeMeetup,
  confirmMeetup,
  createMeetup,
  getResults,
  vote,
  getCandidates,
  getMeetup,
  joinMeetup,
  leaveMeetup,
  listMeetups,
  recommend,
  removeParticipant,
  setLocation,
  updateMeetup,
  getRoute,
  getGroupRoutes,
} from '../controllers/meetupController';
import { authenticate } from '../middlewares/authenticate';
import { createAuthRateLimiter } from '../middlewares/rateLimiters';
import { validate } from '../middlewares/validate';
import {
  cancelSchema,
  confirmSchema,
  voteSchema,
  createMeetupSchema,
  joinMeetupSchema,
  meetupIdParamsSchema,
  meetupListQuerySchema,
  meetupParticipantParamsSchema,
  recommendSchema,
  setLocationSchema,
  updateMeetupSchema,
  meetupRouteQuerySchema,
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
meetupRoutes.put(
  '/meetups/:id/me/location',
  authenticate,
  validate({ params: meetupIdParamsSchema, body: setLocationSchema }),
  setLocation,
);
meetupRoutes.post(
  '/meetups/:id/recommend',
  authenticate,
  validate({ params: meetupIdParamsSchema, body: recommendSchema }),
  recommend,
);
meetupRoutes.get(
  '/meetups/:id/candidates',
  authenticate,
  validate({ params: meetupIdParamsSchema }),
  getCandidates,
);
meetupRoutes.get(
  '/meetups/:id/route',
  authenticate,
  validate({ params: meetupIdParamsSchema, query: meetupRouteQuerySchema }),
  getRoute,
);
meetupRoutes.get(
  '/meetups/:id/routes',
  authenticate,
  validate({ params: meetupIdParamsSchema, query: meetupRouteQuerySchema }),
  getGroupRoutes,
);
meetupRoutes.put(
  '/meetups/:id/vote',
  authenticate,
  validate({ params: meetupIdParamsSchema, body: voteSchema }),
  vote,
);
meetupRoutes.get(
  '/meetups/:id/results',
  authenticate,
  validate({ params: meetupIdParamsSchema }),
  getResults,
);
meetupRoutes.post(
  '/meetups/:id/confirm',
  authenticate,
  validate({ params: meetupIdParamsSchema, body: confirmSchema }),
  confirmMeetup,
);
meetupRoutes.post(
  '/meetups/:id/cancel',
  authenticate,
  validate({ params: meetupIdParamsSchema, body: cancelSchema }),
  cancelMeetup,
);
meetupRoutes.post(
  '/meetups/:id/complete',
  authenticate,
  validate({ params: meetupIdParamsSchema }),
  completeMeetup,
);
