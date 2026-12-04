import { RECOMMEND_MIN_MEMBERS } from '../config/constants';
import { withTransaction } from '../db/transaction';
import { MAX_SNAP_M } from '../engine/config';
import { getGraphStore, snapToGraph } from '../engine/graphStore';
import { minuteOfDayVN, parseTimeToMinute } from '../engine/openingHours';
import { recommend } from '../engine/recommend';
import { AppError } from '../errors/AppError';
import * as recommendationRepository from '../repositories/recommendationRepository';
import type { CandidateView, PinnedLocation } from '../repositories/recommendationRepository';
import * as venueRepository from '../repositories/venueRepository';
import type { RecommendInput, SetLocationInput } from '../schemas/meetup.schema';
import { loadMeetupOrThrow, requireMembership, requireOpen } from './meetupService';

export interface CandidateList {
  candidates: CandidateView[];
  pinnedCount: number;
  participantCount: number;
}

export interface RecommendationStats {
  considered: number;
  open: number;
  elapsedMs: number;
}

export async function setLocation(
  meetupId: number,
  userId: number,
  input: SetLocationInput,
): Promise<PinnedLocation> {
  const meetup = await loadMeetupOrThrow(meetupId);
  await requireMembership(meetupId, userId);
  requireOpen(meetup);

  // Early feedback: the same snap the recommendation will do later.
  if (snapToGraph(getGraphStore(), input.lat, input.lng, MAX_SNAP_M) === null) {
    throw new AppError('OUT_OF_COVERAGE', 422, 'Location is outside the covered road network', [
      { field: 'body.lat', message: `No road within ${MAX_SNAP_M} m of this point` },
    ]);
  }

  return recommendationRepository.setParticipantLocation(meetupId, userId, input.lat, input.lng);
}

export async function getCandidates(meetupId: number, userId: number): Promise<CandidateList> {
  await loadMeetupOrThrow(meetupId);
  await requireMembership(meetupId, userId);
  const [candidates, counts] = await Promise.all([
    recommendationRepository.listCandidates(meetupId),
    recommendationRepository.countPinned(meetupId),
  ]);
  return { candidates, ...counts };
}

export async function runRecommendation(
  meetupId: number,
  userId: number,
  input: RecommendInput,
): Promise<CandidateList & { stats: RecommendationStats }> {
  const meetup = await loadMeetupOrThrow(meetupId);
  const membership = await requireMembership(meetupId, userId);
  if (membership.role !== 'LEADER') {
    throw new AppError('FORBIDDEN', 403, 'Only the meetup leader can run the recommendation');
  }
  requireOpen(meetup);

  const pinned = await recommendationRepository.listPinnedLocations(meetupId);
  if (pinned.length < RECOMMEND_MIN_MEMBERS) {
    throw new AppError('NOT_ENOUGH_MEMBERS', 409, 'At least 2 members must pin a location', {
      pinned: pinned.length,
      required: RECOMMEND_MIN_MEMBERS,
    });
  }

  const venues = await venueRepository.listRecommendableVenues(meetup.category?.id ?? null);
  if (venues.length === 0) {
    throw new AppError('NO_VENUE_AVAILABLE', 409, 'No active venue matches this meetup');
  }

  const result = recommend(getGraphStore(), {
    members: pinned.map((p) => ({ id: p.userId, lat: p.lat, lng: p.lng })),
    venues: venues.map((v) => ({
      id: v.id,
      lat: v.lat,
      lng: v.lng,
      openingMinute: parseTimeToMinute(v.openingTime),
      closingMinute: parseTimeToMinute(v.closingTime),
    })),
    minuteOfDay: minuteOfDayVN(meetup.meetingTime),
    objective: meetup.objective,
    topN: input.topN,
  });
  if (result.candidates.length === 0) {
    throw new AppError(
      'NO_VENUE_AVAILABLE',
      409,
      'All matching venues are closed at the meeting time or unreachable',
    );
  }

  const candidates = await withTransaction(async (client) => {
    const status = await recommendationRepository.lockMeetupStatus(client, meetupId);
    if (status === null) {
      throw new AppError('MEETUP_NOT_FOUND', 404, 'Meetup not found');
    }
    if (status !== 'OPEN') {
      throw new AppError('MEETUP_NOT_OPEN', 409, 'Meetup is not open');
    }
    await recommendationRepository.replaceCandidates(
      client,
      meetupId,
      userId,
      result.candidates.map((c) => ({
        venueId: c.venueId,
        rank: c.rank,
        totalSec: Math.round(c.totalSec),
        maxSec: Math.round(c.maxSec),
        spreadSec: Math.round(c.spreadSec),
        travelTimes: Object.fromEntries(
          c.memberSeconds.map((m) => [String(m.memberId), Math.round(m.seconds)]),
        ),
      })),
    );
    return recommendationRepository.listCandidates(meetupId, client);
  });

  const counts = await recommendationRepository.countPinned(meetupId);
  return {
    candidates,
    ...counts,
    stats: {
      considered: result.stats.considered,
      open: result.stats.open,
      elapsedMs: Math.round(result.stats.elapsedMs),
    },
  };
}
