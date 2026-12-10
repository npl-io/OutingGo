import { apiFetch, apiFetchPage } from './client';
import type {
  CreateMeetupInput,
  ListMeetupsParams,
  MeetupDetails,
  MeetupSummary,
  PageMeta,
  UpdateMeetupInput,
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
