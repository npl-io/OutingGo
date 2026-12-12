import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../src/api/types'
import UsersTable from '../src/components/admin/UsersTable'

function makeUser(id: number, role: User['role']): User {
  return {
    id,
    email: `user${id}@test.com`,
    fullName: `User ${id}`,
    phone: null,
    avatarUrl: null,
    role,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  }
}

function renderTable(canManage: boolean): void {
  render(
    createElement(UsersTable, {
      users: [makeUser(1, 'ADMIN'), makeUser(2, 'USER')],
      currentUserId: 1,
      canManage,
      onRoleChange: vi.fn(),
      onStatusChange: vi.fn(),
    }),
  )
}

describe('UsersTable', () => {
  afterEach(cleanup)

  it('shows no action controls to a MODERATOR', () => {
    renderTable(false)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryAllByRole('combobox')).toHaveLength(0)
    expect(screen.getByText('user2@test.com')).toBeTruthy()
  })

  it('disables the actions on your own row only', () => {
    renderTable(true)
    const roleSelect = (email: string) =>
      screen.getByRole<HTMLSelectElement>('combobox', { name: `Role of ${email}` })
    const [ownButton, otherButton] = screen.getAllByRole<HTMLButtonElement>('button', {
      name: 'Deactivate',
    })

    expect(roleSelect('user1@test.com').disabled).toBe(true)
    expect(ownButton.disabled).toBe(true)
    expect(roleSelect('user2@test.com').disabled).toBe(false)
    expect(otherButton.disabled).toBe(false)
  })
})
