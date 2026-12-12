import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import './helpers/setupTestEnv';
import {
  FUTURE_MEETING_TIME,
  callApi,
  insertMeetupFixture,
  resetMeetups,
  setupMatrixContext,
  teardownMatrixContext,
  type ActorRole,
  type HttpMethod,
  type MatrixContext,
  PIN_D1,
} from './helpers/permissionFixtures';

const API = '/api/v1';

describe('permission matrix integration', () => {
  let ctx: MatrixContext;

  beforeAll(async () => {
    ctx = await setupMatrixContext();
  });

  afterAll(async () => {
    await teardownMatrixContext();
  });

  describe('unauthenticated access (no token) -> 401 on every protected route', () => {
    const protectedRoutes: [HttpMethod, string][] = [
      ['get', `${API}/auth/me`],
      ['get', `${API}/categories`],
      ['get', `${API}/venues/districts`],
      ['get', `${API}/venues`],
      ['get', `${API}/venues/1`],
      ['post', `${API}/meetups`],
      ['get', `${API}/meetups`],
      ['post', `${API}/meetups/join`],
      ['get', `${API}/meetups/1`],
      ['patch', `${API}/meetups/1`],
      ['delete', `${API}/meetups/1/members/me`],
      ['delete', `${API}/meetups/1/members/2`],
      ['put', `${API}/meetups/1/me/location`],
      ['post', `${API}/meetups/1/recommend`],
      ['get', `${API}/meetups/1/candidates`],
      ['put', `${API}/meetups/1/vote`],
      ['get', `${API}/meetups/1/results`],
      ['post', `${API}/meetups/1/confirm`],
      ['post', `${API}/meetups/1/cancel`],
      ['post', `${API}/meetups/1/complete`],
      ['post', `${API}/meetups/1/reviews`],
    ];

    it.each(protectedRoutes)('%s %s rejects anonymous with 401', async (method, path) => {
      const res = await callApi(method, path, ctx.tokens.anonymous);
      expect(res.status).toBe(401);
      expect((res.body as { error: { code: string } }).error.code).toBe('UNAUTHENTICATED');
    });
  });
  describe('account-level routes (auth, venues, categories, top-level meetups)', () => {
    beforeEach(async () => {
      await resetMeetups();
    });

    const accountMatrix: [
      string,
      HttpMethod,
      (c: MatrixContext) => string,
      (c: MatrixContext) => unknown,
      ActorRole,
      number,
    ][] = [
      ['GET /auth/me', 'get', () => `${API}/auth/me`, () => undefined, 'anonymous', 401],
      ['GET /auth/me', 'get', () => `${API}/auth/me`, () => undefined, 'USER', 200],
      ['GET /auth/me', 'get', () => `${API}/auth/me`, () => undefined, 'MODERATOR', 200],
      ['GET /auth/me', 'get', () => `${API}/auth/me`, () => undefined, 'ADMIN', 200],

      ['GET /categories', 'get', () => `${API}/categories`, () => undefined, 'anonymous', 401],
      ['GET /categories', 'get', () => `${API}/categories`, () => undefined, 'USER', 200],
      ['GET /categories', 'get', () => `${API}/categories`, () => undefined, 'MODERATOR', 200],
      ['GET /categories', 'get', () => `${API}/categories`, () => undefined, 'ADMIN', 200],

      ['GET /venues/districts', 'get', () => `${API}/venues/districts`, () => undefined, 'anonymous', 401],
      ['GET /venues/districts', 'get', () => `${API}/venues/districts`, () => undefined, 'USER', 200],
      ['GET /venues/districts', 'get', () => `${API}/venues/districts`, () => undefined, 'MODERATOR', 200],
      ['GET /venues/districts', 'get', () => `${API}/venues/districts`, () => undefined, 'ADMIN', 200],

      ['GET /venues', 'get', () => `${API}/venues`, () => undefined, 'anonymous', 401],
      ['GET /venues', 'get', () => `${API}/venues`, () => undefined, 'USER', 200],
      ['GET /venues', 'get', () => `${API}/venues`, () => undefined, 'MODERATOR', 200],
      ['GET /venues', 'get', () => `${API}/venues`, () => undefined, 'ADMIN', 200],

      ['GET /venues/:id', 'get', (c) => `${API}/venues/${c.venueId}`, () => undefined, 'anonymous', 401],
      ['GET /venues/:id', 'get', (c) => `${API}/venues/${c.venueId}`, () => undefined, 'USER', 200],
      ['GET /venues/:id', 'get', (c) => `${API}/venues/${c.venueId}`, () => undefined, 'MODERATOR', 200],
      ['GET /venues/:id', 'get', (c) => `${API}/venues/${c.venueId}`, () => undefined, 'ADMIN', 200],

      ['GET /meetups', 'get', () => `${API}/meetups`, () => undefined, 'anonymous', 401],
      ['GET /meetups', 'get', () => `${API}/meetups`, () => undefined, 'USER', 200],
      ['GET /meetups', 'get', () => `${API}/meetups`, () => undefined, 'MODERATOR', 200],
      ['GET /meetups', 'get', () => `${API}/meetups`, () => undefined, 'ADMIN', 200],

      [
        'POST /meetups',
        'post',
        () => `${API}/meetups`,
        (c) => ({ title: 'Matrix New', meetingTime: FUTURE_MEETING_TIME, categoryId: c.categoryId }),
        'anonymous',
        401,
      ],
      [
        'POST /meetups',
        'post',
        () => `${API}/meetups`,
        (c) => ({ title: 'Matrix New', meetingTime: FUTURE_MEETING_TIME, categoryId: c.categoryId }),
        'USER',
        201,
      ],
      [
        'POST /meetups',
        'post',
        () => `${API}/meetups`,
        (c) => ({ title: 'Matrix New', meetingTime: FUTURE_MEETING_TIME, categoryId: c.categoryId }),
        'MODERATOR',
        201,
      ],
      [
        'POST /meetups',
        'post',
        () => `${API}/meetups`,
        (c) => ({ title: 'Matrix New', meetingTime: FUTURE_MEETING_TIME, categoryId: c.categoryId }),
        'ADMIN',
        201,
      ],
    ];

    it.each(accountMatrix)(
      '%s as %s -> %i',
      async (_label, method, buildPath, buildBody, role, expected) => {
        const res = await callApi(method, buildPath(ctx), ctx.tokens[role], buildBody(ctx));
        expect(res.status).toBe(expected);
      },
    );

    const joinMatrix: [ActorRole, number][] = [
      ['anonymous', 401],
      ['USER', 200],
      ['MODERATOR', 200],
      ['ADMIN', 200],
      ['LEADER', 409],
      ['MEMBER', 409],
      ['outsider', 200],
    ];

    it.each(joinMatrix)('POST /meetups/join as %s -> %i', async (role, expected) => {
      const fixture = await insertMeetupFixture(ctx, 'OPEN');
      const res = await callApi('post', `${API}/meetups/join`, ctx.tokens[role], {
        inviteCode: fixture.inviteCode,
      });
      expect(res.status).toBe(expected);
    });
  });
  describe('meetup detail, edit, membership and location routes (7 roles)', () => {
    beforeEach(async () => {
      await resetMeetups();
    });

    interface MeetupCase {
      label: string;
      method: HttpMethod;
      path: (meetupId: number) => string;
      body?: unknown;
      expected: Record<ActorRole, number>;
    }

    const cases: MeetupCase[] = [
      {
        label: 'GET /meetups/:id',
        method: 'get',
        path: (id) => `${API}/meetups/${id}`,
        expected: {
          anonymous: 401,
          USER: 404,
          MODERATOR: 404,
          ADMIN: 404,
          LEADER: 200,
          MEMBER: 200,
          outsider: 404,
        },
      },
      {
        label: 'PATCH /meetups/:id',
        method: 'patch',
        path: (id) => `${API}/meetups/${id}`,
        body: { title: 'Updated by Matrix' },
        expected: {
          anonymous: 401,
          USER: 404,
          MODERATOR: 404,
          ADMIN: 404,
          LEADER: 200,
          MEMBER: 403,
          outsider: 404,
        },
      },
      {
        label: 'DELETE /meetups/:id/members/me',
        method: 'delete',
        path: (id) => `${API}/meetups/${id}/members/me`,
        expected: {
          anonymous: 401,
          USER: 404,
          MODERATOR: 404,
          ADMIN: 404,
          LEADER: 409,
          MEMBER: 204,
          outsider: 404,
        },
      },
      {
        label: 'DELETE /meetups/:id/members/:userId',
        method: 'delete',
        path: (id) => `${API}/meetups/${id}/members/${ctx.userIds.memberTarget}`,
        expected: {
          anonymous: 401,
          USER: 404,
          MODERATOR: 404,
          ADMIN: 404,
          LEADER: 204,
          MEMBER: 403,
          outsider: 404,
        },
      },
      {
        label: 'PUT /meetups/:id/me/location',
        method: 'put',
        path: (id) => `${API}/meetups/${id}/me/location`,
        body: PIN_D1,
        expected: {
          anonymous: 401,
          USER: 404,
          MODERATOR: 404,
          ADMIN: 404,
          LEADER: 200,
          MEMBER: 200,
          outsider: 404,
        },
      },
    ];
    const roles: ActorRole[] = [
      'anonymous',
      'USER',
      'MODERATOR',
      'ADMIN',
      'LEADER',
      'MEMBER',
      'outsider',
    ];

    const matrix = cases.flatMap((entry) =>
      roles.map((role) => [entry.label, role, entry.expected[role], entry] as const),
    );

    it.each(matrix)('%s as %s -> %i', async (_label, role, expectedStatus, entry) => {
      const fixture = await insertMeetupFixture(ctx, 'OPEN');
      const res = await callApi(entry.method, entry.path(fixture.id), ctx.tokens[role], entry.body);
      expect(res.status).toBe(expectedStatus);
    });
  });
  describe('meetup workflow and review routes (7 roles)', () => {
    beforeEach(async () => {
      await resetMeetups();
    });

    interface WorkflowCase {
      label: string;
      status: 'OPEN' | 'CONFIRMED' | 'COMPLETED';
      method: HttpMethod;
      path: (meetupId: number) => string;
      body?: (candidateId: number) => unknown;
      expected: Record<ActorRole, number>;
    }

    const cases: WorkflowCase[] = [
      {
        label: 'POST /meetups/:id/recommend',
        status: 'OPEN',
        method: 'post',
        path: (id) => `${API}/meetups/${id}/recommend`,
        body: () => ({ topN: 3 }),
        expected: {
          anonymous: 401,
          USER: 404,
          MODERATOR: 404,
          ADMIN: 404,
          LEADER: 201,
          MEMBER: 403,
          outsider: 404,
        },
      },
      {
        label: 'GET /meetups/:id/candidates',
        status: 'OPEN',
        method: 'get',
        path: (id) => `${API}/meetups/${id}/candidates`,
        expected: {
          anonymous: 401,
          USER: 404,
          MODERATOR: 404,
          ADMIN: 404,
          LEADER: 200,
          MEMBER: 200,
          outsider: 404,
        },
      },
      {
        label: 'PUT /meetups/:id/vote',
        status: 'OPEN',
        method: 'put',
        path: (id) => `${API}/meetups/${id}/vote`,
        body: (candidateId) => ({ candidateId }),
        expected: {
          anonymous: 401,
          USER: 404,
          MODERATOR: 404,
          ADMIN: 404,
          LEADER: 200,
          MEMBER: 200,
          outsider: 404,
        },
      },
      {
        label: 'GET /meetups/:id/results',
        status: 'OPEN',
        method: 'get',
        path: (id) => `${API}/meetups/${id}/results`,
        expected: {
          anonymous: 401,
          USER: 404,
          MODERATOR: 404,
          ADMIN: 404,
          LEADER: 200,
          MEMBER: 200,
          outsider: 404,
        },
      },
      {
        label: 'POST /meetups/:id/confirm',
        status: 'OPEN',
        method: 'post',
        path: (id) => `${API}/meetups/${id}/confirm`,
        body: (candidateId) => ({ candidateId }),
        expected: {
          anonymous: 401,
          USER: 404,
          MODERATOR: 404,
          ADMIN: 404,
          LEADER: 200,
          MEMBER: 403,
          outsider: 404,
        },
      },
      {
        label: 'POST /meetups/:id/cancel',
        status: 'OPEN',
        method: 'post',
        path: (id) => `${API}/meetups/${id}/cancel`,
        body: () => ({}),
        expected: {
          anonymous: 401,
          USER: 404,
          MODERATOR: 404,
          ADMIN: 404,
          LEADER: 200,
          MEMBER: 403,
          outsider: 404,
        },
      },
      {
        label: 'POST /meetups/:id/complete',
        status: 'CONFIRMED',
        method: 'post',
        path: (id) => `${API}/meetups/${id}/complete`,
        expected: {
          anonymous: 401,
          USER: 404,
          MODERATOR: 404,
          ADMIN: 404,
          LEADER: 200,
          MEMBER: 403,
          outsider: 404,
        },
      },
      {
        label: 'POST /meetups/:id/reviews',
        status: 'COMPLETED',
        method: 'post',
        path: (id) => `${API}/meetups/${id}/reviews`,
        body: () => ({ rating: 5, comment: 'Great meetup venue' }),
        expected: {
          anonymous: 401,
          USER: 404,
          MODERATOR: 404,
          ADMIN: 404,
          LEADER: 201,
          MEMBER: 201,
          outsider: 404,
        },
      },
    ];

    const roles: ActorRole[] = [
      'anonymous',
      'USER',
      'MODERATOR',
      'ADMIN',
      'LEADER',
      'MEMBER',
      'outsider',
    ];

    const matrix = cases.flatMap((entry) =>
      roles.map((role) => [entry.label, role, entry.expected[role], entry] as const),
    );

    it.each(matrix)('%s as %s -> %i', async (_label, role, expectedStatus, entry) => {
      const fixture = await insertMeetupFixture(ctx, entry.status);
      const payload = entry.body ? entry.body(fixture.candidateId) : undefined;
      const res = await callApi(entry.method, entry.path(fixture.id), ctx.tokens[role], payload);
      expect(res.status).toBe(expectedStatus);
    });
  });
});

