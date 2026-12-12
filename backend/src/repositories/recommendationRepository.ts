import type { PoolClient } from 'pg';
import { query } from '../config/db';
import type { MeetupStatus } from './meetupRepository';

export interface PinnedLocation {
  userId: number;
  lat: number;
  lng: number;
}

export interface NewCandidate {
  venueId: number;
  rank: number;
  totalSec: number;
  maxSec: number;
  spreadSec: number;
  /** userId -> seconds. */
  travelTimes: Record<string, number>;
}

export interface CandidateView {
  rank: number;
  venue: {
    id: number;
    name: string;
    address: string;
    district: string | null;
    lat: number;
    lng: number;
    category: { id: number; name: string };
  };
  totalSec: number;
  maxSec: number;
  spreadSec: number;
  members: { userId: number; name: string; seconds: number }[];
}

interface CandidateRow {
  rank: number;
  total_time_sec: number;
  max_sec: number;
  spread_sec: number;
  travel_times: Record<string, number>;
  venue_id: number;
  venue_name: string;
  address: string;
  district: string | null;
  lat: number;
  lng: number;
  category_id: number;
  category_name: string;
}

type Queryable = Pick<PoolClient, 'query'>;

export async function setParticipantLocation(
  meetupId: number,
  userId: number,
  lat: number,
  lng: number,
): Promise<PinnedLocation> {
  const result = await query<{ user_id: number; lat: number; lng: number }>(
    `UPDATE meetup_participants SET lat = $3, lng = $4, updated_by = $2::bigint
     WHERE meetup_id = $1::bigint AND user_id = $2::bigint
     RETURNING user_id, lat, lng`,
    [meetupId, userId, lat, lng],
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new Error('Participant location update matched no row');
  }
  return { userId: row.user_id, lat: row.lat, lng: row.lng };
}

export async function listPinnedLocations(meetupId: number): Promise<PinnedLocation[]> {
  const result = await query<{ user_id: number; lat: number; lng: number }>(
    `SELECT user_id, lat, lng FROM meetup_participants
     WHERE meetup_id = $1::bigint AND lat IS NOT NULL AND lng IS NOT NULL
     ORDER BY user_id ASC`,
    [meetupId],
  );
  return result.rows.map((row) => ({ userId: row.user_id, lat: row.lat, lng: row.lng }));
}

export async function countPinned(
  meetupId: number,
): Promise<{ pinnedCount: number; participantCount: number }> {
  const result = await query<{ pinned: number; total: number }>(
    `SELECT COUNT(lat) AS pinned, COUNT(*) AS total
     FROM meetup_participants WHERE meetup_id = $1::bigint`,
    [meetupId],
  );
  const row = result.rows[0];
  return { pinnedCount: row?.pinned ?? 0, participantCount: row?.total ?? 0 };
}

/** Locks the meetup row for the rest of the transaction so recommends serialize. */
export async function lockMeetupStatus(
  client: PoolClient,
  meetupId: number,
): Promise<MeetupStatus | null> {
  const result = await client.query<{ status: MeetupStatus }>(
    'SELECT status FROM meetups WHERE id = $1::bigint FOR UPDATE',
    [meetupId],
  );
  return result.rows[0]?.status ?? null;
}

export async function replaceCandidates(
  client: PoolClient,
  meetupId: number,
  actorId: number,
  candidates: NewCandidate[],
): Promise<void> {
  await client.query('DELETE FROM meetup_candidates WHERE meetup_id = $1::bigint', [meetupId]);
  for (const candidate of candidates) {
    await client.query(
      `INSERT INTO meetup_candidates
         (meetup_id, venue_id, rank, total_time_sec, max_sec, spread_sec, travel_times,
          created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $8)`,
      [
        meetupId,
        candidate.venueId,
        candidate.rank,
        candidate.totalSec,
        candidate.maxSec,
        candidate.spreadSec,
        JSON.stringify(candidate.travelTimes),
        actorId,
      ],
    );
  }
}

/** Ordered by rank. Only user names are joined, never emails. */
export async function listCandidates(
  meetupId: number,
  client?: Queryable,
): Promise<CandidateView[]> {
  const run = client ?? { query };
  const result = await run.query<CandidateRow>(
    `SELECT mc.rank, mc.total_time_sec, mc.max_sec, mc.spread_sec, mc.travel_times,
            v.id AS venue_id, v.name AS venue_name, v.address, v.district, v.lat, v.lng,
            c.id AS category_id, c.name AS category_name
     FROM meetup_candidates mc
     JOIN venues v ON v.id = mc.venue_id
     JOIN categories c ON c.id = v.category_id
     WHERE mc.meetup_id = $1::bigint
     ORDER BY mc.rank ASC`,
    [meetupId],
  );

  const userIds = new Set<number>();
  for (const row of result.rows) {
    for (const key of Object.keys(row.travel_times)) {
      userIds.add(Number(key));
    }
  }
  const names = new Map<number, string>();
  if (userIds.size > 0) {
    const users = await run.query<{ id: number; full_name: string }>(
      'SELECT id, full_name FROM users WHERE id = ANY($1::bigint[])',
      [[...userIds]],
    );
    for (const user of users.rows) {
      names.set(user.id, user.full_name);
    }
  }

  return result.rows.map((row) => ({
    rank: row.rank,
    venue: {
      id: row.venue_id,
      name: row.venue_name,
      address: row.address,
      district: row.district,
      lat: row.lat,
      lng: row.lng,
      category: { id: row.category_id, name: row.category_name },
    },
    totalSec: row.total_time_sec,
    maxSec: row.max_sec,
    spreadSec: row.spread_sec,
    members: Object.entries(row.travel_times).map(([userId, seconds]) => ({
      userId: Number(userId),
      name: names.get(Number(userId)) ?? '',
      seconds,
    })),
  }));
}
export interface RouteVenueTarget {
  id: number;
  lat: number;
  lng: number;
}

export async function findParticipantLocation(
  meetupId: number,
  userId: number,
): Promise<PinnedLocation | null> {
  const result = await query<{ user_id: number; lat: number; lng: number }>(
    `SELECT user_id, lat, lng
     FROM meetup_participants
     WHERE meetup_id = $1::bigint AND user_id = $2::bigint
       AND lat IS NOT NULL AND lng IS NOT NULL`,
    [meetupId, userId],
  );
  const row = result.rows[0];
  return row === undefined ? null : { userId: row.user_id, lat: row.lat, lng: row.lng };
}

/** Resolves venue coordinates only if the venue is a candidate or confirmed venue of the meetup. */
export async function findMeetupVenueCoords(
  meetupId: number,
  venueId: number,
): Promise<RouteVenueTarget | null> {
  const result = await query<RouteVenueTarget>(
    `SELECT v.id, v.lat, v.lng
     FROM venues v
     WHERE v.id = $2::bigint
       AND (
         EXISTS (
           SELECT 1 FROM meetup_candidates mc
           WHERE mc.meetup_id = $1::bigint AND mc.venue_id = v.id
         )
         OR EXISTS (
           SELECT 1 FROM meetups m
           WHERE m.id = $1::bigint AND m.confirmed_venue_id = v.id
         )
       )`,
    [meetupId, venueId],
  );
  return result.rows[0] ?? null;
}

export async function findConfirmedVenueCoords(
  meetupId: number,
): Promise<RouteVenueTarget | null> {
  const result = await query<RouteVenueTarget>(
    `SELECT v.id, v.lat, v.lng
     FROM meetups m
     JOIN venues v ON v.id = m.confirmed_venue_id
     WHERE m.id = $1::bigint`,
    [meetupId],
  );
  return result.rows[0] ?? null;
}