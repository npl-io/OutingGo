import type { PoolClient } from 'pg';
import { withTransaction } from '../db/transaction';
import { AppError } from '../errors/AppError';
import * as auditRepository from '../repositories/auditRepository';
import type { MeetupDetails, MeetupStatus } from '../repositories/meetupRepository';
import * as workflow from '../repositories/meetupWorkflowRepository';
import type { VoteResults } from '../repositories/meetupWorkflowRepository';
import { loadDetails, loadMeetupOrThrow, requireMembership } from './meetupService';
import { canTransition, sourcesFor } from './meetupStatus';

function notFound(): AppError {
  return new AppError('MEETUP_NOT_FOUND', 404, 'Meetup not found');
}

function candidateNotFound(): AppError {
  return new AppError('CANDIDATE_NOT_FOUND', 404, 'Candidate not found in this meetup');
}

function invalidTransition(from: MeetupStatus, to: MeetupStatus): AppError {
  return new AppError('MEETUP_INVALID_TRANSITION', 409, `Cannot move meetup from ${from} to ${to}`, {
    from,
    to,
  });
}

/**
 * Locks the meetup row, checks the caller is the Leader, and moves the status.
 * The UPDATE repeats the allowed-source guard in SQL as a second line of defence.
 */
async function leaderTransition(
  meetupId: number,
  userId: number,
  to: 'CONFIRMED' | 'CANCELLED' | 'COMPLETED',
  forbiddenMessage: string,
  beforeUpdate?: (client: PoolClient) => Promise<number | null>,
): Promise<void> {
  await withTransaction(async (client) => {
    const locked = await workflow.lockMeetup(client, meetupId, 'UPDATE');
    const role = locked === null ? null : await workflow.findRole(client, meetupId, userId);
    if (locked === null || role === null) {
      throw notFound();
    }
    if (role !== 'LEADER') {
      throw new AppError('FORBIDDEN', 403, forbiddenMessage);
    }
    if (!canTransition(locked.status, to)) {
      throw invalidTransition(locked.status, to);
    }
    const venueId = beforeUpdate ? await beforeUpdate(client) : null;
    const updated = await workflow.transitionStatus(
      client,
      meetupId,
      to,
      sourcesFor(to),
      userId,
      venueId,
    );
    if (updated === 0) {
      throw invalidTransition(locked.status, to);
    }
    const auditVenueId = venueId ?? locked.confirmedVenueId;
    await auditRepository.insert(client, {
      actorId: userId,
      action: `MEETUP_${to}`,
      entityType: 'MEETUP',
      entityId: meetupId,
      metadata: auditVenueId === null ? {} : { venueId: auditVenueId },
    });
  });
}

export async function vote(
  meetupId: number,
  userId: number,
  candidateId: number,
): Promise<{ candidateId: number }> {
  await withTransaction(async (client) => {
    // FOR SHARE blocks while a confirm holds the row, so a vote cannot land after it.
    const locked = await workflow.lockMeetup(client, meetupId, 'SHARE');
    if (locked === null || (await workflow.findRole(client, meetupId, userId)) === null) {
      throw notFound();
    }
    if (locked.status !== 'OPEN') {
      throw new AppError('MEETUP_NOT_OPEN', 409, 'Meetup is not open');
    }
    if ((await workflow.findCandidateVenueId(client, meetupId, candidateId)) === null) {
      throw candidateNotFound();
    }
    await workflow.upsertVote(client, meetupId, userId, candidateId);
  });
  return { candidateId };
}

export async function getResults(meetupId: number, userId: number): Promise<VoteResults> {
  await loadMeetupOrThrow(meetupId);
  await requireMembership(meetupId, userId);
  return workflow.getResults(meetupId, userId);
}

/**
 * Votes are advisory: the Leader may confirm any candidate of the meetup, not
 * only the one with the most votes. Candidates and votes are kept as a record.
 */
export async function confirm(
  meetupId: number,
  userId: number,
  candidateId: number,
): Promise<MeetupDetails> {
  await leaderTransition(
    meetupId,
    userId,
    'CONFIRMED',
    'Only the meetup leader can confirm a venue',
    async (client) => {
      const venueId = await workflow.findCandidateVenueId(client, meetupId, candidateId);
      if (venueId === null) {
        throw candidateNotFound();
      }
      return venueId;
    },
  );
  return loadDetails(meetupId, userId);
}

export async function cancel(meetupId: number, userId: number): Promise<MeetupDetails> {
  await leaderTransition(meetupId, userId, 'CANCELLED', 'Only the meetup leader can cancel');
  return loadDetails(meetupId, userId);
}

export async function complete(meetupId: number, userId: number): Promise<MeetupDetails> {
  await leaderTransition(meetupId, userId, 'COMPLETED', 'Only the meetup leader can complete');
  return loadDetails(meetupId, userId);
}
