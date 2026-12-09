import { useState } from 'react'
import type { ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { fetchCategories } from '../api/venues'
import { fetchMeetups } from '../api/meetups'
import type { MeetupStatus } from '../api/meetups'

const STATUS_BADGE: Record<MeetupStatus, string> = {
  OPEN: 'bg-green-100 text-green-800',
  CONFIRMED: 'bg-blue-100 text-blue-800',
  COMPLETED: 'bg-gray-100 text-gray-800',
  CANCELLED: 'bg-red-100 text-red-800',
}

export default function MeetupsPage(): ReactElement {
  const [status, setStatus] = useState<MeetupStatus | ''>('')
  const [categoryId, setCategoryId] = useState<string>('')
  const [q, setQ] = useState('')

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: fetchCategories,
  })

  const meetupsQuery = useQuery({
    queryKey: ['meetups', status, categoryId, q],
    queryFn: () =>
      fetchMeetups({
        status: status || undefined,
        categoryId: categoryId ? Number(categoryId) : undefined,
        q: q.trim() || undefined,
      }),
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">My Meetups</h1>
        <div className="flex gap-2">
          <Link
            to="/meetups/join"
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Join by Code
          </Link>
          <Link
            to="/meetups/new"
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Create Meetup
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-3">
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search meetups..."
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as MeetupStatus | '')}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          <option value="OPEN">OPEN</option>
          <option value="CONFIRMED">CONFIRMED</option>
          <option value="COMPLETED">COMPLETED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        >
          <option value="">All categories</option>
          {categoriesQuery.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {meetupsQuery.isLoading ? (
        <p className="text-sm text-gray-600">Loading meetups...</p>
      ) : meetupsQuery.isError ? (
        <p className="text-sm text-red-600">Failed to load meetups.</p>
      ) : meetupsQuery.data?.data.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-sm text-gray-600">
          No meetups found. Create one or join using an invite code.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {meetupsQuery.data?.data.map((m) => (
            <Link
              key={m.id}
              to={`/meetups/${m.id}`}
              className="block rounded-lg border border-gray-200 bg-white p-4 shadow-sm transition hover:border-blue-400"
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-lg font-semibold text-gray-900">{m.title}</h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGE[m.status]}`}
                >
                  {m.status}
                </span>
              </div>
              <p className="mt-2 text-sm text-gray-600">
                Time: {new Date(m.meetingTime).toLocaleString()}
              </p>
              <p className="mt-1 text-sm text-gray-600">
                Category: {m.category?.name ?? 'Any'} · Objective: {m.objective}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
