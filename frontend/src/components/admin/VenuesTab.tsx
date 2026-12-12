import { useState } from 'react'
import type { ReactElement } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { deleteVenue, fetchAdminVenues, updateVenue } from '../../api/admin'
import type { ActiveFilter, AdminVenue, AdminVenueListParams } from '../../api/admin'
import { fetchCategories } from '../../api/venues'
import { useListControls } from '../../hooks/useListControls'
import { errorMessage } from '../../lib/adminFormat'
import {
  BUTTON_CLASS,
  CONTROL_CLASS,
  LABEL_CLASS,
  PRIMARY_BUTTON_CLASS,
  TD_CLASS,
  TH_CLASS,
} from '../../lib/adminStyles'
import ConfirmDialog from './ConfirmDialog'
import ListResult from './ListResult'
import Notice from './Notice'
import type { NoticeMessage } from './Notice'
import PageSizeSelect from './PageSizeSelect'
import VenueFormModal from './VenueFormModal'

export default function VenuesTab(): ReactElement {
  const queryClient = useQueryClient()
  const { search, setSearch, q, page, setPage, limit, changeLimit } = useListControls()
  const [categoryId, setCategoryId] = useState('')
  const [isActive, setIsActive] = useState<ActiveFilter>('')
  /** undefined: closed; null: new venue; otherwise the venue being edited. */
  const [editing, setEditing] = useState<AdminVenue | null | undefined>(undefined)
  const [deleting, setDeleting] = useState<AdminVenue | null>(null)
  const [notice, setNotice] = useState<NoticeMessage | null>(null)

  const params: AdminVenueListParams = { q, categoryId, isActive, page, limit }
  const venuesQuery = useQuery({
    queryKey: ['admin', 'venues', params],
    queryFn: () => fetchAdminVenues(params),
    placeholderData: keepPreviousData,
  })
  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: fetchCategories,
    staleTime: Infinity,
  })

  const succeed = (text: string): void => {
    setNotice({ kind: 'success', text })
    for (const queryKey of [['admin', 'venues'], ['admin', 'audit-logs'], ['venues'], ['districts']]) {
      void queryClient.invalidateQueries({ queryKey })
    }
  }

  const deleteMutation = useMutation({
    mutationFn: (venue: AdminVenue) => deleteVenue(venue.id),
    onSuccess: (_data, venue) => {
      setDeleting(null)
      succeed(`Deleted ${venue.name}.`)
    },
  })

  const restoreMutation = useMutation({
    mutationFn: (venue: AdminVenue) => updateVenue(venue.id, { isActive: true }),
    onSuccess: (_data, venue) => succeed(`Restored ${venue.name}.`),
    onError: (error) => setNotice({ kind: 'error', text: errorMessage(error) }),
  })

  const openForm = (venue: AdminVenue | null): void => {
    setNotice(null)
    setEditing(venue)
  }

  const venues = venuesQuery.data?.data ?? []

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div>
        <button type="button" onClick={() => openForm(null)} className={PRIMARY_BUTTON_CLASS}>
          New venue
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="admin-venue-search" className={LABEL_CLASS}>
            Search name or address
          </label>
          <input
            id="admin-venue-search"
            type="search"
            maxLength={100}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className={CONTROL_CLASS}
          />
        </div>
        <div>
          <label htmlFor="admin-venue-category" className={LABEL_CLASS}>
            Category
          </label>
          <select
            id="admin-venue-category"
            value={categoryId}
            onChange={(event) => {
              setCategoryId(event.target.value)
              setPage(1)
            }}
            className={CONTROL_CLASS}
          >
            <option value="">All categories</option>
            {categoriesQuery.data?.map((category) => (
              <option key={category.id} value={String(category.id)}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="admin-venue-status" className={LABEL_CLASS}>
            Venue status
          </label>
          <select
            id="admin-venue-status"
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
        <PageSizeSelect id="admin-venue-limit" value={limit} onChange={changeLimit} />
      </div>

      <ListResult
        isPending={venuesQuery.isPending}
        isFetching={venuesQuery.isFetching}
        error={venuesQuery.error}
        onRetry={() => void venuesQuery.refetch()}
        page={page}
        limit={limit}
        total={venuesQuery.data?.meta.total ?? 0}
        count={venues.length}
        onPageChange={setPage}
        emptyText="No venues match your filters"
      >
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-600">
            <tr>
              <th className={TH_CLASS}>Name</th>
              <th className={TH_CLASS}>Category</th>
              <th className={TH_CLASS}>District</th>
              <th className={TH_CLASS}>Price</th>
              <th className={TH_CLASS}>Hours</th>
              <th className={TH_CLASS}>Status</th>
              <th className={TH_CLASS}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {venues.map((venue) => {
              // Dim the data cells only, so Restore stays clearly clickable.
              const cell = venue.isActive ? TD_CLASS : `${TD_CLASS} opacity-50`
              return (
                <tr key={venue.id} className={venue.isActive ? undefined : 'bg-gray-50'}>
                  <td className={`${cell} min-w-40 font-medium text-gray-900`}>{venue.name}</td>
                  <td className={cell}>{venue.category.name}</td>
                  <td className={cell}>{venue.district ?? '—'}</td>
                  <td className={cell}>{'₫'.repeat(venue.priceLevel)}</td>
                  <td className={`${cell} whitespace-nowrap`}>
                    {venue.openingTime.slice(0, 5)}–{venue.closingTime.slice(0, 5)}
                  </td>
                  <td className={cell}>{venue.isActive ? 'Active' : 'Inactive'}</td>
                  <td className={TD_CLASS}>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => openForm(venue)} className={BUTTON_CLASS}>
                        Edit
                      </button>
                      {venue.isActive ? (
                        <button
                          type="button"
                          onClick={() => {
                            deleteMutation.reset()
                            setNotice(null)
                            setDeleting(venue)
                          }}
                          className={BUTTON_CLASS}
                        >
                          Delete
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={restoreMutation.isPending}
                          onClick={() => restoreMutation.mutate(venue)}
                          className={BUTTON_CLASS}
                        >
                          Restore
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </ListResult>

      {editing !== undefined ? (
        <VenueFormModal
          venue={editing}
          onClose={() => setEditing(undefined)}
          onSaved={(message) => {
            setEditing(undefined)
            succeed(message)
          }}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title="Delete venue"
          message={`Delete ${deleting.name}? It will be hidden from users and can be restored later.`}
          confirmLabel="Delete venue"
          isPending={deleteMutation.isPending}
          error={deleteMutation.error}
          onConfirm={() => deleteMutation.mutate(deleting)}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
      <Notice notice={notice} onDismiss={() => setNotice(null)} />
    </section>
  )
}
