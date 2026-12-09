import type { Request, Response } from 'express';
import { AppError } from '../errors/AppError';
import type { CreateReviewInput } from '../schemas/review.schema';
import * as reviewService from '../services/reviewService';

function requireUserId(req: Request): number {
  const userId = req.user?.id;
  if (userId === undefined) {
    throw new AppError('UNAUTHENTICATED', 401, 'Authentication required');
  }
  return userId;
}

export async function createReview(req: Request, res: Response): Promise<void> {
  const review = await reviewService.createReview(
    Number(req.params.id),
    requireUserId(req),
    req.body as CreateReviewInput,
  );
  res.status(201).json({ data: { review } });
}