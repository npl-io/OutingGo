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

const OPENING_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

// Blank text is stored as NULL; an explicit null clears the column on update.
function nullableText(maxLength: number) {
  return z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .transform((value) => (value === '' ? null : value));
}

const timeOfDay = z.string().regex(OPENING_TIME_PATTERN, 'Must be HH:MM (24h)');

// No defaults here: a default would also fire on a partial update.
const venueFields = {
  name: z.string().trim().min(1).max(200),
  address: nullableText(500),
  district: nullableText(100),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  categoryId: z.number().int().positive(),
  priceLevel: z.number().int().min(1).max(4),
  openingTime: timeOfDay,
  closingTime: timeOfDay,
  phone: nullableText(30),
  description: nullableText(2000),
};

export const createVenueSchema = z.object({
  ...venueFields,
  address: venueFields.address.optional(),
  district: venueFields.district.optional(),
  priceLevel: venueFields.priceLevel.default(2),
  phone: venueFields.phone.optional(),
  description: venueFields.description.optional(),
});

export const updateVenueSchema = z
  .object({ ...venueFields, isActive: z.boolean() })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export const adminVenueListQuerySchema = z.object({
  ...pagination,
  q: optionalParam(filterText),
  categoryId: optionalParam(positiveIntString),
  district: optionalParam(filterText),
  isActive: optionalParam(z.enum(['true', 'false']).transform((value) => value === 'true')),
});

export type CreateVenueInput = z.output<typeof createVenueSchema>;
export type UpdateVenueInput = z.output<typeof updateVenueSchema>;
export type AdminVenueListQuery = z.output<typeof adminVenueListQuerySchema>;
export type UserListQuery = z.output<typeof userListQuerySchema>;
export type AuditLogQuery = z.output<typeof auditLogQuerySchema>;
