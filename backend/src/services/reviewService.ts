import { AppError } from '../errors/AppError';
import * as reviewRepository from '../repositories/reviewRepository';
import type { Review } from '../repositories/reviewRepository';
import type { CreateReviewInput } from '../schemas/review.schema';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23505'
  );
}

export async function createReview(
  meetupId: number,
  userId: number,
  input: CreateReviewInput,
): Promise<Review> {
  const target = await reviewRepository.findMeetupReviewTarget(meetupId, userId);
  if (target === null || !target.isParticipant) {
    throw new AppError('MEETUP_NOT_FOUND', 404, 'Meetup not found');
  }

  if (target.status !== 'COMPLETED') {
    throw new AppError('MEETUP_NOT_COMPLETED', 409, 'Only completed meetups can be reviewed');
  }

  if (target.confirmedVenueId === null) {
    throw new AppError('NO_CONFIRMED_VENUE', 409, 'Meetup has no confirmed venue to review');
  }

  try {
    return await reviewRepository.insertReview({
      venueId: target.confirmedVenueId,
      meetupId,
      userId,
      rating: input.rating,
      comment: input.comment ?? null,
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError('REVIEW_ALREADY_EXISTS', 409, 'You have already reviewed this meetup');
    }
    throw error;
  }
}