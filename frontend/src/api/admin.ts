import { apiFetch, apiFetchPage } from './client'
import type { User } from './types'
import type { Venue } from './venues'

export type AccountRole = User['role']

export const ACCOUNT_ROLES: readonly AccountRole[] = ['ADMIN', 'MODERATOR', 'USER']

export const AUDIT_ACTIONS = [
  'USER_ROLE_CHANGED',
  'USER_STATUS_CHANGED',
  'MEETUP_CONFIRMED',
  'MEETUP_CANCELLED',
  'MEETUP_COMPLETED',
  'VENUE_CREATED',
  'VENUE_UPDATED',
  'VENUE_DELETED',
  'VENUE_RESTORED',
] as const

/** Admin lists page with `limit`, unlike the public lists which use `pageSize`. */
export interface AdminPageMeta {
  page: number
  limit: number
  total: number
}

export interface AdminList<T> {
  data: T[]
  meta: AdminPageMeta
}

export interface AdminVenue extends Venue {
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface VenueInput {
  name: string
  address: string | null
  district: string | null
  lat: number
  lng: number
  categoryId: number
  priceLevel: number
  openingTime: string
  closingTime: string
  phone: string | null
  description: string | null
}

export interface AuditLog {
  id: number
  actor: { id: number; name: string } | null
  action: string
  entityType: string
  entityId: string
  metadata: Record<string, unknown> | null
  createdAt: string
}

export type ActiveFilter = '' | 'true' | 'false'

interface PageParams {
  page: number
  limit: number
}

export interface UserListParams extends PageParams {
  q: string
  role: AccountRole | ''
  isActive: ActiveFilter
}

export interface AdminVenueListParams extends PageParams {
  q: string
  categoryId: string
  isActive: ActiveFilter
}

export interface AuditLogParams extends PageParams {
  action: string
}

function toQuery(params: object): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== '') query.set(key, String(value))
  }
  return query.toString()
}

function fetchList<T>(path: string, params: object): Promise<AdminList<T>> {
  return apiFetchPage<T[], AdminPageMeta>(`${path}?${toQuery(params)}`)
}

export function fetchAdminUsers(params: UserListParams): Promise<AdminList<User>> {
  return fetchList<User>('/admin/users', params)
}

export function updateUserRole(id: number, role: AccountRole): Promise<{ user: User }> {
  return apiFetch(`/admin/users/${id}/role`, { method: 'PATCH', body: { role } })
}

export function updateUserStatus(id: number, isActive: boolean): Promise<{ user: User }> {
  return apiFetch(`/admin/users/${id}/status`, { method: 'PATCH', body: { isActive } })
}

export function fetchAuditLogs(params: AuditLogParams): Promise<AdminList<AuditLog>> {
  return fetchList<AuditLog>('/admin/audit-logs', params)
}

export function fetchAdminVenues(params: AdminVenueListParams): Promise<AdminList<AdminVenue>> {
  return fetchList<AdminVenue>('/admin/venues', params)
}

export function createVenue(input: VenueInput): Promise<{ venue: AdminVenue }> {
  return apiFetch('/admin/venues', { method: 'POST', body: input })
}

export function updateVenue(
  id: number,
  input: Partial<VenueInput> & { isActive?: boolean },
): Promise<{ venue: AdminVenue }> {
  return apiFetch(`/admin/venues/${id}`, { method: 'PATCH', body: input })
}

export function deleteVenue(id: number): Promise<{ venue: AdminVenue }> {
  return apiFetch(`/admin/venues/${id}`, { method: 'DELETE' })
}
