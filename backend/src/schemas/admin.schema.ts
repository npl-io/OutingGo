import { z } from 'zod';
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from './venue.schema';

const ROLES = ['USER', 'MODERATOR', 'ADMIN'] as const;

export type AccountRole = (typeof ROLES)[number];

// Query-string params that are present but empty ("?q=") count as absent.
function optionalParam<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === '' ? undefined : value), schema.optional());
}

const positiveIntString = z
  .string()
  .regex(/^\d+$/, 'Must be a positive integer')
  .transform((value) => Number(value))
  .refine((value) => Number.isSafeInteger(value) && value >= 1, 'Must be a positive integer');

const pagination = {
  page: optionalParam(positiveIntString).transform((value) => value ?? 1),
  limit: optionalParam(
    positiveIntString.refine(
      (value) => PAGE_SIZES.includes(value),
      `limit must be one of ${PAGE_SIZES.join(', ')}`,
    ),
  ).transform((value) => value ?? DEFAULT_PAGE_SIZE),
};

const filterText = z.string().trim().max(100);

export const userListQuerySchema = z.object({
  ...pagination,
  q: optionalParam(filterText),
  role: optionalParam(z.enum(ROLES)),
  isActive: optionalParam(z.enum(['true', 'false']).transform((value) => value === 'true')),
});

export const auditLogQuerySchema = z.object({
  ...pagination,
  action: optionalParam(filterText),
  entityType: optionalParam(filterText),
  actorId: optionalParam(positiveIntString),
});

export const userIdParamsSchema = z.object({
  id: positiveIntString,
});

export const updateRoleSchema = z.object({
  role: z.enum(ROLES),
});

export const updateStatusSchema = z.object({
  isActive: z.boolean(),
});

export type UserListQuery = z.output<typeof userListQuerySchema>;
export type AuditLogQuery = z.output<typeof auditLogQuerySchema>;
