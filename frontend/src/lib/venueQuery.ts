export const PAGE_SIZES = [10, 20, 50, 100] as const
export const DEFAULT_PAGE_SIZE = 20

export const DEFAULT_SORT = 'name:asc'

/** Everything the venues API accepts. */
export interface VenueFilters {
  q: string
  categoryId: number | null
  district: string
  priceLevel: number | null
  openAt: string
  sort: string
  page: number
  pageSize: number
}

/** The filters the venues page keeps in its URL. Sort, price and page size are fixed. */
export type VenueUrlState = Pick<VenueFilters, 'q' | 'categoryId' | 'district' | 'openAt' | 'page'>

const OPEN_AT_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

/** Reads the venues page state from a URL. Unknown params (including old sort, priceLevel and pageSize) are ignored. */
export function parseVenueUrlState(params: URLSearchParams): VenueUrlState {
  const q = (params.get('q') ?? '').trim().slice(0, 100)

  const categoryIdRaw = Number(params.get('categoryId'))
  const categoryId = Number.isInteger(categoryIdRaw) && categoryIdRaw > 0 ? categoryIdRaw : null

  const district = params.get('district') ?? ''

  const openAtRaw = params.get('openAt') ?? ''
  const openAt = OPEN_AT_PATTERN.test(openAtRaw) ? openAtRaw : ''

  const pageRaw = Number(params.get('page'))
  const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1

  return { q, categoryId, district, openAt, page }
}

/** Writes the venues page state to URL params, leaving out defaults. */
export function toVenueUrlParams(state: VenueUrlState): URLSearchParams {
  const params = new URLSearchParams()
  if (state.q !== '') params.set('q', state.q)
  if (state.categoryId !== null) params.set('categoryId', String(state.categoryId))
  if (state.district !== '') params.set('district', state.district)
  if (state.openAt !== '') params.set('openAt', state.openAt)
  if (state.page !== 1) params.set('page', String(state.page))
  return params
}

/** The API filters for the venues page: its URL state with the default sort, any price and the default page size. */
export function toVenueFilters(state: VenueUrlState): VenueFilters {
  return { ...state, priceLevel: null, sort: DEFAULT_SORT, pageSize: DEFAULT_PAGE_SIZE }
}

export function toApiQuery(filters: VenueFilters): string {
  const params = new URLSearchParams()
  if (filters.q !== '') params.set('q', filters.q)
  if (filters.categoryId !== null) params.set('categoryId', String(filters.categoryId))
  if (filters.district !== '') params.set('district', filters.district)
  if (filters.priceLevel !== null) params.set('priceLevel', String(filters.priceLevel))
  if (filters.openAt !== '') params.set('openAt', filters.openAt)
  if (filters.sort !== DEFAULT_SORT) params.set('sort', filters.sort)
  params.set('page', String(filters.page))
  params.set('pageSize', String(filters.pageSize))
  return params.toString()
}
