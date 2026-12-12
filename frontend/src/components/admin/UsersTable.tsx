import type { ReactElement } from 'react'
import { ACCOUNT_ROLES } from '../../api/admin'
import type { AccountRole } from '../../api/admin'
import type { User } from '../../api/types'
import { formatDateTime } from '../../lib/adminFormat'
import { BUTTON_CLASS, CONTROL_CLASS, TD_CLASS, TH_CLASS } from '../../lib/adminStyles'

interface UsersTableProps {
  users: User[]
  currentUserId: number
  /** Only ADMIN gets action controls; MODERATOR sees a read-only table. */
  canManage: boolean
  onRoleChange: (user: User, role: AccountRole) => void
  onStatusChange: (user: User) => void
}

export default function UsersTable({
  users,
  currentUserId,
  canManage,
  onRoleChange,
  onStatusChange,
}: UsersTableProps): ReactElement {
  return (
    <table className="w-full text-left text-sm">
      <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-600">
        <tr>
          <th className={TH_CLASS}>Name</th>
          <th className={TH_CLASS}>Email</th>
          <th className={TH_CLASS}>Role</th>
          <th className={TH_CLASS}>Status</th>
          <th className={TH_CLASS}>Created</th>
          {canManage ? <th className={TH_CLASS}>Actions</th> : null}
        </tr>
      </thead>
      <tbody className="divide-y divide-gray-200">
        {users.map((user) => {
          const isSelf = user.id === currentUserId
          const selfHint = isSelf ? 'You cannot change your own account' : undefined
          return (
            <tr key={user.id}>
              <td className={`${TD_CLASS} font-medium text-gray-900`}>
                {user.fullName}
                {isSelf ? <span className="ml-1 font-normal text-gray-500">(you)</span> : null}
              </td>
              <td className={TD_CLASS}>{user.email}</td>
              <td className={TD_CLASS}>
                {canManage ? (
                  <select
                    aria-label={`Role of ${user.email}`}
                    title={selfHint}
                    value={user.role}
                    disabled={isSelf}
                    onChange={(event) => onRoleChange(user, event.target.value as AccountRole)}
                    className={`${CONTROL_CLASS} min-w-36`}
                  >
                    {ACCOUNT_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                ) : (
                  user.role
                )}
              </td>
              <td className={TD_CLASS}>{user.isActive ? 'Active' : 'Inactive'}</td>
              <td className={`${TD_CLASS} whitespace-nowrap`}>{formatDateTime(user.createdAt)}</td>
              {canManage ? (
                <td className={TD_CLASS}>
                  <button
                    type="button"
                    title={selfHint}
                    disabled={isSelf}
                    onClick={() => onStatusChange(user)}
                    className={BUTTON_CLASS}
                  >
                    {user.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              ) : null}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
