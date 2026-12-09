import { query } from '../config/db';
import type { CreateCategoryInput, UpdateCategoryInput } from '../schemas/category.schema';

export interface AdminCategory {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date;
}

interface CategoryRow {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  is_active: boolean;
  created_at: Date;
}

function toCategory(row: CategoryRow): AdminCategory {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export async function listAllCategories(): Promise<AdminCategory[]> {
  const result = await query<CategoryRow>(
    `SELECT id, name, slug, description, is_active, created_at
     FROM categories
     ORDER BY name ASC, id ASC`,
  );
  return result.rows.map(toCategory);
}

export async function findCategoryById(id: number): Promise<AdminCategory | null> {
  const result = await query<CategoryRow>(
    `SELECT id, name, slug, description, is_active, created_at
     FROM categories
     WHERE id = $1::bigint`,
    [id],
  );
  const row = result.rows[0];
  return row ? toCategory(row) : null;
}

export async function createCategory(
  input: CreateCategoryInput,
  actorId: number,
): Promise<AdminCategory> {
  const result = await query<CategoryRow>(
    `INSERT INTO categories (name, slug, description, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $4)
     RETURNING id, name, slug, description, is_active, created_at`,
    [input.name, input.slug, input.description ?? null, actorId],
  );
  return toCategory(result.rows[0]);
}

export async function updateCategory(
  id: number,
  input: UpdateCategoryInput,
  actorId: number,
): Promise<AdminCategory | null> {
  const result = await query<CategoryRow>(
    `UPDATE categories
     SET name = COALESCE($2, name),
         slug = COALESCE($3, slug),
         description = CASE WHEN $4::boolean THEN $5 ELSE description END,
         is_active = COALESCE($6, is_active),
         updated_by = $7
     WHERE id = $1::bigint
     RETURNING id, name, slug, description, is_active, created_at`,
    [
      id,
      input.name ?? null,
      input.slug ?? null,
      input.description !== undefined,
      input.description ?? null,
      input.isActive ?? null,
      actorId,
    ],
  );
  const row = result.rows[0];
  return row ? toCategory(row) : null;
}

export async function deactivateCategory(
  id: number,
  actorId: number,
): Promise<AdminCategory | null> {
  const result = await query<CategoryRow>(
    `UPDATE categories
     SET is_active = FALSE, updated_by = $2
     WHERE id = $1::bigint
     RETURNING id, name, slug, description, is_active, created_at`,
    [id, actorId],
  );
  const row = result.rows[0];
  return row ? toCategory(row) : null;
}
