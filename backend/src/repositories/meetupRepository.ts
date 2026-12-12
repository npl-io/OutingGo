import type { PoolClient } from 'pg';
import { query } from '../config/db';
import type { MeetupListQuery } from '../schemas/meetup.schema';

export type MeetupStatus = 'OPEN' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
export type MeetupObjective = 'MIN_TOTAL' | 'MIN_SPREAD';
export type ParticipantRole = 'LEADER' | 'MEMBER';

export interface CategoryRef {
  id: number;
  name: string;
}

export interface MeetupSummary {
  id: number;
  title: string;
  meetingTime: Date;
  category: CategoryRef | null;
  objective: MeetupObjective;
  status: MeetupStatus;
}

export interface Participant {
  userId: number;
  name: string;
  role: ParticipantRole;
  joinedAt: Date;
  hasLocation: boolean;
  /** Only ever sent to participants of the same meetup. */
  location: LatLng | null;
}

export interface LatLng {
  lat: number;
  lng: number;
}

export interface ConfirmedVenue {
  id: number;
  name: string;
  address: string;
  lat: number;
  lng: number;
}

export interface MeetupDetails extends MeetupSummary {
  inviteCode: string;
  participants: Participant[];
  myLocation: LatLng | null;
  confirmedVenue: ConfirmedVenue | null;
  myVoteCandidateId: number | null;
}

export interface CreateMeetupRow {
  title: string;
  leaderId: number;
  meetingTime: Date;
  categoryId: number;
  objective: MeetupObjective | null;
  inviteCode: string;
}

export interface MeetupUpdate {
  title?: string;
  meetingTime?: Date;
  categoryId?: number;
  objective?: MeetupObjective;
}

interface MeetupRow {
  id: number;
  title: string;
  meeting_time: Date;
  objective: MeetupObjective;
  status: MeetupStatus;
  invite_code: string;
  category_id: number | null;
  category_name: string | null;
}

interface ParticipantRow {
  user_id: number;
  full_name: string;
  role: ParticipantRole;
  joined_at: Date;
  lat: number | null;
  lng: number | null;
}

const MEETUP_COLUMNS = `
  m.id, m.title, m.meeting_time, m.objective, m.status, m.invite_code,
  m.category_id, c.name AS category_name`;

const MEETUP_FROM = 'FROM meetups m LEFT JOIN categories c ON c.id = m.category_id';

function toMeetupSummary(row: MeetupRow): MeetupSummary {
  return {
    id: row.id,
    title: row.title,
    meetingTime: row.meeting_time,
    category:
      row.category_id === null || row.category_name === null
        ? null
        : { id: row.category_id, name: row.category_name },
    objective: row.objective,
    status: row.status,
  };
}

function toMeetupDetails(
  row: MeetupRow,
  participants: Participant[],
  myLocation: LatLng | null,
  confirmedVenue: ConfirmedVenue | null,
  myVoteCandidateId: number | null,
): MeetupDetails {
  return {
    ...toMeetupSummary(row),
    inviteCode: row.invite_code,
    participants,
    myLocation,
    confirmedVenue,
    myVoteCandidateId,
  };
}

// PostgreSQL LIKE uses backslash as the default escape character.
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export async function categoryExists(categoryId: number): Promise<boolean> {
  const result = await query('SELECT 1 FROM categories WHERE id = $1::bigint', [categoryId]);
  return result.rowCount !== null && result.rowCount > 0;
}

export async function insertMeetup(client: PoolClient, input: CreateMeetupRow): Promise<number> {
  const result = await client.query<{ id: number }>(
    `INSERT INTO meetups
       (title, leader_id, meeting_time, category_id, objective, invite_code, created_by, updated_by)
     VALUES ($1, $2, $3, $4, COALESCE($5::text, 'MIN_TOTAL'), $6, $2, $2)
     RETURNING id`,
    [
      input.title,
      input.leaderId,
      input.meetingTime,
      input.categoryId,
      input.objective,
      input.inviteCode,
    ],
  );

  const row = result.rows[0];
  if (row === undefined) {
    throw new Error('Meetup insert returned no row');
  }
  return row.id;
}

export async function insertParticipant(
  client: PoolClient,
  meetupId: number,
  userId: number,
  role: ParticipantRole,
): Promise<void> {
  await client.query(
    `INSERT INTO meetup_participants (meetup_id, user_id, role, created_by, updated_by)
     VALUES ($1, $2, $3, $2, $2)`,
    [meetupId, userId, role],
  );
}

/** Locks the meetup row for the rest of the transaction so joins serialize. */
export async function lockMeetupByInviteCode(
  client: PoolClient,
  inviteCode: string,
): Promise<{ id: number; status: MeetupStatus } | null> {
  const result = await client.query<{ id: number; status: MeetupStatus }>(
    'SELECT id, status FROM meetups WHERE invite_code = $1 FOR UPDATE',
    [inviteCode],
  );
  return result.rows[0] ?? null;
}

export async function countParticipants(client: PoolClient, meetupId: number): Promise<number> {
  const result = await client.query<{ total: number }>(
    'SELECT COUNT(*) AS total FROM meetup_participants WHERE meetup_id = $1::bigint',
    [meetupId],
  );
  return result.rows[0]?.total ?? 0;
}

export async function findMeetupRow(id: number): Promise<MeetupRow | null> {
  const result = await query<MeetupRow>(
    `SELECT ${MEETUP_COLUMNS} ${MEETUP_FROM} WHERE m.id = $1::bigint`,
    [id],
  );
  return result.rows[0] ?? null;
}

export async function findMeetupById(id: number): Promise<MeetupSummary | null> {
  const row = await findMeetupRow(id);
  return row === null ? null : toMeetupSummary(row);
}

/** `viewerId` decides myLocation and myVoteCandidateId. */
export async function findMeetupDetails(
  id: number,
  viewerId: number,
): Promise<MeetupDetails | null> {
  const row = await findMeetupRow(id);
  if (row === null) {
    return null;
  }
  const [{ participants, myLocation }, venue, vote] = await Promise.all([
    listParticipants(id, viewerId),
    query<ConfirmedVenue>(
      `SELECT v.id, v.name, v.address, v.lat, v.lng
       FROM meetups m JOIN venues v ON v.id = m.confirmed_venue_id
       WHERE m.id = $1::bigint`,
      [id],
    ),
    query<{ candidate_id: number }>(
      'SELECT candidate_id FROM meetup_votes WHERE meetup_id = $1::bigint AND user_id = $2::bigint',
      [id, viewerId],
    ),
  ]);
  return toMeetupDetails(
    row,
    participants,
    myLocation,
    venue.rows[0] ?? null,
    vote.rows[0]?.candidate_id ?? null,
  );
}

export async function findParticipant(
  meetupId: number,
  userId: number,
  client?: PoolClient,
): Promise<{ userId: number; role: ParticipantRole } | null> {
  const sql = `SELECT user_id, role FROM meetup_participants
               WHERE meetup_id = $1::bigint AND user_id = $2::bigint`;
  const params = [meetupId, userId];
  const result = client
    ? await client.query<{ user_id: number; role: ParticipantRole }>(sql, params)
    : await query<{ user_id: number; role: ParticipantRole }>(sql, params);

  const row = result.rows[0];
  return row === undefined ? null : { userId: row.user_id, role: row.role };
}

/**
 * Leader first, then join order. Each entry carries the pinned location: callers
 * must only hand this to participants of the same meetup.
 */
export async function listParticipants(
  meetupId: number,
  viewerId: number,
): Promise<{ participants: Participant[]; myLocation: LatLng | null }> {
  const result = await query<ParticipantRow>(
    `SELECT mp.user_id, u.full_name, mp.role, mp.joined_at, mp.lat, mp.lng
     FROM meetup_participants mp
     JOIN users u ON u.id = mp.user_id
     WHERE mp.meetup_id = $1::bigint
     ORDER BY (mp.role = 'LEADER') DESC, mp.joined_at ASC, mp.user_id ASC`,
    [meetupId],
  );

  let myLocation: LatLng | null = null;
  const participants = result.rows.map((row): Participant => {
    const location = row.lat !== null && row.lng !== null ? { lat: row.lat, lng: row.lng } : null;
    if (location !== null && row.user_id === viewerId) {
      myLocation = location;
    }
    return {
      userId: row.user_id,
      name: row.full_name,
      role: row.role,
      joinedAt: row.joined_at,
      hasLocation: location !== null,
      location,
    };
  });
  return { participants, myLocation };
}

export async function listMeetupsForUser(
  userId: number,
  filters: MeetupListQuery,
): Promise<{ meetups: MeetupSummary[]; total: number }> {
  const conditions = ['mp.user_id = $1::bigint'];
  const params: unknown[] = [userId];
  // Placeholders are built from the array length only; values always go in params.
  const bind = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };

  if (filters.status !== undefined) {
    conditions.push(`m.status = ${bind(filters.status)}::text`);
  }
  if (filters.q !== undefined) {
    conditions.push(`m.title ILIKE ${bind(`%${escapeLike(filters.q)}%`)}::text`);
  }

  const from = `FROM meetups m
    JOIN meetup_participants mp ON mp.meetup_id = m.id
    LEFT JOIN categories c ON c.id = m.category_id`;
  const where = conditions.join(' AND ');

  const countResult = await query<{ total: number }>(
    `SELECT COUNT(*) AS total ${from} WHERE ${where}`,
    params,
  );

  const limit = `$${params.length + 1}::int`;
  const offset = `$${params.length + 2}::bigint`;
  const rows = await query<MeetupRow>(
    `SELECT ${MEETUP_COLUMNS} ${from}
     WHERE ${where}
     ORDER BY m.meeting_time ASC, m.id ASC
     LIMIT ${limit} OFFSET ${offset}`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );

  return { meetups: rows.rows.map(toMeetupSummary), total: countResult.rows[0]?.total ?? 0 };
}

export async function updateMeetup(
  id: number,
  patch: MeetupUpdate,
  updatedBy: number,
): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [];
  const bind = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };

  if (patch.title !== undefined) {
    sets.push(`title = ${bind(patch.title)}::text`);
  }
  if (patch.meetingTime !== undefined) {
    sets.push(`meeting_time = ${bind(patch.meetingTime)}::timestamptz`);
  }
  if (patch.categoryId !== undefined) {
    sets.push(`category_id = ${bind(patch.categoryId)}::bigint`);
  }
  if (patch.objective !== undefined) {
    sets.push(`objective = ${bind(patch.objective)}::text`);
  }
  sets.push(`updated_by = ${bind(updatedBy)}::bigint`);

  await query(`UPDATE meetups SET ${sets.join(', ')} WHERE id = ${bind(id)}::bigint`, params);
}

/** Returns the number of removed rows. */
export async function deleteParticipant(
  client: PoolClient,
  meetupId: number,
  userId: number,
): Promise<number> {
  const result = await client.query(
    'DELETE FROM meetup_participants WHERE meetup_id = $1::bigint AND user_id = $2::bigint',
    [meetupId, userId],
  );
  return result.rowCount ?? 0;
}
