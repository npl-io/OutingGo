import type { ReactElement } from 'react'

export interface NoticeMessage {
  kind: 'success' | 'error'
  text: string
}

interface NoticeProps {
  notice: NoticeMessage | null
  onDismiss: () => void
}

/** Fixed to the bottom of the screen so it stays visible on long tables. */
export default function Notice({ notice, onDismiss }: NoticeProps): ReactElement | null {
  if (notice === null) return null
  const tone =
    notice.kind === 'success'
      ? 'border-green-200 bg-green-50 text-green-800'
      : 'border-red-200 bg-red-50 text-red-700'

  return (
    <div
      role={notice.kind === 'success' ? 'status' : 'alert'}
      className={`fixed inset-x-4 bottom-4 z-[1050] mx-auto flex max-w-md items-center justify-between gap-3 rounded-md border p-3 text-sm shadow-lg ${tone}`}
    >
      <span className="min-w-0 break-words">{notice.text}</span>
      <button type="button" onClick={onDismiss} className="shrink-0 font-medium underline">
        Dismiss
      </button>
    </div>
  )
}
