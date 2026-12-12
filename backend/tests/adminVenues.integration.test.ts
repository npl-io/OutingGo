import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import './helpers/setupTestEnv';
import { pool } from '../src/config/db';
import { listRecommendableVenues } from '../src/repositories/venueRepository';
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

const ADMIN_API = '/api/v1/admin/venues';

interface VenueJson {
  id: number;
  name: string;
  address: string | null;
  district: string | null;
  lat: number;
  lng: number;
  category: { id: number; name: string };
  priceLevel: number;
  openingTime: string;
  closingTime: string;
  phone: string | null;
  description: string | null;
  isActive: boolean;
}

interface ListJson {
  data: VenueJson[];
  meta: { page: number; limit: number; total: number };
}

interface ErrorJson {
  error: { code: string; details?: { field: string }[] };
}

interface AuditRow {
  actor_id: number;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: unknown;
}

function errorOf(res: HttpResult): ErrorJson['error'] {
  return (res.body as ErrorJson).error;
}

function venueOf(res: HttpResult): VenueJson {
  return (res.body as { data: { venue: VenueJson } }).data.venue;
}

async function auditRows(): Promise<AuditRow[]> {
  const result = await pool.query<AuditRow>(
    'SELECT actor_id, action, entity_type, entity_id, metadata FROM audit_logs ORDER BY id',
  );
  return result.rows;
}

describe('admin venue management', () => {
  let ctx: MatrixContext;
  let inactiveCategoryId: number;

  beforeAll(async () => {
    ctx = await setupMatrixContext();
    const category = await pool.query<{ id: number }>(
      `INSERT INTO categories (name, slug, is_active)
       VALUES ('Closed Category', 'closed-category', FALSE) RETURNING id`,
    );
    inactiveCategoryId = category.rows[0]!.id;
  });

  afterAll(async () => {
    await teardownMatrixContext();
  });

  beforeEach(async () => {
    await resetMeetups();
    await pool.query('DELETE FROM venues WHERE id <> $1', [ctx.venueId]);
    await pool.query('UPDATE venues SET is_active = TRUE WHERE id = $1', [ctx.venueId]);
    await pool.query('TRUNCATE audit_logs');
  });

  function call(
    method: HttpMethod,
    path = '',
    body?: unknown,
    role: ActorRole = 'ADMIN',
  ): Promise<HttpResult> {
    return callApi(method, `${ADMIN_API}${path}`, ctx.tokens[role], body);
  }

  function validBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      name: 'New Venue',
      lat: 10.7769,
      lng: 106.703,
      categoryId: ctx.categoryId,
      openingTime: '18:00',
      closingTime: '02:00',
      ...overrides,
    };
  }

  async function createVenue(overrides: Record<string, unknown> = {}): Promise<VenueJson> {
    const res = await call('post', '', validBody(overrides));
    expect(res.status).toBe(201);
    return venueOf(res);
  }

  async function list(query = ''): Promise<ListJson> {
    const res = await call('get', query);
    expect(res.status).toBe(200);
    return res.body as ListJson;
  }

  describe('create', () => {
    it('applies defaults, records the caller and audits', async () => {
      const venue = await createVenue({ name: '  Night Spot  ', phone: '' });
      expect(venue).toMatchObject({
        name: 'Night Spot',
        address: null,
        district: null,
        priceLevel: 2,
        openingTime: '18:00',
        closingTime: '02:00',
        phone: null,
        isActive: true,
        category: { id: ctx.categoryId, name: 'Matrix Cafe' },
      });
      const row = await pool.query<{ created_by: number; updated_by: number }>(
        'SELECT created_by, updated_by FROM venues WHERE id = $1',
        [venue.id],
      );
      expect(row.rows[0]).toEqual({
        created_by: ctx.userIds.admin,
        updated_by: ctx.userIds.admin,
      });
      expect(await auditRows()).toEqual([
        {
          actor_id: ctx.userIds.admin,
          action: 'VENUE_CREATED',
          entity_type: 'venue',
          entity_id: String(venue.id),
          metadata: {},
        },
      ]);
    });

    it.each([
      ['name', ''],
      ['name', 'x'.repeat(201)],
      ['lat', 91],
      ['lng', -181],
      ['lat', '10.7'],
      ['priceLevel', 5],
      ['openingTime', '24:00'],
      ['closingTime', '9:00'],
      ['categoryId', undefined],
      ['openingTime', undefined],
    ])('rejects %s = %j with 422', async (field, value) => {
      const res = await call('post', '', validBody({ [field]: value }));
      expect(res.status).toBe(422);
      expect(errorOf(res).code).toBe('VALIDATION_ERROR');
      expect(errorOf(res).details?.map((d) => d.field)).toContain(`body.${field}`);
      expect(await auditRows()).toHaveLength(0);
    });

    it('rejects an inactive or unknown category on create and update', async () => {
      for (const categoryId of [inactiveCategoryId, 999999]) {
        for (const res of [
          await call('post', '', validBody({ categoryId })),
          await call('patch', `/${ctx.venueId}`, { categoryId }),
        ]) {
          expect(res.status).toBe(422);
          expect(errorOf(res).code).toBe('VALIDATION_ERROR');
          expect(errorOf(res).details?.[0]?.field).toBe('body.categoryId');
        }
      }
      expect((await list()).meta.total).toBe(1);
      expect(await auditRows()).toHaveLength(0);
    });
  });

  describe('update', () => {
    it('changes only the sent fields and audits the changed names', async () => {
      const before = await createVenue({ address: '1 Old Street', phone: '0901234567' });
      await pool.query('TRUNCATE audit_logs');

      const res = await call(
        'patch',
        `/${before.id}`,
        { name: 'Renamed', priceLevel: 2, phone: null, lat: before.lat },
        'MODERATOR',
      );
      expect(res.status).toBe(200);
      expect(venueOf(res)).toMatchObject({
        name: 'Renamed',
        address: '1 Old Street',
        phone: null,
        priceLevel: 2,
        openingTime: '18:00',
      });
      const row = await pool.query<{ updated_by: number; touched: boolean }>(
        'SELECT updated_by, updated_at > created_at AS touched FROM venues WHERE id = $1',
        [before.id],
      );
      expect(row.rows[0]).toEqual({ updated_by: ctx.userIds.moderator, touched: true });
      expect(await auditRows()).toEqual([
        {
          actor_id: ctx.userIds.moderator,
          action: 'VENUE_UPDATED',
          entity_type: 'venue',
          entity_id: String(before.id),
          metadata: { fields: ['name', 'phone'] },
        },
      ]);
    });

    it('writes no log when nothing changes', async () => {
      const res = await call('patch', `/${ctx.venueId}`, { priceLevel: 2, isActive: true });
      expect(res.status).toBe(200);
      expect(await auditRows()).toHaveLength(0);
    });

    it.each([[{}], [{ unknown: 1 }], [{ name: null }], [{ isActive: 'true' }]])(
      'rejects %j with 422',
      async (body) => {
        const res = await call('patch', `/${ctx.venueId}`, body);
        expect(res.status).toBe(422);
        expect(errorOf(res).code).toBe('VALIDATION_ERROR');
      },
    );

    it.each(['patch', 'delete'] as const)('returns 404 VENUE_NOT_FOUND on %s', async (method) => {
      const res = await call(method, '/999999', method === 'patch' ? { name: 'x' } : undefined);
      expect(res.status).toBe(404);
      expect(errorOf(res).code).toBe('VENUE_NOT_FOUND');
      expect(await auditRows()).toHaveLength(0);
    });
  });

  describe('soft delete and restore', () => {
    async function expectPublicVisibility(visible: boolean): Promise<void> {
      const publicList = await callApi('get', '/api/v1/venues', ctx.tokens.USER);
      const ids = (publicList.body as { data: { id: number }[] }).data.map((v) => v.id);
      expect(ids.includes(ctx.venueId)).toBe(visible);

      const detail = await callApi('get', `/api/v1/venues/${ctx.venueId}`, ctx.tokens.USER);
      expect(detail.status).toBe(visible ? 200 : 404);

      const candidates = await listRecommendableVenues(ctx.categoryId);
      expect(candidates.map((v) => v.id).includes(ctx.venueId)).toBe(visible);
    }

    it('hides the venue from public reads, keeps the row, and restores it', async () => {
      const deleted = await call('delete', `/${ctx.venueId}`);
      expect(deleted.status).toBe(200);
      expect(venueOf(deleted)).toMatchObject({ id: ctx.venueId, isActive: false });
      await expectPublicVisibility(false);
      expect((await list()).data[0]).toMatchObject({ id: ctx.venueId, isActive: false });

      const again = await call('delete', `/${ctx.venueId}`);
      expect(again.status).toBe(200);
      expect(venueOf(again)).toEqual(venueOf(deleted));

      // An inactive venue stays editable.
      expect((await call('patch', `/${ctx.venueId}`, { priceLevel: 3 })).status).toBe(200);

      const restored = await call('patch', `/${ctx.venueId}`, { isActive: true });
      expect(restored.status).toBe(200);
      expect(venueOf(restored).isActive).toBe(true);
      await expectPublicVisibility(true);

      expect((await auditRows()).map((row) => row.action)).toEqual([
        'VENUE_DELETED',
        'VENUE_UPDATED',
        'VENUE_RESTORED',
      ]);
    });

    it('audits a delete and a restore sent through PATCH together with other fields', async () => {
      await call('patch', `/${ctx.venueId}`, { isActive: false });
      await call('patch', `/${ctx.venueId}`, { isActive: true, priceLevel: 4 });
      await call('patch', `/${ctx.venueId}`, { priceLevel: 2 });
      expect((await auditRows()).map((row) => [row.action, row.metadata])).toEqual([
        ['VENUE_DELETED', {}],
        ['VENUE_UPDATED', { fields: ['priceLevel'] }],
        ['VENUE_RESTORED', {}],
        ['VENUE_UPDATED', { fields: ['priceLevel'] }],
      ]);
    });

    it('writes one log when two deletes race', async () => {
      const results = await Promise.all([
        call('delete', `/${ctx.venueId}`),
        call('delete', `/${ctx.venueId}`, undefined, 'MODERATOR'),
      ]);
      expect(results.map((res) => res.status)).toEqual([200, 200]);
      expect(await auditRows()).toHaveLength(1);
    });

    it('leaves a deleted venue out of a new recommendation', async () => {
      const other = await createVenue({ openingTime: '08:00', closingTime: '22:00' });
      const fixture = await insertMeetupFixture(ctx, 'OPEN');
      await call('delete', `/${ctx.venueId}`);

      const res = await callApi(
        'post',
        `/api/v1/meetups/${fixture.id}/recommend`,
        ctx.tokens.LEADER,
        { topN: 5 },
      );
      expect(res.status).toBe(201);
      const venues = (res.body as { data: { venue: { id: number } }[] }).data;
      expect(venues.map((c) => c.venue.id)).toEqual([other.id]);
    });
  });

  describe('list', () => {
    it('paginates by id descending', async () => {
      await pool.query(
        `INSERT INTO venues (name, lat, lng, category_id)
         SELECT 'Page ' || n, 10.77, 106.70, $1 FROM generate_series(1, 10) AS n`,
        [ctx.categoryId],
      );
      const first = await list('?limit=10');
      const second = await list('?limit=10&page=2');
      expect(first.meta).toEqual({ page: 1, limit: 10, total: 11 });
      const ids = [...first.data, ...second.data].map((v) => v.id);
      expect(ids).toEqual([...ids].sort((a, b) => b - a));
      expect(second.data.map((v) => v.id)).toEqual([ctx.venueId]);
      expect((await list()).meta.limit).toBe(20);
    });

    it('filters by q, categoryId, district and isActive', async () => {
      const bar = await createVenue({
        name: 'Rooftop 100%',
        address: '5 Vo Van Tan',
        district: 'Quận 3',
      });
      await call('delete', `/${bar.id}`);
      const ids = async (query: string): Promise<number[]> =>
        (await list(query)).data.map((v) => v.id);

      expect(await ids('')).toEqual([bar.id, ctx.venueId]);
      expect(await ids('?isActive=true')).toEqual([ctx.venueId]);
      expect(await ids('?isActive=false')).toEqual([bar.id]);
      expect(await ids('?q=ROOFTOP')).toEqual([bar.id]);
      expect(await ids('?q=le%20loi')).toEqual([ctx.venueId]);
      expect(await ids('?q=%25')).toEqual([bar.id]);
      expect(await ids('?q=_')).toEqual([]);
      expect(await ids(`?district=${encodeURIComponent('Quận 3')}`)).toEqual([bar.id]);
      expect(await ids(`?categoryId=${ctx.categoryId}`)).toEqual([bar.id, ctx.venueId]);
      expect(await ids(`?categoryId=${inactiveCategoryId}`)).toEqual([]);
    });

    it.each(['?limit=15', '?page=0', '?categoryId=x', '?isActive=yes'])(
      'rejects %s with 422',
      async (query) => {
        const res = await call('get', query);
        expect(res.status).toBe(422);
        expect(errorOf(res).code).toBe('VALIDATION_ERROR');
      },
    );
  });
});
