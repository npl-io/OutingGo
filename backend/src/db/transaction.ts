import type { PoolClient } from 'pg';
import { pool } from '../config/db';

/**
 * Runs `work` inside a single transaction on one pooled client.
 * Commits on success, rolls back on any error, and always releases the client.
 */
export async function withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    // A failed ROLLBACK must not hide the original error.
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
