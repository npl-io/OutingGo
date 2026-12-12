import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { savePinnedLocation } from '../../api/meetups';
import { ApiError } from '../../api/types';
import { OUT_OF_COVERAGE_MESSAGE, messageForErrorCode } from '../../lib/meetupFormat';
import { MIN_REQUEST_GAP_MS, searchPlaces } from '../../lib/nominatim';
import type { PlaceResult } from '../../lib/nominatim';
import type { MapPoint } from './MeetupMap';
import { CARD_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from './styles';

const GEO_OPTIONS: PositionOptions = { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 };

function geolocationMessage(code: number): string {
  switch (code) {
    case 1:
      return 'Location access was denied. Allow it in your browser settings, or search for an address instead.';
    case 3:
      return 'Finding your location took too long. Try again, or search for an address instead.';
    default:
      return 'Your location is not available right now. Try again, or search for an address instead.';
  }
}

function hasGeolocation(): boolean {
  return typeof navigator !== 'undefined' && 'geolocation' in navigator && !!navigator.geolocation;
}

type SearchState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; query: string; results: PlaceResult[] }
  | { kind: 'error' };

interface Props {
  meetupId: number;
  isOpen: boolean;
  saved: MapPoint | null;
  draft: MapPoint | null;
  pinnedCount: number;
  participantCount: number;
  /** Moves the pending pin and flies the map there. */
  onPlace: (point: MapPoint) => void;
  onSaved: () => void;
}

export default function YourStartCard({
  meetupId,
  isOpen,
  saved,
  draft,
  pinnedCount,
  participantCount,
  onPlace,
  onSaved,
}: Props): ReactElement {
  const queryClient = useQueryClient();
  const searchId = useId();
  const [geoSupported] = useState(hasGeolocation);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<SearchState>({ kind: 'idle' });
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastRequestAt = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const save = useMutation({
    mutationFn: (location: MapPoint) => savePinnedLocation(meetupId, location),
    onSuccess: async () => {
      setError(null);
      setMessage('Location saved.');
      onSaved();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['meetup', meetupId] }),
        queryClient.invalidateQueries({ queryKey: ['candidates', meetupId] }),
      ]);
    },
    onError: (err) => {
      setMessage(null);
      const code = err instanceof ApiError ? err.code : undefined;
      setError(code === 'OUT_OF_COVERAGE' ? OUT_OF_COVERAGE_MESSAGE : messageForErrorCode(code));
    },
  });

  function place(point: MapPoint): void {
    setMessage(null);
    setError(null);
    onPlace(point);
  }

  function locateMe(): void {
    if (!hasGeolocation() || locating) return;
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        setPickedId(null);
        place({ lat: position.coords.latitude, lng: position.coords.longitude });
      },
      (err) => {
        setLocating(false);
        setGeoError(geolocationMessage(err.code));
      },
      GEO_OPTIONS,
    );
  }

  async function runSearch(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const q = query.trim();
    if (!q || search.kind === 'loading') return;
    // Same query already answered: keep the results, do not ask Nominatim again.
    if (search.kind === 'done' && search.query === q) return;
    // Nominatim allows at most one request per second.
    const wait = lastRequestAt.current + MIN_REQUEST_GAP_MS - Date.now();
    setSearch({ kind: 'loading' });
    setPickedId(null);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    const controller = new AbortController();
    abortRef.current = controller;
    lastRequestAt.current = Date.now();
    try {
      const results = await searchPlaces(q, controller.signal);
      setSearch({ kind: 'done', query: q, results });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setSearch({ kind: 'error' });
    }
  }

  const pending = draft !== null;

  return (
    <section aria-labelledby={`${searchId}-title`} className={CARD_CLASS}>
      <h2 id={`${searchId}-title`} className="text-lg font-semibold text-gray-900">
        Your start
      </h2>
      <p className="text-xs text-gray-500">
        Members of this meetup can see each other's pinned locations.
      </p>
      <p className="text-sm text-gray-700">
        {pinnedCount} of {participantCount} members have pinned a location
      </p>

      {!isOpen ? (
        <p className="text-sm text-gray-600">
          {saved ? 'Your start point is shown on the map.' : 'You did not pin a start point.'}
        </p>
      ) : (
        <>
          <p className="text-sm text-gray-600">
            Use your location, search an address, or click the map. Then save it.
          </p>

          {geoSupported ? (
            <div className="flex flex-col gap-1">
              <div>
                <button
                  type="button"
                  className={SECONDARY_BUTTON_CLASS}
                  onClick={locateMe}
                  disabled={locating}
                >
                  {locating ? 'Finding your location…' : 'Use my current location'}
                </button>
              </div>
              {geoError ? (
                <p role="alert" className="text-sm text-red-700">
                  {geoError}
                </p>
              ) : null}
            </div>
          ) : null}

          <form className="flex flex-col gap-2" onSubmit={runSearch} role="search">
            <label htmlFor={`${searchId}-q`} className="text-sm font-medium text-gray-800">
              Search address or place
            </label>
            <div className="flex gap-2">
              <input
                id={`${searchId}-q`}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. Bến Thành Market"
                autoComplete="off"
                className="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                className={SECONDARY_BUTTON_CLASS}
                disabled={search.kind === 'loading'}
              >
                {search.kind === 'loading' ? 'Searching…' : 'Search'}
              </button>
            </div>
            {search.kind === 'error' ? (
              <p role="alert" className="text-sm text-red-700">
                Address search is not available right now. Try again in a moment, or click the map.
              </p>
            ) : null}
            {search.kind === 'done' && search.results.length === 0 ? (
              <p aria-live="polite" className="text-sm text-gray-600">
                No results
              </p>
            ) : null}
            {search.kind === 'done' && search.results.length > 0 ? (
              <ul aria-label="Search results" className="flex flex-col gap-1">
                {search.results.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      aria-pressed={pickedId === r.id}
                      onClick={() => {
                        setPickedId(r.id);
                        place({ lat: r.lat, lng: r.lng });
                      }}
                      className={`w-full rounded-md border px-3 py-2 text-left text-sm break-words hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                        pickedId === r.id ? 'border-blue-400 bg-blue-50' : 'border-gray-200'
                      }`}
                    >
                      {r.label}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </form>

          <p className="text-xs text-gray-500">
            GPS on a laptop can be off by a few hundred metres, drag the pin to adjust.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className={PRIMARY_BUTTON_CLASS}
              disabled={!draft || save.isPending}
              onClick={() => {
                if (!draft) return;
                setMessage(null);
                setError(null);
                save.mutate(draft);
              }}
            >
              {save.isPending ? 'Saving…' : 'Save my location'}
            </button>
            {pending ? (
              <span className="text-sm text-amber-700">Pin moved, not saved yet</span>
            ) : saved ? (
              <span className="text-sm text-gray-600">Saved</span>
            ) : (
              <span className="text-sm text-gray-600">No start point yet</span>
            )}
          </div>
        </>
      )}

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
        >
          {error}
        </div>
      ) : null}
      {message ? (
        <p aria-live="polite" className="text-sm text-green-700">
          {message}
        </p>
      ) : null}
    </section>
  );
}
