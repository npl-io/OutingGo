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
}

export interface MeetupDetails extends MeetupSummary {
  inviteCode: string;
  participants: MeetupParticipant[];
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
