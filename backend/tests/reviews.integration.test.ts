import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import './helpers/setupTestEnv';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { app } from '../src/app';
import { pool } from '../src/config/db';
import { closePool, resetDb } from './helpers/testDb';

const PASSWORD = 'Password123';
const MEETUPS_API = '/api/v1/meetups';
const USER_COUNT = 4;

interface TestResponse {
  status: number;
  text: string;
  body: unknown;
}

interface ReviewJson {
  id: number;
  venueId: number;
  meetupId: number;
  author: { userId: number; name: string };
  rating: number;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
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
let venueId = 0;
let inviteSequence = 0;

function tokenOf(index: number): string {
  const token = tokens[index];
  if (token === undefined) {
    throw new Error(`Missing test token at index ${index}`);
  }
  return token;
}

function userIdOf(index: number): number {
  const id = userIds[index];
  if (id === undefined) {
    throw new Error(`Missing test user id at index ${index}`);
  }
  return id;
}

async function postReview(
  meetupId: number | string,
  token: string | null,
  body?: unknown,
): Promise<TestResponse> {
  let req = request(app).post(`${MEETUPS_API}/${meetupId}/reviews`);
  if (token !== null) {
    req = req.set('Authorization', `Bearer ${token}`);
  }
  if (body !== undefined) {
    req = req.send(body as object);
  }
  const res = await req;
  return { status: res.status, text: res.text, body: res.body };
}

function asReview(body: unknown): ReviewJson {
  return (body as { data: { review: ReviewJson } }).data.review;
}

function asError(body: unknown): ErrorJson {
  return body as ErrorJson;
}

async function createUsers(): Promise<void> {
  const hash = await bcrypt.hash(PASSWORD, 10);
  for (let index = 0; index < USER_COUNT; index += 1) {
    const email = `review-user${index + 1}@test.com`;
    const inserted = await pool.query<{ id: number }>(
      `INSERT INTO users (email, password_hash, full_name, role_id)
       VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = 'USER'))
       RETURNING id`,
      [email, hash, `Review User ${index + 1}`],
    );
    const row = inserted.rows[0];
    if (row === undefined) {
      throw new Error('User insert returned no row');
    }
    userIds.push(row.id);

    const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
    expect(login.status).toBe(200);
    tokens.push((login.body as { data: { token: string } }).data.token);
  }
}

interface MeetupFixtureInput {
  leaderIndex?: number;
  memberIndexes?: number[];
  status?: 'OPEN' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
  confirmedVenueId?: number | null;
}

async function insertMeetup(input: MeetupFixtureInput = {}): Promise<number> {
  inviteSequence += 1;
  const leaderId = userIdOf(input.leaderIndex ?? 0);
  const status = input.status ?? 'COMPLETED';
  const confirmed = input.confirmedVenueId === undefined ? venueId : input.confirmedVenueId;
  const meetingTime = new Date(Date.now() + 24 * 60 * 60_000).toISOString();

  const inserted = await pool.query<{ id: number }>(
    `INSERT INTO meetups
       (title, leader_id, meeting_time, category_id, status, invite_code, confirmed_venue_id, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $2, $2)
     RETURNING id`,
    [
      `Review Meetup ${inviteSequence}`,
      leaderId,
      meetingTime,
      categoryId,
      status,
      `REV${String(inviteSequence).padStart(5, '0')}`,
      confirmed,
    ],
  );
  const row = inserted.rows[0];
  if (row === undefined) {
    throw new Error('Meetup insert returned no row');
  }

  await pool.query(
    `INSERT INTO meetup_participants (meetup_id, user_id, role) VALUES ($1, $2, 'LEADER')`,
    [row.id, leaderId],
  );
  for (const memberIndex of input.memberIndexes ?? []) {
    await pool.query(
      `INSERT INTO meetup_participants (meetup_id, user_id, role) VALUES ($1, $2, 'MEMBER')`,
      [row.id, userIdOf(memberIndex)],
    );
  }

  return row.id;
}

describe('reviews integration — POST /meetups/:id/reviews', () => {
  beforeAll(async () => {
    await resetDb();
    await createUsers();

    const category = await pool.query<{ id: number }>(
      `INSERT INTO categories (name, slug, description, is_active)
       VALUES ('Restaurant', 'restaurant', 'Places to eat', TRUE)
       RETURNING id`,
    );
    const categoryRow = category.rows[0];
    if (categoryRow === undefined) {
      throw new Error('Category insert returned no row');
    }
    categoryId = categoryRow.id;

    const venue = await pool.query<{ id: number }>(
      `INSERT INTO venues (name, address, district, lat, lng, category_id, price_level, opening_time, closing_time)
       VALUES ('Confirmed Bistro', '10 Le Loi', 'Quận 1', 10.7769, 106.7009, $1, 2, '08:00', '22:00')
       RETURNING id`,
      [categoryId],
    );
    const venueRow = venue.rows[0];
    if (venueRow === undefined) {
      throw new Error('Venue insert returned no row');
    }
    venueId = venueRow.id;
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE meetups RESTART IDENTITY CASCADE');
    inviteSequence = 0;
  });

  afterAll(async () => {
    await closePool();
  });

  it('rejects a request without a token with 401', async () => {
    const res = await postReview(1, null, { rating: 5, comment: 'Great' });
    expect(res.status).toBe(401);
    expect(asError(res.body).error.code).toBe('UNAUTHENTICATED');
  });

  it('lets LEADER and MEMBER review the confirmed venue of a COMPLETED meetup', async () => {
    const meetupId = await insertMeetup({ leaderIndex: 0, memberIndexes: [1, 2] });

    const memberRes = await postReview(meetupId, tokenOf(1), {
      rating: 5,
      comment: '  Great food and quick service!  ',
    });
    expect(memberRes.status).toBe(201);
    expect(memberRes.text).not.toContain('@');
    expect(memberRes.text).not.toContain('password');

    const memberReview = asReview(memberRes.body);
    expect(memberReview.venueId).toBe(venueId);
    expect(memberReview.meetupId).toBe(meetupId);
    expect(memberReview.author).toEqual({ userId: userIdOf(1), name: 'Review User 2' });
    expect(memberReview.rating).toBe(5);
    expect(memberReview.comment).toBe('Great food and quick service!');
    expect(Number.isNaN(Date.parse(memberReview.createdAt))).toBe(false);

    const leaderRes = await postReview(meetupId, tokenOf(0), { rating: 4 });
    expect(leaderRes.status).toBe(201);
    expect(asReview(leaderRes.body).comment).toBeNull();
    expect(asReview(leaderRes.body).author).toEqual({ userId: userIdOf(0), name: 'Review User 1' });

    const blankCommentRes = await postReview(meetupId, tokenOf(2), {
      rating: 3,
      comment: '   ',
    });
    expect(blankCommentRes.status).toBe(201);
    expect(asReview(blankCommentRes.body).comment).toBeNull();

    const stored = await pool.query<{ total: number }>(
      'SELECT COUNT(*) AS total FROM reviews WHERE meetup_id = $1 AND venue_id = $2',
      [meetupId, venueId],
    );
    expect(stored.rows[0]?.total).toBe(3);
  });

  it('rejects a second review by the same user for the same meetup with 409', async () => {
    const meetupId = await insertMeetup({ leaderIndex: 0, memberIndexes: [1] });

    const first = await postReview(meetupId, tokenOf(1), { rating: 4, comment: 'Nice' });
    expect(first.status).toBe(201);

    const duplicate = await postReview(meetupId, tokenOf(1), { rating: 5, comment: 'Again' });
    expect(duplicate.status).toBe(409);
    expect(asError(duplicate.body).error.code).toBe('REVIEW_ALREADY_EXISTS');
  });

  it('allows only one review under concurrent duplicate submissions', async () => {
    const meetupId = await insertMeetup({ leaderIndex: 0, memberIndexes: [1] });

    const [a, b] = await Promise.all([
      postReview(meetupId, tokenOf(1), { rating: 5 }),
      postReview(meetupId, tokenOf(1), { rating: 4 }),
    ]);

    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const rejected = a.status === 409 ? a : b;
    expect(asError(rejected.body).error.code).toBe('REVIEW_ALREADY_EXISTS');

    const stored = await pool.query<{ total: number }>(
      'SELECT COUNT(*) AS total FROM reviews WHERE meetup_id = $1 AND user_id = $2',
      [meetupId, userIdOf(1)],
    );
    expect(stored.rows[0]?.total).toBe(1);
  });

  it('allows the same user to review another completed meetup at the same venue', async () => {
    const firstMeetupId = await insertMeetup({ leaderIndex: 0, memberIndexes: [1] });
    const secondMeetupId = await insertMeetup({ leaderIndex: 0, memberIndexes: [1] });

    expect((await postReview(firstMeetupId, tokenOf(1), { rating: 4 })).status).toBe(201);
    expect((await postReview(secondMeetupId, tokenOf(1), { rating: 5 })).status).toBe(201);
  });

  it('rejects reviews when the meetup is not COMPLETED', async () => {
    for (const status of ['OPEN', 'CONFIRMED', 'CANCELLED'] as const) {
      const meetupId = await insertMeetup({
        leaderIndex: 0,
        memberIndexes: [1],
        status,
        confirmedVenueId: status === 'CONFIRMED' ? venueId : null,
      });

      const res = await postReview(meetupId, tokenOf(1), { rating: 5 });
      expect(res.status).toBe(409);
      expect(asError(res.body).error.code).toBe('MEETUP_NOT_COMPLETED');
    }
  });

  it('hides the meetup from non-participants and unknown ids with 404', async () => {
    const meetupId = await insertMeetup({ leaderIndex: 0, memberIndexes: [1] });

    const outsider = await postReview(meetupId, tokenOf(3), { rating: 5 });
    expect(outsider.status).toBe(404);
    expect(asError(outsider.body).error.code).toBe('MEETUP_NOT_FOUND');

    const unknown = await postReview(999_999, tokenOf(0), { rating: 5 });
    expect(unknown.status).toBe(404);
    expect(asError(unknown.body).error.code).toBe('MEETUP_NOT_FOUND');
  });

  it('rejects invalid rating, overly long comment, and malformed meetup id with 422', async () => {
    const meetupId = await insertMeetup({ leaderIndex: 0, memberIndexes: [1] });

    for (const badBody of [{}, { rating: 0 }, { rating: 6 }, { rating: 3.5 }, { rating: '5' }]) {
      const res = await postReview(meetupId, tokenOf(1), badBody);
      expect(res.status).toBe(422);
      expect(asError(res.body).error.code).toBe('VALIDATION_ERROR');
      expect(asError(res.body).error.details?.map((detail) => detail.field)).toContain(
        'body.rating',
      );
    }

    const longComment = await postReview(meetupId, tokenOf(1), {
      rating: 4,
      comment: 'a'.repeat(1001),
    });
    expect(longComment.status).toBe(422);
    expect(asError(longComment.body).error.details?.map((detail) => detail.field)).toContain(
      'body.comment',
    );

    for (const badId of ['abc', '0']) {
      const res = await postReview(badId, tokenOf(1), { rating: 5 });
      expect(res.status).toBe(422);
      expect(asError(res.body).error.details?.map((detail) => detail.field)).toContain('params.id');
    }
  });
});