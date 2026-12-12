import { createElement } from 'react'
import type { ReactElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchCategories, fetchDistricts, fetchVenues } from '../src/api/venues'
import { DEFAULT_PAGE_SIZE, DEFAULT_SORT } from '../src/lib/venueQuery'
import VenuesPage from '../src/pages/VenuesPage'

vi.mock('../src/api/venues', () => ({
  fetchVenues: vi.fn(),
  fetchCategories: vi.fn(),
  fetchDistricts: vi.fn(),
}))

const fetchVenuesMock = vi.mocked(fetchVenues)

function LocationProbe(): ReactElement {
  const location = useLocation()
  return createElement('output', { 'data-testid': 'location-search' }, location.search)
}

function currentSearch(): URLSearchParams {
  return new URLSearchParams(screen.getByTestId('location-search').textContent ?? '')
}

function renderPage(initialUrl = '/venues'): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(
        MemoryRouter,
        { initialEntries: [initialUrl] },
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/venues',
            element: createElement('div', null, createElement(VenuesPage), createElement(LocationProbe)),
          }),
        ),
      ),
    ),
  )
}

beforeEach(() => {
  // jsdom has no scrollIntoView; the page scrolls to the results when the page number changes.
  Element.prototype.scrollIntoView = vi.fn()
  fetchVenuesMock.mockResolvedValue({ data: [], meta: { page: 1, pageSize: 20, total: 0 } })
  vi.mocked(fetchCategories).mockResolvedValue([{ id: 7, name: 'Cafe', slug: 'cafe' }])
  vi.mocked(fetchDistricts).mockResolvedValue(['Quận 1', 'Quận 3'])
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('VenuesPage filters', () => {
  it('renders search, Category, Area and Open at but not Price, Sort or Per page', async () => {
    renderPage()

    expect(screen.getByLabelText('Search name or address')).toBeTruthy()
    expect(screen.getByLabelText('Category')).toBeTruthy()
    expect(screen.getByLabelText('Area')).toBeTruthy()
    expect(screen.getByLabelText('Open at')).toBeTruthy()

    expect(screen.queryByLabelText('Price')).toBeNull()
    expect(screen.queryByLabelText('Sort')).toBeNull()
    expect(screen.queryByLabelText('Per page')).toBeNull()
    expect(screen.queryByRole('option', { name: 'Any price' })).toBeNull()

    await screen.findByText('No results')
  })

  it('serialises the remaining filters to the URL and resets the page', async () => {
    renderPage('/venues?page=3')
    await screen.findByRole('option', { name: 'Cafe' })
    await screen.findByRole('option', { name: 'Quận 3' })

    fireEvent.change(screen.getByLabelText('Category'), { target: { value: '7' } })
    fireEvent.change(screen.getByLabelText('Area'), { target: { value: 'Quận 3' } })
    fireEvent.change(screen.getByLabelText('Open at'), { target: { value: '18:30' } })
    fireEvent.change(screen.getByLabelText('Search name or address'), { target: { value: 'tea' } })

    await waitFor(() => expect(currentSearch().get('q')).toBe('tea'))
    const params = currentSearch()
    expect(params.get('categoryId')).toBe('7')
    expect(params.get('district')).toBe('Quận 3')
    expect(params.get('openAt')).toBe('18:30')
    expect(params.has('page')).toBe(false)
  })

  it('ignores old sort, priceLevel and pageSize params and drops them on the next change', async () => {
    renderPage('/venues?sort=name:desc&priceLevel=2&pageSize=100&district=Qu%E1%BA%ADn%201')

    await waitFor(() => expect(fetchVenuesMock).toHaveBeenCalled())
    expect(fetchVenuesMock).toHaveBeenLastCalledWith({
      q: '',
      categoryId: null,
      district: 'Quận 1',
      priceLevel: null,
      openAt: '',
      sort: DEFAULT_SORT,
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
    })

    fireEvent.change(screen.getByLabelText('Open at'), { target: { value: '09:00' } })

    await waitFor(() => expect(currentSearch().get('openAt')).toBe('09:00'))
    const params = currentSearch()
    expect(params.get('district')).toBe('Quận 1')
    expect(params.has('sort')).toBe(false)
    expect(params.has('priceLevel')).toBe(false)
    expect(params.has('pageSize')).toBe(false)
  })
})
