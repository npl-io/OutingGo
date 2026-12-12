import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import './helpers/setupTestEnv';
import { pool } from '../src/config/db';
import {
  FUTURE_MEETING_TIME,
  callApi,
  insertMeetupFixture,
  resetMeetups,
  setupMatrixContext,
  teardownMatrixContext,
  type ActorRole,
  type HttpMethod,
  type HttpResult,
  type MatrixContext,
  PIN_D1,
} from './helpers/permissionFixtures';

const API = '/api/v1';

// A 409 has no default code: each row that expects one names its own.
const ERROR_CODES: Record<number, string> = {
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'MEETUP_NOT_FOUND',
};

function errorCode(body: unknown): string {
  return (body as { error: { code: string } }).error.code;
}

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
      ['get', `${API}/meetups/1/route`],
      ['get', `${API}/meetups/1/routes`],
      ['put', `${API}/meetups/1/vote`],
      ['get', `${API}/meetups/1/results`],
      ['post', `${API}/meetups/1/confirm`],
      ['post', `${API}/meetups/1/cancel`],
      ['post', `${API}/meetups/1/complete`],
      ['post', `${API}/meetups/1/reviews`],
      ['get', `${API}/admin/users`],
      ['patch', `${API}/admin/users/1/role`],
      ['patch', `${API}/admin/users/1/status`],
      ['get', `${API}/admin/audit-logs`],
      ['get', `${API}/admin/venues`],
      ['post', `${API}/admin/venues`],
      ['patch', `${API}/admin/venues/1`],
      ['delete', `${API}/admin/venues/1`],
    ];

    it.each(protectedRoutes)('%s %s rejects anonymous with 401', async (method, path) => {
      const res = await callApi(method, path, ctx.tokens.anonymous);
      expect(res.status).toBe(401);
      expect(errorCode(res.body)).toBe('UNAUTHENTICATED');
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

      [
        'GET /venues/districts',
        'get',
        () => `${API}/venues/districts`,
        () => undefined,
        'anonymous',
        401,
      ],
      [
        'GET /venues/districts',
        'get',
        () => `${API}/venues/districts`,
        () => undefined,
        'USER',
        200,
      ],
      [
        'GET /venues/districts',
        'get',
        () => `${API}/venues/districts`,
        () => undefined,
        'MODERATOR',
        200,
      ],
      [
        'GET /venues/districts',
        'get',
        () => `${API}/venues/districts`,
        () => undefined,
        'ADMIN',
        200,
      ],

      ['GET /venues', 'get', () => `${API}/venues`, () => undefined, 'anonymous', 401],
      ['GET /venues', 'get', () => `${API}/venues`, () => undefined, 'USER', 200],
      ['GET /venues', 'get', () => `${API}/venues`, () => undefined, 'MODERATOR', 200],
      ['GET /venues', 'get', () => `${API}/venues`, () => undefined, 'ADMIN', 200],

      [
        'GET /venues/:id',
        'get',
        (c) => `${API}/venues/${c.venueId}`,
        () => undefined,
        'anonymous',
        401,
      ],
      ['GET /venues/:id', 'get', (c) => `${API}/venues/${c.venueId}`, () => undefined, 'USER', 200],
      [
        'GET /venues/:id',
        'get',
        (c) => `${API}/venues/${c.venueId}`,
        () => undefined,
        'MODERATOR',
        200,
      ],
      [
        'GET /venues/:id',
        'get',
        (c) => `${API}/venues/${c.venueId}`,
        () => undefined,
        'ADMIN',
        200,
      ],

      ['GET /meetups', 'get', () => `${API}/meetups`, () => undefined, 'anonymous', 401],
      ['GET /meetups', 'get', () => `${API}/meetups`, () => undefined, 'USER', 200],
      ['GET /meetups', 'get', () => `${API}/meetups`, () => undefined, 'MODERATOR', 200],
      ['GET /meetups', 'get', () => `${API}/meetups`, () => undefined, 'ADMIN', 200],

      [
        'POST /meetups',
        'post',
        () => `${API}/meetups`,
        (c) => ({
          title: 'Matrix New',
          meetingTime: FUTURE_MEETING_TIME,
          categoryId: c.categoryId,
        }),
        'anonymous',
        401,
      ],
      [
        'POST /meetups',
        'post',
        () => `${API}/meetups`,
        (c) => ({
          title: 'Matrix New',
          meetingTime: FUTURE_MEETING_TIME,
          categoryId: c.categoryId,
        }),
        'USER',
        201,
      ],
      [
        'POST /meetups',
        'post',
        () => `${API}/meetups`,
        (c) => ({
          title: 'Matrix New',
          meetingTime: FUTURE_MEETING_TIME,
          categoryId: c.categoryId,
        }),
        'MODERATOR',
        201,
      ],
      [
        'POST /meetups',
        'post',
        () => `${API}/meetups`,
        (c) => ({
          title: 'Matrix New',
          meetingTime: FUTURE_MEETING_TIME,
          categoryId: c.categoryId,
        }),
        'ADMIN',
        201,
      ],
    ];

    it.each(accountMatrix)(
      '%s as %s -> %i',
      async (_label, method, buildPath, buildBody, role, expected) => {
        const res = await callApi(method, buildPath(ctx), ctx.tokens[role], buildBody(ctx));
        expect(res.status).toBe(expected);
        if (expected >= 400) {
          expect(errorCode(res.body)).toBe(ERROR_CODES[expected]);
        }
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
      if (expected >= 400) {
        expect(errorCode(res.body)).toBe(
          expected === 409 ? 'ALREADY_MEMBER' : ERROR_CODES[expected],
        );
      }
    });
  });
  describe('admin venue routes', () => {
    // A separate venue per test: these rows edit and soft-delete it.
    let targetId: number;

    beforeEach(async () => {
      const inserted = await pool.query<{ id: number }>(
        `INSERT INTO venues (name, lat, lng, category_id)
         VALUES ('Matrix Admin Target', 10.7769, 106.7030, $1)
         RETURNING id`,
        [ctx.categoryId],
      );
      targetId = inserted.rows[0]!.id;
    });

    afterEach(async () => {
      await pool.query("DELETE FROM venues WHERE name LIKE 'Matrix Admin %'");
    });

    const cases: {
      label: string;
      method: HttpMethod;
      path: () => string;
      body?: () => unknown;
      success: number;
    }[] = [
      {
        label: 'GET /admin/venues',
        method: 'get',
        path: () => `${API}/admin/venues`,
        success: 200,
      },
      {
        label: 'POST /admin/venues',
        method: 'post',
        path: () => `${API}/admin/venues`,
        body: () => ({
          name: 'Matrix Admin Created',
          lat: 10.7769,
          lng: 106.703,
          categoryId: ctx.categoryId,
          openingTime: '08:00',
          closingTime: '22:00',
        }),
        success: 201,
      },
      {
        label: 'PATCH /admin/venues/:id',
        method: 'patch',
        path: () => `${API}/admin/venues/${targetId}`,
        body: () => ({ priceLevel: 3 }),
        success: 200,
      },
      {
        label: 'DELETE /admin/venues/:id',
        method: 'delete',
        path: () => `${API}/admin/venues/${targetId}`,
        success: 200,
      },
    ];

    const matrix = cases.flatMap((entry) => {
      const expected: [ActorRole, number][] = [
        ['anonymous', 401],
        ['USER', 403],
        ['MODERATOR', entry.success],
        ['ADMIN', entry.success],
      ];
      return expected.map(([role, status]) => [entry.label, role, status, entry] as const);
    });

    it.each(matrix)('%s as %s -> %i', async (_label, role, expected, entry) => {
      const res = await callApi(entry.method, entry.path(), ctx.tokens[role], entry.body?.());
      expect(res.status).toBe(expected);
      if (expected >= 400) {
        expect(errorCode(res.body)).toBe(ERROR_CODES[expected]);
      }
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
      conflictCode?: string;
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
        conflictCode: 'LEADER_CANNOT_LEAVE',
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
      if (expectedStatus >= 400) {
        expect(errorCode(res.body)).toBe(
          expectedStatus === 409 ? entry.conflictCode : ERROR_CODES[expectedStatus],
        );
      }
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
      if (expectedStatus >= 400) {
        expect(errorCode(res.body)).toBe(ERROR_CODES[expectedStatus]);
      }
    });
  });
  describe('meetup route endpoint (GET /meetups/:id/route)', () => {
    beforeEach(async () => {
      await resetMeetups();
    });

    async function getRoute(meetupId: number, role: ActorRole, query: string): Promise<HttpResult> {
      return callApi('get', `${API}/meetups/${meetupId}/route${query}`, ctx.tokens[role]);
    }

    it.each<ActorRole>(['LEADER', 'MEMBER'])('pinned %s -> 200 with a route', async (role) => {
      const fixture = await insertMeetupFixture(ctx, 'OPEN');
      const res = await getRoute(fixture.id, role, `?venueId=${ctx.venueId}`);
      expect(res.status).toBe(200);
      const route = (res.body as { data: { seconds: number; path: unknown[] } }).data;
      expect(route.seconds).toBeGreaterThan(0);
      expect(route.path.length).toBeGreaterThanOrEqual(2);
    });

    it('MEMBER without a pin -> 409 LOCATION_NOT_SET', async () => {
      const fixture = await insertMeetupFixture(ctx, 'OPEN');
      await pool.query(
        'UPDATE meetup_participants SET lat = NULL, lng = NULL WHERE meetup_id = $1 AND user_id = $2',
        [fixture.id, ctx.userIds.member],
      );
      const res = await getRoute(fixture.id, 'MEMBER', `?venueId=${ctx.venueId}`);
      expect(res.status).toBe(409);
      expect(errorCode(res.body)).toBe('LOCATION_NOT_SET');
    });

    it.each<ActorRole>(['USER', 'outsider', 'ADMIN', 'MODERATOR'])(
      'non-participant %s -> 404 MEETUP_NOT_FOUND',
      async (role) => {
        const fixture = await insertMeetupFixture(ctx, 'OPEN');
        const res = await getRoute(fixture.id, role, `?venueId=${ctx.venueId}`);
        expect(res.status).toBe(404);
        expect(errorCode(res.body)).toBe('MEETUP_NOT_FOUND');
      },
    );

    it('venue that is not a candidate -> 404 VENUE_NOT_FOUND', async () => {
      const fixture = await insertMeetupFixture(ctx, 'OPEN');
      const other = await pool.query<{ id: number }>(
        `INSERT INTO venues
           (name, address, district, lat, lng, category_id, price_level, opening_time, closing_time)
         VALUES ('Matrix Other Cafe', '1 Hai Ba Trung', 'Quận 1', 10.7769, 106.7030, $1, 2, '08:00', '22:00')
         RETURNING id`,
        [ctx.categoryId],
      );
      const res = await getRoute(fixture.id, 'LEADER', `?venueId=${other.rows[0]!.id}`);
      expect(res.status).toBe(404);
      expect(errorCode(res.body)).toBe('VENUE_NOT_FOUND');
    });

    it('missing venueId before confirmation -> 422 VALIDATION_ERROR', async () => {
      const fixture = await insertMeetupFixture(ctx, 'OPEN');
      const res = await getRoute(fixture.id, 'LEADER', '');
      expect(res.status).toBe(422);
      expect(errorCode(res.body)).toBe('VALIDATION_ERROR');
    });
  });
  describe('group routes endpoint (GET /meetups/:id/routes)', () => {
    beforeEach(async () => {
      await resetMeetups();
    });

    const expected: Record<ActorRole, number> = {
      anonymous: 401,
      USER: 404,
      MODERATOR: 404,
      ADMIN: 404,
      LEADER: 200,
      MEMBER: 200,
      outsider: 404,
    };

    it.each(Object.entries(expected) as [ActorRole, number][])(
      'GET /meetups/:id/routes as %s -> %i',
      async (role, status) => {
        const fixture = await insertMeetupFixture(ctx, 'OPEN');
        const res = await callApi(
          'get',
          `${API}/meetups/${fixture.id}/routes?venueId=${ctx.venueId}`,
          ctx.tokens[role],
        );
        expect(res.status).toBe(status);
        if (status >= 400) {
          expect(errorCode(res.body)).toBe(ERROR_CODES[status]);
        }
      },
    );

    it('returns every pinned member and omits the unpinned one', async () => {
      const fixture = await insertMeetupFixture(ctx, 'OPEN');
      const res = await callApi(
        'get',
        `${API}/meetups/${fixture.id}/routes?venueId=${ctx.venueId}`,
        ctx.tokens.MEMBER,
      );
      expect(res.status).toBe(200);
      const body = res.body as {
        data: {
          userId: number;
          name: string;
          seconds: number;
          distanceM: number;
          path: unknown[];
        }[];
        meta: { venueId: number };
      };
      expect(body.meta.venueId).toBe(ctx.venueId);
      expect(body.data.map((r) => r.userId)).toEqual([ctx.userIds.leader, ctx.userIds.member]);
      expect(body.data.map((r) => r.name)).toEqual(['Matrix Leader', 'Matrix Member']);
      expect(body.data.some((r) => r.userId === ctx.userIds.memberTarget)).toBe(false);
      for (const route of body.data) {
        expect(route.seconds).toBeGreaterThan(0);
        expect(route.distanceM).toBeGreaterThan(0);
        expect(route.path.length).toBeGreaterThanOrEqual(2);
      }
      expect(JSON.stringify(body)).not.toContain('@');
    });
  });
});
