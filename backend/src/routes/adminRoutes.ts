import { Router } from 'express';
import {
  listAuditLogs,
  listUsers,
  updateUserRole,
  updateUserStatus,
} from '../controllers/adminController';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';
import { validate } from '../middlewares/validate';
import {
  auditLogQuerySchema,
  updateRoleSchema,
  updateStatusSchema,
  userIdParamsSchema,
  userListQuerySchema,
} from '../schemas/admin.schema';

export const adminRoutes = Router();

adminRoutes.get(
  '/users',
  authenticate,
  authorize('ADMIN', 'MODERATOR'),
  validate({ query: userListQuerySchema }),
  listUsers,
);
adminRoutes.patch(
  '/users/:id/role',
  authenticate,
  authorize('ADMIN'),
  validate({ params: userIdParamsSchema, body: updateRoleSchema }),
  updateUserRole,
);
adminRoutes.patch(
  '/users/:id/status',
  authenticate,
  authorize('ADMIN'),
  validate({ params: userIdParamsSchema, body: updateStatusSchema }),
  updateUserStatus,
);
adminRoutes.get(
  '/audit-logs',
  authenticate,
  authorize('ADMIN'),
  validate({ query: auditLogQuerySchema }),
  listAuditLogs,
);
