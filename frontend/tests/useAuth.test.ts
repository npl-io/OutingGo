import { createElement } from 'react'
import type { ReactNode } from 'react'
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../src/auth/AuthContext'
import type { AuthContextValue } from '../src/auth/AuthContext'
import { useAuth } from '../src/auth/useAuth'

describe('useAuth', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('throws when called outside an AuthProvider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() => renderHook(() => useAuth())).toThrow(
      'useAuth must be used within an AuthProvider',
    )
  })

  it('returns the AuthContext value when inside a provider', () => {
    const contextValue: AuthContextValue = {
      user: {
        id: 1,
        email: 'user1@test.com',
        fullName: 'User 1',
        phone: null,
        avatarUrl: null,
        role: 'USER',
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      status: 'authenticated',
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    }

    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(AuthContext.Provider, { value: contextValue }, children)

    const { result } = renderHook(() => useAuth(), { wrapper })
    expect(result.current).toBe(contextValue)
  })
})