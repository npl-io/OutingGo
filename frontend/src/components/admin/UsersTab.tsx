import { useState } from 'react'
import type { ReactElement } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ACCOUNT_ROLES, fetchAdminUsers, updateUserRole, updateUserStatus } from '../../api/admin'
import type { AccountRole, ActiveFilter, UserListParams } from '../../api/admin'
import type { User } from '../../api/types'
import { useAuth } from '../../auth/useAuth'
import { useListControls } from '../../hooks/useListControls'
import { CONTROL_CLASS, LABEL_CLASS } from '../../lib/adminStyles'
import ConfirmDialog from './ConfirmDialog'
import ListResult from './ListResult'
import Notice from './Notice'
import type { NoticeMessage } from './Notice'
import PageSizeSelect from './PageSizeSelect'
import UsersTable from './UsersTable'

type UserChange =
  | { user: User; kind: 'role'; role: AccountRole }
  | { user: User; kind: 'status'; isActive: boolean }

function describe(change: UserChange): { title: string; message: string; done: string } {
  const { user } = change
  if (change.kind === 'role') {
    return {
      title: 'Change role',
      message: `Change the role of ${user.email} from ${user.role} to ${change.role}?`,
      done: `${user.email} is now ${change.role}.`,
    }
  }
  const verb = change.isActive ? 'Activate' : 'Deactivate'
  return {
    title: `${verb} account`,
    message: `${verb} the account of ${user.email}?`,
    done: `${user.email} was ${change.isActive ? 'activated' : 'deactivated'}.`,
  }
}

export default function UsersTab(): ReactElement {
  const { user: currentUser } = useAuth()
  const queryClient = useQueryClient()
  const { search, setSearch, q, page, setPage, limit, changeLimit } = useListControls()
  const [role, setRole] = useState<AccountRole | ''>('')
  const [isActive, setIsActive] = useState<ActiveFilter>('')
  const [change, setChange] = useState<UserChange | null>(null)
  const [notice, setNotice] = useState<NoticeMessage | null>(null)

  const params: UserListParams = { q, role, isActive, page, limit }
  const usersQuery = useQuery({
    queryKey: ['admin', 'users', params],
    queryFn: () => fetchAdminUsers(params),
    placeholderData: keepPreviousData,
  })

  const mutation = useMutation({
    mutationFn: (next: UserChange) =>
      next.kind === 'role'
        ? updateUserRole(next.user.id, next.role)
        : updateUserStatus(next.user.id, next.isActive),
    onSuccess: (_data, next) => {
      setChange(null)
      setNotice({ kind: 'success', text: describe(next).done })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-logs'] })
    },
  })

  const openConfirm = (next: UserChange): void => {
    mutation.reset()
    setNotice(null)
    setChange(next)
  }

  const users = usersQuery.data?.data ?? []

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="user-search" className={LABEL_CLASS}>
            Search name or email
          </label>
          <input
            id="user-search"
            type="search"
            maxLength={100}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className={CONTROL_CLASS}
          />
        </div>
        <div>
          <label htmlFor="user-role" className={LABEL_CLASS}>
            Role
          </label>
          <select
            id="user-role"
            value={role}
            onChange={(event) => {
              setRole(event.target.value as AccountRole | '')
              setPage(1)
            }}
            className={CONTROL_CLASS}
          >
            <option value="">All roles</option>
            {ACCOUNT_ROLES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="user-active" className={LABEL_CLASS}>
            Account status
          </label>
          <select
            id="user-active"
            value={isActive}
            onChange={(event) => {
              setIsActive(event.target.value as ActiveFilter)
              setPage(1)
            }}
            className={CONTROL_CLASS}
          >
            <option value="">All</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </div>
        <PageSizeSelect id="user-limit" value={limit} onChange={changeLimit} />
      </div>

      <ListResult
        isPending={usersQuery.isPending}
        isFetching={usersQuery.isFetching}
        error={usersQuery.error}
        onRetry={() => void usersQuery.refetch()}
        page={page}
        limit={limit}
        total={usersQuery.data?.meta.total ?? 0}
        count={users.length}
        onPageChange={setPage}
        emptyText="No users match your filters"
      >
        <UsersTable
          users={users}
          currentUserId={currentUser?.id ?? 0}
          canManage={currentUser?.role === 'ADMIN'}
          onRoleChange={(user, next) => openConfirm({ user, kind: 'role', role: next })}
          onStatusChange={(user) => openConfirm({ user, kind: 'status', isActive: !user.isActive })}
        />
      </ListResult>

      {change ? (
        <ConfirmDialog
          title={describe(change).title}
          message={describe(change).message}
          confirmLabel="Confirm"
          isPending={mutation.isPending}
          error={mutation.error}
          onConfirm={() => mutation.mutate(change)}
          onCancel={() => setChange(null)}
        />
      ) : null}
      <Notice notice={notice} onDismiss={() => setNotice(null)} />
    </section>
  )
}
