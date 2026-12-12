import type { User } from '../api/types'

/** ADMIN and MODERATOR may open the admin dashboard. */
export function isStaff(user: User | null): boolean {
  return user?.role === 'ADMIN' || user?.role === 'MODERATOR'
}
