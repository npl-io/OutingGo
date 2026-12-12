import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import './helpers/setupTestEnv';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { app } from '../src/app';
import { pool } from '../src/config/db';
import { loadGraphStore, setGraphStore } from '../src/engine/graphStore';
import { closePool, resetDb } from './helpers/testDb';

const PASSWORD = 'Password123';
const API = '/api/v1/meetups';
const PIN_D1 = { lat: 10.7769, lng: 106.7009 };
const PIN_D3 = { lat: 10.7843, lng: 106.6844 };

interface TestResponse {
  status: number;
  text: string;
  body: unknown;
}

interface RouteJson {
  venueId: number;
  seconds: number;
  distanceM: number;
  path: [number, number][];
}

interface ErrorJson {
  error: {
    code: string;
    message: string;
    details?: { field: string; message: string }[];
  };
}

const tokens: string[] = [];
const userIds: number[] = [];
let categoryId = 0;
let reachableVenueId = 0;
let otherVenueId = 0;
let outOfCoverageVenueId = 0;
let inviteSequence = 0;

function tokenOf(index: number): string {
  const token = tokens[index];
  if (token === undefined) {
    throw new Error(`Missing token at index ${index}`);
  }
  return token;
}

function userIdOf(index: number): number {
  const id = userIds[index];
  if (id === undefined) {
    throw new Error(`Missing user id at index ${index}`);
  }
  return id;
}

async function getRoute(
  meetupId: number | string,
  token: string | null,
  query = '',
): Promise<TestResponse> {
  let req = request(app).get(`${API}/${meetupId}/route${query}`);
  if (token !== null) {
    req = req.set('Authorization', `Bearer ${token}`);
  }
  const res = await req;
  return { status: res.status, text: res.text, body: res.body };
}

function asRoute(body: unknown): RouteJson {
  return (body as { data: RouteJson }).data;
}

function asError(body: unknown): ErrorJson {
  return body as ErrorJson;
}

async function insertVenue(name: string, lat: number, lng: number): Promise<number> {
  const inserted = await pool.query<{ id: number }>(
    `INSERT INTO venues (name, address, district, lat, lng, category_id, price_level, opening_time, closing_time)
     VALUES ($1, 'Ho Chi Minh City', 'Quận 1', $2, $3, $4, 2, '08:00', '22:00')
     RETURNING id`,
    [name, lat, lng, categoryId],
  );
  const row = inserted.rows[0];
  if (row === undefined) {
    throw new Error('Venue insert returned no row');
  }
  return row.id;
}

interface MeetupFixtureInput {
  status?: 'OPEN' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
  confirmedVenueId?: number | null;
  candidateVenueIds?: number[];
  pinLeader?: boolean;
  pinMember?: boolean;
}

async function insertMeetup(input: MeetupFixtureInput = {}): Promise<number> {
  inviteSequence += 1;
  const leaderId = userIdOf(0);
  const memberId = userIdOf(1);
  const status = input.status ?? 'OPEN';
  const confirmedVenueId = input.confirmedVenueId ?? null;
  const meetingTime = new Date(Date.now() + 24 * 60 * 60_000).toISOString();

  const inserted = await pool.query<{ id: number }>(
    `INSERT INTO meetups
       (title, leader_id, meeting_time, category_id, status, invite_code, confirmed_venue_id, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $2, $2)
     RETURNING id`,
    [
      `Route Meetup ${inviteSequence}`,
      leaderId,
      meetingTime,
      categoryId,
      status,
      `RTE${String(inviteSequence).padStart(5, '0')}`,
      confirmedVenueId,
    ],
  );
  const row = inserted.rows[0];
  if (row === undefined) {
    throw new Error('Meetup insert returned no row');
  }

  await pool.query(
    `INSERT INTO meetup_participants (meetup_id, user_id, role, lat, lng)
     VALUES ($1, $2, 'LEADER', $3, $4)`,
    [row.id, leaderId, input.pinLeader ? PIN_D1.lat : null, input.pinLeader ? PIN_D1.lng : null],
  );
  await pool.query(
    `INSERT INTO meetup_participants (meetup_id, user_id, role, lat, lng)
     VALUES ($1, $2, 'MEMBER', $3, $4)`,
    [row.id, memberId, input.pinMember ? PIN_D3.lat : null, input.pinMember ? PIN_D3.lng : null],
  );

  for (let i = 0; i < (input.candidateVenueIds ?? []).length; i += 1) {
    const venueId = input.candidateVenueIds![i]!;
    await pool.query(
      `INSERT INTO meetup_candidates
         (meetup_id, venue_id, rank, total_time_sec, max_sec, spread_sec, travel_times, created_by, updated_by)
       VALUES ($1, $2, $3, 600, 350, 100, '{}'::jsonb, $4, $4)`,
      [row.id, venueId, i + 1, leaderId],
    );
  }

  return row.id;
}

describe('meetup route integration — GET /meetups/:id/route', () => {
  beforeAll(async () => {
    setGraphStore(loadGraphStore('data/graph.bin'));
    await resetDb();

    const hash = await bcrypt.hash(PASSWORD, 10);
    for (let index = 0; index < 3; index += 1) {
      const email = `route-user${index + 1}@test.com`;
      const inserted = await pool.query<{ id: number }>(
        `INSERT INTO users (email, password_hash, full_name, role_id)
         VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = 'USER'))
         RETURNING id`,
        [email, hash, `Route User ${index + 1}`],
      );
      userIds.push(inserted.rows[0]!.id);

      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ email, password: PASSWORD });
      expect(login.status).toBe(200);
      tokens.push((login.body as { data: { token: string } }).data.token);
    }

    const cat = await pool.query<{ id: number }>(
      `INSERT INTO categories (name, slug) VALUES ('Cafe', 'cafe') RETURNING id`,
    );
    categoryId = cat.rows[0]!.id;

    reachableVenueId = await insertVenue('Central Cafe', 10.7795, 106.6955);
    otherVenueId = await insertVenue('Unrelated Cafe', 10.7727, 106.6679);
    outOfCoverageVenueId = await insertVenue('Remote Island Cafe', 15.0, 100.0);
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE meetups RESTART IDENTITY CASCADE');
    inviteSequence = 0;
  });

  afterAll(async () => {
    setGraphStore(null);
    await closePool();
  });

  it('rejects a request without a token with 401', async () => {
    const res = await getRoute(1, null, `?venueId=${reachableVenueId}`);
    expect(res.status).toBe(401);
    expect(asError(res.body).error.code).toBe('UNAUTHENTICATED');
  });

  it('returns the member route to a candidate venue without leaking emails or other pins', async () => {
    const meetupId = await insertMeetup({
      pinLeader: true,
      pinMember: true,
      candidateVenueIds: [reachableVenueId],
    });

    const res = await getRoute(meetupId, tokenOf(1), `?venueId=${reachableVenueId}`);
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('@');
    expect(res.text).not.toContain(String(PIN_D1.lat));

    const route = asRoute(res.body);
    expect(route.venueId).toBe(reachableVenueId);
    expect(route.seconds).toBeGreaterThan(0);
    expect(route.distanceM).toBeGreaterThan(0);
    expect(route.path.length).toBeGreaterThanOrEqual(2);
    expect(route.path[0]).toEqual([PIN_D3.lat, PIN_D3.lng]);
    expect(route.path[route.path.length - 1]).toEqual([10.7795, 106.6955]);
  });

  it('reports the same member travel time as the recommendation, within 1 s of rounding', async () => {
    const meetupId = await insertMeetup({ pinLeader: true, pinMember: true });
    // Noon in Vietnam, so the venues are open whatever time the test runs.
    await pool.query('UPDATE meetups SET meeting_time = $2 WHERE id = $1', [
      meetupId,
      '2099-06-15T12:00:00+07:00',
    ]);

    const recommended = await request(app)
      .post(`${API}/${meetupId}/recommend`)
      .set('Authorization', `Bearer ${tokenOf(0)}`)
      .send({ topN: 10 });
    expect(recommended.status).toBe(201);
    const candidate = (
      recommended.body as {
        data: { venue: { id: number }; members: { userId: number; seconds: number }[] }[];
      }
    ).data.find((c) => c.venue.id === reachableVenueId);
    const expected = candidate?.members.find((m) => m.userId === userIdOf(1))?.seconds;
    expect(expected).toBeGreaterThan(0);

    const res = await getRoute(meetupId, tokenOf(1), `?venueId=${reachableVenueId}`);
    expect(res.status).toBe(200);
    expect(Math.abs(asRoute(res.body).seconds - expected!)).toBeLessThanOrEqual(1);
  });

  it('defaults to the confirmed venue when venueId is omitted on a CONFIRMED meetup', async () => {
    const meetupId = await insertMeetup({
      status: 'CONFIRMED',
      confirmedVenueId: reachableVenueId,
      pinLeader: true,
    });

    const res = await getRoute(meetupId, tokenOf(0));
    expect(res.status).toBe(200);
    const route = asRoute(res.body);
    expect(route.venueId).toBe(reachableVenueId);
    expect(route.path[0]).toEqual([PIN_D1.lat, PIN_D1.lng]);
    expect(route.path[route.path.length - 1]).toEqual([10.7795, 106.6955]);
  });

  it('returns 409 LOCATION_NOT_SET when the caller has not pinned a location', async () => {
    const meetupId = await insertMeetup({
      pinLeader: true,
      pinMember: false,
      candidateVenueIds: [reachableVenueId],
    });

    const res = await getRoute(meetupId, tokenOf(1), `?venueId=${reachableVenueId}`);
    expect(res.status).toBe(409);
    expect(asError(res.body).error.code).toBe('LOCATION_NOT_SET');
  });

  it('hides the meetup from non-members and unknown meetup ids with 404', async () => {
    const meetupId = await insertMeetup({
      pinLeader: true,
      candidateVenueIds: [reachableVenueId],
    });

    const outsider = await getRoute(meetupId, tokenOf(2), `?venueId=${reachableVenueId}`);
    expect(outsider.status).toBe(404);
    expect(asError(outsider.body).error.code).toBe('MEETUP_NOT_FOUND');

    const unknown = await getRoute(999_999, tokenOf(0), `?venueId=${reachableVenueId}`);
    expect(unknown.status).toBe(404);
    expect(asError(unknown.body).error.code).toBe('MEETUP_NOT_FOUND');
  });

  it('returns 404 VENUE_NOT_FOUND when venueId does not belong to the meetup', async () => {
    const meetupId = await insertMeetup({
      pinLeader: true,
      candidateVenueIds: [reachableVenueId],
    });

    const foreign = await getRoute(meetupId, tokenOf(0), `?venueId=${otherVenueId}`);
    expect(foreign.status).toBe(404);
    expect(asError(foreign.body).error.code).toBe('VENUE_NOT_FOUND');
  });

  it('returns 404 ROUTE_NOT_FOUND when the target venue is outside graph coverage', async () => {
    const meetupId = await insertMeetup({
      status: 'CONFIRMED',
      confirmedVenueId: outOfCoverageVenueId,
      pinLeader: true,
    });

    const res = await getRoute(meetupId, tokenOf(0));
    expect(res.status).toBe(404);
    expect(asError(res.body).error.code).toBe('ROUTE_NOT_FOUND');
  });

  it('returns 422 for missing venueId on an OPEN meetup or malformed params', async () => {
    const meetupId = await insertMeetup({
      pinLeader: true,
      candidateVenueIds: [reachableVenueId],
    });

    const missingVenue = await getRoute(meetupId, tokenOf(0));
    expect(missingVenue.status).toBe(422);
    expect(asError(missingVenue.body).error.details?.map((d) => d.field)).toContain(
      'query.venueId',
    );

    for (const badQuery of ['?venueId=abc', '?venueId=0']) {
      const res = await getRoute(meetupId, tokenOf(0), badQuery);
      expect(res.status).toBe(422);
      expect(asError(res.body).error.details?.map((d) => d.field)).toContain('query.venueId');
    }

    const badId = await getRoute('abc', tokenOf(0), `?venueId=${reachableVenueId}`);
    expect(badId.status).toBe(422);
    expect(asError(badId.body).error.details?.map((d) => d.field)).toContain('params.id');
  });

  it('returns 503 GRAPH_NOT_LOADED without leaking a path when the graph is unavailable', async () => {
    const meetupId = await insertMeetup({
      pinLeader: true,
      candidateVenueIds: [reachableVenueId],
    });

    setGraphStore(null);
    try {
      const res = await getRoute(meetupId, tokenOf(0), `?venueId=${reachableVenueId}`);
      expect(res.status).toBe(503);
      expect(asError(res.body).error.code).toBe('GRAPH_NOT_LOADED');
      expect(JSON.stringify(res.body)).not.toMatch(/graph\.bin|[\\/]/);
    } finally {
      setGraphStore(loadGraphStore('data/graph.bin'));
    }
  });

  describe('GET /meetups/:id/routes', () => {
    interface GroupJson {
      data: {
        userId: number;
        name: string;
        seconds: number;
        distanceM: number;
        path: [number, number][];
      }[];
      meta: { venueId: number };
    }

    async function getRoutes(
      meetupId: number,
      token: string | null,
      query = '',
    ): Promise<TestResponse> {
      let req = request(app).get(`${API}/${meetupId}/routes${query}`);
      if (token !== null) {
        req = req.set('Authorization', `Bearer ${token}`);
      }
      const res = await req;
      return { status: res.status, text: res.text, body: res.body };
    }

    it('returns one route per pinned member, each matching the single-route endpoint', async () => {
      const meetupId = await insertMeetup({
        pinLeader: true,
        pinMember: true,
        candidateVenueIds: [reachableVenueId],
      });

      const res = await getRoutes(meetupId, tokenOf(1), `?venueId=${reachableVenueId}`);
      expect(res.status).toBe(200);
      expect(res.text).not.toContain('@');
      const body = res.body as GroupJson;
      expect(body.meta.venueId).toBe(reachableVenueId);
      expect(body.data.map((r) => r.userId)).toEqual([userIdOf(0), userIdOf(1)]);
      expect(body.data.map((r) => r.name)).toEqual(['Route User 1', 'Route User 2']);
      expect(body.data[0]!.path[0]).toEqual([PIN_D1.lat, PIN_D1.lng]);
      expect(body.data[1]!.path[0]).toEqual([PIN_D3.lat, PIN_D3.lng]);

      const single = asRoute(
        (await getRoute(meetupId, tokenOf(1), `?venueId=${reachableVenueId}`)).body,
      );
      expect(body.data[1]!.seconds).toBe(single.seconds);
      expect(body.data[1]!.distanceM).toBe(single.distanceM);
    });

    it('omits members without a pin, even when the caller is one of them', async () => {
      const meetupId = await insertMeetup({
        pinLeader: true,
        pinMember: false,
        candidateVenueIds: [reachableVenueId],
      });

      const res = await getRoutes(meetupId, tokenOf(1), `?venueId=${reachableVenueId}`);
      expect(res.status).toBe(200);
      expect((res.body as GroupJson).data.map((r) => r.userId)).toEqual([userIdOf(0)]);
    });

    it('uses the same errors as the single-route endpoint', async () => {
      const meetupId = await insertMeetup({
        pinLeader: true,
        candidateVenueIds: [reachableVenueId],
      });

      const anonymous = await getRoutes(meetupId, null, `?venueId=${reachableVenueId}`);
      expect(anonymous.status).toBe(401);

      const outsider = await getRoutes(meetupId, tokenOf(2), `?venueId=${reachableVenueId}`);
      expect(outsider.status).toBe(404);
      expect(asError(outsider.body).error.code).toBe('MEETUP_NOT_FOUND');

      const foreign = await getRoutes(meetupId, tokenOf(0), `?venueId=${otherVenueId}`);
      expect(foreign.status).toBe(404);
      expect(asError(foreign.body).error.code).toBe('VENUE_NOT_FOUND');

      const missing = await getRoutes(meetupId, tokenOf(0));
      expect(missing.status).toBe(422);
      expect(asError(missing.body).error.details?.map((d) => d.field)).toContain('query.venueId');

      const bad = await getRoutes(meetupId, tokenOf(0), '?venueId=abc');
      expect(bad.status).toBe(422);

      const remote = await insertMeetup({
        status: 'CONFIRMED',
        confirmedVenueId: outOfCoverageVenueId,
        pinLeader: true,
      });
      const outOfCoverage = await getRoutes(remote, tokenOf(0));
      expect(outOfCoverage.status).toBe(404);
      expect(asError(outOfCoverage.body).error.code).toBe('ROUTE_NOT_FOUND');
    });
  });
});
