import type { PoolClient } from 'pg';
import { query } from '../config/db';
import type { AuditLogQuery } from '../schemas/admin.schema';

export type AuditAction =
  | 'USER_ROLE_CHANGED'
  | 'USER_STATUS_CHANGED'
  | 'MEETUP_CONFIRMED'
  | 'MEETUP_CANCELLED'
  | 'MEETUP_COMPLETED'
  | 'VENUE_CREATED'
  | 'VENUE_UPDATED'
  | 'VENUE_DELETED'
  | 'VENUE_RESTORED';

export interface NewAuditLog {
  actorId: number;
  action: AuditAction;
  entityType: 'USER' | 'MEETUP' | 'venue';
  entityId: number;
  /** Never put passwords, hashes, tokens or emails here. */
  metadata: Record<string, string | number | boolean | string[]>;
}

export interface AuditLog {
  id: number;
  actor: { id: number; name: string } | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

interface AuditLogRow {
  id: number;
  actor_id: number | null;
  actor_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
}

/** Takes the caller's client so the log commits or rolls back with the change itself. */
export async function insert(client: PoolClient, entry: NewAuditLog): Promise<void> {
  await client.query(
    `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
     VALUES ($1::bigint, $2, $3, $4::text, $5::jsonb)`,
    [entry.actorId, entry.action, entry.entityType, entry.entityId, JSON.stringify(entry.metadata)],
  );
}

export async function list(filters: AuditLogQuery): Promise<{ logs: AuditLog[]; total: number }> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  const bind = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };

  if (filters.action !== undefined) {
    conditions.push(`a.action = ${bind(filters.action)}::text`);
  }
  if (filters.entityType !== undefined) {
    conditions.push(`a.entity_type = ${bind(filters.entityType)}::text`);
  }
  if (filters.actorId !== undefined) {
    conditions.push(`a.actor_id = ${bind(filters.actorId)}::bigint`);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const count = await query<{ total: number }>(
    `SELECT COUNT(*) AS total FROM audit_logs a ${where}`,
    params,
  );

  const limit = `$${params.length + 1}::int`;
  const offset = `$${params.length + 2}::bigint`;
  const rows = await query<AuditLogRow>(
    `SELECT a.id, a.actor_id, u.full_name AS actor_name, a.action, a.entity_type, a.entity_id,
            a.metadata, a.created_at
     FROM audit_logs a
     LEFT JOIN users u ON u.id = a.actor_id
     ${where}
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT ${limit} OFFSET ${offset}`,
    [...params, filters.limit, (filters.page - 1) * filters.limit],
  );

  return {
    total: count.rows[0]?.total ?? 0,
    logs: rows.rows.map((row) => ({
      id: row.id,
      actor:
        row.actor_id === null || row.actor_name === null
          ? null
          : { id: row.actor_id, name: row.actor_name },
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      metadata: row.metadata,
      createdAt: row.created_at,
    })),
  };
}
