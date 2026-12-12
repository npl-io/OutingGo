import { createElement, useImperativeHandle } from 'react'
import type { ReactElement, Ref } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getCandidates,
  getGroupRoutes,
  getMeetup,
  getResults,
  savePinnedLocation,
} from '../src/api/meetups'
import { ApiError } from '../src/api/types'
import type { Candidate, MeetupDetails, VoteResults } from '../src/api/types'
import type {
  MapPoint,
  MapRoute,
  MeetupMapHandle,
  MemberPin,
} from '../src/components/meetup/MeetupMap'
import { MEMBER_PALETTE } from '../src/lib/memberColors'
import { buildSearchUrl } from '../src/lib/nominatim'
import MeetupDetailPage from '../src/pages/MeetupDetailPage'

const { flyTo, selectVenue } = vi.hoisted(() => ({
  flyTo: vi.fn(),
  selectVenue: { current: null as ((venueId: number) => void) | null },
}))

vi.mock('../src/api/meetups', () => ({
  getMeetup: vi.fn(),
  getCandidates: vi.fn(),
  getResults: vi.fn(),
  getGroupRoutes: vi.fn(),
  savePinnedLocation: vi.fn(),
  recommend: vi.fn(),
  vote: vi.fn(),
  confirmMeetup: vi.fn(),
  cancelMeetup: vi.fn(),
  completeMeetup: vi.fn(),
  leaveMeetup: vi.fn(),
  removeParticipant: vi.fn(),
}))

vi.mock('../src/auth/useAuth', () => ({
  useAuth: () => ({ user: { id: 1, fullName: 'Lan', role: 'USER' } }),
}))

// Leaflet does not run in jsdom: the map is replaced by a probe that shows what the page passes in.
vi.mock('../src/components/meetup/MeetupMap', () => ({
  default: function MapProbe(props: {
    ref?: Ref<MeetupMapHandle>
    myPin: MapPoint | null
    myColor: string
    myPinPending: boolean
    members: MemberPin[]
    onMyPinMove?: (point: MapPoint) => void
    routes: MapRoute[] | null
    selectedVenueId: number | null
    onSelectVenue: (venueId: number) => void
  }): ReactElement {
    useImperativeHandle(props.ref, () => ({ flyTo }), [])
    selectVenue.current = props.onSelectVenue
    return createElement('div', {
      'data-testid': 'meetup-map',
      'data-pin': props.myPin ? `${props.myPin.lat},${props.myPin.lng}` : '',
      'data-pending': String(props.myPinPending),
      'data-my-color': props.myColor,
      'data-draggable': String(props.onMyPinMove !== undefined),
      'data-members': props.members
        .map((m) => `${m.name}|${m.color}|${m.lat},${m.lng}`)
        .join(';'),
      'data-routes': props.routes
        ? props.routes.map((r) => `${r.userId}|${r.color}|${r.path.length}`).join(';')
        : '',
      'data-selected': props.selectedVenueId === null ? '' : String(props.selectedVenueId),
    })
  },
}))

const MEETUP: MeetupDetails = {
  id: 5,
  title: 'Friday coffee',
  meetingTime: '2026-12-20T12:00:00.000Z',
  category: { id: 1, name: 'Cafe' },
  objective: 'MIN_TOTAL',
  status: 'OPEN',
  inviteCode: 'ABC123',
  participants: [
    { userId: 1, name: 'Lan', role: 'LEADER', joinedAt: '2026-12-01T00:00:00.000Z', hasLocation: true, location: { lat: 10.77, lng: 106.7 } },
    { userId: 2, name: 'Minh', role: 'MEMBER', joinedAt: '2026-12-02T00:00:00.000Z', hasLocation: false, location: null },
  ],
  myLocation: { lat: 10.77, lng: 106.7 },
  confirmedVenue: null,
  myVoteCandidateId: null,
}

const TWO_PINNED: MeetupDetails = {
  ...MEETUP,
  participants: [
    MEETUP.participants[0]!,
    { ...MEETUP.participants[1]!, hasLocation: true, location: { lat: 10.78, lng: 106.69 } },
  ],
}

const CANDIDATES: Candidate[] = [
  {
    rank: 1,
    venue: {
      id: 31,
      name: 'Cafe One',
      address: '1 Le Loi',
      district: 'Quận 1',
      lat: 10.775,
      lng: 106.701,
      category: { id: 1, name: 'Cafe' },
    },
    totalSec: 1500,
    maxSec: 900,
    spreadSec: 300,
    members: [
      { userId: 1, name: 'Lan', seconds: 600 },
      { userId: 2, name: 'Minh', seconds: 900 },
    ],
  },
  {
    rank: 2,
    venue: {
      id: 32,
      name: 'Cafe Two',
      address: '2 Le Loi',
      district: null,
      lat: 10.78,
      lng: 106.69,
      category: { id: 1, name: 'Cafe' },
    },
    totalSec: 1800,
    maxSec: 1000,
    spreadSec: 200,
    members: [
      { userId: 1, name: 'Lan', seconds: 800 },
      { userId: 2, name: 'Minh', seconds: 1000 },
    ],
  },
]

const RESULTS: VoteResults = {
  candidates: [
    { candidateId: 101, rank: 1, venue: { id: 31, name: 'Cafe One', address: '1 Le Loi', district: 'Quận 1' }, voteCount: 1, voters: [{ userId: 2, name: 'Minh' }] },
    { candidateId: 102, rank: 2, venue: { id: 32, name: 'Cafe Two', address: '2 Le Loi', district: null }, voteCount: 0, voters: [] },
  ],
  meta: { participantCount: 2, votedCount: 1, myVoteCandidateId: null },
}

const NOMINATIM_ROWS = [
  { place_id: 7, display_name: 'Chợ Bến Thành, Quận 1, Hồ Chí Minh', lat: '10.7725', lon: '106.6980' },
  { place_id: 8, display_name: 'Bến Thành, Quận 1', lat: '10.7730', lon: '106.6990' },
]

type GeoSuccess = (position: GeolocationPosition) => void
type GeoFailure = (error: GeolocationPositionError) => void

function setGeolocation(getCurrentPosition: (ok: GeoSuccess, fail: GeoFailure, options?: PositionOptions) => void): void {
  Object.defineProperty(navigator, 'geolocation', {
    value: { getCurrentPosition: vi.fn(getCurrentPosition) },
    configurable: true,
  })
}

function removeGeolocation(): void {
  Reflect.deleteProperty(navigator, 'geolocation')
}

function renderPage(): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(
        MemoryRouter,
        { initialEntries: ['/meetups/5'] },
        createElement(
          Routes,
          null,
          createElement(Route, { path: '/meetups/:id', element: createElement(MeetupDetailPage) }),
        ),
      ),
    ),
  )
}

function button(name: string | RegExp): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>('button', { name })
}

function map(): HTMLElement {
  return screen.getByTestId('meetup-map')
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>

beforeEach(() => {
  vi.mocked(getMeetup).mockResolvedValue(MEETUP)
  vi.mocked(getCandidates).mockResolvedValue({
    candidates: CANDIDATES,
    meta: { pinnedCount: 1, participantCount: 2 },
  })
  vi.mocked(getResults).mockResolvedValue(RESULTS)
  fetchMock = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', fetchMock)
  removeGeolocation()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  removeGeolocation()
})

describe('MeetupDetailPage layout', () => {
  it('shows the header, members, start card and ranked venues next to one map', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Friday coffee' })).toBeTruthy()
    expect(screen.getAllByTestId('meetup-map')).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'Participants (2)' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Your start' })).toBeTruthy()
    expect(screen.getByText('ABC123')).toBeTruthy()

    const list = await screen.findByRole('list', { name: 'Ranked venues' })
    expect(list.querySelectorAll(':scope > li')).toHaveLength(2)
    expect(within(list).getByText('#1 Cafe One')).toBeTruthy()
    expect(within(list).getByText('Total 25 min · spread 5.0 min')).toBeTruthy()
    expect(within(list).getAllByText('Minh: 15 min')).toHaveLength(1)
    expect(within(list).getAllByRole('button', { name: 'Vote' })).toHaveLength(2)
    expect(within(list).getAllByRole('button', { name: 'Confirm this venue' })).toHaveLength(2)
    expect(within(list).getAllByRole('meter')).toHaveLength(2)
  })

  it('selects a card and flies the map to its venue; a marker click selects the card', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Show #2 Cafe Two on the map' }))

    expect(map().dataset.selected).toBe('32')
    expect(flyTo).toHaveBeenCalledWith({ lat: 10.78, lng: 106.69 })

    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    selectVenue.current?.(31)
    await waitFor(() => expect(map().dataset.selected).toBe('31'))
    expect(scrollIntoView).toHaveBeenCalled()
  })

  it('shows routes for every pinned member in their colour, with a legend sorted by time', async () => {
    vi.mocked(getMeetup).mockResolvedValue(TWO_PINNED)
    vi.mocked(getGroupRoutes).mockResolvedValue([
      { userId: 1, name: 'Lan', seconds: 1080, distanceM: 7400, path: [[10.77, 106.7], [10.772, 106.701], [10.775, 106.701]] },
      { userId: 2, name: 'Minh', seconds: 420, distanceM: 2100, path: [[10.78, 106.69], [10.775, 106.701]] },
    ])
    renderPage()
    await screen.findByRole('list', { name: 'Ranked venues' })
    fireEvent.click(screen.getAllByRole('button', { name: 'Show routes' })[0] as HTMLElement)

    const legend = await screen.findByRole('list', { name: 'Routes legend' })
    const rows = within(legend).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([
      'Minhabout 7 min, 2.1 km',
      'Lanabout 18 min, 7.4 km',
    ])
    expect(rows.map((row) => row.querySelector('[data-color]')?.getAttribute('data-color'))).toEqual([
      MEMBER_PALETTE[1],
      MEMBER_PALETTE[0],
    ])
    expect(map().dataset.routes).toBe(`1|${MEMBER_PALETTE[0]}|3;2|${MEMBER_PALETTE[1]}|2`)
    expect(getGroupRoutes).toHaveBeenCalledWith(5, 31)
    expect(getGroupRoutes).toHaveBeenCalledTimes(1)

    fireEvent.click(button('Hide routes'))
    expect(map().dataset.routes).toBe('')
    expect(screen.queryByRole('list', { name: 'Routes legend' })).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Show routes' })).toHaveLength(2)
  })

  it('disables Show routes while nobody has pinned a location', async () => {
    vi.mocked(getMeetup).mockResolvedValue({
      ...MEETUP,
      myLocation: null,
      participants: MEETUP.participants.map((p) => ({ ...p, hasLocation: false, location: null })),
    })
    renderPage()
    await screen.findByRole('list', { name: 'Ranked venues' })

    for (const toggle of screen.getAllByRole<HTMLButtonElement>('button', { name: 'Show routes' })) {
      expect(toggle.disabled).toBe(true)
    }
    expect(getGroupRoutes).not.toHaveBeenCalled()
  })
})

describe('Member pins and colours', () => {
  it('passes every other pinned member to the map in their colour; my pin uses mine', async () => {
    vi.mocked(getMeetup).mockResolvedValue(TWO_PINNED)
    renderPage()
    await screen.findByRole('heading', { name: 'Friday coffee' })

    expect(map().dataset.myColor).toBe(MEMBER_PALETTE[0])
    expect(map().dataset.pin).toBe('10.77,106.7')
    expect(map().dataset.members).toBe(`Minh|${MEMBER_PALETTE[1]}|10.78,106.69`)
    expect(map().dataset.draggable).toBe('true')
  })

  it('does not let me drag my pin once the meetup is no longer open', async () => {
    vi.mocked(getMeetup).mockResolvedValue({ ...TWO_PINNED, status: 'CANCELLED' })
    renderPage()
    await screen.findByRole('heading', { name: 'Friday coffee' })

    expect(map().dataset.draggable).toBe('false')
    expect(map().dataset.members).toBe(`Minh|${MEMBER_PALETTE[1]}|10.78,106.69`)
  })

  it('shows a colour dot per participant and No location yet for unpinned ones', async () => {
    renderPage()
    const card = (await screen.findByRole('heading', { name: 'Participants (2)' })).closest('section')!
    const rows = within(card).getAllByRole('listitem')
    expect(rows.map((row) => row.querySelector('[data-color]')?.getAttribute('data-color'))).toEqual([
      MEMBER_PALETTE[0],
      MEMBER_PALETTE[1],
    ])
    expect(within(rows[1]!).getByText('No location yet')).toBeTruthy()
    expect(within(rows[0]!).getByText('Location set')).toBeTruthy()
    expect(screen.getByText("Members of this meetup can see each other's pinned locations.")).toBeTruthy()
  })
})

describe('Use my current location', () => {
  it('places the pending pin and flies there without saving', async () => {
    setGeolocation((ok) =>
      ok({ coords: { latitude: 10.8, longitude: 106.65, accuracy: 30 } } as GeolocationPosition),
    )
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Use my current location' }))

    expect(navigator.geolocation.getCurrentPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ enableHighAccuracy: true, timeout: 10000 }),
    )
    expect(map().dataset.pin).toBe('10.8,106.65')
    expect(map().dataset.pending).toBe('true')
    expect(flyTo).toHaveBeenCalledWith({ lat: 10.8, lng: 106.65 })
    expect(savePinnedLocation).not.toHaveBeenCalled()
    expect(screen.getByText('GPS on a laptop can be off by a few hundred metres, drag the pin to adjust.')).toBeTruthy()
  })

  it('explains a denied permission inline', async () => {
    setGeolocation((_ok, fail) =>
      fail({ code: 1, message: 'denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError),
    )
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Use my current location' }))

    expect(screen.getByRole('alert').textContent).toMatch(/Location access was denied/)
    expect(map().dataset.pin).toBe('10.77,106.7')
    expect(map().dataset.pending).toBe('false')
  })

  it('explains a timeout inline', async () => {
    setGeolocation((_ok, fail) =>
      fail({ code: 3, message: 'timeout', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError),
    )
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Use my current location' }))

    expect(screen.getByRole('alert').textContent).toMatch(/took too long/)
  })

  it('hides the button when geolocation is not supported', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Your start' })

    expect(screen.queryByRole('button', { name: 'Use my current location' })).toBeNull()
    expect(screen.getByLabelText('Search address or place')).toBeTruthy()
  })
})

describe('Address search', () => {
  async function typeQuery(value: string): Promise<HTMLInputElement> {
    const input = await screen.findByLabelText<HTMLInputElement>('Search address or place')
    fireEvent.change(input, { target: { value } })
    return input
  }

  it('does not search while typing, only on submit, and places the picked result', async () => {
    fetchMock.mockResolvedValue(jsonResponse(NOMINATIM_ROWS))
    renderPage()
    const input = await typeQuery('Ben Thanh')
    fireEvent.change(input, { target: { value: 'Ben Thanh market' } })
    expect(fetchMock).not.toHaveBeenCalled()

    fireEvent.submit(input)
    expect(button('Searching…').disabled).toBe(true)
    const results = await screen.findByRole('list', { name: 'Search results' })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]))
    expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/search')
    expect(url.searchParams.get('q')).toBe('Ben Thanh market')
    expect(url.searchParams.get('format')).toBe('jsonv2')
    expect(url.searchParams.get('countrycodes')).toBe('vn')
    expect(url.searchParams.get('viewbox')).toBe('106.35,11.2,107.05,10.35')
    expect(url.searchParams.get('bounded')).toBe('1')
    expect(url.searchParams.get('limit')).toBe('5')
    expect(url.searchParams.get('accept-language')).toBe('vi,en')
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(buildSearchUrl('Ben Thanh market'))

    fireEvent.click(within(results).getByRole('button', { name: 'Chợ Bến Thành, Quận 1, Hồ Chí Minh' }))
    expect(map().dataset.pin).toBe('10.7725,106.698')
    expect(map().dataset.pending).toBe('true')
    expect(flyTo).toHaveBeenCalledWith({ lat: 10.7725, lng: 106.698 })

    // Submitting the same query again does not send another request.
    fireEvent.click(button('Search'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('ignores an empty query', async () => {
    renderPage()
    const input = await typeQuery('   ')
    fireEvent.submit(input)

    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.queryByText('No results')).toBeNull()
  })

  it('shows No results', async () => {
    fetchMock.mockResolvedValue(jsonResponse([]))
    renderPage()
    fireEvent.submit(await typeQuery('nowhere at all'))

    expect(await screen.findByText('No results')).toBeTruthy()
  })

  it('shows an error when the search fails', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'busy' }, 503))
    renderPage()
    fireEvent.submit(await typeQuery('Ben Thanh'))

    expect((await screen.findByRole('alert')).textContent).toMatch(/Address search is not available/)
    expect(button('Search').disabled).toBe(false)
  })
})

describe('Save my location', () => {
  it('shows a friendly alert when the point is out of coverage', async () => {
    vi.mocked(savePinnedLocation).mockRejectedValue(
      new ApiError(422, 'OUT_OF_COVERAGE', 'Location is too far from the road network'),
    )
    fetchMock.mockResolvedValue(jsonResponse(NOMINATIM_ROWS))
    renderPage()
    const input = await screen.findByLabelText('Search address or place')
    expect(button('Save my location').disabled).toBe(true)

    fireEvent.change(input, { target: { value: 'Ben Thanh' } })
    fireEvent.submit(input)
    fireEvent.click(await screen.findByRole('button', { name: 'Bến Thành, Quận 1' }))
    fireEvent.click(button('Save my location'))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe(
      'This point is too far from the mapped roads in Ho Chi Minh City, try another place',
    )
    expect(savePinnedLocation).toHaveBeenCalledWith(5, { lat: 10.773, lng: 106.699 })
    expect(map().dataset.pending).toBe('true')
  })

  it('saves the pending pin and clears the pending state', async () => {
    vi.mocked(savePinnedLocation).mockResolvedValue({ userId: 1, lat: 10.8, lng: 106.65 })
    setGeolocation((ok) =>
      ok({ coords: { latitude: 10.8, longitude: 106.65, accuracy: 30 } } as GeolocationPosition),
    )
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Use my current location' }))
    fireEvent.click(button('Save my location'))

    expect(await screen.findByText('Location saved.')).toBeTruthy()
    expect(savePinnedLocation).toHaveBeenCalledWith(5, { lat: 10.8, lng: 106.65 })
    expect(map().dataset.pending).toBe('false')
  })
})
