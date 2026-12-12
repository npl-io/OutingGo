import { useState } from 'react'
import type { ReactElement } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { AUDIT_ACTIONS, fetchAuditLogs } from '../../api/admin'
import type { AuditLogParams } from '../../api/admin'
import { useListControls } from '../../hooks/useListControls'
import { formatDateTime, summarizeMetadata } from '../../lib/adminFormat'
import { CONTROL_CLASS, LABEL_CLASS, TD_CLASS, TH_CLASS } from '../../lib/adminStyles'
import ListResult from './ListResult'
import PageSizeSelect from './PageSizeSelect'

export default function AuditLogTab(): ReactElement {
  const { page, setPage, limit, changeLimit } = useListControls()
  const [action, setAction] = useState('')

  const params: AuditLogParams = { action, page, limit }
  const logsQuery = useQuery({
    queryKey: ['admin', 'audit-logs', params],
    queryFn: () => fetchAuditLogs(params),
    placeholderData: keepPreviousData,
  })
  const logs = logsQuery.data?.data ?? []

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="audit-action" className={LABEL_CLASS}>
            Action
          </label>
          <select
            id="audit-action"
            value={action}
            onChange={(event) => {
              setAction(event.target.value)
              setPage(1)
            }}
            className={CONTROL_CLASS}
          >
            <option value="">All actions</option>
            {AUDIT_ACTIONS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
        <PageSizeSelect id="audit-limit" value={limit} onChange={changeLimit} />
      </div>

      <ListResult
        isPending={logsQuery.isPending}
        isFetching={logsQuery.isFetching}
        error={logsQuery.error}
        onRetry={() => void logsQuery.refetch()}
        page={page}
        limit={limit}
        total={logsQuery.data?.meta.total ?? 0}
        count={logs.length}
        onPageChange={setPage}
        emptyText="No audit log entries"
      >
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-600">
            <tr>
              <th className={TH_CLASS}>Time</th>
              <th className={TH_CLASS}>Actor</th>
              <th className={TH_CLASS}>Action</th>
              <th className={TH_CLASS}>Entity</th>
              <th className={TH_CLASS}>Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {logs.map((log) => (
              <tr key={log.id}>
                <td className={`${TD_CLASS} whitespace-nowrap`}>{formatDateTime(log.createdAt)}</td>
                <td className={TD_CLASS}>{log.actor?.name ?? '—'}</td>
                <td className={TD_CLASS}>{log.action}</td>
                <td className={`${TD_CLASS} whitespace-nowrap`}>
                  {log.entityType} #{log.entityId}
                </td>
                <td className={`${TD_CLASS} min-w-48 break-words`}>
                  {summarizeMetadata(log.metadata)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ListResult>
    </section>
  )
}
