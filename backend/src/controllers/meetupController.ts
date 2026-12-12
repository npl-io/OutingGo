import type { Request, Response } from 'express';
import { AppError } from '../errors/AppError';
import type {
  CreateMeetupInput,
  JoinMeetupInput,
  MeetupListQuery,
  RecommendInput,
  SetLocationInput,
  VoteInput,
  UpdateMeetupInput,
  MeetupRouteQuery,
} from '../schemas/meetup.schema';
import * as meetupService from '../services/meetupService';
import * as workflowService from '../services/meetupWorkflowService';
import * as recommendationService from '../services/recommendationService';

function requireUserId(req: Request): number {
  const userId = req.user?.id;
  if (userId === undefined) {
    throw new AppError('UNAUTHENTICATED', 401, 'Authentication required');
  }
  return userId;
}

export async function createMeetup(req: Request, res: Response): Promise<void> {
  const meetup = await meetupService.createMeetup(
    requireUserId(req),
    req.body as CreateMeetupInput,
  );
  res.status(201).json({ data: { meetup } });
}

export async function listMeetups(req: Request, res: Response): Promise<void> {
  const query = res.locals.query as MeetupListQuery;
  const result = await meetupService.listMeetups(requireUserId(req), query);
  res.status(200).json({
    data: result.meetups,
    meta: { page: query.page, pageSize: query.pageSize, total: result.total },
  });
}

export async function getMeetup(req: Request, res: Response): Promise<void> {
  const meetup = await meetupService.getMeetup(Number(req.params.id), requireUserId(req));
  res.status(200).json({ data: { meetup } });
}

export async function updateMeetup(req: Request, res: Response): Promise<void> {
  const meetup = await meetupService.updateMeetup(
    Number(req.params.id),
    requireUserId(req),
    req.body as UpdateMeetupInput,
  );
  res.status(200).json({ data: { meetup } });
}

export async function joinMeetup(req: Request, res: Response): Promise<void> {
  const body = req.body as JoinMeetupInput;
  const meetup = await meetupService.joinMeetup(requireUserId(req), body.inviteCode);
  res.status(200).json({ data: { meetup } });
}

export async function leaveMeetup(req: Request, res: Response): Promise<void> {
  await meetupService.leaveMeetup(Number(req.params.id), requireUserId(req));
  res.status(204).end();
}

export async function removeParticipant(req: Request, res: Response): Promise<void> {
  await meetupService.removeParticipant(
    Number(req.params.id),
    requireUserId(req),
    Number(req.params.userId),
  );
  res.status(204).end();
}

export async function setLocation(req: Request, res: Response): Promise<void> {
  const participant = await recommendationService.setLocation(
    Number(req.params.id),
    requireUserId(req),
    req.body as SetLocationInput,
  );
  res.status(200).json({ data: { participant } });
}

export async function recommend(req: Request, res: Response): Promise<void> {
  const { candidates, stats, pinnedCount, participantCount } =
    await recommendationService.runRecommendation(
      Number(req.params.id),
      requireUserId(req),
      req.body as RecommendInput,
    );
  res.status(201).json({ data: candidates, meta: { pinnedCount, participantCount, stats } });
}

export async function getCandidates(req: Request, res: Response): Promise<void> {
  const { candidates, pinnedCount, participantCount } = await recommendationService.getCandidates(
    Number(req.params.id),
    requireUserId(req),
  );
  res.status(200).json({ data: candidates, meta: { pinnedCount, participantCount } });
}

export async function getRoute(req: Request, res: Response): Promise<void> {
  const query = res.locals.query as MeetupRouteQuery;
  const route = await recommendationService.getRoute(
    Number(req.params.id),
    requireUserId(req),
    query.venueId,
  );
  res.status(200).json({ data: route });
}

export async function getGroupRoutes(req: Request, res: Response): Promise<void> {
  const query = res.locals.query as MeetupRouteQuery;
  const { venueId, routes } = await recommendationService.getGroupRoutes(
    Number(req.params.id),
    requireUserId(req),
    query.venueId,
  );
  res.status(200).json({ data: routes, meta: { venueId } });
}

export async function vote(req: Request, res: Response): Promise<void> {
  const body = req.body as VoteInput;
  const data = await workflowService.vote(
    Number(req.params.id),
    requireUserId(req),
    body.candidateId,
  );
  res.status(200).json({ data });
}

export async function getResults(req: Request, res: Response): Promise<void> {
  const { candidates, ...meta } = await workflowService.getResults(
    Number(req.params.id),
    requireUserId(req),
  );
  res.status(200).json({ data: candidates, meta });
}

export async function confirmMeetup(req: Request, res: Response): Promise<void> {
  const body = req.body as VoteInput;
  const meetup = await workflowService.confirm(
    Number(req.params.id),
    requireUserId(req),
    body.candidateId,
  );
  res.status(200).json({ data: { meetup } });
}

export async function cancelMeetup(req: Request, res: Response): Promise<void> {
  const meetup = await workflowService.cancel(Number(req.params.id), requireUserId(req));
  res.status(200).json({ data: { meetup } });
}

export async function completeMeetup(req: Request, res: Response): Promise<void> {
  const meetup = await workflowService.complete(Number(req.params.id), requireUserId(req));
  res.status(200).json({ data: { meetup } });
}
