import { useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getCandidates, getMeetup, recommend, savePinnedLocation } from '../api/meetups';
import { ApiError } from '../api/types';
import { formatMinutes, messageForErrorCode } from '../lib/meetupFormat';
import { countPinned } from '../lib/pinnedCount';
import LeafletMap from './LeafletMap';
import type { MapMarker } from './LeafletMap';

const BUTTON_CLASS =
  'rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50';
const MIN_PINNED = 2;

interface Props {
  meetupId: number;
  isOpen: boolean;
  isLeader: boolean;
  confirmedVenueId: number | null;
}

interface LatLng {
  lat: number;
  lng: number;
}

function errorText(err: unknown): string {
  return err instanceof ApiError ? messageForErrorCode(err.code) : messageForErrorCode(undefined);
}

export default function MeetupLocationSection({
  meetupId,
  isOpen,
  isLeader,
  confirmedVenueId,
}: Props): ReactElement {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<LatLng | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Shares the detail page's cache entry, so this never costs an extra request.
  const meetupQuery = useQuery({
    queryKey: ['meetup', meetupId],
    queryFn: () => getMeetup(meetupId),
  });

  const candidatesQuery = useQuery({
    queryKey: ['candidates', meetupId],
    queryFn: () => getCandidates(meetupId),
  });

  async function refreshCandidates(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: ['candidates', meetupId] });
  }

  const save = useMutation({
    mutationFn: (location: LatLng) => savePinnedLocation(meetupId, location),
    onSuccess: async () => {
      setDraft(null);
      setError(null);
      setMessage('Location saved.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['meetup', meetupId] }),
        refreshCandidates(),
      ]);
    },
    onError: (err) => {
      setMessage(null);
      setError(errorText(err));
    },
  });

  const find = useMutation({
    mutationFn: () => recommend(meetupId),
    onSuccess: async () => {
      setSelectedId(null);
      setError(null);
      setMessage('Venues updated.');
      await Promise.all([
        refreshCandidates(),
        queryClient.invalidateQueries({ queryKey: ['results', meetupId] }),
      ]);
    },
    onError: (err) => {
      setMessage(null);
      setError(errorText(err));
    },
  });

  const candidates = useMemo(() => candidatesQuery.data?.candidates ?? [], [candidatesQuery.data]);
  const participants = meetupQuery.data?.participants ?? [];
  const saved = meetupQuery.data?.myLocation ?? null;
  const myPoint = draft ?? saved;

  const markers = useMemo<MapMarker[]>(() => {
    const list: MapMarker[] = candidates.map((c) => ({
      id: `venue-${c.venue.id}`,
      lat: c.venue.lat,
      lng: c.venue.lng,
      label: `${c.rank}. ${c.venue.name}`,
      kind: 'venue',
    }));
    if (myPoint) {
      list.push({ id: 'me', lat: myPoint.lat, lng: myPoint.lng, label: 'My location', kind: 'me' });
    }
    return list;
  }, [candidates, myPoint]);

  const pinnedCount = countPinned(participants);
  const canFind = pinnedCount >= MIN_PINNED;

  return (
    <>
      <section className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-gray-900">{isOpen ? 'Your location' : 'Map'}</h2>
        {isOpen ? (
          <p className="text-sm text-gray-600">
            Click the map to place your start point, then save it.
          </p>
        ) : null}
        <LeafletMap
          className="h-80"
          markers={markers}
          selectedMarkerId={
            confirmedVenueId !== null
              ? `venue-${confirmedVenueId}`
              : selectedId === null
                ? null
                : `venue-${selectedId}`
          }
          onMapClick={isOpen ? (lat, lng) => setDraft({ lat, lng }) : undefined}
        />
        {meetupQuery.data ? (
          <p className="text-sm text-gray-700">
            {pinnedCount} of {participants.length} members have pinned a location
          </p>
        ) : null}
        {isOpen ? (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className={BUTTON_CLASS}
              disabled={!draft || save.isPending}
              onClick={() => {
                if (draft) {
                  setMessage(null);
                  setError(null);
                  save.mutate(draft);
                }
              }}
            >
              {save.isPending ? 'Saving…' : saved ? 'Update my location' : 'Save my location'}
            </button>
          </div>
        ) : null}
        {error ? (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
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

      <section className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-gray-900">Recommended venues</h2>
        {isOpen && isLeader ? (
          <div className="flex flex-col gap-1">
            <div>
              <button
                type="button"
                className={BUTTON_CLASS}
                disabled={!canFind || find.isPending}
                onClick={() => {
                  setMessage(null);
                  setError(null);
                  find.mutate();
                }}
              >
                {find.isPending ? 'Finding venues…' : 'Find venues'}
              </button>
            </div>
            {!canFind ? (
              <p className="text-xs text-gray-500">
                At least {MIN_PINNED} members must pin a location first.
              </p>
            ) : null}
            <p className="text-xs text-gray-500">
              Running this again replaces the previous results.
            </p>
          </div>
        ) : null}
        {candidatesQuery.isPending ? (
          <p className="text-sm text-gray-600">Loading…</p>
        ) : candidatesQuery.isError ? (
          <p className="text-sm text-red-700">{errorText(candidatesQuery.error)}</p>
        ) : candidates.length === 0 ? (
          <p className="text-sm text-gray-500">No results yet</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {candidates.map((c) => (
              <li key={c.venue.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(c.venue.id)}
                  aria-pressed={selectedId === c.venue.id}
                  className={`w-full rounded-md border p-3 text-left text-sm hover:bg-gray-50 focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                    selectedId === c.venue.id ? 'border-red-400 bg-red-50' : 'border-gray-200'
                  }`}
                >
                  <div className="font-medium text-gray-900">
                    #{c.rank} {c.venue.name}
                    {c.venue.district ? (
                      <span className="font-normal text-gray-600"> · {c.venue.district}</span>
                    ) : null}
                  </div>
                  <div className="text-gray-700">
                    Total {formatMinutes(c.totalSec)} · spread {(c.spreadSec / 60).toFixed(1)} min
                  </div>
                  <div className="text-xs text-gray-600">
                    {c.members.map((m) => `${m.name}: ${formatMinutes(m.seconds)}`).join(' · ')}
                  </div>
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
