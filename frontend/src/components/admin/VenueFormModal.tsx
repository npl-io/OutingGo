import { useState } from 'react'
import type { FormEvent, ReactElement, ReactNode } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { createVenue, updateVenue } from '../../api/admin'
import type { AdminVenue } from '../../api/admin'
import { ApiError } from '../../api/types'
import { fetchCategories } from '../../api/venues'
import { errorMessage } from '../../lib/adminFormat'
import {
  BUTTON_CLASS,
  CONTROL_CLASS,
  LABEL_CLASS,
  PRIMARY_BUTTON_CLASS,
} from '../../lib/adminStyles'
import {
  toFormValues,
  toVenueChanges,
  toVenueInput,
  validateVenueForm,
} from '../../lib/adminVenueForm'
import type { VenueFormErrors, VenueFormValues } from '../../lib/adminVenueForm'
import Modal from './Modal'

interface VenueFormModalProps {
  /** null creates a new venue. */
  venue: AdminVenue | null
  onClose: () => void
  onSaved: (message: string) => void
}

interface ControlProps {
  id: string
  className: string
  'aria-invalid': true | undefined
  'aria-describedby': string | undefined
}

interface FieldProps {
  name: keyof VenueFormValues
  label: string
  error?: string
  wide?: boolean
  children: (props: ControlProps) => ReactNode
}

function Field({ name, label, error, wide, children }: FieldProps): ReactElement {
  const id = `venue-form-${name}`
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <label htmlFor={id} className={LABEL_CLASS}>
        {label}
      </label>
      {children({
        id,
        className: CONTROL_CLASS,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': error ? `${id}-error` : undefined,
      })}
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  )
}

/** Turns backend `body.<field>` details into field errors. */
function serverFieldErrors(error: unknown): VenueFormErrors {
  if (!(error instanceof ApiError)) return {}
  return Object.fromEntries(
    (error.details ?? []).map((detail) => [detail.field.replace(/^body\./, ''), detail.message]),
  )
}

export default function VenueFormModal({
  venue,
  onClose,
  onSaved,
}: VenueFormModalProps): ReactElement {
  const [values, setValues] = useState<VenueFormValues>(() => toFormValues(venue))
  const [clientErrors, setClientErrors] = useState<VenueFormErrors>({})
  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: fetchCategories,
    staleTime: Infinity,
  })

  const mutation = useMutation({
    mutationFn: async (): Promise<string> => {
      if (venue === null) {
        const created = await createVenue(toVenueInput(values))
        return `Created ${created.venue.name}.`
      }
      const changes = toVenueChanges(venue, values)
      if (Object.keys(changes).length === 0) return 'No changes to save.'
      const updated = await updateVenue(venue.id, changes)
      return `Saved ${updated.venue.name}.`
    },
    onSuccess: onSaved,
  })

  const errors: VenueFormErrors = { ...serverFieldErrors(mutation.error), ...clientErrors }

  const set = (name: keyof VenueFormValues) => (event: { target: { value: string } }) => {
    const { value } = event.target
    setValues((current) => ({ ...current, [name]: value }))
  }

  const handleSubmit = (event: FormEvent): void => {
    event.preventDefault()
    const nextErrors = validateVenueForm(values)
    setClientErrors(nextErrors)
    mutation.reset()
    if (Object.keys(nextErrors).length === 0) mutation.mutate()
  }

  const categories = categoriesQuery.data ?? []
  // /categories lists active ones only; keep an edited venue's own category selectable.
  const options =
    venue && !categories.some((category) => category.id === venue.category.id)
      ? [...categories, venue.category]
      : categories

  return (
    <Modal title={venue ? 'Edit venue' : 'New venue'} onClose={onClose}>
      <form noValidate onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field name="name" label="Name" error={errors.name} wide>
          {(props) => <input {...props} type="text" autoFocus value={values.name} onChange={set('name')} />}
        </Field>
        <Field name="address" label="Address" error={errors.address} wide>
          {(props) => <input {...props} type="text" value={values.address} onChange={set('address')} />}
        </Field>
        <Field name="district" label="District" error={errors.district}>
          {(props) => <input {...props} type="text" value={values.district} onChange={set('district')} />}
        </Field>
        <Field name="categoryId" label="Category" error={errors.categoryId}>
          {(props) => (
            <select {...props} value={values.categoryId} onChange={set('categoryId')}>
              <option value="">Select a category</option>
              {options.map((category) => (
                <option key={category.id} value={String(category.id)}>
                  {category.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field name="priceLevel" label="Price level" error={errors.priceLevel}>
          {(props) => (
            <select {...props} value={values.priceLevel} onChange={set('priceLevel')}>
              {[1, 2, 3, 4].map((level) => (
                <option key={level} value={String(level)}>
                  {'₫'.repeat(level)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field name="phone" label="Phone" error={errors.phone}>
          {(props) => <input {...props} type="tel" value={values.phone} onChange={set('phone')} />}
        </Field>
        <Field name="openingTime" label="Opening time" error={errors.openingTime}>
          {(props) => (
            <input {...props} type="time" value={values.openingTime} onChange={set('openingTime')} />
          )}
        </Field>
        <Field name="closingTime" label="Closing time" error={errors.closingTime}>
          {(props) => (
            <input {...props} type="time" value={values.closingTime} onChange={set('closingTime')} />
          )}
        </Field>
        <Field name="lat" label="Latitude" error={errors.lat}>
          {(props) => (
            <input {...props} type="text" inputMode="decimal" value={values.lat} onChange={set('lat')} />
          )}
        </Field>
        <Field name="lng" label="Longitude" error={errors.lng}>
          {(props) => (
            <input {...props} type="text" inputMode="decimal" value={values.lng} onChange={set('lng')} />
          )}
        </Field>
        <Field name="description" label="Description" error={errors.description} wide>
          {(props) => (
            <textarea {...props} rows={3} value={values.description} onChange={set('description')} />
          )}
        </Field>

        {mutation.error ? (
          <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700 sm:col-span-2">
            {errorMessage(mutation.error)}
          </p>
        ) : null}

        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" onClick={onClose} className={BUTTON_CLASS}>
            Cancel
          </button>
          <button type="submit" disabled={mutation.isPending} className={PRIMARY_BUTTON_CLASS}>
            {mutation.isPending ? 'Saving…' : 'Save venue'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
