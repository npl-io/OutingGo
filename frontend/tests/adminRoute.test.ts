import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../src/api/types'
import { AdminRoute } from '../src/auth/AdminRoute'
import { AuthContext } from '../src/auth/AuthContext'
import type { AuthContextValue } from '../src/auth/AuthContext'

function renderAt(role: User['role'] | null): void {
  const user: User | null = role && {
    id: 1,
    email: 'user1@test.com',
    fullName: 'User 1',
    phone: null,
    avatarUrl: null,
    role,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  }
  const value: AuthContextValue = {
    user,
    status: user ? 'authenticated' : 'anonymous',
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  }
  const page = (text: string) => createElement('p', null, text)
  const routes = createElement(
    Routes,
    null,
    createElement(
      Route,
      { element: createElement(AdminRoute) },
      createElement(Route, { path: '/admin', element: page('Dashboard') }),
    ),
    createElement(Route, { path: '/', element: page('Home') }),
    createElement(Route, { path: '/login', element: page('Login page') }),
  )
  render(
    createElement(
      AuthContext.Provider,
      { value },
      createElement(MemoryRouter, { initialEntries: ['/admin'] }, routes),
    ),
  )
}

describe('AdminRoute', () => {
  afterEach(cleanup)

  it.each(['ADMIN', 'MODERATOR'] as const)('allows %s', (role) => {
    renderAt(role)
    expect(screen.getByText('Dashboard')).toBeTruthy()
  })

  it('redirects USER to the home page', () => {
    renderAt('USER')
    expect(screen.queryByText('Dashboard')).toBeNull()
    expect(screen.getByText('Home')).toBeTruthy()
  })

  it('redirects anonymous visitors to login', () => {
    renderAt(null)
    expect(screen.queryByText('Dashboard')).toBeNull()
    expect(screen.getByText('Login page')).toBeTruthy()
  })
})
