import { apiFetch, apiFetchPage } from './client'
import type { PageMeta } from './types'

export type MeetupStatus = 'OPEN' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED'
export type MeetupObjective = 'MIN_TOTAL' | 'MIN_SPREAD'
export type ParticipantRole = 'LEADER' | 'MEMBER'

export interface MeetupSummary {
  id: number
  title: string
  meetingTime: string
  category: { id: number; name: string } | null
  objective: MeetupObjective
  status: MeetupStatus
}

export interface MeetupParticipant {
  userId: number
  name: string
  role: ParticipantRole
  joinedAt: string
}

export interface ConfirmedVenue {
  id: number
  name: string
  address: string
  lat: number
  lng: number
}

export interface MeetupDetails extends MeetupSummary {
  inviteCode: string
  participants: MeetupParticipant[]
  confirmedVenue: ConfirmedVenue | null
  myVoteCandidateId: number | null
}

export interface CandidateView {
  rank: number
  venue: {
    id: number
    name: string
    address: string
    district: string | null
    lat: number
    lng: number
    category: { id: number; name: string }
  }
  totalSec: number
  maxSec: number
  spreadSec: number
  members: { userId: number; name: string; seconds: number }[]
}

export interface CandidateMeta {
  pinnedCount: number
  participantCount: number
}

export interface ResultCandidate {
  candidateId: number
  rank: number
  venue: { id: number; name: string; address: string; district: string | null }
  voteCount: number
  voters: { userId: number; name: string }[]
}

export interface ResultsMeta {
  participantCount: number
  votedCount: number
  myVoteCandidateId: number | null
}

export interface CreateMeetupPayload {
  title: string
  meetingTime: string
  categoryId: number
  objective?: MeetupObjective
}

export function fetchMeetups(params?: {
  status?: MeetupStatus
  categoryId?: number
  q?: string
  page?: number
}): Promise<{ data: MeetupSummary[]; meta: PageMeta }> {
  const search = new URLSearchParams()
  if (params?.status) search.set('status', params.status)
  if (params?.categoryId) search.set('categoryId', String(params.categoryId))
  if (params?.q) search.set('q', params.q)
  if (params?.page) search.set('page', String(params.page))
  const qs = search.toString()
  return apiFetchPage<MeetupSummary[]>(`/meetups${qs ? `?${qs}` : ''}`)
}

export async function createMeetup(payload: CreateMeetupPayload): Promise<MeetupDetails> {
  const res = await apiFetch<{ meetup: MeetupDetails }>('/meetups', {
    method: 'POST',
    body: payload,
  })
  return res.meetup
}

export async function joinMeetup(inviteCode: string): Promise<MeetupDetails> {
  const res = await apiFetch<{ meetup: MeetupDetails }>('/meetups/join', {
    method: 'POST',
    body: { inviteCode },
  })
  return res.meetup
}

export async function fetchMeetup(id: number): Promise<MeetupDetails> {
  const res = await apiFetch<{ meetup: MeetupDetails }>(`/meetups/${id}`)
  return res.meetup
}

export async function setMyLocation(
  meetupId: number,
  lat: number,
  lng: number,
): Promise<{ userId: number; lat: number; lng: number }> {
  const res = await apiFetch<{ participant: { userId: number; lat: number; lng: number } }>(
    `/meetups/${meetupId}/me/location`,
    { method: 'PUT', body: { lat, lng } },
  )
  return res.participant
}

export async function runRecommendation(
  meetupId: number,
  topN = 5,
): Promise<{ candidates: CandidateView[]; meta: CandidateMeta }> {
  const token = localStorage.getItem('outinggo.token')
  const response = await fetch(`/api/v1/meetups/${meetupId}/recommend`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ topN }),
  })
  const json = await response.json()
  if (!response.ok) {
    throw new Error(json.error?.message ?? 'Recommendation failed')
  }
  return { candidates: json.data, meta: json.meta }
}

export async function fetchCandidates(
  meetupId: number,
): Promise<{ candidates: CandidateView[]; meta: CandidateMeta }> {
  const token = localStorage.getItem('outinggo.token')
  const response = await fetch(`/api/v1/meetups/${meetupId}/candidates`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  const json = await response.json()
  if (!response.ok) {
    throw new Error(json.error?.message ?? 'Failed to load candidates')
  }
  return { candidates: json.data, meta: json.meta }
}

export async function voteCandidate(
  meetupId: number,
  candidateId: number,
): Promise<{ candidateId: number }> {
  return apiFetch<{ candidateId: number }>(`/meetups/${meetupId}/vote`, {
    method: 'PUT',
    body: { candidateId },
  })
}

export async function fetchResults(
  meetupId: number,
): Promise<{ candidates: ResultCandidate[]; meta: ResultsMeta }> {
  const token = localStorage.getItem('outinggo.token')
  const response = await fetch(`/api/v1/meetups/${meetupId}/results`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  const json = await response.json()
  if (!response.ok) {
    throw new Error(json.error?.message ?? 'Failed to load results')
  }
  return { candidates: json.data, meta: json.meta }
}

export async function confirmMeetup(meetupId: number, candidateId: number): Promise<MeetupDetails> {
  const res = await apiFetch<{ meetup: MeetupDetails }>(`/meetups/${meetupId}/confirm`, {
    method: 'POST',
    body: { candidateId },
  })
  return res.meetup
}

export async function cancelMeetup(meetupId: number): Promise<MeetupDetails> {
  const res = await apiFetch<{ meetup: MeetupDetails }>(`/meetups/${meetupId}/cancel`, {
    method: 'POST',
  })
  return res.meetup
}

export async function completeMeetup(meetupId: number): Promise<MeetupDetails> {
  const res = await apiFetch<{ meetup: MeetupDetails }>(`/meetups/${meetupId}/complete`, {
    method: 'POST',
  })
  return res.meetup
}
