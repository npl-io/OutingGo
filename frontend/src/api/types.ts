export interface User {
  id: number;
  email: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  role: 'ADMIN' | 'MODERATOR' | 'USER';
  isActive: boolean;
  createdAt: string;
}

export interface ApiErrorDetails {
  field: string;
  message: string;
}

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ApiErrorDetails[];

  constructor(status: number, code: string, message: string, details?: ApiErrorDetails[]) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export type MeetupStatus = 'OPEN' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
export type MeetupObjective = 'MIN_TOTAL' | 'MIN_SPREAD';
export type ParticipantRole = 'LEADER' | 'MEMBER';

export interface MeetupSummary {
  id: number;
  title: string;
  meetingTime: string;
  category: { id: number; name: string } | null;
  objective: MeetupObjective;
  status: MeetupStatus;
}

export interface MeetupParticipant {
  userId: number;
  name: string;
  role: ParticipantRole;
  joinedAt: string;
  hasLocation: boolean;
  /** Pinned start; the API shares it with members of the same meetup only. */
  location: { lat: number; lng: number } | null;
}

export interface ConfirmedVenue {
  id: number;
  name: string;
  address: string;
  lat: number;
  lng: number;
}

export interface MeetupDetails extends MeetupSummary {
  inviteCode: string;
  participants: MeetupParticipant[];
  myLocation: { lat: number; lng: number } | null;
  confirmedVenue: ConfirmedVenue | null;
  myVoteCandidateId: number | null;
}

export interface CreateMeetupInput {
  title: string;
  meetingTime: string;
  categoryId: number;
  objective: MeetupObjective;
}

export type UpdateMeetupInput = Partial<CreateMeetupInput>;

export interface ListMeetupsParams {
  page: number;
  pageSize: number;
  status?: MeetupStatus;
  q?: string;
}

export interface PinnedLocation {
  userId: number;
  lat: number;
  lng: number;
}

export interface CandidateVenue {
  id: number;
  name: string;
  address: string;
  district: string | null;
  lat: number;
  lng: number;
  category: { id: number; name: string };
}

export interface Candidate {
  rank: number;
  venue: CandidateVenue;
  totalSec: number;
  maxSec: number;
  spreadSec: number;
  members: { userId: number; name: string; seconds: number }[];
}

export interface CandidateMeta {
  pinnedCount: number;
  participantCount: number;
}

export interface CandidateList {
  candidates: Candidate[];
  meta: CandidateMeta;
}

export interface ResultCandidate {
  candidateId: number;
  rank: number;
  venue: { id: number; name: string; address: string; district: string | null };
  voteCount: number;
  voters: { userId: number; name: string }[];
}

export interface ResultsMeta {
  participantCount: number;
  votedCount: number;
  myVoteCandidateId: number | null;
}

export interface VoteResults {
  candidates: ResultCandidate[];
  meta: ResultsMeta;
}
