import type { ReactElement, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { User } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { isStaff } from '../lib/roles'

const ROLE_BADGE_CLASS: Record<User['role'], string> = {
  ADMIN: 'bg-rose-100 text-rose-800 ring-rose-200',
  MODERATOR: 'bg-amber-100 text-amber-900 ring-amber-200',
  USER: 'bg-blue-100 text-blue-800 ring-blue-200',
}

interface QuickAction {
  to: string
  title: string
  description: string
  icon: ReactNode
  iconClass: string
}

const SVG_PROPS = {
  'aria-hidden': true,
  focusable: false,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  className: 'h-6 w-6',
} as const

const MapPinIcon = (
  <svg {...SVG_PROPS}>
    <path d="M12 21s-7-6.1-7-11.5a7 7 0 0 1 14 0C19 14.9 12 21 12 21Z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </svg>
)

const UsersIcon = (
  <svg {...SVG_PROPS}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
    <path d="M16 4.5a3.5 3.5 0 0 1 0 7" />
    <path d="M18 14a6.5 6.5 0 0 1 3.5 6" />
  </svg>
)

const PlusIcon = (
  <svg {...SVG_PROPS}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v8M8 12h8" />
  </svg>
)

const ShieldIcon = (
  <svg {...SVG_PROPS}>
    <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.3 7.5 9.5 4.3-1.2 7.5-4.9 7.5-9.5V6L12 3Z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
)

const QUICK_ACTIONS: QuickAction[] = [
  {
    to: '/venues',
    title: 'Browse venues',
    description: 'Find places to eat, drink and hang out nearby.',
    icon: MapPinIcon,
    iconClass: 'bg-blue-100 text-blue-700',
  },
  {
    to: '/meetups',
    title: 'My meetups',
    description: 'See the meetups you lead or have joined.',
    icon: UsersIcon,
    iconClass: 'bg-teal-100 text-teal-800',
  },
  {
    to: '/meetups/new',
    title: 'Create a meetup',
    description: 'Gather friends and pick the fairest place to meet.',
    icon: PlusIcon,
    iconClass: 'bg-indigo-100 text-indigo-700',
  },
]

const ADMIN_ACTION: QuickAction = {
  to: '/admin',
  title: 'Admin dashboard',
  description: 'Manage users, venues and the audit log.',
  icon: ShieldIcon,
  iconClass: 'bg-rose-100 text-rose-800',
}

function QuickActionCard({ action }: { action: QuickAction }): ReactElement {
  return (
    <Link
      to={action.to}
      className="group flex h-full min-w-0 flex-col gap-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <span className={`flex h-11 w-11 items-center justify-center rounded-lg ${action.iconClass}`}>
        {action.icon}
      </span>
      <span className="flex items-center gap-1 text-base font-semibold text-gray-900 group-hover:text-blue-700">
        {action.title}
        <span
          aria-hidden="true"
          className="transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
        >
          →
        </span>
      </span>
      <span className="text-sm text-gray-600">{action.description}</span>
    </Link>
  )
}

export default function HomePage(): ReactElement | null {
  const { user } = useAuth()

  if (!user) {
    return null
  }

  const actions = isStaff(user) ? [...QUICK_ACTIONS, ADMIN_ACTION] : QUICK_ACTIONS
  const gridClass =
    actions.length === 4
      ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4'
      : 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-2xl border border-blue-200 bg-linear-to-br from-blue-100 via-sky-50 to-teal-100 p-6 shadow-sm sm:p-8">
        <p className="text-sm font-medium text-teal-800">Good to see you again</p>
        <h1 className="mt-1 text-2xl font-bold break-words text-gray-900 sm:text-3xl">
          Welcome back, {user.fullName}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm text-gray-700">Signed in as</span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tracking-wide ring-1 ring-inset ${ROLE_BADGE_CLASS[user.role]}`}
          >
            {user.role}
          </span>
        </div>
        <p className="mt-4 max-w-prose text-sm text-gray-700 sm:text-base">
          Plan your next outing: discover venues, rally your friends and find the place that works for
          everyone.
        </p>
      </section>

      <section aria-labelledby="quick-actions-heading" className="flex flex-col gap-3">
        <h2 id="quick-actions-heading" className="text-lg font-semibold text-gray-900">
          Quick actions
        </h2>
        <div className={gridClass}>
          {actions.map((action) => (
            <QuickActionCard key={action.to} action={action} />
          ))}
        </div>
      </section>
    </div>
  )
}
