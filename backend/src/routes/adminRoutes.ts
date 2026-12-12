import { Router } from 'express';
import {
  listAuditLogs,
  listUsers,
  updateUserRole,
  updateUserStatus,
} from '../controllers/adminController';
import {
  createVenue,
  deleteVenue,
  listVenues,
  updateVenue,
} from '../controllers/adminVenueController';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';
import { validate } from '../middlewares/validate';
import {
  adminVenueListQuerySchema,
  auditLogQuerySchema,
  createVenueSchema,
  updateRoleSchema,
  updateStatusSchema,
  updateVenueSchema,
  userIdParamsSchema,
  userListQuerySchema,
} from '../schemas/admin.schema';
import { venueIdParamsSchema } from '../schemas/venue.schema';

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
adminRoutes.get(
  '/venues',
  authenticate,
  authorize('ADMIN', 'MODERATOR'),
  validate({ query: adminVenueListQuerySchema }),
  listVenues,
);
adminRoutes.post(
  '/venues',
  authenticate,
  authorize('ADMIN', 'MODERATOR'),
  validate({ body: createVenueSchema }),
  createVenue,
);
adminRoutes.patch(
  '/venues/:id',
  authenticate,
  authorize('ADMIN', 'MODERATOR'),
  validate({ params: venueIdParamsSchema, body: updateVenueSchema }),
  updateVenue,
);
adminRoutes.delete(
  '/venues/:id',
  authenticate,
  authorize('ADMIN', 'MODERATOR'),
  validate({ params: venueIdParamsSchema }),
  deleteVenue,
);
