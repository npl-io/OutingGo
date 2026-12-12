import type { PoolClient } from 'pg';
import { withTransaction } from '../db/transaction';
import { AppError } from '../errors/AppError';
import * as adminUserRepository from '../repositories/adminUserRepository';
import * as auditRepository from '../repositories/auditRepository';
import type { AuditLog } from '../repositories/auditRepository';
import type { UserRecord } from '../repositories/userRepository';
import type { AccountRole, AuditLogQuery, UserListQuery } from '../schemas/admin.schema';

export function listUsers(filters: UserListQuery): Promise<{ users: UserRecord[]; total: number }> {
  return adminUserRepository.list(filters);
}

export function listAuditLogs(
  filters: AuditLogQuery,
): Promise<{ logs: AuditLog[]; total: number }> {
  return auditRepository.list(filters);
}

/**
 * Shared guards for account changes: not yourself, target exists, and the system
 * keeps at least one active admin. `apply` runs inside the same transaction.
 */
async function changeUser(
  actorId: number,
  targetId: number,
  removesAdmin: boolean,
  apply: (client: PoolClient, target: UserRecord) => Promise<UserRecord>,
): Promise<UserRecord> {
  if (actorId === targetId) {
    throw new AppError('CANNOT_MODIFY_SELF', 409, 'You cannot change your own role or status');
  }

  return withTransaction(async (client) => {
    const adminIds = await adminUserRepository.lockActiveAdminIds(client);
    const target = await adminUserRepository.lockById(client, targetId);
    if (target === null) {
      throw new AppError('USER_NOT_FOUND', 404, 'User not found');
    }
    if (removesAdmin && adminIds.length === 1 && adminIds[0] === target.id) {
      throw new AppError('LAST_ADMIN', 409, 'The last active admin cannot be removed');
    }
    return apply(client, target);
  });
}

export function changeRole(
  actorId: number,
  targetId: number,
  role: AccountRole,
): Promise<UserRecord> {
  return changeUser(actorId, targetId, role !== 'ADMIN', async (client, target) => {
    if (target.role === role) {
      return target;
    }
    await adminUserRepository.updateRole(client, targetId, role, actorId);
    await auditRepository.insert(client, {
      actorId,
      action: 'USER_ROLE_CHANGED',
      entityType: 'USER',
      entityId: targetId,
      metadata: { from: target.role, to: role },
    });
    return { ...target, role };
  });
}

export function changeStatus(
  actorId: number,
  targetId: number,
  isActive: boolean,
): Promise<UserRecord> {
  return changeUser(actorId, targetId, !isActive, async (client, target) => {
    if (target.isActive === isActive) {
      return target;
    }
    await adminUserRepository.updateStatus(client, targetId, isActive, actorId);
    await auditRepository.insert(client, {
      actorId,
      action: 'USER_STATUS_CHANGED',
      entityType: 'USER',
      entityId: targetId,
      metadata: { from: target.isActive, to: isActive },
    });
    return { ...target, isActive };
  });
}
