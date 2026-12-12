import type { AdminVenue, VenueInput } from '../api/admin'

export interface VenueFormValues {
  name: string
  address: string
  district: string
  categoryId: string
  priceLevel: string
  openingTime: string
  closingTime: string
  lat: string
  lng: string
  phone: string
  description: string
}

export type VenueFormErrors = Partial<Record<keyof VenueFormValues, string>>

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

export function toFormValues(venue: AdminVenue | null): VenueFormValues {
  return {
    name: venue?.name ?? '',
    address: venue?.address ?? '',
    district: venue?.district ?? '',
    categoryId: venue ? String(venue.category.id) : '',
    priceLevel: String(venue?.priceLevel ?? 2),
    openingTime: venue?.openingTime.slice(0, 5) ?? '',
    closingTime: venue?.closingTime.slice(0, 5) ?? '',
    lat: venue ? String(venue.lat) : '',
    lng: venue ? String(venue.lng) : '',
    phone: venue?.phone ?? '',
    description: venue?.description ?? '',
  }
}

function coordinateError(value: string, label: string, limit: number): string | undefined {
  if (value.trim() === '') return `${label} is required`
  const number = Number(value)
  if (!Number.isFinite(number) || Math.abs(number) > limit) {
    return `${label} must be a number from -${limit} to ${limit}`
  }
  return undefined
}

/** Mirrors the backend venue schema (see docs/API.md, "Admin venues"). */
export function validateVenueForm(values: VenueFormValues): VenueFormErrors {
  const errors: VenueFormErrors = {}
  const name = values.name.trim()
  if (name === '') errors.name = 'Name is required'
  else if (name.length > 200) errors.name = 'Name must be at most 200 characters'

  const maxLengths = [
    ['address', 'Address', 500],
    ['district', 'District', 100],
    ['phone', 'Phone', 30],
    ['description', 'Description', 2000],
  ] as const
  for (const [field, label, max] of maxLengths) {
    if (values[field].trim().length > max) {
      errors[field] = `${label} must be at most ${max} characters`
    }
  }

  if (values.categoryId === '') errors.categoryId = 'Category is required'
  if (!['1', '2', '3', '4'].includes(values.priceLevel)) {
    errors.priceLevel = 'Price level must be from 1 to 4'
  }
  if (!TIME_PATTERN.test(values.openingTime)) errors.openingTime = 'Opening time is required (HH:MM)'
  if (!TIME_PATTERN.test(values.closingTime)) errors.closingTime = 'Closing time is required (HH:MM)'

  const lat = coordinateError(values.lat, 'Latitude', 90)
  if (lat) errors.lat = lat
  const lng = coordinateError(values.lng, 'Longitude', 180)
  if (lng) errors.lng = lng

  return errors
}

export function toVenueInput(values: VenueFormValues): VenueInput {
  return {
    name: values.name.trim(),
    address: values.address.trim() || null,
    district: values.district.trim() || null,
    lat: Number(values.lat),
    lng: Number(values.lng),
    categoryId: Number(values.categoryId),
    priceLevel: Number(values.priceLevel),
    openingTime: values.openingTime,
    closingTime: values.closingTime,
    phone: values.phone.trim() || null,
    description: values.description.trim() || null,
  }
}

/**
 * Only the edited fields, so an untouched inactive category is not re-validated
 * (and rejected) by the backend.
 */
export function toVenueChanges(venue: AdminVenue, values: VenueFormValues): Partial<VenueInput> {
  const before = toVenueInput(toFormValues(venue))
  const after = toVenueInput(values)
  return Object.fromEntries(
    Object.entries(after).filter(([key, value]) => before[key as keyof VenueInput] !== value),
  )
}
