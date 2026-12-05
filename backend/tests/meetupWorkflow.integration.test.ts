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
const PINS = [
  { lat: 10.7725, lng: 106.698 },
  { lat: 10.8386, lng: 106.6652 },
  { lat: 10.8777, lng: 106.8006 },
];
const VENUES: [string, number, number][] = [
  ['Venue 1', 10.7769, 106.7009],
  ['Venue 2', 10.78, 106.699],
  ['Venue 3', 10.8, 106.68],
  ['Venue 4', 10.81, 106.67],
];

interface Res {
  status: number;
  body: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const tokens: string[] = [];
const userIds: number[] = [];
let categoryId = 0;
let inviteSequence = 0;

async function call(
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  path: string,
  token: string,
  body?: unknown,
): Promise<Res> {
  let req = request(app)[method](path).set('Authorization', `Bearer ${token}`);
  if (body !== undefined) {
    req = req.send(body as object);
  }
  const res = await req;
  return { status: res.status, body: res.body as Res['body'] };
}

function vnTime(): string {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 2, 19 - VN_OFFSET_HOURS),
  ).toISOString();
}

async function createUsers(): Promise<void> {
  const hash = await bcrypt.hash(PASSWORD, 10);
  for (let i = 0; i < USER_COUNT; i += 1) {
    const email = `wf-user${i + 1}@test.com`;
    const inserted = await pool.query<{ id: number }>(
      `INSERT INTO users (email, password_hash, full_name, role_id)
       VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = 'USER')) RETURNING id`,
      [email, hash, `WF User ${i + 1}`],
    );
    userIds.push(inserted.rows[0]!.id);
    const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
    tokens.push((login.body as { data: { token: string } }).data.token);
  }
}

/** Leader is user 0; users 1 and 2 join; all three are pinned. */
async function insertMeetup(): Promise<number> {
  inviteSequence += 1;
  const inserted = await pool.query<{ id: number }>(
    `INSERT INTO meetups (title, leader_id, meeting_time, category_id, invite_code, created_by, updated_by)
     VALUES ('WF meetup', $1, $2, $3, $4, $1, $1) RETURNING id`,
    [userIds[0], vnTime(), categoryId, `WFL${String(inviteSequence).padStart(5, '0')}`],
  );
  const id = inserted.rows[0]!.id;
  for (let i = 0; i < 3; i += 1) {
    await pool.query(
      `INSERT INTO meetup_participants (meetup_id, user_id, role, lat, lng) VALUES ($1, $2, $3, $4, $5)`,
      [id, userIds[i], i === 0 ? 'LEADER' : 'MEMBER', PINS[i]!.lat, PINS[i]!.lng],
    );
  }
  return id;
}

/** Meetup with candidates produced by the real recommend endpoint. */
async function recommended(): Promise<{ id: number; candidates: number[] }> {
  const id = await insertMeetup();
  const res = await call('post', `${API}/${id}/recommend`, tokens[0]!, { topN: 3 });
  expect(res.status).toBe(201);
  return { id, candidates: await candidateIds(id) };
}

async function candidateIds(meetupId: number): Promise<number[]> {
  const rows = await pool.query<{ id: number }>(
    'SELECT id FROM meetup_candidates WHERE meetup_id = $1 ORDER BY rank',
    [meetupId],
  );
  return rows.rows.map((r) => r.id);
}

const vote = (id: number, who: number, candidateId: unknown): Promise<Res> =>
  call('put', `${API}/${id}/vote`, tokens[who]!, { candidateId });
const confirm = (id: number, who: number, candidateId: unknown): Promise<Res> =>
  call('post', `${API}/${id}/confirm`, tokens[who]!, { candidateId });
const action = (name: string, id: number, who: number): Promise<Res> =>
  call('post', `${API}/${id}/${name}`, tokens[who]!);
const results = (id: number, who: number): Promise<Res> =>
  call('get', `${API}/${id}/results`, tokens[who]!);

async function voteRows(id: number): Promise<{ user_id: number; candidate_id: number }[]> {
  const rows = await pool.query<{ user_id: number; candidate_id: number }>(
    'SELECT user_id, candidate_id FROM meetup_votes WHERE meetup_id = $1 ORDER BY user_id',
    [id],
  );
  return rows.rows;
}

describe('meetup workflow integration', () => {
  beforeAll(async () => {
    setGraphStore(loadGraphStore('data/graph.bin'));
    await resetDb();
    await createUsers();
    const cat = await pool.query<{ id: number }>(
      `INSERT INTO categories (name, slug) VALUES ('WF test', 'wf-test') RETURNING id`,
    );
    categoryId = cat.rows[0]!.id;
    for (const [name, lat, lng] of VENUES) {
      await pool.query(
        `INSERT INTO venues (name, address, lat, lng, category_id, opening_time, closing_time)
         VALUES ($1, 'HCMC', $2, $3, $4, '08:00', '22:00')`,
        [name, lat, lng, categoryId],
      );
    }
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE meetups RESTART IDENTITY CASCADE');
    inviteSequence = 0;
  });

  afterAll(async () => {
    setGraphStore(null);
    await closePool();
  });

  describe('vote', () => {
    it('lets members vote, change the vote, and the Leader vote', async () => {
      const { id, candidates } = await recommended();
      const first = await vote(id, 1, candidates[0]);
      expect(first.status).toBe(200);
      expect(first.body.data).toEqual({ candidateId: candidates[0] });

      expect((await vote(id, 1, candidates[1])).status).toBe(200);
      expect(await voteRows(id)).toEqual([{ user_id: userIds[1], candidate_id: candidates[1] }]);

      expect((await vote(id, 0, candidates[0])).status).toBe(200);
      expect(await voteRows(id)).toHaveLength(2);
    });

    it('rejects non-members, foreign candidates, bad bodies and non-open meetups', async () => {
      const { id, candidates } = await recommended();
      const other = await recommended();

      const outsider = await vote(id, 3, candidates[0]);
      expect(outsider.status).toBe(404);
      expect(outsider.body.error.code).toBe('MEETUP_NOT_FOUND');

      const foreign = await vote(id, 1, other.candidates[0]);
      expect(foreign.status).toBe(404);
      expect(foreign.body.error.code).toBe('CANDIDATE_NOT_FOUND');

      for (const bad of ['x', 0, 1.5, undefined]) {
        expect((await vote(id, 1, bad)).status).toBe(422);
      }
      expect((await call('put', `${API}/0/vote`, tokens[1]!, { candidateId: 1 })).status).toBe(422);

      expect((await confirm(id, 0, candidates[0])).status).toBe(200);
      const late = await vote(id, 1, candidates[0]);
      expect(late.status).toBe(409);
      expect(late.body.error.code).toBe('MEETUP_NOT_OPEN');
    });
  });

  describe('results', () => {
    it('counts votes, orders by votes then rank, keeps zero-vote candidates', async () => {
      const { id, candidates } = await recommended();
      await vote(id, 0, candidates[1]);
      await vote(id, 1, candidates[1]);
      await vote(id, 2, candidates[2]);

      const res = await results(id, 1);
      expect(res.status).toBe(200);
      const data = res.body.data as {
        candidateId: number;
        rank: number;
        voteCount: number;
        voters: { userId: number; name: string }[];
        venue: Record<string, unknown>;
      }[];
      expect(data.map((c) => [c.candidateId, c.voteCount])).toEqual([
        [candidates[1], 2],
        [candidates[2], 1],
        [candidates[0], 0],
      ]);
      expect(data[0]!.voters.map((v) => v.userId).sort()).toEqual([userIds[0], userIds[1]].sort());
      expect(Object.keys(data[0]!.voters[0]!).sort()).toEqual(['name', 'userId']);
      expect(Object.keys(data[0]!.venue).sort()).toEqual(['address', 'district', 'id', 'name']);
      expect(res.body.meta).toEqual({
        participantCount: 3,
        votedCount: 3,
        myVoteCandidateId: candidates[1],
      });
      expect((await results(id, 2)).body.meta.myVoteCandidateId).toBe(candidates[2]);
    });

    it('breaks ties by rank and rejects non-members', async () => {
      const { id, candidates } = await recommended();
      await vote(id, 0, candidates[2]);
      await vote(id, 1, candidates[1]);
      const data = (await results(id, 0)).body.data as { candidateId: number }[];
      expect(data.map((c) => c.candidateId)).toEqual([candidates[1], candidates[2], candidates[0]]);
      expect((await results(id, 3)).status).toBe(404);
    });
  });

  describe('confirm', () => {
    it('confirms with the candidate venue and locks the meetup', async () => {
      const { id, candidates } = await recommended();
      const venue = await pool.query<{ venue_id: number; name: string }>(
        `SELECT mc.venue_id, v.name FROM meetup_candidates mc JOIN venues v ON v.id = mc.venue_id
         WHERE mc.id = $1`,
        [candidates[1]],
      );
      await vote(id, 1, candidates[0]);

      const res = await confirm(id, 0, candidates[1]);
      expect(res.status).toBe(200);
      const meetup = res.body.data.meetup;
      expect(meetup.status).toBe('CONFIRMED');
      expect(meetup.confirmedVenue).toMatchObject({
        id: venue.rows[0]!.venue_id,
        name: venue.rows[0]!.name,
      });
      expect(Object.keys(meetup.confirmedVenue).sort()).toEqual(['address', 'id', 'lat', 'lng', 'name']);
      expect(await candidateIds(id)).toHaveLength(3);
      expect(await voteRows(id)).toHaveLength(1);

      const detail = await call('get', `${API}/${id}`, tokens[1]!);
      expect(detail.body.data.meetup.confirmedVenue.id).toBe(venue.rows[0]!.venue_id);
      expect(detail.body.data.meetup.myVoteCandidateId).toBe(candidates[0]);

      const again = await confirm(id, 0, candidates[1]);
      expect(again.status).toBe(409);
      expect(again.body.error.code).toBe('MEETUP_INVALID_TRANSITION');
      expect(again.body.error.details).toEqual({ from: 'CONFIRMED', to: 'CONFIRMED' });

      expect((await action('recommend', id, 0)).body.error.code).toBe('MEETUP_NOT_OPEN');
      const edit = await call('patch', `${API}/${id}`, tokens[0]!, { title: 'New' });
      expect(edit.status).toBe(409);
      const code = (
        await pool.query<{ invite_code: string }>('SELECT invite_code FROM meetups WHERE id = $1', [id])
      ).rows[0]!.invite_code;
      const join = await call('post', `${API}/join`, tokens[3]!, { inviteCode: code });
      expect(join.status).toBe(409);
    });

    it('enforces roles, membership and candidate ownership', async () => {
      const { id, candidates } = await recommended();
      const other = await recommended();
      expect((await confirm(id, 1, candidates[0])).status).toBe(403);
      expect((await confirm(id, 3, candidates[0])).status).toBe(404);
      const foreign = await confirm(id, 0, other.candidates[0]);
      expect(foreign.status).toBe(404);
      expect(foreign.body.error.code).toBe('CANDIDATE_NOT_FOUND');
      const status = await pool.query('SELECT status FROM meetups WHERE id = $1', [id]);
      expect(status.rows[0].status).toBe('OPEN');
    });
  });

  describe('races', () => {
    it('lets exactly one of two concurrent confirms win', async () => {
      const { id, candidates } = await recommended();
      const [a, b] = await Promise.all([confirm(id, 0, candidates[0]), confirm(id, 0, candidates[1])]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      const winner = a.status === 200 ? a : b;
      const stored = await pool.query<{ confirmed_venue_id: number }>(
        'SELECT confirmed_venue_id FROM meetups WHERE id = $1',
        [id],
      );
      expect(stored.rows[0]!.confirmed_venue_id).toBe(winner.body.data.meetup.confirmedVenue.id);
    });

    it('never stores a vote that lands after a confirm', async () => {
      for (let round = 0; round < 5; round += 1) {
        const { id, candidates } = await recommended();
        const [v, c] = await Promise.all([vote(id, 1, candidates[0]), confirm(id, 0, candidates[1])]);
        expect(c.status).toBe(200);
        const stored = await voteRows(id);
        if (v.status === 200) {
          expect(stored).toHaveLength(1);
        } else {
          expect(v.status).toBe(409);
          expect(v.body.error.code).toBe('MEETUP_NOT_OPEN');
          expect(stored).toHaveLength(0);
        }
        const meetup = await pool.query('SELECT status FROM meetups WHERE id = $1', [id]);
        expect(meetup.rows[0].status).toBe('CONFIRMED');
      }
    });
  });

  describe('cancel and complete', () => {
    it('cancels OPEN and CONFIRMED meetups, once', async () => {
      const open = await recommended();
      expect((await action('cancel', open.id, 1)).status).toBe(403);
      expect((await action('cancel', open.id, 3)).status).toBe(404);
      const res = await call('post', `${API}/${open.id}/cancel`, tokens[0]!, { reason: 'rain' });
      expect(res.status).toBe(200);
      expect(res.body.data.meetup.status).toBe('CANCELLED');
      expect((await action('cancel', open.id, 0)).body.error.code).toBe('MEETUP_INVALID_TRANSITION');

      expect((await vote(open.id, 1, open.candidates[0])).status).toBe(409);
      expect((await confirm(open.id, 0, open.candidates[0])).status).toBe(409);
      expect((await action('complete', open.id, 0)).status).toBe(409);
      const code = (
        await pool.query<{ invite_code: string }>('SELECT invite_code FROM meetups WHERE id = $1', [open.id])
      ).rows[0]!.invite_code;
      expect((await call('post', `${API}/join`, tokens[3]!, { inviteCode: code })).status).toBe(409);

      const confirmed = await recommended();
      await confirm(confirmed.id, 0, confirmed.candidates[0]);
      expect((await action('cancel', confirmed.id, 0)).body.data.meetup.status).toBe('CANCELLED');
    });

    it('rejects a too-long reason', async () => {
      const { id } = await recommended();
      const res = await call('post', `${API}/${id}/cancel`, tokens[0]!, { reason: 'x'.repeat(301) });
      expect(res.status).toBe(422);
    });

    it('completes only CONFIRMED meetups', async () => {
      const { id, candidates } = await recommended();
      const early = await action('complete', id, 0);
      expect(early.status).toBe(409);
      expect(early.body.error.details).toEqual({ from: 'OPEN', to: 'COMPLETED' });
      await confirm(id, 0, candidates[0]);
      expect((await action('complete', id, 1)).status).toBe(403);
      expect((await action('complete', id, 0)).body.data.meetup.status).toBe('COMPLETED');
      expect((await action('cancel', id, 0)).status).toBe(409);
    });
  });

  describe('vote cleanup', () => {
    it('clears all votes when recommend runs again', async () => {
      const { id, candidates } = await recommended();
      await vote(id, 0, candidates[0]);
      await vote(id, 1, candidates[1]);
      expect((await action('recommend', id, 0)).status).toBe(201);
      expect(await voteRows(id)).toHaveLength(0);
      const res = await results(id, 1);
      expect(res.body.meta).toMatchObject({ votedCount: 0, myVoteCandidateId: null });
      expect((res.body.data as { voteCount: number }[]).every((c) => c.voteCount === 0)).toBe(true);
    });

    it('drops the vote of a member who leaves or is removed', async () => {
      const { id, candidates } = await recommended();
      await vote(id, 0, candidates[0]);
      await vote(id, 1, candidates[0]);
      await vote(id, 2, candidates[0]);

      expect((await call('delete', `${API}/${id}/members/me`, tokens[1]!)).status).toBe(204);
      expect((await results(id, 0)).body.data[0].voteCount).toBe(2);

      expect((await call('delete', `${API}/${id}/members/${userIds[2]}`, tokens[0]!)).status).toBe(204);
      const res = await results(id, 0);
      expect(res.body.data[0].voteCount).toBe(1);
      expect(res.body.meta).toMatchObject({ participantCount: 1, votedCount: 1 });
      expect(await candidateIds(id)).toHaveLength(3);
    });
  });
  describe('end-to-end HTTP lifecycle', () => {
    it('runs create -> join -> pin -> recommend -> vote -> confirm -> complete over HTTP', async () => {
      const created = await call('post', API, tokens[0]!, {
        title: 'Full HTTP meetup',
        meetingTime: vnTime(),
        categoryId,
      });
      expect(created.status).toBe(201);
      const meetupId = created.body.data.meetup.id as number;
      const inviteCode = created.body.data.meetup.inviteCode as string;

      expect((await call('post', `${API}/join`, tokens[1]!, { inviteCode })).status).toBe(200);
      expect((await call('post', `${API}/join`, tokens[2]!, { inviteCode })).status).toBe(200);

      for (let i = 0; i < 3; i += 1) {
        const pinned = await call('put', `${API}/${meetupId}/me/location`, tokens[i]!, PINS[i]);
        expect(pinned.status).toBe(200);
      }

      const rec = await call('post', `${API}/${meetupId}/recommend`, tokens[0]!, { topN: 3 });
      expect(rec.status).toBe(201);
      expect(rec.body.data).toHaveLength(3);

      const candList = await call('get', `${API}/${meetupId}/candidates`, tokens[1]!);
      expect(candList.status).toBe(200);
      expect(candList.body.data).toHaveLength(3);
      expect(candList.body.meta).toEqual({ pinnedCount: 3, participantCount: 3 });

      const initialResults = await results(meetupId, 1);
      expect(initialResults.status).toBe(200);
      expect(initialResults.body.meta).toEqual({
        participantCount: 3,
        votedCount: 0,
        myVoteCandidateId: null,
      });
      const chosen = initialResults.body.data[0] as {
        candidateId: number;
        venue: { id: number };
      };

      expect((await vote(meetupId, 1, chosen.candidateId)).status).toBe(200);
      expect((await vote(meetupId, 2, chosen.candidateId)).status).toBe(200);

      const votedResults = await results(meetupId, 0);
      expect(votedResults.status).toBe(200);
      expect(votedResults.body.meta).toEqual({
        participantCount: 3,
        votedCount: 2,
        myVoteCandidateId: null,
      });
      expect(votedResults.body.data[0].candidateId).toBe(chosen.candidateId);
      expect(votedResults.body.data[0].voteCount).toBe(2);

      const confirmed = await confirm(meetupId, 0, chosen.candidateId);
      expect(confirmed.status).toBe(200);
      expect(confirmed.body.data.meetup.status).toBe('CONFIRMED');
      expect(confirmed.body.data.meetup.confirmedVenue.id).toBe(chosen.venue.id);

      const lateVote = await vote(meetupId, 0, chosen.candidateId);
      expect(lateVote.status).toBe(409);
      expect(lateVote.body.error.code).toBe('MEETUP_NOT_OPEN');

      const completed = await action('complete', meetupId, 0);
      expect(completed.status).toBe(200);
      expect(completed.body.data.meetup.status).toBe('COMPLETED');

      const detail = await call('get', `${API}/${meetupId}`, tokens[1]!);
      expect(detail.status).toBe(200);
      expect(detail.body.data.meetup.status).toBe('COMPLETED');
      expect(detail.body.data.meetup.confirmedVenue.id).toBe(chosen.venue.id);
      expect(detail.body.data.meetup.myVoteCandidateId).toBe(chosen.candidateId);
      expect(detail.body.data.meetup.participants).toHaveLength(3);
    });
  });
});
