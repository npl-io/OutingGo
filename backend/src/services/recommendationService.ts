import { RECOMMEND_MIN_MEMBERS } from '../config/constants';
import { withTransaction } from '../db/transaction';
import { MAX_SNAP_M } from '../engine/config';
import { getGraphStore, snapToGraph } from '../engine/graphStore';
import { minuteOfDayVN, parseTimeToMinute } from '../engine/openingHours';
import { recommend, routeFor } from '../engine/recommend';
import { AppError } from '../errors/AppError';
import * as recommendationRepository from '../repositories/recommendationRepository';
import { listParticipants } from '../repositories/meetupRepository';
import type { LatLng } from '../repositories/meetupRepository';
import type {
  CandidateView,
  PinnedLocation,
  RouteVenueTarget,
} from '../repositories/recommendationRepository';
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
export interface MeetupRoute {
  venueId: number;
  seconds: number;
  distanceM: number;
  path: [number, number][];
}

export interface MemberRoute {
  userId: number;
  name: string;
  seconds: number;
  distanceM: number;
  path: [number, number][];
}

/** A candidate/confirmed venue of the meetup; without venueId, the confirmed one. */
async function resolveRouteTarget(
  meetupId: number,
  venueId: number | undefined,
): Promise<RouteVenueTarget> {
  if (venueId !== undefined) {
    const target = await recommendationRepository.findMeetupVenueCoords(meetupId, venueId);
    if (target === null) {
      throw new AppError('VENUE_NOT_FOUND', 404, 'Venue not found in this meetup');
    }
    return target;
  }
  const target = await recommendationRepository.findConfirmedVenueCoords(meetupId);
  if (target === null) {
    throw new AppError('VALIDATION_ERROR', 422, 'Invalid input', [
      { field: 'query.venueId', message: 'venueId is required until a venue is confirmed' },
    ]);
  }
  return target;
}

function routeOrThrow(
  origin: LatLng,
  target: RouteVenueTarget,
): { seconds: number; distanceM: number; path: [number, number][] } {
  const route = routeFor(
    getGraphStore(),
    { lat: origin.lat, lng: origin.lng },
    { lat: target.lat, lng: target.lng },
  );
  if (route === null) {
    throw new AppError('ROUTE_NOT_FOUND', 404, 'No route found for this venue');
  }
  return {
    seconds: Math.round(route.seconds),
    distanceM: Math.round(route.distanceM),
    path: route.path,
  };
}

export async function getRoute(
  meetupId: number,
  userId: number,
  venueId: number | undefined,
): Promise<MeetupRoute> {
  await loadMeetupOrThrow(meetupId);
  await requireMembership(meetupId, userId);

  const origin = await recommendationRepository.findParticipantLocation(meetupId, userId);
  if (origin === null) {
    throw new AppError('LOCATION_NOT_SET', 409, 'Pin your location before requesting a route');
  }

  const target = await resolveRouteTarget(meetupId, venueId);
  return { venueId: target.id, ...routeOrThrow(origin, target) };
}

/** One route per pinned participant, in participant order; unpinned members are omitted. */
export async function getGroupRoutes(
  meetupId: number,
  userId: number,
  venueId: number | undefined,
): Promise<{ venueId: number; routes: MemberRoute[] }> {
  await loadMeetupOrThrow(meetupId);
  await requireMembership(meetupId, userId);

  const target = await resolveRouteTarget(meetupId, venueId);
  const { participants } = await listParticipants(meetupId, userId);
  const routes: MemberRoute[] = [];
  for (const participant of participants) {
    if (participant.location !== null) {
      routes.push({
        userId: participant.userId,
        name: participant.name,
        ...routeOrThrow(participant.location, target),
      });
    }
  }
  return { venueId: target.id, routes };
}
