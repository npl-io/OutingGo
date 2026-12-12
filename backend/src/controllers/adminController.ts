import type { Request, Response } from 'express';
import { AppError } from '../errors/AppError';
import type { AccountRole, AuditLogQuery, UserListQuery } from '../schemas/admin.schema';
import * as adminService from '../services/adminService';

export function callerId(req: Request): number {
  if (req.user === undefined) {
    throw new AppError('UNAUTHENTICATED', 401, 'Authentication required');
  }
  return req.user.id;
}

export async function listUsers(_req: Request, res: Response): Promise<void> {
  const query = res.locals.query as UserListQuery;
  const result = await adminService.listUsers(query);
  res.status(200).json({
    data: result.users,
    meta: { page: query.page, limit: query.limit, total: result.total },
  });
}

export async function updateUserRole(req: Request, res: Response): Promise<void> {
  const { role } = req.body as { role: AccountRole };
  const user = await adminService.changeRole(callerId(req), Number(req.params.id), role);
  res.status(200).json({ data: { user } });
}

export async function updateUserStatus(req: Request, res: Response): Promise<void> {
  const { isActive } = req.body as { isActive: boolean };
  const user = await adminService.changeStatus(callerId(req), Number(req.params.id), isActive);
  res.status(200).json({ data: { user } });
}

export async function listAuditLogs(_req: Request, res: Response): Promise<void> {
  const query = res.locals.query as AuditLogQuery;
  const result = await adminService.listAuditLogs(query);
  res.status(200).json({
    data: result.logs,
    meta: { page: query.page, limit: query.limit, total: result.total },
  });
}
