import type { PoolClient } from 'pg';
import { withTransaction } from '../db/transaction';
import { AppError } from '../errors/AppError';
import * as adminVenueRepository from '../repositories/adminVenueRepository';
import type { AdminVenue, VenueChanges } from '../repositories/adminVenueRepository';
import * as auditRepository from '../repositories/auditRepository';
import type { AuditAction } from '../repositories/auditRepository';
import type {
  AdminVenueListQuery,
  CreateVenueInput,
  UpdateVenueInput,
} from '../schemas/admin.schema';

export function listVenues(
  filters: AdminVenueListQuery,
): Promise<{ venues: AdminVenue[]; total: number }> {
  return adminVenueRepository.list(filters);
}

async function requireActiveCategory(client: PoolClient, categoryId: number): Promise<void> {
  if (!(await adminVenueRepository.lockActiveCategory(client, categoryId))) {
    throw new AppError('VALIDATION_ERROR', 422, 'Invalid input', [
      { field: 'body.categoryId', message: 'categoryId must be an active category' },
    ]);
  }
}

/** Locks the venue row until commit, so concurrent changes are audited once each. */
async function lockVenueOrThrow(client: PoolClient, id: number): Promise<AdminVenue> {
  const venue = await adminVenueRepository.lockById(client, id);
  if (venue === null) {
    throw new AppError('VENUE_NOT_FOUND', 404, 'Venue not found');
  }
  return venue;
}

async function reload(client: PoolClient, id: number): Promise<AdminVenue> {
  const venue = await adminVenueRepository.findById(client, id);
  if (venue === null) {
    throw new Error(`Venue ${id} disappeared inside its own transaction`);
  }
  return venue;
}

function audit(
  client: PoolClient,
  actorId: number,
  action: AuditAction,
  venueId: number,
  metadata: Record<string, string[]> = {},
): Promise<void> {
  return auditRepository.insert(client, {
    actorId,
    action,
    entityType: 'venue',
    entityId: venueId,
    metadata,
  });
}

// lat and lng are stored as DECIMAL(10, 7).
function sameCoordinate(a: number, b: number): boolean {
  return a.toFixed(7) === b.toFixed(7);
}

/** The requested fields that differ from the stored venue. */
function changedFields(venue: AdminVenue, input: UpdateVenueInput): VenueChanges {
  const current: Record<keyof VenueChanges, unknown> = {
    name: venue.name,
    address: venue.address,
    district: venue.district,
    lat: venue.lat,
    lng: venue.lng,
    categoryId: venue.category.id,
    priceLevel: venue.priceLevel,
    openingTime: venue.openingTime,
    closingTime: venue.closingTime,
    phone: venue.phone,
    description: venue.description,
    isActive: venue.isActive,
  };
  const entries = Object.entries(input).filter(([key, value]) => {
    if (value === undefined) {
      return false;
    }
    if (key === 'lat' || key === 'lng') {
      return !sameCoordinate(venue[key], value as number);
    }
    return current[key as keyof VenueChanges] !== value;
  });
  return Object.fromEntries(entries) as VenueChanges;
}

export function createVenue(actorId: number, input: CreateVenueInput): Promise<AdminVenue> {
  return withTransaction(async (client) => {
    await requireActiveCategory(client, input.categoryId);
    const id = await adminVenueRepository.insert(client, input, actorId);
    await audit(client, actorId, 'VENUE_CREATED', id);
    return reload(client, id);
  });
}

export function updateVenue(
  actorId: number,
  venueId: number,
  input: UpdateVenueInput,
): Promise<AdminVenue> {
  return withTransaction(async (client) => {
    const venue = await lockVenueOrThrow(client, venueId);
    if (input.categoryId !== undefined) {
      await requireActiveCategory(client, input.categoryId);
    }

    const changes = changedFields(venue, input);
    if (Object.keys(changes).length === 0) {
      return venue;
    }
    await adminVenueRepository.update(client, venueId, changes, actorId);

    const fields = Object.keys(changes).filter((field) => field !== 'isActive');
    if (fields.length > 0) {
      await audit(client, actorId, 'VENUE_UPDATED', venueId, { fields });
    }
    if (changes.isActive !== undefined) {
      const action = changes.isActive ? 'VENUE_RESTORED' : 'VENUE_DELETED';
      await audit(client, actorId, action, venueId);
    }
    return reload(client, venueId);
  });
}

/** Soft delete: the row stays, because meetups and reviews reference it. */
export function deleteVenue(actorId: number, venueId: number): Promise<AdminVenue> {
  return withTransaction(async (client) => {
    const venue = await lockVenueOrThrow(client, venueId);
    if (!venue.isActive) {
      return venue;
    }
    await adminVenueRepository.update(client, venueId, { isActive: false }, actorId);
    await audit(client, actorId, 'VENUE_DELETED', venueId);
    return reload(client, venueId);
  });
}
