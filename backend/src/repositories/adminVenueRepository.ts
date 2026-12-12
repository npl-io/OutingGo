import type { PoolClient } from 'pg';
import { query } from '../config/db';
import type {
  AdminVenueListQuery,
  CreateVenueInput,
  UpdateVenueInput,
} from '../schemas/admin.schema';
import type { Category } from './venueRepository';

export interface AdminVenue {
  id: number;
  name: string;
  address: string | null;
  district: string | null;
  lat: number;
  lng: number;
  category: Category;
  priceLevel: number;
  openingTime: string;
  closingTime: string;
  phone: string | null;
  description: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type VenueChanges = UpdateVenueInput;

interface AdminVenueRow extends Omit<AdminVenue, 'category'> {
  categoryId: number;
  categoryName: string;
  categorySlug: string;
}

const ADMIN_VENUE_SELECT = `
  SELECT v.id, v.name, v.address, v.district, v.lat, v.lng,
         c.id AS "categoryId", c.name AS "categoryName", c.slug AS "categorySlug",
         v.price_level AS "priceLevel",
         to_char(v.opening_time, 'HH24:MI') AS "openingTime",
         to_char(v.closing_time, 'HH24:MI') AS "closingTime",
         v.phone, v.description, v.is_active AS "isActive",
         v.created_at AS "createdAt", v.updated_at AS "updatedAt"
  FROM venues v
  JOIN categories c ON c.id = v.category_id`;

// Column names and casts in UPDATE come only from this map, never from user input.
const UPDATE_COLUMNS: Record<keyof VenueChanges, { column: string; cast: string }> = {
  name: { column: 'name', cast: 'text' },
  address: { column: 'address', cast: 'text' },
  district: { column: 'district', cast: 'text' },
  lat: { column: 'lat', cast: 'numeric' },
  lng: { column: 'lng', cast: 'numeric' },
  categoryId: { column: 'category_id', cast: 'bigint' },
  priceLevel: { column: 'price_level', cast: 'smallint' },
  openingTime: { column: 'opening_time', cast: 'time' },
  closingTime: { column: 'closing_time', cast: 'time' },
  phone: { column: 'phone', cast: 'text' },
  description: { column: 'description', cast: 'text' },
  isActive: { column: 'is_active', cast: 'boolean' },
};

function toAdminVenue({
  categoryId,
  categoryName,
  categorySlug,
  ...venue
}: AdminVenueRow): AdminVenue {
  return { ...venue, category: { id: categoryId, name: categoryName, slug: categorySlug } };
}

// PostgreSQL LIKE uses backslash as the default escape character.
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export async function list(
  filters: AdminVenueListQuery,
): Promise<{ venues: AdminVenue[]; total: number }> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  const bind = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };

  if (filters.q !== undefined) {
    const pattern = bind(`%${escapeLike(filters.q)}%`);
    conditions.push(`(v.name ILIKE ${pattern}::text OR v.address ILIKE ${pattern}::text)`);
  }
  if (filters.categoryId !== undefined) {
    conditions.push(`v.category_id = ${bind(filters.categoryId)}::bigint`);
  }
  if (filters.district !== undefined) {
    conditions.push(`v.district = ${bind(filters.district)}::text`);
  }
  if (filters.isActive !== undefined) {
    conditions.push(`v.is_active = ${bind(filters.isActive)}::boolean`);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const count = await query<{ total: number }>(
    `SELECT COUNT(*) AS total FROM venues v ${where}`,
    params,
  );

  const limit = `$${params.length + 1}::int`;
  const offset = `$${params.length + 2}::bigint`;
  const rows = await query<AdminVenueRow>(
    `${ADMIN_VENUE_SELECT} ${where} ORDER BY v.id DESC LIMIT ${limit} OFFSET ${offset}`,
    [...params, filters.limit, (filters.page - 1) * filters.limit],
  );

  return { venues: rows.rows.map(toAdminVenue), total: count.rows[0]?.total ?? 0 };
}

export async function findById(client: PoolClient, id: number): Promise<AdminVenue | null> {
  const result = await client.query<AdminVenueRow>(
    `${ADMIN_VENUE_SELECT} WHERE v.id = $1::bigint`,
    [id],
  );
  const row = result.rows[0];
  return row === undefined ? null : toAdminVenue(row);
}

/**
 * Locks the row first and reads it second: a join in the locking statement could
 * lose the row if a concurrent transaction changed its category.
 */
export async function lockById(client: PoolClient, id: number): Promise<AdminVenue | null> {
  await client.query('SELECT id FROM venues WHERE id = $1::bigint FOR NO KEY UPDATE', [id]);
  return findById(client, id);
}

/** True when the category exists and is active; it cannot be deactivated until commit. */
export async function lockActiveCategory(client: PoolClient, id: number): Promise<boolean> {
  const result = await client.query(
    'SELECT id FROM categories WHERE id = $1::bigint AND is_active = TRUE FOR SHARE',
    [id],
  );
  return result.rows.length > 0;
}

export async function insert(
  client: PoolClient,
  input: CreateVenueInput,
  actorId: number,
): Promise<number> {
  const result = await client.query<{ id: number }>(
    `INSERT INTO venues
       (name, address, district, lat, lng, category_id, price_level, opening_time, closing_time,
        phone, description, created_by, updated_by)
     VALUES ($1, $2, $3, $4::numeric, $5::numeric, $6::bigint, $7::smallint, $8::time, $9::time,
             $10, $11, $12::bigint, $12::bigint)
     RETURNING id`,
    [
      input.name,
      input.address ?? null,
      input.district ?? null,
      input.lat,
      input.lng,
      input.categoryId,
      input.priceLevel,
      input.openingTime,
      input.closingTime,
      input.phone ?? null,
      input.description ?? null,
      actorId,
    ],
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new Error('Venue insert returned no row');
  }
  return row.id;
}

export async function update(
  client: PoolClient,
  id: number,
  changes: VenueChanges,
  actorId: number,
): Promise<void> {
  const params: unknown[] = [id, actorId];
  const assignments = ['updated_by = $2::bigint', 'updated_at = NOW()'];
  for (const [key, value] of Object.entries(changes)) {
    const { column, cast } = UPDATE_COLUMNS[key as keyof VenueChanges];
    params.push(value);
    assignments.push(`${column} = $${params.length}::${cast}`);
  }
  await client.query(`UPDATE venues SET ${assignments.join(', ')} WHERE id = $1::bigint`, params);
}
