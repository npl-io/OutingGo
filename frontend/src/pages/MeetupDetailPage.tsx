import { useCallback, useMemo, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getCandidates,
  getMeetup,
  getResults,
  leaveMeetup,
  removeParticipant,
} from '../api/meetups';
import { ApiError } from '../api/types';
import type { Candidate, MeetupParticipant } from '../api/types';
import { useAuth } from '../auth/useAuth';
import MeetupStatusBadge from '../components/MeetupStatusBadge';
import MeetupMap from '../components/meetup/MeetupMap';
import type {
  CandidatePin,
  ConfirmedPin,
  MapPoint,
  MapRoute,
  MeetupMapHandle,
  MemberPin,
} from '../components/meetup/MeetupMap';
import MembersCard from '../components/meetup/MembersCard';
import StatusPanel from '../components/meetup/StatusPanel';
import VenuesPanel from '../components/meetup/VenuesPanel';
import YourStartCard from '../components/meetup/YourStartCard';
import { CARD_CLASS, SECONDARY_BUTTON_CLASS } from '../components/meetup/styles';
import { OBJECTIVE_LABELS, formatVietnamTime } from '../lib/meetupFormat';
import { groupRoutesQueryOptions } from '../lib/groupRoutesQuery';
import { FALLBACK_MEMBER_COLOR, assignMemberColors } from '../lib/memberColors';
import { countPinned } from '../lib/pinnedCount';

const EMPTY_CANDIDATES: Candidate[] = [];
const EMPTY_PARTICIPANTS: MeetupParticipant[] = [];

interface OpenRoute {
  slot: string;
  venueId: number;
  listKey: string;
}

function Centered({ children }: { children: ReactNode }): ReactElement {
  return <div className="mx-auto w-full max-w-5xl px-4 py-6">{children}</div>;
}

export default function MeetupDetailPage(): ReactElement {
  const { id } = useParams();
  const meetupId = Number(id);
  const validId = Number.isInteger(meetupId) && meetupId >= 1;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [draft, setDraft] = useState<MapPoint | null>(null);
  const [selectedVenueId, setSelectedVenueId] = useState<number | null>(null);
  const [openRoute, setOpenRoute] = useState<OpenRoute | null>(null);
  const mapRef = useRef<MeetupMapHandle>(null);
  const cardRefs = useRef(new Map<number, HTMLElement>());

  const {
    data: meetup,
    isPending,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['meetup', meetupId],
    queryFn: () => getMeetup(meetupId),
    enabled: validId,
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 2,
  });

  const me = meetup?.participants.find((participant) => participant.userId === user?.id);
  const isMember = me !== undefined;

  const candidatesQuery = useQuery({
    queryKey: ['candidates', meetupId],
    queryFn: () => getCandidates(meetupId),
    enabled: validId && isMember,
  });
  const resultsQuery = useQuery({
    queryKey: ['results', meetupId],
    queryFn: () => getResults(meetupId),
    enabled: validId && isMember,
  });
  const candidates = candidatesQuery.data?.candidates ?? EMPTY_CANDIDATES;

  // One route at a time. A new candidate list or status closes it.
  const status = meetup?.status;
  const listKey = `${status ?? ''}|${candidates
    .map((c) => c.venue.id)
    .sort((a, b) => a - b)
    .join(',')}`;
  if (openRoute && openRoute.listKey !== listKey) setOpenRoute(null);

  const participants = meetup?.participants ?? EMPTY_PARTICIPANTS;
  const pinnedCount = countPinned(participants);
  const memberColors = useMemo(() => assignMemberColors(participants), [participants]);
  const colorOf = useCallback(
    (userId: number) => memberColors.get(userId) ?? FALLBACK_MEMBER_COLOR,
    [memberColors],
  );
  const memberPins = useMemo<MemberPin[]>(
    () =>
      participants.flatMap((p) =>
        p.location && p.userId !== user?.id
          ? [{ userId: p.userId, name: p.name, color: colorOf(p.userId), ...p.location }]
          : [],
      ),
    [participants, user?.id, colorOf],
  );

  const routesShown = openRoute !== null && pinnedCount > 0;
  const routesQuery = useQuery(
    groupRoutesQueryOptions(meetupId, openRoute?.venueId ?? 0, routesShown),
  );
  const routesData = routesShown && !routesQuery.isError ? routesQuery.data : undefined;
  const mapRoutes = useMemo<MapRoute[] | null>(
    () =>
      routesData
        ? routesData.map((r) => ({ userId: r.userId, color: colorOf(r.userId), path: r.path }))
        : null,
    [routesData, colorOf],
  );

  const routeToggle = useCallback(
    (slot: string, venueId: number) => {
      const open = openRoute?.slot === slot;
      return {
        open,
        onToggle: () => {
          setOpenRoute(open ? null : { slot, venueId, listKey });
          if (!open) setSelectedVenueId(venueId);
        },
      };
    },
    [openRoute, listKey],
  );

  const candidatePins = useMemo<CandidatePin[]>(
    () =>
      candidates.map((c) => ({
        venueId: c.venue.id,
        rank: c.rank,
        name: c.venue.name,
        lat: c.venue.lat,
        lng: c.venue.lng,
      })),
    [candidates],
  );
  const confirmed = meetup?.confirmedVenue ?? null;
  const confirmedPin = useMemo<ConfirmedPin | null>(
    () =>
      confirmed
        ? { venueId: confirmed.id, name: confirmed.name, lat: confirmed.lat, lng: confirmed.lng }
        : null,
    [confirmed],
  );

  async function refresh(): Promise<void> {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['meetup', meetupId] }),
      queryClient.invalidateQueries({ queryKey: ['meetups'] }),
    ]);
  }

  function onActionError(err: unknown): void {
    setActionError(
      err instanceof ApiError ? err.message : 'Something went wrong. Please try again.',
    );
  }

  const leave = useMutation({
    mutationFn: () => leaveMeetup(meetupId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['meetups'] });
      queryClient.removeQueries({ queryKey: ['meetup', meetupId] });
      navigate('/meetups');
    },
    onError: onActionError,
  });

  const remove = useMutation({
    mutationFn: (userId: number) => removeParticipant(meetupId, userId),
    onSuccess: refresh,
    onError: onActionError,
  });

  const registerCard = useCallback((venueId: number, element: HTMLElement | null) => {
    if (element) cardRefs.current.set(venueId, element);
    else cardRefs.current.delete(venueId);
  }, []);

  const selectFromMap = useCallback((venueId: number) => {
    setSelectedVenueId(venueId);
    const card = cardRefs.current.get(venueId);
    if (card && typeof card.scrollIntoView === 'function') {
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, []);

  const moveDraft = useCallback((point: MapPoint) => setDraft(point), []);

  async function copyCode(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      setCopyMessage('Copied');
    } catch {
      setCopyMessage('Could not copy. Select the code and copy it manually.');
    }
  }

  if (!validId || (isError && error instanceof ApiError && error.status === 404)) {
    return (
      <Centered>
        <div className="rounded-lg border border-gray-200 bg-white p-6 text-center">
          <h1 className="text-xl font-bold text-gray-900">Meetup not found</h1>
          <Link
            to="/meetups"
            className="mt-3 inline-block text-sm font-medium text-blue-600 hover:text-blue-700"
          >
            Back to meetups
          </Link>
        </div>
      </Centered>
    );
  }

  if (isPending) {
    return (
      <Centered>
        <p className="py-8 text-center text-gray-600">Loading…</p>
      </Centered>
    );
  }

  if (isError) {
    return (
      <Centered>
        <div className="rounded-lg border border-gray-200 bg-white p-6 text-center">
          <p className="text-sm text-gray-700">
            {error instanceof ApiError ? error.message : 'Something went wrong'}
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className={`mt-3 ${SECONDARY_BUTTON_CLASS}`}
          >
            Retry
          </button>
        </div>
      </Centered>
    );
  }

  const isLeader = me?.role === 'LEADER';
  const isOpen = meetup.status === 'OPEN';
  const busy = leave.isPending || remove.isPending;
  const myPin = draft ?? meetup.myLocation;
  const routeVenueName =
    openRoute === null
      ? null
      : (candidates.find((c) => c.venue.id === openRoute.venueId)?.venue.name ??
        (confirmed?.id === openRoute.venueId ? confirmed.name : null));
  const confirmedDistrict =
    candidates.find((c) => c.venue.id === confirmed?.id)?.venue.district ?? null;

  function handleLeave(): void {
    if (window.confirm('Leave this meetup?')) {
      setActionError(null);
      leave.mutate();
    }
  }

  function handleRemove(userId: number, name: string): void {
    if (window.confirm(`Remove ${name} from this meetup?`)) {
      setActionError(null);
      remove.mutate(userId);
    }
  }

  function placeAndFly(point: MapPoint): void {
    setDraft(point);
    mapRef.current?.flyTo(point);
  }

  function selectCandidate(candidate: Candidate): void {
    setSelectedVenueId(candidate.venue.id);
    mapRef.current?.flyTo({ lat: candidate.venue.lat, lng: candidate.venue.lng });
  }

  return (
    <div className="flex min-w-0 flex-col lg:grid lg:h-full lg:min-h-0 lg:grid-cols-[420px_minmax(0,1fr)]">
      <div className="h-[55vh] min-h-[300px] w-full lg:sticky lg:top-0 lg:col-start-2 lg:row-start-1 lg:h-full lg:min-h-[520px]">
        <MeetupMap
          ref={mapRef}
          className="h-full"
          myPin={isMember ? myPin : null}
          myColor={colorOf(user?.id ?? 0)}
          myPinPending={draft !== null}
          members={memberPins}
          onMyPinMove={isMember && isOpen ? moveDraft : undefined}
          candidates={candidatePins}
          selectedVenueId={selectedVenueId}
          confirmedVenue={confirmedPin}
          routes={mapRoutes}
          routeEndLabel={routeVenueName}
          onSelectVenue={selectFromMap}
        />
      </div>

      <div className="flex min-w-0 flex-col gap-4 p-4 lg:col-start-1 lg:row-start-1 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:border-r lg:border-gray-200">
        <Link
          to="/meetups"
          className="self-start rounded text-sm font-medium text-blue-600 hover:text-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          ← Back to meetups
        </Link>

        <section className={CARD_CLASS}>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="min-w-0 text-2xl font-bold break-words text-gray-900">
              {meetup.title}
            </h1>
            <MeetupStatusBadge status={meetup.status} />
          </div>
          <p className="text-sm text-gray-700">When: {formatVietnamTime(meetup.meetingTime)}</p>
          <p className="text-sm text-gray-700">Category: {meetup.category?.name ?? '—'}</p>
          <p className="text-sm text-gray-700">Goal: {OBJECTIVE_LABELS[meetup.objective]}</p>
          {me ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
              <span>Invite code:</span>
              <code className="rounded bg-gray-100 px-2 py-1 font-mono break-all text-gray-900">
                {meetup.inviteCode}
              </code>
              <button
                type="button"
                onClick={() => copyCode(meetup.inviteCode)}
                className={SECONDARY_BUTTON_CLASS}
              >
                Copy
              </button>
              {copyMessage ? <span aria-live="polite">{copyMessage}</span> : null}
            </div>
          ) : null}
          {me && !isLeader && isOpen ? (
            <div>
              <button
                type="button"
                onClick={handleLeave}
                disabled={busy}
                className={SECONDARY_BUTTON_CLASS}
              >
                Leave
              </button>
            </div>
          ) : null}
        </section>

        {actionError ? (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {actionError}
          </div>
        ) : null}

        <MembersCard
          participants={meetup.participants}
          memberColors={memberColors}
          canRemove={isLeader && isOpen}
          busy={busy}
          onRemove={handleRemove}
        />

        {me ? (
          <>
            <YourStartCard
              meetupId={meetupId}
              isOpen={isOpen}
              saved={meetup.myLocation}
              draft={draft}
              pinnedCount={pinnedCount}
              participantCount={meetup.participants.length}
              onPlace={placeAndFly}
              onSaved={() => setDraft(null)}
            />
            <VenuesPanel
              meetupId={meetupId}
              status={meetup.status}
              isLeader={isLeader}
              pinnedCount={pinnedCount}
              memberColors={memberColors}
              candidates={candidates}
              candidatesState={
                candidatesQuery.isPending ? 'pending' : candidatesQuery.isError ? 'error' : 'ready'
              }
              candidatesError={candidatesQuery.error}
              results={resultsQuery.data}
              confirmedVenueId={confirmed?.id ?? null}
              selectedVenueId={selectedVenueId}
              onSelect={selectCandidate}
              onFound={() => setSelectedVenueId(null)}
              registerCard={registerCard}
              routeToggle={routeToggle}
              onError={setActionError}
            />
            <StatusPanel
              meetupId={meetupId}
              status={meetup.status}
              isLeader={isLeader}
              confirmedVenue={confirmed}
              confirmedDistrict={confirmedDistrict}
              pinnedCount={pinnedCount}
              memberColors={memberColors}
              routeToggle={routeToggle}
              onError={setActionError}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}
