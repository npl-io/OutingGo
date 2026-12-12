import type { PoolClient } from 'pg';
import { query } from '../config/db';
import type { MeetupStatus, ParticipantRole } from './meetupRepository';

export interface LockedMeetup {
  status: MeetupStatus;
  confirmedVenueId: number | null;
}

export interface ResultCandidate {
  candidateId: number;
  rank: number;
  venue: { id: number; name: string; address: string; district: string | null };
  voteCount: number;
  voters: { userId: number; name: string }[];
}

export interface VoteResults {
  candidates: ResultCandidate[];
  participantCount: number;
  votedCount: number;
  myVoteCandidateId: number | null;
}

// Fixed SQL per mode: nothing from the request is ever interpolated.
const LOCK_SQL = {
  SHARE:
    'SELECT status, confirmed_venue_id AS "confirmedVenueId" FROM meetups WHERE id = $1::bigint FOR SHARE',
  UPDATE:
    'SELECT status, confirmed_venue_id AS "confirmedVenueId" FROM meetups WHERE id = $1::bigint FOR UPDATE',
} as const;

/** FOR SHARE lets votes run together but blocks while a confirm holds FOR UPDATE. */
export async function lockMeetup(
  client: PoolClient,
  meetupId: number,
  mode: keyof typeof LOCK_SQL,
): Promise<LockedMeetup | null> {
  const result = await client.query<LockedMeetup>(LOCK_SQL[mode], [meetupId]);
  return result.rows[0] ?? null;
}

export async function findRole(
  client: PoolClient,
  meetupId: number,
  userId: number,
): Promise<ParticipantRole | null> {
  const result = await client.query<{ role: ParticipantRole }>(
    'SELECT role FROM meetup_participants WHERE meetup_id = $1::bigint AND user_id = $2::bigint',
    [meetupId, userId],
  );
  return result.rows[0]?.role ?? null;
}

/** The candidate must belong to this meetup; returns its venue id. */
export async function findCandidateVenueId(
  client: PoolClient,
  meetupId: number,
  candidateId: number,
): Promise<number | null> {
  const result = await client.query<{ venue_id: number }>(
    'SELECT venue_id FROM meetup_candidates WHERE id = $1::bigint AND meetup_id = $2::bigint',
    [candidateId, meetupId],
  );
  return result.rows[0]?.venue_id ?? null;
}

export async function upsertVote(
  client: PoolClient,
  meetupId: number,
  userId: number,
  candidateId: number,
): Promise<void> {
  await client.query(
    `INSERT INTO meetup_votes (meetup_id, user_id, candidate_id, created_by, updated_by)
     VALUES ($1, $2, $3, $2, $2)
     ON CONFLICT (meetup_id, user_id)
     DO UPDATE SET candidate_id = EXCLUDED.candidate_id, voted_at = now(), updated_at = now(),
                   updated_by = EXCLUDED.updated_by`,
    [meetupId, userId, candidateId],
  );
}

export async function deleteVote(
  client: PoolClient,
  meetupId: number,
  userId: number,
): Promise<void> {
  await client.query(
    'DELETE FROM meetup_votes WHERE meetup_id = $1::bigint AND user_id = $2::bigint',
    [meetupId, userId],
  );
}

/**
 * Moves the meetup to `to` only while it is still in one of `from`, so two
 * concurrent requests cannot both win. Returns the number of updated rows.
 */
export async function transitionStatus(
  client: PoolClient,
  meetupId: number,
  to: MeetupStatus,
  from: MeetupStatus[],
  actorId: number,
  confirmedVenueId: number | null,
): Promise<number> {
  const result = await client.query(
    `UPDATE meetups
     SET status = $2::text, confirmed_venue_id = COALESCE($3::bigint, confirmed_venue_id),
         updated_by = $4::bigint
     WHERE id = $1::bigint AND status = ANY($5::text[])`,
    [meetupId, to, confirmedVenueId, actorId, from],
  );
  return result.rowCount ?? 0;
}

/** Candidates by votes (desc) then rank (asc). Only names are exposed, never emails. */
export async function getResults(meetupId: number, viewerId: number): Promise<VoteResults> {
  const [candidates, votes, participants] = await Promise.all([
    query<{
      id: number;
      rank: number;
      venue_id: number;
      name: string;
      address: string;
      district: string | null;
    }>(
      `SELECT mc.id, mc.rank, v.id AS venue_id, v.name, v.address, v.district
       FROM meetup_candidates mc JOIN venues v ON v.id = mc.venue_id
       WHERE mc.meetup_id = $1::bigint`,
      [meetupId],
    ),
    query<{ candidate_id: number; user_id: number; full_name: string }>(
      `SELECT mv.candidate_id, mv.user_id, u.full_name
       FROM meetup_votes mv JOIN users u ON u.id = mv.user_id
       WHERE mv.meetup_id = $1::bigint
       ORDER BY mv.voted_at ASC, mv.user_id ASC`,
      [meetupId],
    ),
    query<{ total: number }>(
      'SELECT COUNT(*) AS total FROM meetup_participants WHERE meetup_id = $1::bigint',
      [meetupId],
    ),
  ]);

  const list: ResultCandidate[] = candidates.rows.map((row) => {
    const voters = votes.rows
      .filter((vote) => vote.candidate_id === row.id)
      .map((vote) => ({ userId: vote.user_id, name: vote.full_name }));
    return {
      candidateId: row.id,
      rank: row.rank,
      venue: { id: row.venue_id, name: row.name, address: row.address, district: row.district },
      voteCount: voters.length,
      voters,
    };
  });
  list.sort((a, b) => b.voteCount - a.voteCount || a.rank - b.rank);

  return {
    candidates: list,
    participantCount: participants.rows[0]?.total ?? 0,
    votedCount: votes.rows.length,
    myVoteCandidateId: votes.rows.find((vote) => vote.user_id === viewerId)?.candidate_id ?? null,
  };
}
