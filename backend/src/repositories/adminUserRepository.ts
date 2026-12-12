import type { PoolClient } from 'pg';
import { query } from '../config/db';
import type { AccountRole, UserListQuery } from '../schemas/admin.schema';
import type { UserRecord } from './userRepository';

// password_hash is deliberately not selected anywhere in this file.
const USER_SELECT = `
  SELECT u.id, u.email, u.full_name AS "fullName", u.phone, u.avatar_url AS "avatarUrl",
         r.name AS role, u.is_active AS "isActive", u.created_at AS "createdAt"
  FROM users u
  JOIN roles r ON r.id = u.role_id`;

// PostgreSQL LIKE uses backslash as the default escape character.
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export async function list(
  filters: UserListQuery,
): Promise<{ users: UserRecord[]; total: number }> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  const bind = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };

  if (filters.q !== undefined) {
    const pattern = bind(`%${escapeLike(filters.q)}%`);
    conditions.push(`(u.full_name ILIKE ${pattern}::text OR u.email ILIKE ${pattern}::text)`);
  }
  if (filters.role !== undefined) {
    conditions.push(`r.name = ${bind(filters.role)}::text`);
  }
  if (filters.isActive !== undefined) {
    conditions.push(`u.is_active = ${bind(filters.isActive)}::boolean`);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const count = await query<{ total: number }>(
    `SELECT COUNT(*) AS total FROM users u JOIN roles r ON r.id = u.role_id ${where}`,
    params,
  );

  const limit = `$${params.length + 1}::int`;
  const offset = `$${params.length + 2}::bigint`;
  const rows = await query<UserRecord>(
    `${USER_SELECT} ${where} ORDER BY u.created_at DESC, u.id DESC LIMIT ${limit} OFFSET ${offset}`,
    [...params, filters.limit, (filters.page - 1) * filters.limit],
  );

  return { users: rows.rows, total: count.rows[0]?.total ?? 0 };
}

/**
 * Locks every active admin in id order, so concurrent admin changes queue up and
 * cannot each remove "the other" admin. NO KEY UPDATE leaves foreign-key checks free.
 */
export async function lockActiveAdminIds(client: PoolClient): Promise<number[]> {
  const result = await client.query<{ id: number }>(
    `SELECT id FROM users
     WHERE is_active = TRUE AND role_id = (SELECT id FROM roles WHERE name = 'ADMIN')
     ORDER BY id
     FOR NO KEY UPDATE`,
  );
  return result.rows.map((row) => row.id);
}

export async function lockById(client: PoolClient, id: number): Promise<UserRecord | null> {
  const result = await client.query<UserRecord>(
    `${USER_SELECT} WHERE u.id = $1::bigint FOR NO KEY UPDATE OF u`,
    [id],
  );
  return result.rows[0] ?? null;
}

export async function updateRole(
  client: PoolClient,
  id: number,
  role: AccountRole,
  actorId: number,
): Promise<void> {
  await client.query(
    `UPDATE users SET role_id = (SELECT id FROM roles WHERE name = $2), updated_by = $3::bigint
     WHERE id = $1::bigint`,
    [id, role, actorId],
  );
}

export async function updateStatus(
  client: PoolClient,
  id: number,
  isActive: boolean,
  actorId: number,
): Promise<void> {
  await client.query(
    'UPDATE users SET is_active = $2::boolean, updated_by = $3::bigint WHERE id = $1::bigint',
    [id, isActive, actorId],
  );
}
