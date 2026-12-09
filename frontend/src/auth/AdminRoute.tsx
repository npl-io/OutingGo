import type { ReactElement } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from './useAuth'

export function AdminRoute(): ReactElement {
  const { user, status } = useAuth()

  if (status === 'loading') {
    return <p className="text-sm text-gray-600">Loading...</p>
  }

  if (status !== 'authenticated' || user?.role !== 'ADMIN') {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}
