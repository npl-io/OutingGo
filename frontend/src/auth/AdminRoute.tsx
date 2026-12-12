import type { ReactElement } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { isStaff } from '../lib/roles'
import { useAuth } from './useAuth'

/** Client-side gate only; the backend enforces roles on every admin endpoint. */
export function AdminRoute(): ReactElement {
  const { user, status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return <div className="py-16 text-center text-gray-600">Loading…</div>
  }

  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (!isStaff(user)) {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}
