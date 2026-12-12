import type { ReactElement } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import AuditLogTab from '../components/admin/AuditLogTab'
import UsersTab from '../components/admin/UsersTab'
import VenuesTab from '../components/admin/VenuesTab'

const TABS = [
  { id: 'users', label: 'Users', adminOnly: false, Panel: UsersTab },
  { id: 'venues', label: 'Venues', adminOnly: false, Panel: VenuesTab },
  { id: 'audit', label: 'Audit log', adminOnly: true, Panel: AuditLogTab },
]

export default function AdminPage(): ReactElement {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()

  const tabs = TABS.filter((tab) => !tab.adminOnly || user?.role === 'ADMIN')
  // Unknown or forbidden ?tab= values fall back to the first tab.
  const active = tabs.find((tab) => tab.id === searchParams.get('tab')) ?? tabs[0]
  const { Panel } = active

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <h1 className="text-2xl font-bold text-gray-900">Admin</h1>
      <nav aria-label="Admin sections" className="flex gap-4 border-b border-gray-200">
        {tabs.map((tab) => (
          <Link
            key={tab.id}
            to={`?tab=${tab.id}`}
            aria-current={tab.id === active.id ? 'page' : undefined}
            className={
              tab.id === active.id
                ? '-mb-px border-b-2 border-blue-600 py-2 text-sm font-semibold text-blue-600'
                : '-mb-px border-b-2 border-transparent py-2 text-sm font-medium text-gray-700 hover:text-gray-900'
            }
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      <Panel />
    </div>
  )
}
