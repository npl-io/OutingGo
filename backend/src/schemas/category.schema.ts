import { z } from 'zod';

export const categoryIdParamsSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, 'id must be a positive integer')
    .refine(
      (value) => Number.isSafeInteger(Number(value)) && Number(value) >= 1,
      'id must be a positive integer',
    ),
});

export const createCategorySchema = z.object({
  name: z.string().trim().min(2, 'name must be at least 2 characters').max(100),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9-]+$/, 'slug must contain lowercase letters, numbers, and hyphens only'),
  description: z.string().trim().max(500).optional(),
});

export const updateCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    slug: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .regex(/^[a-z0-9-]+$/, 'slug must contain lowercase letters, numbers, and hyphens only')
      .optional(),
    description: z.string().trim().max(500).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (body) => Object.values(body).some((value) => value !== undefined),
    'At least one field is required',
  );

export type CreateCategoryInput = z.output<typeof createCategorySchema>;
export type UpdateCategoryInput = z.output<typeof updateCategorySchema>;
