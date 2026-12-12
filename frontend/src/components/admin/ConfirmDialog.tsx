import type { ReactElement } from 'react'
import { errorMessage } from '../../lib/adminFormat'
import { BUTTON_CLASS, PRIMARY_BUTTON_CLASS } from '../../lib/adminStyles'
import Modal from './Modal'

interface ConfirmDialogProps {
  title: string
  message: string
  confirmLabel: string
  isPending: boolean
  error: unknown
  onConfirm: () => void
  onCancel: () => void
}

export default function ConfirmDialog({
  title,
  message,
  confirmLabel,
  isPending,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps): ReactElement {
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="break-words text-sm text-gray-700">{message}</p>
      {error ? (
        <p role="alert" className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : null}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" autoFocus onClick={onCancel} className={BUTTON_CLASS}>
          Cancel
        </button>
        <button type="button" onClick={onConfirm} disabled={isPending} className={PRIMARY_BUTTON_CLASS}>
          {isPending ? 'Saving…' : confirmLabel}
        </button>
      </div>
    </Modal>
  )
}
