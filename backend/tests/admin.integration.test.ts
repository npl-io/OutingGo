import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import './helpers/setupTestEnv';
import { pool } from '../src/config/db';
import * as adminService from '../src/services/adminService';
import {
  callApi,
  insertMeetupFixture,
  resetMeetups,
  setupMatrixContext,
  teardownMatrixContext,
  type ActorRole,
  type HttpMethod,
  type HttpResult,
  type MatrixContext,
} from './helpers/permissionFixtures';

const ADMIN_API = '/api/v1/admin';
const PASSWORD = 'Password123';

interface UserJson {
  id: number;
  fullName: string;
  role: string;
}

interface LogJson {
  actor: { id: number; name: string } | null;
  action: string;
  entityId: string;
  metadata: Record<string, unknown>;
}

interface ListJson<T> {
  data: T[];
  meta: { page: number; limit: number; total: number };
}

interface AuditRow {
  actor_id: number;
  action: string;
  entity_id: string;
  metadata: unknown;
}

function errorCode(res: HttpResult): string {
  return (res.body as { error: { code: string } }).error.code;
}

async function auditRows(): Promise<AuditRow[]> {
  const result = await pool.query<AuditRow>(
    'SELECT actor_id, action, entity_id, metadata FROM audit_logs ORDER BY id',
  );
  return result.rows;
}

describe('admin user management and audit log', () => {
  let ctx: MatrixContext;

  beforeAll(async () => {
    ctx = await setupMatrixContext();
  });

  afterAll(async () => {
    await teardownMatrixContext();
  });

  beforeEach(async () => {
    await resetMeetups();
    await pool.query(
      `UPDATE users u SET is_active = TRUE, role_id = r.id
       FROM roles r
       WHERE r.name = CASE u.id
         WHEN $1::bigint THEN 'ADMIN'
         WHEN $2::bigint THEN 'MODERATOR'
         ELSE 'USER'
       END`,
      [ctx.userIds.admin, ctx.userIds.moderator],
    );
    await pool.query('TRUNCATE audit_logs');
  });

  function call(
    method: HttpMethod,
    path: string,
    role: ActorRole = 'ADMIN',
    body?: unknown,
  ): Promise<HttpResult> {
    return callApi(method, `${ADMIN_API}${path}`, ctx.tokens[role], body);
  }

  async function listUsers(query: string): Promise<ListJson<UserJson>> {
    const res = await call('get', `/users${query}`);
    expect(res.status).toBe(200);
    return res.body as ListJson<UserJson>;
  }

  describe('role matrix', () => {
    const routes: {
      label: string;
      method: HttpMethod;
      path: () => string;
      body?: unknown;
      expected: Partial<Record<ActorRole, number>>;
    }[] = [
      {
        label: 'GET /users',
        method: 'get',
        path: () => '/users',
        expected: { anonymous: 401, USER: 403, MODERATOR: 200, ADMIN: 200 },
      },
      {
        label: 'PATCH /users/:id/role',
        method: 'patch',
        path: () => `/users/${ctx.userIds.user}/role`,
        body: { role: 'MODERATOR' },
        expected: { anonymous: 401, USER: 403, MODERATOR: 403, ADMIN: 200 },
      },
      {
        label: 'PATCH /users/:id/status',
        method: 'patch',
        path: () => `/users/${ctx.userIds.memberTarget}/status`,
        body: { isActive: false },
        expected: { anonymous: 401, USER: 403, MODERATOR: 403, ADMIN: 200 },
      },
      {
        label: 'GET /audit-logs',
        method: 'get',
        path: () => '/audit-logs',
        expected: { anonymous: 401, USER: 403, MODERATOR: 403, ADMIN: 200 },
      },
    ];

    const matrix = routes.flatMap((route) =>
      Object.entries(route.expected).map(
        ([role, status]) => [route.label, role as ActorRole, status, route] as const,
      ),
    );

    it.each(matrix)('%s as %s -> %i', async (_label, role, status, route) => {
      const res = await call(route.method, route.path(), role, route.body);
      expect(res.status).toBe(status);
      if (status >= 400) {
        expect(errorCode(res)).toBe(status === 401 ? 'UNAUTHENTICATED' : 'FORBIDDEN');
        expect(await auditRows()).toHaveLength(0);
      }
    });
  });

  describe('user list', () => {
    it('never exposes password hashes', async () => {
      const res = await call('get', '/users');
      expect(JSON.stringify(res.body)).not.toMatch(/password|\$2b\$/i);
    });

    it('paginates newest first', async () => {
      for (let i = 1; i <= 4; i += 1) {
        await pool.query(
          `INSERT INTO users (email, password_hash, full_name, role_id, created_at)
           VALUES ($1, 'x', $2, (SELECT id FROM roles WHERE name = 'USER'),
                   now() + $3::int * interval '1 minute')`,
          [`page${i}@test.com`, `Page ${i}`, i],
        );
      }
      try {
        const first = await listUsers('?limit=10');
        const second = await listUsers('?limit=10&page=2');
        expect(first.meta).toEqual({ page: 1, limit: 10, total: 11 });
        expect(first.data).toHaveLength(10);
        expect(second.data).toHaveLength(1);
        expect(first.data[0]?.fullName).toBe('Page 4');
      } finally {
        await pool.query("DELETE FROM users WHERE email LIKE 'page%@test.com'");
      }
    });

    it('searches name and email, treating % and _ literally', async () => {
      expect((await listUsers('?q=matrix%20mod')).meta.total).toBe(1);
      expect((await listUsers('?q=MATRIX-ADMIN@')).data[0]?.id).toBe(ctx.userIds.admin);
      expect((await listUsers('?q=%25')).meta.total).toBe(0);
      expect((await listUsers('?q=_')).meta.total).toBe(0);
    });

    it('filters by role and isActive', async () => {
      await pool.query('UPDATE users SET is_active = FALSE WHERE id = $1', [ctx.userIds.outsider]);
      const admins = await listUsers('?role=ADMIN');
      expect(admins.data.map((user) => user.id)).toEqual([ctx.userIds.admin]);
      const inactive = await listUsers('?isActive=false&role=USER');
      expect(inactive.data.map((user) => user.id)).toEqual([ctx.userIds.outsider]);
    });

    it.each(['?limit=15', '?page=0', '?role=ROOT', '?isActive=yes'])(
      'rejects %s with 422',
      async (query) => {
        const res = await call('get', `/users${query}`);
        expect(res.status).toBe(422);
        expect(errorCode(res)).toBe('VALIDATION_ERROR');
      },
    );
  });

  describe('role and status changes', () => {
    const changes: [string, unknown][] = [
      ['role', { role: 'USER' }],
      ['status', { isActive: false }],
    ];

    async function activeAdminCount(): Promise<number> {
      const result = await pool.query<{ total: number }>(
        `SELECT COUNT(*) AS total FROM users u JOIN roles r ON r.id = u.role_id
         WHERE r.name = 'ADMIN' AND u.is_active`,
      );
      return Number(result.rows[0]?.total);
    }

    it('changes a role, applies it to the existing token and audits it', async () => {
      const res = await call('patch', `/users/${ctx.userIds.user}/role`, 'ADMIN', {
        role: 'MODERATOR',
      });
      expect(res.status).toBe(200);
      expect((res.body as { data: { user: UserJson } }).data.user.role).toBe('MODERATOR');
      expect(JSON.stringify(res.body)).not.toMatch(/password|\$2b\$/i);
      expect((await call('get', '/users', 'USER')).status).toBe(200);
      expect(await auditRows()).toEqual([
        {
          actor_id: ctx.userIds.admin,
          action: 'USER_ROLE_CHANGED',
          entity_id: String(ctx.userIds.user),
          metadata: { from: 'USER', to: 'MODERATOR' },
        },
      ]);
    });

    it('writes no log when nothing changes', async () => {
      const res = await call('patch', `/users/${ctx.userIds.user}/role`, 'ADMIN', {
        role: 'USER',
      });
      expect(res.status).toBe(200);
      expect(await auditRows()).toHaveLength(0);
    });

    it('blocks a deactivated user from logging in and from using an old token', async () => {
      const path = `/users/${ctx.userIds.user}/status`;
      expect((await call('patch', path, 'ADMIN', { isActive: false })).status).toBe(200);

      const me = await callApi('get', '/api/v1/auth/me', ctx.tokens.USER);
      expect(me.status).toBe(401);
      expect(errorCode(me)).toBe('UNAUTHENTICATED');

      const credentials = { email: 'matrix-user@test.com', password: PASSWORD };
      const login = await callApi('post', '/api/v1/auth/login', null, credentials);
      const wrong = await callApi('post', '/api/v1/auth/login', null, {
        ...credentials,
        password: 'Wrong12345',
      });
      expect(login.status).toBe(401);
      expect(errorCode(login)).toBe('INVALID_CREDENTIALS');
      expect(login.body).toEqual(wrong.body);

      expect((await call('patch', path, 'ADMIN', { isActive: true })).status).toBe(200);
      expect((await callApi('get', '/api/v1/auth/me', ctx.tokens.USER)).status).toBe(200);
      expect((await auditRows()).map((row) => [row.action, row.metadata])).toEqual([
        ['USER_STATUS_CHANGED', { from: true, to: false }],
        ['USER_STATUS_CHANGED', { from: false, to: true }],
      ]);
    });

    it.each(changes)('rejects changing your own %s', async (field, body) => {
      const res = await call('patch', `/users/${ctx.userIds.admin}/${field}`, 'ADMIN', body);
      expect(res.status).toBe(409);
      expect(errorCode(res)).toBe('CANNOT_MODIFY_SELF');
      expect(await auditRows()).toHaveLength(0);
    });

    it.each(changes)('returns 404 USER_NOT_FOUND on %s', async (field, body) => {
      const res = await call('patch', `/users/999999/${field}`, 'ADMIN', body);
      expect(res.status).toBe(404);
      expect(errorCode(res)).toBe('USER_NOT_FOUND');
      expect(await auditRows()).toHaveLength(0);
    });

    // Over HTTP the caller is always a second active admin, so the guard only fires
    // when the caller lost that status mid-request; call the service to reach it.
    it('protects the last active admin', async () => {
      const { moderator, admin } = ctx.userIds;
      await expect(adminService.changeRole(moderator, admin, 'USER')).rejects.toMatchObject({
        code: 'LAST_ADMIN',
        httpStatus: 409,
      });
      await expect(adminService.changeStatus(moderator, admin, false)).rejects.toMatchObject({
        code: 'LAST_ADMIN',
        httpStatus: 409,
      });
      expect(await auditRows()).toHaveLength(0);
    });

    it('keeps one admin when two admins demote each other at once', async () => {
      const { user, admin } = ctx.userIds;
      await adminService.changeRole(admin, user, 'ADMIN');
      const results = await Promise.allSettled([
        adminService.changeRole(admin, user, 'USER'),
        adminService.changeRole(user, admin, 'USER'),
      ]);
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(await activeAdminCount()).toBe(1);
    });
  });

  describe('audit logs', () => {
    it.each([
      ['confirm', 'OPEN', 'MEETUP_CONFIRMED', true],
      ['cancel', 'OPEN', 'MEETUP_CANCELLED', false],
      ['complete', 'CONFIRMED', 'MEETUP_COMPLETED', true],
    ] as const)('records meetup %s', async (verb, status, action, hasVenue) => {
      const fixture = await insertMeetupFixture(ctx, status);
      const res = await callApi(
        'post',
        `/api/v1/meetups/${fixture.id}/${verb}`,
        ctx.tokens.LEADER,
        { candidateId: fixture.candidateId },
      );
      expect(res.status).toBe(200);
      expect(await auditRows()).toEqual([
        {
          actor_id: ctx.userIds.leader,
          action,
          entity_id: String(fixture.id),
          metadata: hasVenue ? { venueId: ctx.venueId } : {},
        },
      ]);
    });

    it('records nothing for a rejected meetup transition', async () => {
      const fixture = await insertMeetupFixture(ctx, 'OPEN');
      const path = `/api/v1/meetups/${fixture.id}`;
      expect((await callApi('post', `${path}/cancel`, ctx.tokens.MEMBER)).status).toBe(403);
      expect((await callApi('post', `${path}/complete`, ctx.tokens.LEADER)).status).toBe(409);
      expect(await auditRows()).toHaveLength(0);
    });

    it('lists newest first with the actor name, filtered and paginated', async () => {
      const path = `/users/${ctx.userIds.user}/role`;
      await call('patch', path, 'ADMIN', { role: 'MODERATOR' });
      await call('patch', path, 'ADMIN', { role: 'USER' });
      const fixture = await insertMeetupFixture(ctx, 'OPEN');
      await callApi('post', `/api/v1/meetups/${fixture.id}/cancel`, ctx.tokens.LEADER);

      async function list(query: string): Promise<ListJson<LogJson>> {
        const res = await call('get', `/audit-logs${query}`);
        expect(res.status).toBe(200);
        return res.body as ListJson<LogJson>;
      }

      const all = await list('');
      expect(all.meta).toEqual({ page: 1, limit: 20, total: 3 });
      expect(all.data.map((log) => log.action)).toEqual([
        'MEETUP_CANCELLED',
        'USER_ROLE_CHANGED',
        'USER_ROLE_CHANGED',
      ]);
      expect(all.data[1]?.metadata).toEqual({ from: 'MODERATOR', to: 'USER' });
      expect(all.data[0]?.actor).toEqual({ id: ctx.userIds.leader, name: 'Matrix Leader' });

      expect((await list('?action=USER_ROLE_CHANGED')).meta.total).toBe(2);
      expect((await list('?entityType=MEETUP')).data[0]?.entityId).toBe(String(fixture.id));
      expect((await list(`?actorId=${ctx.userIds.admin}`)).meta.total).toBe(2);
      expect((await list('?limit=10&page=2')).data).toHaveLength(0);
    });
  });
});
