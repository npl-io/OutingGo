import { query } from '../config/db';
import type { MeetupStatus } from './meetupRepository';

export interface ReviewAuthor {
  userId: number;
  name: string;
}

export interface Review {
  id: number;
  venueId: number;
  meetupId: number;
  author: ReviewAuthor;
  rating: number;
  comment: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MeetupReviewTarget {
  status: MeetupStatus;
  confirmedVenueId: number | null;
  isParticipant: boolean;
}

export interface CreateReviewRow {
  venueId: number;
  meetupId: number;
  userId: number;
  rating: number;
  comment: string | null;
}

interface ReviewRow {
  id: number;
  venue_id: number;
  meetup_id: number;
  user_id: number;
  full_name: string;
  rating: number;
  comment: string | null;
  created_at: Date;
  updated_at: Date;
}

function toReview(row: ReviewRow): Review {
  return {
    id: row.id,
    venueId: row.venue_id,
    meetupId: row.meetup_id,
    author: { userId: row.user_id, name: row.full_name },
    rating: row.rating,
    comment: row.comment,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findMeetupReviewTarget(
  meetupId: number,
  userId: number,
): Promise<MeetupReviewTarget | null> {
  const result = await query<{
    status: MeetupStatus;
    confirmed_venue_id: number | null;
    is_participant: boolean;
  }>(
    `SELECT m.status, m.confirmed_venue_id,
            EXISTS (
              SELECT 1 FROM meetup_participants mp
              WHERE mp.meetup_id = m.id AND mp.user_id = $2::bigint AND mp.status = 'JOINED'
            ) AS is_participant
     FROM meetups m
     WHERE m.id = $1::bigint`,
    [meetupId, userId],
  );

  const row = result.rows[0];
  if (row === undefined) {
    return null;
  }

  return {
    status: row.status,
    confirmedVenueId: row.confirmed_venue_id,
    isParticipant: row.is_participant,
  };
}

export async function insertReview(input: CreateReviewRow): Promise<Review> {
  const result = await query<ReviewRow>(
    `WITH inserted AS (
       INSERT INTO reviews (venue_id, meetup_id, user_id, rating, comment, created_by, updated_by)
       VALUES ($1::bigint, $2::bigint, $3::bigint, $4::smallint, $5::text, $3::bigint, $3::bigint)
       RETURNING id, venue_id, meetup_id, user_id, rating, comment, created_at, updated_at
     )
     SELECT i.id, i.venue_id, i.meetup_id, i.user_id, u.full_name,
            i.rating, i.comment, i.created_at, i.updated_at
     FROM inserted i
     JOIN users u ON u.id = i.user_id`,
    [input.venueId, input.meetupId, input.userId, input.rating, input.comment],
  );

  const row = result.rows[0];
  if (row === undefined) {
    throw new Error('Review insert returned no row');
  }

  return toReview(row);
}