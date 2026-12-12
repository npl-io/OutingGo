import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import './helpers/setupTestEnv';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { app } from '../src/app';
import { pool } from '../src/config/db';
import { closePool, resetDb } from './helpers/testDb';

const PASSWORD = 'Password123';
const API = '/api/v1/meetups';
const USER_COUNT = 8;
const INVITE_CODE_PATTERN = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

interface TestResponse {
  status: number;
  body: unknown;
}

interface ParticipantJson {
  userId: number;
  name: string;
  role: string;
  joinedAt: string;
}

interface MeetupSummaryJson {
  id: number;
  title: string;
  meetingTime: string;
  category: { id: number; name: string } | null;
  objective: string;
  status: string;
}

interface MeetupJson extends MeetupSummaryJson {
  inviteCode: string;
  participants: ParticipantJson[];
}

interface ListJson {
  data: MeetupSummaryJson[];
  meta: { page: number; pageSize: number; total: number };
}

interface ErrorJson {
  error: { code: string; message: string; details?: { field: string; message: string }[] };
}

const tokens: string[] = [];
const userIds: number[] = [];
let categoryId = 0;
let secondCategoryId = 0;
let inviteSequence = 0;

function futureIso(minutesAhead = 24 * 60): string {
  return new Date(Date.now() + minutesAhead * 60_000).toISOString();
}

async function call(
  method: Method,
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

function asMeetup(body: unknown): MeetupJson {
  return (body as { data: { meetup: MeetupJson } }).data.meetup;
}

function asList(body: unknown): ListJson {
  return body as ListJson;
}

function asError(body: unknown): ErrorJson {
  return body as ErrorJson;
}

async function createUsers(): Promise<void> {
  const hash = await bcrypt.hash(PASSWORD, 10);
  for (let index = 0; index < USER_COUNT; index += 1) {
    const email = `meetup-user${index + 1}@test.com`;
    const inserted = await pool.query<{ id: number }>(
      `INSERT INTO users (email, password_hash, full_name, role_id)
       VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = 'USER'))
       RETURNING id`,
      [email, hash, `User ${index + 1}`],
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

function nextInviteCode(): string {
  inviteSequence += 1;
  return `INV${String(inviteSequence).padStart(5, '0')}`;
}

interface FixtureInput {
  title: string;
  leaderIndex: number;
  memberIndexes?: number[];
  status?: string;
  meetingTime?: string;
}

async function insertMeetup(input: FixtureInput): Promise<{ id: number; inviteCode: string }> {
  const inviteCode = nextInviteCode();
  const leaderId = userIds[input.leaderIndex];
  const inserted = await pool.query<{ id: number }>(
    `INSERT INTO meetups
       (title, leader_id, meeting_time, category_id, status, invite_code, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $2, $2)
     RETURNING id`,
    [
      input.title,
      leaderId,
      input.meetingTime ?? futureIso(),
      categoryId,
      input.status ?? 'OPEN',
      inviteCode,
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
      [row.id, userIds[memberIndex]],
    );
  }

  return { id: row.id, inviteCode };
}

async function participantIds(meetupId: number): Promise<number[]> {
  const res = await pool.query<{ user_id: number }>(
    'SELECT user_id FROM meetup_participants WHERE meetup_id = $1 ORDER BY user_id',
    [meetupId],
  );
  return res.rows.map((row) => row.user_id);
}

describe('meetups integration', () => {
  beforeAll(async () => {
    await resetDb();
    await createUsers();

    const categories = await pool.query<{ id: number }>(
    `INSERT INTO categories (name, slug, description, is_active)
    VALUES ('Restaurant', 'restaurant', 'Places to eat', TRUE),
            ('Cafe', 'cafe', 'Coffee and tea', TRUE)
    RETURNING id`,
  );
  const firstCategory = categories.rows[0];
  const secondCategory = categories.rows[1];
  if (firstCategory === undefined || secondCategory === undefined) {
    throw new Error('Category insert returned no row');
  }
  categoryId = firstCategory.id;
  secondCategoryId = secondCategory.id;
});

  beforeEach(async () => {
    // Cascades to meetup_participants, meetup_candidates and meetup_votes.
    await pool.query('TRUNCATE meetups RESTART IDENTITY CASCADE');
    inviteSequence = 0;
  });

  afterAll(async () => {
    await closePool();
  });

  describe('authentication', () => {
    const protectedRoutes: [Method, string][] = [
      ['get', API],
      ['post', `${API}/join`],
      ['get', `${API}/1`],
      ['patch', `${API}/1`],
      ['delete', `${API}/1/members/me`],
      ['delete', `${API}/1/members/2`],
      ['put', `${API}/1/me/location`],
      ['post', `${API}/1/recommend`],
      ['get', `${API}/1/candidates`],
      ['put', `${API}/1/vote`],
      ['get', `${API}/1/results`],
      ['post', `${API}/1/confirm`],
      ['post', `${API}/1/cancel`],
      ['post', `${API}/1/complete`],
    ];

    it.each(protectedRoutes)(
      'rejects %s %s without a token with 401',
      async (method, path) => {
        const res = await call(method, path, null);
        expect(res.status).toBe(401);
        expect(asError(res.body).error.code).toBe('UNAUTHENTICATED');
      },
    );
  });

  describe('POST /meetups', () => {
    it('creates the meetup with the creator as LEADER and a fresh invite code', async () => {
      const meetingTime = futureIso();
      const first = await call('post', API, tokens[0], {
        title: 'Friday dinner',
        meetingTime,
        categoryId,
      });

      expect(first.status).toBe(201);
      const meetup = asMeetup(first.body);
      expect(meetup.title).toBe('Friday dinner');
      expect(meetup.status).toBe('OPEN');
      expect(meetup.objective).toBe('MIN_TOTAL');
      expect(meetup.meetingTime).toBe(new Date(meetingTime).toISOString());
      expect(meetup.category).toEqual({ id: categoryId, name: 'Restaurant' });
      expect(meetup.inviteCode).toMatch(INVITE_CODE_PATTERN);
      expect(meetup.participants).toHaveLength(1);
      expect(meetup.participants[0]).toMatchObject({
        userId: userIds[0],
        name: 'User 1',
        role: 'LEADER',
      });
      expect(Number.isNaN(Date.parse(meetup.participants[0]?.joinedAt ?? ''))).toBe(false);

      const second = await call('post', API, tokens[0], {
        title: 'Saturday brunch',
        meetingTime,
        categoryId,
        objective: 'MIN_SPREAD',
      });
      expect(second.status).toBe(201);
      expect(asMeetup(second.body).inviteCode).not.toBe(meetup.inviteCode);
      expect(asMeetup(second.body).objective).toBe('MIN_SPREAD');
      expect(await participantIds(asMeetup(second.body).id)).toEqual([userIds[0]]);
    });

    it('rejects a meeting time in the past with 422', async () => {
      const res = await call('post', API, tokens[0], {
        title: 'Too late',
        meetingTime: new Date(Date.now() - 60_000).toISOString(),
        categoryId,
      });

      expect(res.status).toBe(422);
      expect(asError(res.body).error.code).toBe('VALIDATION_ERROR');
      expect(asError(res.body).error.details?.map((detail) => detail.field)).toContain(
        'body.meetingTime',
      );
    });

    it('rejects an unknown category with 422 and the field body.categoryId', async () => {
      const res = await call('post', API, tokens[0], {
        title: 'No such category',
        meetingTime: futureIso(),
        categoryId: 999_999,
      });

      expect(res.status).toBe(422);
      expect(asError(res.body).error.code).toBe('VALIDATION_ERROR');
      expect(asError(res.body).error.details).toEqual([
        { field: 'body.categoryId', message: 'Category does not exist' },
      ]);
    });

    it('rejects a request without a token', async () => {
      const res = await call('post', API, null, {
        title: 'Anonymous',
        meetingTime: futureIso(),
        categoryId,
      });

      expect(res.status).toBe(401);
      expect(asError(res.body).error.code).toBe('UNAUTHENTICATED');
    });
  });

  describe('GET /meetups', () => {
    it('lists only my meetups, ordered by meeting time, with pagination meta', async () => {
      const later = await insertMeetup({
        title: 'Later lunch',
        leaderIndex: 0,
        memberIndexes: [1],
        meetingTime: futureIso(2 * 24 * 60),
      });
      const sooner = await insertMeetup({
        title: 'Sooner coffee',
        leaderIndex: 2,
        memberIndexes: [0],
        meetingTime: futureIso(60),
      });
      await insertMeetup({ title: 'Not mine', leaderIndex: 3 });

      const res = await call('get', API, tokens[0]);
      expect(res.status).toBe(200);
      const list = asList(res.body);
      expect(list.data.map((meetup) => meetup.id)).toEqual([sooner.id, later.id]);
      expect(list.data.map((meetup) => meetup.title)).toEqual(['Sooner coffee', 'Later lunch']);
      expect(list.meta).toEqual({ page: 1, pageSize: 20, total: 2 });

      const secondPage = await call('get', `${API}?page=2&pageSize=10`, tokens[0]);
      expect(secondPage.status).toBe(200);
      expect(asList(secondPage.body).data).toEqual([]);
      expect(asList(secondPage.body).meta).toEqual({ page: 2, pageSize: 10, total: 2 });
    });

    it('filters by status', async () => {
      await insertMeetup({ title: 'Open one', leaderIndex: 0 });
      await insertMeetup({ title: 'Confirmed one', leaderIndex: 0, status: 'CONFIRMED' });

      const res = await call('get', `${API}?status=CONFIRMED`, tokens[0]);
      expect(res.status).toBe(200);
      expect(asList(res.body).data.map((meetup) => meetup.title)).toEqual(['Confirmed one']);
      expect(asList(res.body).meta.total).toBe(1);

      const invalid = await call('get', `${API}?status=NOPE`, tokens[0]);
      expect(invalid.status).toBe(422);
    });

    it('searches titles case-insensitively and escapes LIKE wildcards', async () => {
      await insertMeetup({ title: 'Deal 50% off', leaderIndex: 0 });
      await insertMeetup({ title: 'Deal 500 off', leaderIndex: 0 });
      await insertMeetup({ title: 'Slot 100_ ready', leaderIndex: 0 });
      await insertMeetup({ title: 'Slot 1000 ready', leaderIndex: 0 });

      const byName = await call('get', `${API}?q=deal`, tokens[0]);
      expect(asList(byName.body).data.map((meetup) => meetup.title)).toEqual([
        'Deal 50% off',
        'Deal 500 off',
      ]);

      const percent = await call('get', `${API}?q=${encodeURIComponent('50%')}`, tokens[0]);
      expect(percent.status).toBe(200);
      expect(asList(percent.body).data.map((meetup) => meetup.title)).toEqual(['Deal 50% off']);

      const underscore = await call('get', `${API}?q=${encodeURIComponent('100_')}`, tokens[0]);
      expect(underscore.status).toBe(200);
      expect(asList(underscore.body).data.map((meetup) => meetup.title)).toEqual([
        'Slot 100_ ready',
      ]);
    });
  });

  describe('GET /meetups/:id', () => {
    it('returns the meetup with its category and participants to a member', async () => {
      const fixture = await insertMeetup({ title: 'Team dinner', leaderIndex: 0, memberIndexes: [1] });

      const res = await call('get', `${API}/${fixture.id}`, tokens[1]);
      expect(res.status).toBe(200);
      const meetup = asMeetup(res.body);
      expect(meetup.category).toEqual({ id: categoryId, name: 'Restaurant' });
      expect(meetup.inviteCode).toBe(fixture.inviteCode);
      expect(meetup.participants.map((participant) => participant.role)).toEqual([
        'LEADER',
        'MEMBER',
      ]);
      // Only the minimal user fields, never emails or password hashes.
      expect(Object.keys(meetup.participants[0] ?? {}).sort()).toEqual([
        'hasLocation',
        'joinedAt',
        'location',
        'name',
        'role',
        'userId',
      ]);
    });

    it('hides the meetup from non-members and unknown ids with 404', async () => {
      const fixture = await insertMeetup({ title: 'Private plan', leaderIndex: 0 });

      const outsider = await call('get', `${API}/${fixture.id}`, tokens[4]);
      expect(outsider.status).toBe(404);
      expect(asError(outsider.body).error.code).toBe('MEETUP_NOT_FOUND');

      const unknown = await call('get', `${API}/999999`, tokens[0]);
      expect(unknown.status).toBe(404);
      expect(asError(unknown.body).error.code).toBe('MEETUP_NOT_FOUND');

      const malformed = await call('get', `${API}/abc`, tokens[0]);
      expect(malformed.status).toBe(422);
      expect(asError(malformed.body).error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('PATCH /meetups/:id', () => {
    it('lets the leader edit an open meetup', async () => {
      const fixture = await insertMeetup({ title: 'Old title', leaderIndex: 0, memberIndexes: [1] });
      const meetingTime = futureIso(120);

      const res = await call('patch', `${API}/${fixture.id}`, tokens[0], {
        title: 'New title',
        meetingTime,
        objective: 'MIN_SPREAD',
      });
      expect(res.status).toBe(200);
      const meetup = asMeetup(res.body);
      expect(meetup.title).toBe('New title');
      expect(meetup.meetingTime).toBe(new Date(meetingTime).toISOString());
      expect(meetup.objective).toBe('MIN_SPREAD');
    });

    it('rejects a member with 403 and a non-member with 404', async () => {
      const fixture = await insertMeetup({ title: 'Leader only', leaderIndex: 0, memberIndexes: [1] });

      const member = await call('patch', `${API}/${fixture.id}`, tokens[1], { title: 'Hijack' });
      expect(member.status).toBe(403);
      expect(asError(member.body).error.code).toBe('FORBIDDEN');

      const outsider = await call('patch', `${API}/${fixture.id}`, tokens[4], { title: 'Hijack' });
      expect(outsider.status).toBe(404);
      expect(asError(outsider.body).error.code).toBe('MEETUP_NOT_FOUND');
    });

    it('refuses to edit a meetup that is no longer OPEN', async () => {
      const fixture = await insertMeetup({ title: 'Locked', leaderIndex: 0, status: 'CONFIRMED' });

      const res = await call('patch', `${API}/${fixture.id}`, tokens[0], { title: 'Too late' });
      expect(res.status).toBe(409);
      expect(asError(res.body).error.code).toBe('MEETUP_NOT_OPEN');
    });

    it('rejects an empty body with 422', async () => {
      const fixture = await insertMeetup({ title: 'Nothing to change', leaderIndex: 0 });

      const res = await call('patch', `${API}/${fixture.id}`, tokens[0], {});
      expect(res.status).toBe(422);
      expect(asError(res.body).error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an unknown categoryId and a past meetingTime with 422', async () => {
      const fixture = await insertMeetup({ title: 'Bad patch', leaderIndex: 0 });

      const badCategory = await call('patch', `${API}/${fixture.id}`, tokens[0], {
        categoryId: 999_999,
      });
      expect(badCategory.status).toBe(422);
      expect(asError(badCategory.body).error.code).toBe('VALIDATION_ERROR');
      expect(asError(badCategory.body).error.details).toEqual([
        { field: 'body.categoryId', message: 'Category does not exist' },
      ]);

      const pastTime = await call('patch', `${API}/${fixture.id}`, tokens[0], {
        meetingTime: new Date(Date.now() - 60_000).toISOString(),
      });
      expect(pastTime.status).toBe(422);
      expect(asError(pastTime.body).error.code).toBe('VALIDATION_ERROR');
      expect(asError(pastTime.body).error.details?.map((detail) => detail.field)).toContain(
        'body.meetingTime',
      );
    });
    it('refuses to edit CANCELLED and COMPLETED meetups', async () => {
      for (const status of ['CANCELLED', 'COMPLETED']) {
        const fixture = await insertMeetup({ title: `Locked ${status}`, leaderIndex: 0, status });
        const res = await call('patch', `${API}/${fixture.id}`, tokens[0], { title: 'Too late' });
        expect(res.status).toBe(409);
        expect(asError(res.body).error.code).toBe('MEETUP_NOT_OPEN');
      }
    });
    it('lets the leader update categoryId to another existing category', async () => {
      const fixture = await insertMeetup({ title: 'Switch category', leaderIndex: 0 });

      const res = await call('patch', `${API}/${fixture.id}`, tokens[0], {
        categoryId: secondCategoryId,
      });
      expect(res.status).toBe(200);
      expect(asMeetup(res.body).category).toEqual({ id: secondCategoryId, name: 'Cafe' });
    });
  });

  

  describe('POST /meetups/join', () => {
    it('joins with the invite code', async () => {
      const fixture = await insertMeetup({ title: 'Join us', leaderIndex: 0 });

      const res = await call('post', `${API}/join`, tokens[1], {
        inviteCode: fixture.inviteCode.toLowerCase(),
      });
      expect(res.status).toBe(200);
      const meetup = asMeetup(res.body);
      expect(meetup.participants.map((participant) => participant.userId)).toEqual([
        userIds[0],
        userIds[1],
      ]);
      expect(meetup.participants[1]?.role).toBe('MEMBER');
    });

    it('rejects an unknown invite code with 404', async () => {
      const res = await call('post', `${API}/join`, tokens[1], { inviteCode: 'ZZZZZZZZ' });
      expect(res.status).toBe(404);
      expect(asError(res.body).error.code).toBe('INVITE_NOT_FOUND');
    });

    it('rejects an existing member with 409', async () => {
      const fixture = await insertMeetup({ title: 'Again', leaderIndex: 0, memberIndexes: [1] });

      const res = await call('post', `${API}/join`, tokens[1], {
        inviteCode: fixture.inviteCode,
      });
      expect(res.status).toBe(409);
      expect(asError(res.body).error.code).toBe('ALREADY_MEMBER');
    });

    it('rejects a closed meetup with 409', async () => {
      const fixture = await insertMeetup({
        title: 'Locked invite',
        leaderIndex: 0,
        status: 'CONFIRMED',
      });

      const res = await call('post', `${API}/join`, tokens[1], {
        inviteCode: fixture.inviteCode,
      });
      expect(res.status).toBe(409);
      expect(asError(res.body).error.code).toBe('MEETUP_NOT_OPEN');
    });

    it('rejects the sixth participant with 409 MEETUP_FULL', async () => {
      const fixture = await insertMeetup({
        title: 'Full house',
        leaderIndex: 0,
        memberIndexes: [1, 2, 3],
      });

      const fifth = await call('post', `${API}/join`, tokens[4], {
        inviteCode: fixture.inviteCode,
      });
      expect(fifth.status).toBe(200);

      const sixth = await call('post', `${API}/join`, tokens[5], {
        inviteCode: fixture.inviteCode,
      });
      expect(sixth.status).toBe(409);
      expect(asError(sixth.body).error.code).toBe('MEETUP_FULL');
      expect(await participantIds(fixture.id)).toHaveLength(5);
    });

    it('allows exactly one of three concurrent joins into the last free slot', async () => {
      const fixture = await insertMeetup({
        title: 'Race',
        leaderIndex: 0,
        memberIndexes: [1, 2, 3],
      });

      const results = await Promise.all(
        [4, 5, 6].map((index) =>
          call('post', `${API}/join`, tokens[index], { inviteCode: fixture.inviteCode }),
        ),
      );

      const statuses = results.map((result) => result.status).sort();
      expect(statuses).toEqual([200, 409, 409]);
      const rejected = results.filter((result) => result.status === 409);
      for (const result of rejected) {
        expect(asError(result.body).error.code).toBe('MEETUP_FULL');
      }

      const participants = await participantIds(fixture.id);
      expect(participants).toHaveLength(5);
      expect(participants).toEqual(
        [userIds[0], userIds[1], userIds[2], userIds[3], userIds[4]].sort((a, b) => a - b),
      );
    });
  });

  describe('leaving and removing participants', () => {
    it('lets a member leave while the meetup is OPEN', async () => {
      const fixture = await insertMeetup({ title: 'Bye', leaderIndex: 0, memberIndexes: [1] });

      const res = await call('delete', `${API}/${fixture.id}/members/me`, tokens[1]);
      expect(res.status).toBe(204);
      expect(await participantIds(fixture.id)).toEqual([userIds[0]]);
    });

    it('hides the meetup from a non-member trying to leave', async () => {
      const fixture = await insertMeetup({ title: 'Not yours', leaderIndex: 0 });

      const res = await call('delete', `${API}/${fixture.id}/members/me`, tokens[4]);
      expect(res.status).toBe(404);
      expect(asError(res.body).error.code).toBe('MEETUP_NOT_FOUND');
    });

    it('stops the leader from leaving', async () => {
      const fixture = await insertMeetup({ title: 'Leader stays', leaderIndex: 0, memberIndexes: [1] });

      const res = await call('delete', `${API}/${fixture.id}/members/me`, tokens[0]);
      expect(res.status).toBe(409);
      expect(asError(res.body).error.code).toBe('LEADER_CANNOT_LEAVE');
    });

    it('lets the leader remove a member, who can then join again', async () => {
      const fixture = await insertMeetup({ title: 'Remove me', leaderIndex: 0, memberIndexes: [1, 2] });

      const removed = await call(
        'delete',
        `${API}/${fixture.id}/members/${userIds[1]}`,
        tokens[0],
      );
      expect(removed.status).toBe(204);
      expect(await participantIds(fixture.id)).toEqual([userIds[0], userIds[2]]);

      const rejoin = await call('post', `${API}/join`, tokens[1], {
        inviteCode: fixture.inviteCode,
      });
      expect(rejoin.status).toBe(200);
      expect(asMeetup(rejoin.body).participants).toHaveLength(3);
    });

    it('forbids a member from removing another member', async () => {
      const fixture = await insertMeetup({ title: 'No power', leaderIndex: 0, memberIndexes: [1, 2] });

      const res = await call(
        'delete',
        `${API}/${fixture.id}/members/${userIds[2]}`,
        tokens[1],
      );
      expect(res.status).toBe(403);
      expect(asError(res.body).error.code).toBe('FORBIDDEN');
      expect(await participantIds(fixture.id)).toEqual([userIds[0], userIds[1], userIds[2]]);
    });

    it('stops the leader from removing themselves and reports unknown participants', async () => {
      const fixture = await insertMeetup({ title: 'Self', leaderIndex: 0 });

      const self = await call('delete', `${API}/${fixture.id}/members/${userIds[0]}`, tokens[0]);
      expect(self.status).toBe(409);
      expect(asError(self.body).error.code).toBe('LEADER_CANNOT_REMOVE_SELF');

      const unknown = await call('delete', `${API}/${fixture.id}/members/${userIds[5]}`, tokens[0]);
      expect(unknown.status).toBe(404);
      expect(asError(unknown.body).error.code).toBe('PARTICIPANT_NOT_FOUND');
    });
    it('refuses leave and remove when the meetup is no longer OPEN', async () => {
      for (const status of ['CONFIRMED', 'CANCELLED', 'COMPLETED']) {
        const fixture = await insertMeetup({
          title: `Locked ${status}`,
          leaderIndex: 0,
          memberIndexes: [1],
          status,
        });

        const leaveRes = await call('delete', `${API}/${fixture.id}/members/me`, tokens[1]);
        expect(leaveRes.status).toBe(409);
        expect(asError(leaveRes.body).error.code).toBe('MEETUP_NOT_OPEN');

        const removeRes = await call(
          'delete',
          `${API}/${fixture.id}/members/${userIds[1]}`,
          tokens[0],
        );
        expect(removeRes.status).toBe(409);
        expect(asError(removeRes.body).error.code).toBe('MEETUP_NOT_OPEN');

        expect(await participantIds(fixture.id)).toEqual([userIds[0], userIds[1]]);
      }
    });
    it('hides the meetup from a non-member trying to remove a participant', async () => {
      const fixture = await insertMeetup({
        title: 'Private roster',
        leaderIndex: 0,
        memberIndexes: [1],
      });

      const res = await call(
        'delete',
        `${API}/${fixture.id}/members/${userIds[1]}`,
        tokens[4],
      );
      expect(res.status).toBe(404);
      expect(asError(res.body).error.code).toBe('MEETUP_NOT_FOUND');
      expect(await participantIds(fixture.id)).toEqual([userIds[0], userIds[1]]);
    });
  });
});