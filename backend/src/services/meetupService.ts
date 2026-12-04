import type { PoolClient } from 'pg';
import { INVITE_CODE_MAX_ATTEMPTS, MAX_PARTICIPANTS } from '../config/constants';
import { withTransaction } from '../db/transaction';
import { AppError } from '../errors/AppError';
import { generateInviteCode } from '../lib/inviteCode';
import * as meetupRepository from '../repositories/meetupRepository';
import * as meetupWorkflowRepository from '../repositories/meetupWorkflowRepository';
import type {
  MeetupDetails,
  MeetupSummary,
  MeetupUpdate,
  ParticipantRole,
} from '../repositories/meetupRepository';
import type {
  CreateMeetupInput,
  MeetupListQuery,
  UpdateMeetupInput,
} from '../schemas/meetup.schema';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23505'
  );
}

function meetupNotFound(): AppError {
  // Non-participants get the same 404 as an unknown id, so existence never leaks.
  return new AppError('MEETUP_NOT_FOUND', 404, 'Meetup not found');
}

export async function requireMembership(
  meetupId: number,
  userId: number,
): Promise<{ userId: number; role: ParticipantRole }> {
  const membership = await meetupRepository.findParticipant(meetupId, userId);
  if (membership === null) {
    throw meetupNotFound();
  }
  return membership;
}

export async function loadMeetupOrThrow(meetupId: number): Promise<MeetupSummary> {
  const meetup = await meetupRepository.findMeetupById(meetupId);
  if (meetup === null) {
    throw meetupNotFound();
  }
  return meetup;
}

async function requireCategory(categoryId: number): Promise<void> {
  const exists = await meetupRepository.categoryExists(categoryId);
  if (!exists) {
    throw new AppError('VALIDATION_ERROR', 422, 'Invalid input', [
      { field: 'body.categoryId', message: 'Category does not exist' },
    ]);
  }
}

export function requireOpen(meetup: MeetupSummary): void {
  if (meetup.status !== 'OPEN') {
    throw new AppError('MEETUP_NOT_OPEN', 409, 'Meetup is not open');
  }
}

export async function loadDetails(meetupId: number, viewerId: number): Promise<MeetupDetails> {
  const details = await meetupRepository.findMeetupDetails(meetupId, viewerId);
  if (details === null) {
    throw meetupNotFound();
  }
  return details;
}

export async function createMeetup(
  creatorId: number,
  input: CreateMeetupInput,
): Promise<MeetupDetails> {
  await requireCategory(input.categoryId);

  for (let attempt = 1; attempt <= INVITE_CODE_MAX_ATTEMPTS; attempt += 1) {
    try {
      const meetupId = await withTransaction(async (client) => {
        const id = await meetupRepository.insertMeetup(client, {
          title: input.title,
          leaderId: creatorId,
          meetingTime: input.meetingTime,
          categoryId: input.categoryId,
          objective: input.objective ?? null,
          inviteCode: generateInviteCode(),
        });
        await meetupRepository.insertParticipant(client, id, creatorId, 'LEADER');
        return id;
      });
      return loadDetails(meetupId, creatorId);
    } catch (error) {
      // The only unique column in this transaction is meetups.invite_code.
      if (!isUniqueViolation(error)) {
        throw error;
      }
    }
  }

  throw new AppError(
    'INVITE_CODE_GENERATION_FAILED',
    500,
    'Could not generate a unique invite code',
  );
}

export function listMeetups(
  userId: number,
  filters: MeetupListQuery,
): Promise<{ meetups: MeetupSummary[]; total: number }> {
  return meetupRepository.listMeetupsForUser(userId, filters);
}

export async function getMeetup(meetupId: number, userId: number): Promise<MeetupDetails> {
  await loadMeetupOrThrow(meetupId);
  await requireMembership(meetupId, userId);
  return loadDetails(meetupId, userId);
}

export async function updateMeetup(
  meetupId: number,
  userId: number,
  input: UpdateMeetupInput,
): Promise<MeetupDetails> {
  const meetup = await loadMeetupOrThrow(meetupId);
  const membership = await requireMembership(meetupId, userId);
  if (membership.role !== 'LEADER') {
    throw new AppError('FORBIDDEN', 403, 'Only the meetup leader can edit the meetup');
  }
  requireOpen(meetup);

  if (input.categoryId !== undefined) {
    await requireCategory(input.categoryId);
  }

  const patch: MeetupUpdate = {};
  if (input.title !== undefined) {
    patch.title = input.title;
  }
  if (input.meetingTime !== undefined) {
    patch.meetingTime = input.meetingTime;
  }
  if (input.categoryId !== undefined) {
    patch.categoryId = input.categoryId;
  }
  if (input.objective !== undefined) {
    patch.objective = input.objective;
  }

  await meetupRepository.updateMeetup(meetupId, patch, userId);
  return loadDetails(meetupId, userId);
}

export async function joinMeetup(
  userId: number,
  inviteCode: string,
): Promise<MeetupDetails> {
  const meetupId = await withTransaction(async (client) => {
    // The row lock serializes concurrent joins, so the count below cannot be stale.
    const meetup = await meetupRepository.lockMeetupByInviteCode(client, inviteCode);
    if (meetup === null) {
      throw new AppError('INVITE_NOT_FOUND', 404, 'Invite code not found');
    }
    if (meetup.status !== 'OPEN') {
      throw new AppError('MEETUP_NOT_OPEN', 409, 'Meetup is not open');
    }

    const existing = await meetupRepository.findParticipant(meetup.id, userId, client);
    if (existing !== null) {
      throw new AppError('ALREADY_MEMBER', 409, 'You already joined this meetup');
    }

    const count = await meetupRepository.countParticipants(client, meetup.id);
    if (count >= MAX_PARTICIPANTS) {
      throw new AppError('MEETUP_FULL', 409, 'Meetup is full');
    }

    try {
      await meetupRepository.insertParticipant(client, meetup.id, userId, 'MEMBER');
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('ALREADY_MEMBER', 409, 'You already joined this meetup');
      }
      throw error;
    }

    return meetup.id;
  });

  return loadDetails(meetupId, userId);
}

/**
 * Removes a participant and their vote. The meetup row lock serializes this with
 * vote/confirm, and the status is re-checked so a confirm cannot be bypassed.
 * Candidates computed earlier stay as a snapshot.
 */
async function dropParticipant(
  client: PoolClient,
  meetupId: number,
  userId: number,
): Promise<number> {
  const locked = await meetupWorkflowRepository.lockMeetup(client, meetupId, 'UPDATE');
  if (locked === null) {
    throw meetupNotFound();
  }
  if (locked.status !== 'OPEN') {
    throw new AppError('MEETUP_NOT_OPEN', 409, 'Meetup is not open');
  }
  await meetupWorkflowRepository.deleteVote(client, meetupId, userId);
  return meetupRepository.deleteParticipant(client, meetupId, userId);
}

export async function leaveMeetup(meetupId: number, userId: number): Promise<void> {
  const meetup = await loadMeetupOrThrow(meetupId);
  const membership = await requireMembership(meetupId, userId);
  if (membership.role === 'LEADER') {
    throw new AppError('LEADER_CANNOT_LEAVE', 409, 'The leader cannot leave the meetup');
  }
  requireOpen(meetup);

  await withTransaction(async (client) => {
    await dropParticipant(client, meetupId, userId);
  });
}

export async function removeParticipant(
  meetupId: number,
  userId: number,
  targetUserId: number,
): Promise<void> {
  const meetup = await loadMeetupOrThrow(meetupId);
  const membership = await requireMembership(meetupId, userId);
  if (membership.role !== 'LEADER') {
    throw new AppError('FORBIDDEN', 403, 'Only the meetup leader can remove members');
  }
  if (targetUserId === userId) {
    throw new AppError('LEADER_CANNOT_REMOVE_SELF', 409, 'The leader cannot be removed');
  }
  requireOpen(meetup);

  await withTransaction(async (client) => {
    const removed = await dropParticipant(client, meetupId, targetUserId);
    if (removed === 0) {
      throw new AppError('PARTICIPANT_NOT_FOUND', 404, 'Participant not found');
    }
  });
}
