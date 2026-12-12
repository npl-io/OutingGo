import type { Request, Response } from 'express';
import type {
  AdminVenueListQuery,
  CreateVenueInput,
  UpdateVenueInput,
} from '../schemas/admin.schema';
import * as adminVenueService from '../services/adminVenueService';
import { callerId } from './adminController';

export async function listVenues(_req: Request, res: Response): Promise<void> {
  const query = res.locals.query as AdminVenueListQuery;
  const result = await adminVenueService.listVenues(query);
  res.status(200).json({
    data: result.venues,
    meta: { page: query.page, limit: query.limit, total: result.total },
  });
}

export async function createVenue(req: Request, res: Response): Promise<void> {
  const venue = await adminVenueService.createVenue(callerId(req), req.body as CreateVenueInput);
  res.status(201).json({ data: { venue } });
}

export async function updateVenue(req: Request, res: Response): Promise<void> {
  const venue = await adminVenueService.updateVenue(
    callerId(req),
    Number(req.params.id),
    req.body as UpdateVenueInput,
  );
  res.status(200).json({ data: { venue } });
}

export async function deleteVenue(req: Request, res: Response): Promise<void> {
  const venue = await adminVenueService.deleteVenue(callerId(req), Number(req.params.id));
  res.status(200).json({ data: { venue } });
}
