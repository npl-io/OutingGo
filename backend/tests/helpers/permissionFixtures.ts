import './setupTestEnv';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { app } from '../../src/app';
import { pool } from '../../src/config/db';
import { loadGraphStore, setGraphStore } from '../../src/engine/graphStore';
import { closePool, resetDb } from './testDb';

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';
export type ActorRole =
  | 'anonymous'
  | 'USER'
  | 'MODERATOR'
  | 'ADMIN'
  | 'LEADER'
  | 'MEMBER'
  | 'outsider';

export interface MatrixContext {
  tokens: Record<ActorRole, string | null>;
  userIds: {
    user: number;
    moderator: number;
    admin: number;
    leader: number;
    member: number;
    memberTarget: number;
    outsider: number;
  };
  categoryId: number;
  venueId: number;
}

export interface MeetupFixture {
  id: number;
  inviteCode: string;
  candidateId: number;
}

export interface HttpResult {
  status: number;
  body: unknown;
}

const PASSWORD = 'Password123';
export const FUTURE_MEETING_TIME = '2099-06-15T12:00:00+07:00';
export const PIN_D1 = { lat: 10.7769, lng: 106.7009 };
export const PIN_D3 = { lat: 10.7843, lng: 106.6844 };

let inviteCounter = 0;

async function createAccount(
  email: string,
  fullName: string,
  roleName: 'USER' | 'MODERATOR' | 'ADMIN',
  passwordHash: string,
  withToken: boolean,
): Promise<{ id: number; token: string | null }> {
  const inserted = await pool.query<{ id: number }>(
    `INSERT INTO users (email, password_hash, full_name, role_id)
     VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = $4))
     RETURNING id`,
    [email, passwordHash, fullName, roleName],
  );
  const row = inserted.rows[0];
  if (row === undefined) {
    throw new Error(`Failed to insert user ${email}`);
  }

  if (!withToken) {
    return { id: row.id, token: null };
  }

  const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
  if (login.status !== 200) {
    throw new Error(`Login failed for ${email}: status ${login.status}`);
  }
  return {
    id: row.id,
    token: (login.body as { data: { token: string } }).data.token,
  };
}

export async function setupMatrixContext(): Promise<MatrixContext> {
  setGraphStore(loadGraphStore('data/graph.bin'));
  await resetDb();

  const hash = await bcrypt.hash(PASSWORD, 10);
  const user = await createAccount('matrix-user@test.com', 'Matrix User', 'USER', hash, true);
  const moderator = await createAccount(
    'matrix-mod@test.com',
    'Matrix Moderator',
    'MODERATOR',
    hash,
    true,
  );
  const admin = await createAccount('matrix-admin@test.com', 'Matrix Admin', 'ADMIN', hash, true);
  const leader = await createAccount('matrix-leader@test.com', 'Matrix Leader', 'USER', hash, true);
  const member = await createAccount('matrix-member@test.com', 'Matrix Member', 'USER', hash, true);
  const outsider = await createAccount(
    'matrix-outsider@test.com',
    'Matrix Outsider',
    'USER',
    hash,
    true,
  );
  const memberTarget = await createAccount(
    'matrix-target@test.com',
    'Matrix Target',
    'USER',
    hash,
    false,
  );

  const cat = await pool.query<{ id: number }>(
    `INSERT INTO categories (name, slug, description, is_active)
     VALUES ('Matrix Cafe', 'matrix-cafe', 'Test category', TRUE)
     RETURNING id`,
  );
  const categoryId = cat.rows[0]!.id;

  const venue = await pool.query<{ id: number }>(
    `INSERT INTO venues
       (name, address, district, lat, lng, category_id, price_level, opening_time, closing_time)
     VALUES ('Matrix Central Cafe', '10 Le Loi', 'Quận 1', 10.7795, 106.6955, $1, 2, '08:00', '22:00')
     RETURNING id`,
    [categoryId],
  );
  const venueId = venue.rows[0]!.id;

  return {
    tokens: {
      anonymous: null,
      USER: user.token,
      MODERATOR: moderator.token,
      ADMIN: admin.token,
      LEADER: leader.token,
      MEMBER: member.token,
      outsider: outsider.token,
    },
    userIds: {
      user: user.id,
      moderator: moderator.id,
      admin: admin.id,
      leader: leader.id,
      member: member.id,
      memberTarget: memberTarget.id,
      outsider: outsider.id,
    },
    categoryId,
    venueId,
  };
}

export async function teardownMatrixContext(): Promise<void> {
  setGraphStore(null);
  await closePool();
}

export async function resetMeetups(): Promise<void> {
  await pool.query('TRUNCATE meetups RESTART IDENTITY CASCADE');
  inviteCounter = 0;
}

export async function insertMeetupFixture(
  ctx: MatrixContext,
  status: 'OPEN' | 'CONFIRMED' | 'COMPLETED' = 'OPEN',
): Promise<MeetupFixture> {
  inviteCounter += 1;
  const inviteCode = `MTX${String(inviteCounter).padStart(5, '0')}`;
  const confirmedVenueId = status === 'OPEN' ? null : ctx.venueId;

  const inserted = await pool.query<{ id: number }>(
    `INSERT INTO meetups
       (title, leader_id, meeting_time, category_id, status, invite_code, confirmed_venue_id, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $2, $2)
     RETURNING id`,
    [
      `Matrix Meetup ${inviteCounter}`,
      ctx.userIds.leader,
      FUTURE_MEETING_TIME,
      ctx.categoryId,
      status,
      inviteCode,
      confirmedVenueId,
    ],
  );
  const meetupId = inserted.rows[0]!.id;

  await pool.query(
    `INSERT INTO meetup_participants (meetup_id, user_id, role, lat, lng)
     VALUES ($1, $2, 'LEADER', $3, $4),
            ($1, $5, 'MEMBER', $6, $7),
            ($1, $8, 'MEMBER', NULL, NULL)`,
    [
      meetupId,
      ctx.userIds.leader,
      PIN_D1.lat,
      PIN_D1.lng,
      ctx.userIds.member,
      PIN_D3.lat,
      PIN_D3.lng,
      ctx.userIds.memberTarget,
    ],
  );

  const cand = await pool.query<{ id: number }>(
    `INSERT INTO meetup_candidates
       (meetup_id, venue_id, rank, total_time_sec, max_sec, spread_sec, travel_times, created_by, updated_by)
     VALUES ($1, $2, 1, 600, 350, 100, '{}'::jsonb, $3, $3)
     RETURNING id`,
    [meetupId, ctx.venueId, ctx.userIds.leader],
  );

  return { id: meetupId, inviteCode, candidateId: cand.rows[0]!.id };
}

export async function callApi(
  method: HttpMethod,
  path: string,
  token: string | null,
  body?: unknown,
): Promise<HttpResult> {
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