import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_SORT,
  parseVenueUrlState,
  toApiQuery,
  toVenueFilters,
  toVenueUrlParams,
} from '../src/lib/venueQuery'
import type { VenueFilters, VenueUrlState } from '../src/lib/venueQuery'

const DEFAULT_STATE: VenueUrlState = {
  q: '',
  categoryId: null,
  district: '',
  openAt: '',
  page: 1,
}

const DEFAULT_FILTERS: VenueFilters = {
  ...DEFAULT_STATE,
  priceLevel: null,
  sort: DEFAULT_SORT,
  pageSize: DEFAULT_PAGE_SIZE,
}

describe('parseVenueUrlState', () => {
  it('returns default values for empty search params', () => {
    expect(parseVenueUrlState(new URLSearchParams())).toEqual(DEFAULT_STATE)
  })

  it('parses all valid filter fields', () => {
    const params = new URLSearchParams({
      q: '  pho bo  ',
      categoryId: '3',
      district: 'Quận 1',
      openAt: '19:30',
      page: '4',
    })

    expect(parseVenueUrlState(params)).toEqual({
      q: 'pho bo',
      categoryId: 3,
      district: 'Quận 1',
      openAt: '19:30',
      page: 4,
    })
  })

  it('ignores old sort, priceLevel and pageSize params', () => {
    const params = new URLSearchParams({
      categoryId: '2',
      sort: 'priceLevel:desc,name:asc',
      priceLevel: '3',
      pageSize: '100',
    })

    expect(parseVenueUrlState(params)).toEqual({ ...DEFAULT_STATE, categoryId: 2 })
  })

  it('trims q and truncates it to 100 characters', () => {
    const params = new URLSearchParams({ q: `  ${'a'.repeat(120)}  ` })
    expect(parseVenueUrlState(params).q).toBe('a'.repeat(100))
  })

  it('falls back to null for an invalid categoryId', () => {
    for (const bad of ['', '0', '-1', '1.5', 'abc']) {
      expect(parseVenueUrlState(new URLSearchParams({ categoryId: bad })).categoryId).toBeNull()
    }
  })

  it('accepts valid 24h HH:MM openAt and clears invalid values', () => {
    for (const valid of ['00:00', '09:05', '23:59']) {
      expect(parseVenueUrlState(new URLSearchParams({ openAt: valid })).openAt).toBe(valid)
    }
    for (const bad of ['', '9:00', '24:00', '12:60', 'noon']) {
      expect(parseVenueUrlState(new URLSearchParams({ openAt: bad })).openAt).toBe('')
    }
  })

  it('falls back to page 1 for non-positive or non-integer pages', () => {
    for (const bad of ['', '0', '-3', '1.5', 'first']) {
      expect(parseVenueUrlState(new URLSearchParams({ page: bad })).page).toBe(1)
    }
  })
})

describe('toVenueUrlParams', () => {
  it('omits default values to keep the URL clean', () => {
    expect(toVenueUrlParams(DEFAULT_STATE).toString()).toBe('')
  })

  it('round-trips non-default filters through parseVenueUrlState', () => {
    const custom: VenueUrlState = {
      q: 'coffee',
      categoryId: 2,
      district: 'Bình Thạnh',
      openAt: '08:00',
      page: 2,
    }

    const params = toVenueUrlParams(custom)
    expect([...params.keys()].sort()).toEqual(['categoryId', 'district', 'openAt', 'page', 'q'])
    expect(parseVenueUrlState(params)).toEqual(custom)
  })
})

describe('toVenueFilters', () => {
  it('uses the default sort, any price and the fixed page size', () => {
    expect(toVenueFilters({ ...DEFAULT_STATE, q: 'tea', page: 3 })).toEqual({
      ...DEFAULT_FILTERS,
      q: 'tea',
      page: 3,
    })
  })
})

describe('toApiQuery', () => {
  it('always includes page and pageSize', () => {
    expect(toApiQuery(DEFAULT_FILTERS)).toBe('page=1&pageSize=20')
  })

  it('still sends every filter the API supports', () => {
    const parsed = new URLSearchParams(
      toApiQuery({
        q: 'banh mi',
        categoryId: 5,
        district: 'Quận 3',
        priceLevel: 2,
        openAt: '10:00',
        sort: 'district:asc,name:asc',
        page: 3,
        pageSize: 10,
      }),
    )
    expect(parsed.get('q')).toBe('banh mi')
    expect(parsed.get('categoryId')).toBe('5')
    expect(parsed.get('district')).toBe('Quận 3')
    expect(parsed.get('priceLevel')).toBe('2')
    expect(parsed.get('openAt')).toBe('10:00')
    expect(parsed.get('sort')).toBe('district:asc,name:asc')
    expect(parsed.get('page')).toBe('3')
    expect(parsed.get('pageSize')).toBe('10')
  })
})
