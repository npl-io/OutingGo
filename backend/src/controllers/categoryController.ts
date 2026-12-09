import type { Request, Response } from 'express';
import { AppError } from '../errors/AppError';
import type { CreateCategoryInput, UpdateCategoryInput } from '../schemas/category.schema';
import * as categoryService from '../services/categoryService';

function requireUserId(req: Request): number {
  const userId = req.user?.id;
  if (userId === undefined) {
    throw new AppError('UNAUTHENTICATED', 401, 'Authentication required');
  }
  return userId;
}

export async function listAllCategories(_req: Request, res: Response): Promise<void> {
  const categories = await categoryService.listAllCategories();
  res.status(200).json({ data: categories });
}

export async function createCategory(req: Request, res: Response): Promise<void> {
  const category = await categoryService.createCategory(
    req.body as CreateCategoryInput,
    requireUserId(req),
  );
  res.status(201).json({ data: { category } });
}

export async function updateCategory(req: Request, res: Response): Promise<void> {
  const category = await categoryService.updateCategory(
    Number(req.params.id),
    req.body as UpdateCategoryInput,
    requireUserId(req),
  );
  res.status(200).json({ data: { category } });
}

export async function deleteCategory(req: Request, res: Response): Promise<void> {
  const category = await categoryService.deleteCategory(Number(req.params.id), requireUserId(req));
  res.status(200).json({ data: { category } });
}
