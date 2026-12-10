import { useState } from 'react';
import type { ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listMeetups } from '../api/meetups';
import { ApiError } from '../api/types';
import type { MeetupStatus } from '../api/types';
import MeetupStatusBadge from '../components/MeetupStatusBadge';
import Pagination from '../components/Pagination';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { formatVietnamTime } from '../lib/meetupFormat';

const PAGE_SIZE = 10;
const SEARCH_DELAY_MS = 300;
const STATUS_OPTIONS: { value: MeetupStatus | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'OPEN', label: 'OPEN' },
  { value: 'CONFIRMED', label: 'CONFIRMED' },
  { value: 'COMPLETED', label: 'COMPLETED' },
  { value: 'CANCELLED', label: 'CANCELLED' },
];

const CONTROL_CLASS =
  'rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500';
const SECONDARY_BUTTON_CLASS =
  'rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 focus:outline-none focus:ring-1 focus:ring-blue-500';

export default function MeetupsPage(): ReactElement {
  const [status, setStatus] = useState<MeetupStatus | ''>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);

  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['meetups', { page, status, q }],
    queryFn: () =>
      listMeetups({
        page,
        pageSize: PAGE_SIZE,
        status: status === '' ? undefined : status,
        q: q === '' ? undefined : q,
      }),
    placeholderData: keepPreviousData,
  });

  const meetups = data?.data ?? [];
  const total = data?.meta.total ?? 0;
  const filtered = status !== '' || q !== '';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-gray-900">My meetups</h1>
        <div className="flex gap-2">
          <Link to="/meetups/join" className={SECONDARY_BUTTON_CLASS}>
            Join with code
          </Link>
          <Link
            to="/meetups/new"
            className="rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Create
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <input
          type="search"
          aria-label="Search by title"
          placeholder="Search by title"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          className={`${CONTROL_CLASS} w-full sm:w-64`}
        />
        <select
          aria-label="Status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as MeetupStatus | '');
            setPage(1);
          }}
          className={CONTROL_CLASS}
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {isPending ? (
        <p className="py-8 text-center text-gray-600">Loading…</p>
      ) : isError ? (
        <div className="rounded-lg border border-gray-200 bg-white p-6 text-center">
          <p className="text-sm text-gray-700">
            {error instanceof ApiError ? error.message : 'Something went wrong'}
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className={`mt-3 ${SECONDARY_BUTTON_CLASS}`}
          >
            Retry
          </button>
        </div>
      ) : meetups.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white p-6 text-center">
          <p className="text-sm text-gray-700">
            {filtered ? 'No meetups match your filters' : 'You have no meetups yet'}
          </p>
          {total > 0 ? (
            <button
              type="button"
              onClick={() => setPage(1)}
              className={`mt-3 ${SECONDARY_BUTTON_CLASS}`}
            >
              Go to page 1
            </button>
          ) : null}
        </div>
      ) : (
        <ul className={isFetching ? 'flex flex-col gap-3 opacity-60' : 'flex flex-col gap-3'}>
          {meetups.map((meetup) => (
            <li key={meetup.id}>
              <Link
                to={`/meetups/${meetup.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white p-4 hover:border-blue-300"
              >
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-gray-900">{meetup.title}</span>
                  <span className="text-sm text-gray-600">
                    {formatVietnamTime(meetup.meetingTime)}
                    {meetup.category ? ` · ${meetup.category.name}` : ''}
                  </span>
                </div>
                <MeetupStatusBadge status={meetup.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} />
    </div>
  );
}
