import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_SORT,
  PAGE_SIZES,
  SORT_OPTIONS,
  parseVenueFilters,
  toApiQuery,
  toSearchParams,
} from '../src/lib/venueQuery'
import type { VenueFilters } from '../src/lib/venueQuery'

const DEFAULT_FILTERS: VenueFilters = {
  q: '',
  categoryId: null,
  district: '',
  priceLevel: null,
  openAt: '',
  sort: DEFAULT_SORT,
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
}

describe('parseVenueFilters', () => {
  it('returns default values for empty search params', () => {
    expect(parseVenueFilters(new URLSearchParams())).toEqual(DEFAULT_FILTERS)
  })

  it('parses all valid filter fields', () => {
    const params = new URLSearchParams({
      q: '  pho bo  ',
      categoryId: '3',
      district: 'Quận 1',
      priceLevel: '2',
      openAt: '19:30',
      sort: 'priceLevel:desc,name:asc',
      page: '4',
      pageSize: '50',
    })

    expect(parseVenueFilters(params)).toEqual({
      q: 'pho bo',
      categoryId: 3,
      district: 'Quận 1',
      priceLevel: 2,
      openAt: '19:30',
      sort: 'priceLevel:desc,name:asc',
      page: 4,
      pageSize: 50,
    })
  })

  it('trims q and truncates it to 100 characters', () => {
    const params = new URLSearchParams({ q: `  ${'a'.repeat(120)}  ` })
    expect(parseVenueFilters(params).q).toBe('a'.repeat(100))
  })

  it('falls back to null for invalid categoryId and priceLevel', () => {
    for (const bad of ['', '0', '-1', '1.5', 'abc']) {
      expect(parseVenueFilters(new URLSearchParams({ categoryId: bad })).categoryId).toBeNull()
    }
    for (const bad of ['', '0', '5', '-2', '2.5', '1,2', 'abc']) {
      expect(parseVenueFilters(new URLSearchParams({ priceLevel: bad })).priceLevel).toBeNull()
    }
    for (const valid of [1, 2, 3, 4]) {
      expect(
        parseVenueFilters(new URLSearchParams({ priceLevel: String(valid) })).priceLevel,
      ).toBe(valid)
    }
  })

  it('accepts valid 24h HH:MM openAt and clears invalid values', () => {
    for (const valid of ['00:00', '09:05', '23:59']) {
      expect(parseVenueFilters(new URLSearchParams({ openAt: valid })).openAt).toBe(valid)
    }
    for (const bad of ['', '9:00', '24:00', '12:60', 'noon']) {
      expect(parseVenueFilters(new URLSearchParams({ openAt: bad })).openAt).toBe('')
    }
  })

  it('accepts only known SORT_OPTIONS and allowed PAGE_SIZES', () => {
    for (const option of SORT_OPTIONS) {
      expect(parseVenueFilters(new URLSearchParams({ sort: option.value })).sort).toBe(option.value)
    }
    expect(parseVenueFilters(new URLSearchParams({ sort: 'createdAt:desc' })).sort).toBe(
      DEFAULT_SORT,
    )

    for (const size of PAGE_SIZES) {
      expect(parseVenueFilters(new URLSearchParams({ pageSize: String(size) })).pageSize).toBe(size)
    }
    for (const badSize of ['0', '15', '200', 'abc']) {
      expect(parseVenueFilters(new URLSearchParams({ pageSize: badSize })).pageSize).toBe(
        DEFAULT_PAGE_SIZE,
      )
    }
  })

  it('falls back to page 1 for non-positive or non-integer pages', () => {
    for (const bad of ['', '0', '-3', '1.5', 'first']) {
      expect(parseVenueFilters(new URLSearchParams({ page: bad })).page).toBe(1)
    }
  })
})

describe('toSearchParams and toApiQuery', () => {
  it('omits default values in toSearchParams to keep the URL clean', () => {
    expect(toSearchParams(DEFAULT_FILTERS).toString()).toBe('')
  })

  it('round-trips non-default filters through toSearchParams and parseVenueFilters', () => {
    const custom: VenueFilters = {
      q: 'coffee',
      categoryId: 2,
      district: 'Bình Thạnh',
      priceLevel: 3,
      openAt: '08:00',
      sort: 'name:desc',
      page: 2,
      pageSize: 100,
    }

    const params = toSearchParams(custom)
    expect(parseVenueFilters(params)).toEqual(custom)
  })

  it('always includes page and pageSize in toApiQuery', () => {
    expect(toApiQuery(DEFAULT_FILTERS)).toBe('page=1&pageSize=20')

    const query = toApiQuery({
      ...DEFAULT_FILTERS,
      q: 'banh mi',
      categoryId: 5,
      sort: 'district:asc,name:asc',
      page: 3,
      pageSize: 10,
    })
    const parsed = new URLSearchParams(query)
    expect(parsed.get('q')).toBe('banh mi')
    expect(parsed.get('categoryId')).toBe('5')
    expect(parsed.get('sort')).toBe('district:asc,name:asc')
    expect(parsed.get('page')).toBe('3')
    expect(parsed.get('pageSize')).toBe('10')
  })
})