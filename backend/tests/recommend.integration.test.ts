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
const USER_COUNT = 5;
const VN_OFFSET_HOURS = 7;

// Members A, B, C from scripts/try-recommend.ts.
const PIN_A = { lat: 10.7725, lng: 106.698 };
const PIN_B = { lat: 10.8386, lng: 106.6652 };
const PIN_C = { lat: 10.8777, lng: 106.8006 };
const HANOI = { lat: 21.03, lng: 105.85 };

// Real HCMC points, each within 250 m of a road in graph.bin.
const DAY_VENUES: [string, number, number][] = [
  ['Venue 1', 10.7769, 106.7009],
  ['Venue 2', 10.78, 106.699],
  ['Venue 3', 10.8, 106.68],
  ['Venue 4', 10.81, 106.67],
  ['Venue 5', 10.8386, 106.67],
  ['Venue 6', 10.85, 106.72],
  ['Venue 7', 10.82, 106.69],
];
const NIGHT_VENUE: [string, number, number] = ['Night venue', 10.79, 106.695];

interface TestResponse {
  status: number;
  body: unknown;
}

interface CandidateJson {
  rank: number;
  venue: { id: number; name: string; category: { id: number } };
  totalSec: number;
  maxSec: number;
  spreadSec: number;
  members: { userId: number; name: string; seconds: number }[];
}

interface ListJson {
  data: CandidateJson[];
  meta: {
    pinnedCount: number;
    participantCount: number;
    stats?: { considered: number; open: number };
  };
}

interface ErrorJson {
  error: { code: string; message: string; details?: unknown };
}

const tokens: string[] = [];
const userIds: number[] = [];
let categoryId = 0;
let emptyCategoryId = 0;
let nightVenueId = 0;
let inviteSequence = 0;

/** A UTC instant two days ahead that is hour:minute on the Vietnam clock. */
function vnTime(hour: number, minute = 0): string {
  const now = new Date();
  const ms = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 2,
    hour - VN_OFFSET_HOURS,
    minute,
  );
  return new Date(ms).toISOString();
}

async function call(
  method: 'get' | 'post' | 'put',
  path: string,
  token: string | null,
  body?: unknown,
): Promise<TestResponse> {
  let req = request(app)[method](path);
  if (token !== null) {
    req = req.set('Authorization', `Bearer ${token}`);
  }
  if (body !== undefined) {
    req = req.send(body as object);
  }
  const res = await req;
  return { status: res.status, body: res.body };
}

function asError(body: unknown): ErrorJson {
  return body as ErrorJson;
}

function asList(body: unknown): ListJson {
  return body as ListJson;
}

async function createUsers(): Promise<void> {
  const hash = await bcrypt.hash(PASSWORD, 10);
  for (let index = 0; index < USER_COUNT; index += 1) {
    const email = `reco-user${index + 1}@test.com`;
    const inserted = await pool.query<{ id: number }>(
      `INSERT INTO users (email, password_hash, full_name, role_id)
       VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = 'USER')) RETURNING id`,
      [email, hash, `Reco User ${index + 1}`],
    );
    userIds.push(inserted.rows[0]!.id);
    const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
    tokens.push((login.body as { data: { token: string } }).data.token);
  }
}

async function insertVenue(
  name: string,
  lat: number,
  lng: number,
  category: number,
  opening: string,
  closing: string,
): Promise<number> {
  const inserted = await pool.query<{ id: number }>(
    `INSERT INTO venues (name, address, lat, lng, category_id, price_level, opening_time, closing_time)
     VALUES ($1, 'Ho Chi Minh City', $2, $3, $4, 2, $5, $6) RETURNING id`,
    [name, lat, lng, category, opening, closing],
  );
  return inserted.rows[0]!.id;
}

interface MeetupInput {
  members: number[];
  categoryId?: number;
  status?: string;
  meetingTime?: string;
  objective?: string;
}

/** Leader is always user index 0; `members` are extra user indexes. */
async function insertMeetup(input: MeetupInput): Promise<number> {
  inviteSequence += 1;
  const inserted = await pool.query<{ id: number }>(
    `INSERT INTO meetups
       (title, leader_id, meeting_time, category_id, status, objective, invite_code, created_by, updated_by)
     VALUES ('Reco meetup', $1, $2, $3, $4, $5, $6, $1, $1) RETURNING id`,
    [
      userIds[0],
      input.meetingTime ?? vnTime(19),
      input.categoryId ?? categoryId,
      input.status ?? 'OPEN',
      input.objective ?? 'MIN_TOTAL',
      `REC${String(inviteSequence).padStart(5, '0')}`,
    ],
  );
  const id = inserted.rows[0]!.id;
  await pool.query(
    `INSERT INTO meetup_participants (meetup_id, user_id, role) VALUES ($1, $2, 'LEADER')`,
    [id, userIds[0]],
  );
  for (const member of input.members) {
    await pool.query(
      `INSERT INTO meetup_participants (meetup_id, user_id, role) VALUES ($1, $2, 'MEMBER')`,
      [id, userIds[member]],
    );
  }
  return id;
}

async function pin(
  meetupId: number,
  userIndex: number,
  point: { lat: number; lng: number },
): Promise<void> {
  await pool.query(
    'UPDATE meetup_participants SET lat = $3, lng = $4 WHERE meetup_id = $1 AND user_id = $2',
    [meetupId, userIds[userIndex], point.lat, point.lng],
  );
}

/** Leader (0) and members 1, 2 pinned at A, B, C. */
async function insertPinnedMeetup(extra: Omit<MeetupInput, 'members'> = {}): Promise<number> {
  const id = await insertMeetup({ members: [1, 2], ...extra });
  await pin(id, 0, PIN_A);
  await pin(id, 1, PIN_B);
  await pin(id, 2, PIN_C);
  return id;
}

async function storedRanks(meetupId: number): Promise<{ rank: number; venue_id: number }[]> {
  const res = await pool.query<{ rank: number; venue_id: number }>(
    'SELECT rank, venue_id FROM meetup_candidates WHERE meetup_id = $1 ORDER BY rank',
    [meetupId],
  );
  return res.rows;
}

describe('recommendation integration', () => {
  beforeAll(async () => {
    setGraphStore(loadGraphStore('data/graph.bin'));
    await resetDb();
    await createUsers();

    const categories = await pool.query<{ id: number }>(
      `INSERT INTO categories (name, slug)
      VALUES ('Reco test', 'reco-test'),
              ('Reco other', 'reco-other'),
              ('Reco empty', 'reco-empty')
      RETURNING id`,
    );
    categoryId = categories.rows[0]!.id;
    const otherCategoryId = categories.rows[1]!.id;
    emptyCategoryId = categories.rows[2]!.id;

    for (const [name, lat, lng] of DAY_VENUES) {
      await insertVenue(name, lat, lng, categoryId, '08:00', '22:00');
    }
    nightVenueId = await insertVenue(
      NIGHT_VENUE[0],
      NIGHT_VENUE[1],
      NIGHT_VENUE[2],
      categoryId,
      '18:00',
      '02:00',
    );
    // Same area, other category: must never be recommended.
    await insertVenue('Other category venue', 10.7775, 106.7, otherCategoryId, '00:00', '23:59');
    await pool.query(
      `INSERT INTO venues (name, address, lat, lng, category_id, price_level, opening_time, closing_time, is_active)
      VALUES ('Inactive venue', 'Ho Chi Minh City', 10.7775, 106.7, $1, 2, '00:00', '23:59', FALSE)`,
      [emptyCategoryId],
    );
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE meetups RESTART IDENTITY CASCADE');
    inviteSequence = 0;
  });

  afterAll(async () => {
    setGraphStore(null);
    await closePool();
  });

  describe('PUT /meetups/:id/me/location', () => {
    it('lets a member pin and overwrite the location', async () => {
      const id = await insertMeetup({ members: [1] });

      const first = await call('put', `${API}/${id}/me/location`, tokens[1]!, PIN_B);
      expect(first.status).toBe(200);
      expect((first.body as { data: { participant: unknown } }).data.participant).toEqual({
        userId: userIds[1],
        lat: PIN_B.lat,
        lng: PIN_B.lng,
      });

      const second = await call('put', `${API}/${id}/me/location`, tokens[1]!, PIN_C);
      expect(second.status).toBe(200);
      const stored = await pool.query<{ lat: number; lng: number }>(
        'SELECT lat, lng FROM meetup_participants WHERE meetup_id = $1 AND user_id = $2',
        [id, userIds[1]],
      );
      expect(stored.rows).toEqual([{ lat: PIN_C.lat, lng: PIN_C.lng }]);
    });

    it('returns 404 for a non-member', async () => {
      const id = await insertMeetup({ members: [] });
      const res = await call('put', `${API}/${id}/me/location`, tokens[3]!, PIN_A);
      expect(res.status).toBe(404);
      expect(asError(res.body).error.code).toBe('MEETUP_NOT_FOUND');
    });

    it('returns 409 when the meetup is not OPEN', async () => {
      const id = await insertMeetup({ members: [], status: 'CONFIRMED' });
      const res = await call('put', `${API}/${id}/me/location`, tokens[0]!, PIN_A);
      expect(res.status).toBe(409);
      expect(asError(res.body).error.code).toBe('MEETUP_NOT_OPEN');
    });

    it('returns 422 for an out-of-range or non-numeric coordinate', async () => {
      const id = await insertMeetup({ members: [] });
      for (const body of [
        { lat: 91, lng: 106.7 },
        { lat: 10.7, lng: 181 },
        { lat: 'abc', lng: 106.7 },
        { lat: null, lng: 106.7 },
        { lat: 10.7 },
      ]) {
        const res = await call('put', `${API}/${id}/me/location`, tokens[0]!, body);
        expect(res.status).toBe(422);
        expect(asError(res.body).error.code).toBe('VALIDATION_ERROR');
      }
    });

    it('returns 422 OUT_OF_COVERAGE for a point far from any road', async () => {
      const id = await insertMeetup({ members: [] });
      const res = await call('put', `${API}/${id}/me/location`, tokens[0]!, HANOI);
      expect(res.status).toBe(422);
      expect(asError(res.body).error.code).toBe('OUT_OF_COVERAGE');
      expect(asError(res.body).error.details).toMatchObject([{ field: 'body.lat' }]);
      expect(
        await pool.query('SELECT 1 FROM meetup_participants WHERE lat IS NOT NULL'),
      ).toHaveProperty('rowCount', 0);
    });

    it('returns 503 without leaking a path when the graph is not loaded', async () => {
      const id = await insertMeetup({ members: [] });
      setGraphStore(null);
      try {
        const res = await call('put', `${API}/${id}/me/location`, tokens[0]!, PIN_A);
        expect(res.status).toBe(503);
        expect(asError(res.body).error.code).toBe('GRAPH_NOT_LOADED');
        expect(JSON.stringify(res.body)).not.toMatch(/graph\.bin|[\\/]/);
      } finally {
        setGraphStore(loadGraphStore('data/graph.bin'));
      }
    });
  });

  describe('POST /meetups/:id/recommend', () => {
    it('ranks venues of the meetup category and stores travel times for every pinned member', async () => {
      const id = await insertPinnedMeetup();
      const res = await call('post', `${API}/${id}/recommend`, tokens[0]!, { topN: 5 });

      expect(res.status).toBe(201);
      const list = asList(res.body);
      expect(list.data.length).toBeGreaterThan(0);
      expect(list.data.length).toBeLessThanOrEqual(5);
      expect(list.data.map((c) => c.rank)).toEqual(list.data.map((_, i) => i + 1));
      expect(list.meta).toMatchObject({ pinnedCount: 3, participantCount: 3 });
      expect(list.meta.stats?.open).toBe(8);
      for (const candidate of list.data) {
        expect(candidate.venue.category.id).toBe(categoryId);
        expect(candidate.members.map((m) => m.userId).sort()).toEqual(
          [userIds[0], userIds[1], userIds[2]].sort(),
        );
        expect(candidate.members.map((m) => m.name)).not.toContain('');
        expect(JSON.stringify(candidate)).not.toContain('@');
      }
      const totals = list.data.map((c) => c.totalSec);
      expect(totals).toEqual([...totals].sort((a, b) => a - b));

      const stored = await pool.query<{ travel_times: Record<string, number> }>(
        'SELECT travel_times FROM meetup_candidates WHERE meetup_id = $1',
        [id],
      );
      expect(stored.rowCount).toBe(list.data.length);
      for (const row of stored.rows) {
        expect(Object.keys(row.travel_times).sort()).toEqual(
          [userIds[0], userIds[1], userIds[2]].map(String).sort(),
        );
      }
    });

    it('uses the default topN of 10 when no body is sent', async () => {
      const id = await insertPinnedMeetup();
      const res = await call('post', `${API}/${id}/recommend`, tokens[0]!);
      expect(res.status).toBe(201);
      expect(asList(res.body).data).toHaveLength(8);
    });

    it('rejects an invalid topN', async () => {
      const id = await insertPinnedMeetup();
      for (const topN of [0, 21, 1.5, 'x']) {
        const res = await call('post', `${API}/${id}/recommend`, tokens[0]!, { topN });
        expect(res.status).toBe(422);
      }
    });

    it('returns 409 NOT_ENOUGH_MEMBERS with only one pinned member', async () => {
      const id = await insertMeetup({ members: [1] });
      await pin(id, 0, PIN_A);
      const res = await call('post', `${API}/${id}/recommend`, tokens[0]!, {});
      expect(res.status).toBe(409);
      expect(asError(res.body).error.code).toBe('NOT_ENOUGH_MEMBERS');
      expect(asError(res.body).error.details).toEqual({ pinned: 1, required: 2 });
    });

    it('returns 409 NO_VENUE_AVAILABLE when everything is closed at 03:00', async () => {
      const id = await insertPinnedMeetup({ meetingTime: vnTime(3) });
      const res = await call('post', `${API}/${id}/recommend`, tokens[0]!, {});
      expect(res.status).toBe(409);
      expect(asError(res.body).error.code).toBe('NO_VENUE_AVAILABLE');
      expect(asError(res.body).error.message).toMatch(/closed/);
    });

    it('handles a venue open 18:00-02:00 across midnight', async () => {
      const ids = {
        evening: await insertPinnedMeetup({ meetingTime: vnTime(19) }),
        night: await insertPinnedMeetup({ meetingTime: vnTime(1) }),
        noon: await insertPinnedMeetup({ meetingTime: vnTime(12) }),
      };
      const venuesAt = async (id: number): Promise<number[]> => {
        const res = await call('post', `${API}/${id}/recommend`, tokens[0]!, { topN: 20 });
        expect(res.status).toBe(201);
        return asList(res.body).data.map((c) => c.venue.id);
      };

      expect(await venuesAt(ids.evening)).toContain(nightVenueId);
      expect(await venuesAt(ids.night)).toEqual([nightVenueId]);
      expect(await venuesAt(ids.noon)).not.toContain(nightVenueId);
    });

    it('ranks differently for MIN_SPREAD than for MIN_TOTAL with the same members', async () => {
      const total = await insertPinnedMeetup({ objective: 'MIN_TOTAL' });
      const spread = await insertPinnedMeetup({ objective: 'MIN_SPREAD' });
      const totalRes = await call('post', `${API}/${total}/recommend`, tokens[0]!, { topN: 20 });
      const spreadRes = await call('post', `${API}/${spread}/recommend`, tokens[0]!, { topN: 20 });

      const byTotal = asList(totalRes.body).data;
      const bySpread = asList(spreadRes.body).data;
      expect(byTotal.map((c) => c.venue.id)).not.toEqual(bySpread.map((c) => c.venue.id));
      expect(byTotal[0]!.totalSec).toBeLessThanOrEqual(bySpread[0]!.totalSec);
      expect(bySpread[0]!.spreadSec).toBeLessThanOrEqual(byTotal[0]!.spreadSec);
    });

    it('returns 403 for a non-leader member and 404 for a non-member', async () => {
      const id = await insertPinnedMeetup();
      const member = await call('post', `${API}/${id}/recommend`, tokens[1]!, {});
      expect(member.status).toBe(403);
      expect(asError(member.body).error.code).toBe('FORBIDDEN');
      const outsider = await call('post', `${API}/${id}/recommend`, tokens[4]!, {});
      expect(outsider.status).toBe(404);
      expect(asError(outsider.body).error.code).toBe('MEETUP_NOT_FOUND');
    });

    it('returns 409 when the meetup is not OPEN', async () => {
      const id = await insertPinnedMeetup({ status: 'CONFIRMED' });
      const res = await call('post', `${API}/${id}/recommend`, tokens[0]!, {});
      expect(res.status).toBe(409);
      expect(asError(res.body).error.code).toBe('MEETUP_NOT_OPEN');
    });

    it('replaces the candidates when called twice', async () => {
      const id = await insertPinnedMeetup();
      const first = await call('post', `${API}/${id}/recommend`, tokens[0]!, { topN: 6 });
      const second = await call('post', `${API}/${id}/recommend`, tokens[0]!, { topN: 3 });
      expect(first.status).toBe(201);
      expect(second.status).toBe(201);

      const rows = await storedRanks(id);
      expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
      expect(new Set(rows.map((r) => r.venue_id)).size).toBe(3);
    });

    it('keeps a consistent set under two concurrent calls', async () => {
      const id = await insertPinnedMeetup();
      const [a, b] = await Promise.all([
        call('post', `${API}/${id}/recommend`, tokens[0]!, { topN: 8 }),
        call('post', `${API}/${id}/recommend`, tokens[0]!, { topN: 8 }),
      ]);
      expect(a.status).toBe(201);
      expect(b.status).toBe(201);

      const rows = await storedRanks(id);
      expect(rows.map((r) => r.rank)).toEqual(rows.map((_, i) => i + 1));
      expect(new Set(rows.map((r) => r.venue_id)).size).toBe(rows.length);
    });

    it('returns 409 NO_VENUE_AVAILABLE when the category has no active venues', async () => {
      const id = await insertPinnedMeetup({ categoryId: emptyCategoryId });
      const res = await call('post', `${API}/${id}/recommend`, tokens[0]!, {});
      expect(res.status).toBe(409);
      expect(asError(res.body).error.code).toBe('NO_VENUE_AVAILABLE');
      expect(asError(res.body).error.message).toMatch(/active venue/i);
    });

    it('returns 503 without leaking a path when the graph is not loaded', async () => {
      const id = await insertPinnedMeetup();
      setGraphStore(null);
      try {
        const res = await call('post', `${API}/${id}/recommend`, tokens[0]!, {});
        expect(res.status).toBe(503);
        expect(asError(res.body).error.code).toBe('GRAPH_NOT_LOADED');
        expect(JSON.stringify(res.body)).not.toMatch(/graph\.bin|[\\/]/);
      } finally {
        setGraphStore(loadGraphStore('data/graph.bin'));
      }
    });
  });

  describe('GET /meetups/:id/candidates', () => {
    it('is empty before recommend and reports pin counts', async () => {
      const id = await insertMeetup({ members: [1, 2] });
      await pin(id, 1, PIN_B);
      const res = await call('get', `${API}/${id}/candidates`, tokens[2]!);
      expect(res.status).toBe(200);
      expect(asList(res.body).data).toEqual([]);
      expect(asList(res.body).meta).toEqual({ pinnedCount: 1, participantCount: 3 });
    });

    it('lets a member read the ranked candidates with names', async () => {
      const id = await insertPinnedMeetup();
      await call('post', `${API}/${id}/recommend`, tokens[0]!, { topN: 4 });

      const res = await call('get', `${API}/${id}/candidates`, tokens[2]!);
      expect(res.status).toBe(200);
      const list = asList(res.body);
      expect(list.data.map((c) => c.rank)).toEqual([1, 2, 3, 4]);
      expect(list.data[0]!.members.map((m) => m.name).sort()).toEqual([
        'Reco User 1',
        'Reco User 2',
        'Reco User 3',
      ]);
      expect(list.meta).toEqual({ pinnedCount: 3, participantCount: 3 });
    });

    it('returns 404 for a non-member', async () => {
      const id = await insertPinnedMeetup();
      const res = await call('get', `${API}/${id}/candidates`, tokens[4]!);
      expect(res.status).toBe(404);
      expect(asError(res.body).error.code).toBe('MEETUP_NOT_FOUND');
    });
  });

  describe('GET /meetups/:id location fields', () => {
    interface DetailJson {
      data: {
        meetup: {
          myLocation: { lat: number; lng: number } | null;
          participants: {
            userId: number;
            hasLocation: boolean;
            location: { lat: number; lng: number } | null;
          }[];
        };
      };
    }

    async function detail(id: number, tokenIndex: number): Promise<DetailJson['data']['meetup']> {
      const res = await call('get', `${API}/${id}`, tokens[tokenIndex]!);
      expect(res.status).toBe(200);
      return (res.body as DetailJson).data.meetup;
    }

    it('starts unpinned, then shares pinned coordinates with participants only', async () => {
      const id = await insertMeetup({ members: [1] });

      const before = await detail(id, 0);
      expect(before.myLocation).toBeNull();
      expect(before.participants.every((p) => !p.hasLocation && p.location === null)).toBe(true);

      const pinned = await call('put', `${API}/${id}/me/location`, tokens[0]!, PIN_A);
      expect(pinned.status).toBe(200);

      const mine = await detail(id, 0);
      expect(mine.myLocation).toEqual(PIN_A);
      const leaderEntry = mine.participants.find((p) => p.userId === userIds[0])!;
      expect(leaderEntry.hasLocation).toBe(true);
      expect(leaderEntry.location).toEqual(PIN_A);
      const memberEntry = mine.participants.find((p) => p.userId === userIds[1])!;
      expect(memberEntry.hasLocation).toBe(false);
      expect(memberEntry.location).toBeNull();

      // Another participant sees the leader's pin, but myLocation stays their own.
      const other = await detail(id, 1);
      expect(other.myLocation).toBeNull();
      expect(other.participants.find((p) => p.userId === userIds[0])!.location).toEqual(PIN_A);

      // A non-participant gets 404 and no coordinates at all.
      const outsider = await call('get', `${API}/${id}`, tokens[3]!);
      expect(outsider.status).toBe(404);
      expect(JSON.stringify(outsider.body)).not.toContain(String(PIN_A.lat));

      // The list endpoint never carries coordinates.
      const list = await call('get', API, tokens[1]!);
      expect(list.status).toBe(200);
      const serialized = JSON.stringify(list.body);
      expect(serialized).not.toContain(String(PIN_A.lat));
      expect(serialized).not.toContain('"lat"');
    });

    it('returns the new point after re-pinning', async () => {
      const id = await insertMeetup({ members: [] });
      await call('put', `${API}/${id}/me/location`, tokens[0]!, PIN_A);
      await call('put', `${API}/${id}/me/location`, tokens[0]!, PIN_B);
      expect((await detail(id, 0)).myLocation).toEqual(PIN_B);
    });

    it('still returns 404 for a non-member', async () => {
      const id = await insertMeetup({ members: [] });
      const res = await call('get', `${API}/${id}`, tokens[3]!);
      expect(res.status).toBe(404);
    });
  });
});
