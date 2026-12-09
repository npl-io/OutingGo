import { AppError } from '../errors/AppError';
import * as categoryRepository from '../repositories/categoryRepository';
import type { AdminCategory } from '../repositories/categoryRepository';
import type { CreateCategoryInput, UpdateCategoryInput } from '../schemas/category.schema';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: string }).code === '23505'
  );
}

export async function listAllCategories(): Promise<AdminCategory[]> {
  return categoryRepository.listAllCategories();
}

export async function createCategory(
  input: CreateCategoryInput,
  actorId: number,
): Promise<AdminCategory> {
  try {
    return await categoryRepository.createCategory(input, actorId);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError('CATEGORY_EXISTS', 409, 'Category name or slug already exists');
    }
    throw error;
  }
}

export async function updateCategory(
  id: number,
  input: UpdateCategoryInput,
  actorId: number,
): Promise<AdminCategory> {
  try {
    const updated = await categoryRepository.updateCategory(id, input, actorId);
    if (!updated) {
      throw new AppError('CATEGORY_NOT_FOUND', 404, 'Category not found');
    }
    return updated;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError('CATEGORY_EXISTS', 409, 'Category name or slug already exists');
    }
    throw error;
  }
}

export async function deleteCategory(id: number, actorId: number): Promise<AdminCategory> {
  const category = await categoryRepository.deactivateCategory(id, actorId);
  if (!category) {
    throw new AppError('CATEGORY_NOT_FOUND', 404, 'Category not found');
  }
  return category;
}
