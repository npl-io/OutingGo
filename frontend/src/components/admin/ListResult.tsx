import type { ReactElement, ReactNode } from 'react'
import { errorMessage } from '../../lib/adminFormat'
import { BUTTON_CLASS } from '../../lib/adminStyles'
import Pagination from '../Pagination'

interface ListResultProps {
  isPending: boolean
  isFetching: boolean
  error: unknown
  onRetry: () => void
  page: number
  limit: number
  total: number
  count: number
  onPageChange: (page: number) => void
  emptyText: string
  children: ReactNode
}

/** Loading, error and empty states, summary and pagination around an admin table. */
export default function ListResult({
  isPending,
  isFetching,
  error,
  onRetry,
  page,
  limit,
  total,
  count,
  onPageChange,
  emptyText,
  children,
}: ListResultProps): ReactElement {
  if (isPending) {
    return <p className="py-8 text-center text-sm text-gray-600">Loading…</p>
  }

  if (error) {
    return (
      <div role="alert" className="rounded-lg border border-gray-200 bg-white p-6 text-center">
        <p className="text-sm text-gray-700">{errorMessage(error)}</p>
        <button type="button" onClick={onRetry} className={`mt-3 ${BUTTON_CLASS}`}>
          Retry
        </button>
      </div>
    )
  }

  const from = (page - 1) * limit + 1

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p aria-live="polite" className="text-sm text-gray-600">
        {count > 0 ? `Showing ${from}–${from + count - 1} of ${total} results` : null}
        {isFetching ? ' Updating…' : null}
      </p>

      {count > 0 ? (
        <div className="relative overflow-x-auto rounded-lg border border-gray-200 bg-white">
          {children}
        </div>
      ) : (
        <div className="rounded-lg border border-gray-200 bg-white p-6 text-center">
          <p className="text-sm text-gray-700">{total > 0 ? 'This page has no results' : emptyText}</p>
          {total > 0 ? (
            <button type="button" onClick={() => onPageChange(1)} className={`mt-3 ${BUTTON_CLASS}`}>
              Go to page 1
            </button>
          ) : null}
        </div>
      )}

      <Pagination page={page} pageSize={limit} total={total} onChange={onPageChange} />
    </div>
  )
}
