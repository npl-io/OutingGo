import { apiFetch, apiFetchPage } from './client';
import type {
  Candidate,
  CandidateList,
  CandidateMeta,
  CreateMeetupInput,
  ListMeetupsParams,
  MeetupDetails,
  MeetupSummary,
  PageMeta,
  PinnedLocation,
  UpdateMeetupInput,
  VoteResults,
  ResultsMeta,
} from './types';

export function listMeetups(
  params: ListMeetupsParams,
): Promise<{ data: MeetupSummary[]; meta: PageMeta }> {
  const search = new URLSearchParams();
  search.set('page', String(params.page));
  search.set('pageSize', String(params.pageSize));
  if (params.status) search.set('status', params.status);
  if (params.q) search.set('q', params.q);
  return apiFetchPage<MeetupSummary[]>(`/meetups?${search.toString()}`);
}

export async function createMeetup(input: CreateMeetupInput): Promise<MeetupDetails> {
  const res = await apiFetch<{ meetup: MeetupDetails }>('/meetups', {
    method: 'POST',
    body: input,
  });
  return res.meetup;
}

export async function getMeetup(id: number): Promise<MeetupDetails> {
  const res = await apiFetch<{ meetup: MeetupDetails }>(`/meetups/${id}`);
  return res.meetup;
}

export async function joinMeetup(inviteCode: string): Promise<MeetupDetails> {
  const res = await apiFetch<{ meetup: MeetupDetails }>('/meetups/join', {
    method: 'POST',
    body: { inviteCode },
  });
  return res.meetup;
}

export async function leaveMeetup(id: number): Promise<void> {
  await apiFetch<void>(`/meetups/${id}/members/me`, { method: 'DELETE' });
}

export async function removeParticipant(id: number, userId: number): Promise<void> {
  await apiFetch<void>(`/meetups/${id}/members/${userId}`, { method: 'DELETE' });
}

export async function updateMeetup(id: number, patch: UpdateMeetupInput): Promise<MeetupDetails> {
  const res = await apiFetch<{ meetup: MeetupDetails }>(`/meetups/${id}`, {
    method: 'PATCH',
    body: patch,
  });
  return res.meetup;
}

export async function savePinnedLocation(
  id: number,
  location: { lat: number; lng: number },
): Promise<PinnedLocation> {
  const res = await apiFetch<{ participant: PinnedLocation }>(`/meetups/${id}/me/location`, {
    method: 'PUT',
    body: location,
  });
  return res.participant;
}

export function recommend(id: number, input: { topN?: number } = {}): Promise<Candidate[]> {
  return apiFetch<Candidate[]>(`/meetups/${id}/recommend`, { method: 'POST', body: input });
}

export async function getCandidates(id: number): Promise<CandidateList> {
  // apiFetch drops the envelope's meta; apiFetchPage keeps it (its PageMeta type is just wrong here).
  const res = await apiFetchPage<Candidate[]>(`/meetups/${id}/candidates`);
  return { candidates: res.data, meta: res.meta as unknown as CandidateMeta };
}

export interface MemberRoute {
  userId: number;
  name: string;
  seconds: number;
  distanceM: number;
  path: [number, number][];
}

/** One route per member who has pinned a location; unpinned members are left out. */
export function getGroupRoutes(meetupId: number, venueId: number): Promise<MemberRoute[]> {
  return apiFetch<MemberRoute[]>(`/meetups/${meetupId}/routes?venueId=${venueId}`);
}

export function vote(id: number, candidateId: number): Promise<{ candidateId: number }> {
  return apiFetch<{ candidateId: number }>(`/meetups/${id}/vote`, {
    method: 'PUT',
    body: { candidateId },
  });
}

export async function getResults(id: number): Promise<VoteResults> {
  // Same envelope trick as getCandidates: meta is not page meta.
  const res = await apiFetchPage<VoteResults['candidates']>(`/meetups/${id}/results`);
  return { candidates: res.data, meta: res.meta as unknown as ResultsMeta };
}

export async function confirmMeetup(id: number, candidateId: number): Promise<MeetupDetails> {
  const res = await apiFetch<{ meetup: MeetupDetails }>(`/meetups/${id}/confirm`, {
    method: 'POST',
    body: { candidateId },
  });
  return res.meetup;
}

export async function cancelMeetup(id: number): Promise<MeetupDetails> {
  const res = await apiFetch<{ meetup: MeetupDetails }>(`/meetups/${id}/cancel`, {
    method: 'POST',
    body: {},
  });
  return res.meetup;
}

export async function completeMeetup(id: number): Promise<MeetupDetails> {
  const res = await apiFetch<{ meetup: MeetupDetails }>(`/meetups/${id}/complete`, {
    method: 'POST',
    body: {},
  });
  return res.meetup;
}
