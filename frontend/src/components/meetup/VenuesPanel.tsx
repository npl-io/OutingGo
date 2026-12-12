import { useState } from 'react';
import type { ReactElement } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { confirmMeetup, recommend, vote } from '../../api/meetups';
import { ApiError } from '../../api/types';
import type { Candidate, MeetupStatus, ResultCandidate, VoteResults } from '../../api/types';
import { formatMinutes, messageForErrorCode } from '../../lib/meetupFormat';
import { findLeaders } from '../../lib/voteLeaders';
import MeetupRoute from '../MeetupRoute';
import { CARD_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from './styles';

const MIN_PINNED = 2;

interface RouteToggle {
  open: boolean;
  onToggle: () => void;
}

interface Props {
  meetupId: number;
  status: MeetupStatus;
  isLeader: boolean;
  hasLocation: boolean;
  pinnedCount: number;
  candidates: Candidate[];
  candidatesState: 'pending' | 'error' | 'ready';
  candidatesError: unknown;
  results: VoteResults | undefined;
  confirmedVenueId: number | null;
  selectedVenueId: number | null;
  onSelect: (candidate: Candidate) => void;
  onFound: () => void;
  registerCard: (venueId: number, element: HTMLElement | null) => void;
  routeToggle: (slot: string, venueId: number) => RouteToggle;
  onError: (message: string | null) => void;
}

function errorText(err: unknown): string {
  return messageForErrorCode(err instanceof ApiError ? err.code : undefined);
}

export default function VenuesPanel({
  meetupId,
  status,
  isLeader,
  hasLocation,
  pinnedCount,
  candidates,
  candidatesState,
  candidatesError,
  results,
  confirmedVenueId,
  selectedVenueId,
  onSelect,
  onFound,
  registerCard,
  routeToggle,
  onError,
}: Props): ReactElement {
  const queryClient = useQueryClient();
  const isOpen = status === 'OPEN';
  const [message, setMessage] = useState<string | null>(null);

  async function refresh(): Promise<void> {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['results', meetupId] }),
      queryClient.invalidateQueries({ queryKey: ['meetup', meetupId] }),
      queryClient.invalidateQueries({ queryKey: ['meetups'] }),
    ]);
  }

  const find = useMutation({
    mutationFn: () => recommend(meetupId),
    onSuccess: async () => {
      onError(null);
      onFound();
      setMessage('Venues updated.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['candidates', meetupId] }),
        queryClient.invalidateQueries({ queryKey: ['results', meetupId] }),
      ]);
    },
    onError: (err) => {
      setMessage(null);
      onError(errorText(err));
    },
  });

  const resultOptions = {
    onSuccess: async (): Promise<void> => {
      onError(null);
      await refresh();
    },
    onError: (err: unknown): void => onError(errorText(err)),
  };
  const castVote = useMutation({
    mutationFn: (candidateId: number) => vote(meetupId, candidateId),
    ...resultOptions,
  });
  const confirm = useMutation({
    mutationFn: (candidateId: number) => confirmMeetup(meetupId, candidateId),
    ...resultOptions,
  });

  const busy = castVote.isPending || confirm.isPending;
  const canFind = pinnedCount >= MIN_PINNED;
  const resultByVenue = new Map<number, ResultCandidate>(
    (results?.candidates ?? []).map((r) => [r.venue.id, r]),
  );
  const myVote = results?.meta.myVoteCandidateId ?? null;
  const participantCount = Math.max(1, results?.meta.participantCount ?? 1);
  const { leaders, isTie } = findLeaders(results?.candidates ?? []);

  function handleConfirm(candidateId: number, name: string): void {
    const ok = window.confirm(
      `Confirm "${name}" as the venue? Votes are advisory, and this choice is final.`,
    );
    if (ok) {
      onError(null);
      confirm.mutate(candidateId);
    }
  }

  return (
    <section aria-labelledby="venues-title" className={CARD_CLASS}>
      <h2 id="venues-title" className="text-lg font-semibold text-gray-900">
        Recommended venues
      </h2>

      {isOpen && isLeader ? (
        <div className="flex flex-col gap-1">
          <div>
            <button
              type="button"
              className={PRIMARY_BUTTON_CLASS}
              disabled={!canFind || find.isPending}
              onClick={() => {
                setMessage(null);
                onError(null);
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
          <p className="text-xs text-gray-500">Running this again replaces the previous results.</p>
        </div>
      ) : null}
      {message ? (
        <p aria-live="polite" className="text-sm text-green-700">
          {message}
        </p>
      ) : null}

      {candidatesState === 'pending' ? (
        <p className="text-sm text-gray-600">Loading…</p>
      ) : candidatesState === 'error' ? (
        <p className="text-sm text-red-700">{errorText(candidatesError)}</p>
      ) : candidates.length === 0 ? (
        <p className="text-sm text-gray-500">No results yet</p>
      ) : (
        <>
          {results ? (
            <p className="text-sm text-gray-700">
              {results.meta.votedCount} of {results.meta.participantCount} members have voted
            </p>
          ) : null}
          {isOpen && isLeader && leaders.length > 0 ? (
            <p className="text-sm text-gray-700" aria-live="polite">
              {isTie
                ? `Tie between ${leaders.map((c) => c.venue.name).join(', ')}`
                : `Leading: ${leaders[0]?.venue.name}`}
            </p>
          ) : null}
          <ol aria-label="Ranked venues" className="flex flex-col gap-3">
            {candidates.map((c) => {
              const result = resultByVenue.get(c.venue.id);
              const selected = selectedVenueId === c.venue.id;
              const isConfirmed = confirmedVenueId === c.venue.id;
              const mine = result !== undefined && myVote === result.candidateId;
              const votes = result?.voteCount ?? 0;
              return (
                <li
                  key={c.venue.id}
                  ref={(el) => registerCard(c.venue.id, el)}
                  data-venue-id={c.venue.id}
                  className={`flex scroll-mt-4 flex-col gap-2 rounded-md border p-3 text-sm ${
                    isConfirmed
                      ? 'border-green-500 bg-green-50'
                      : selected
                        ? 'border-red-400 bg-red-50'
                        : 'border-gray-200 bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelect(c)}
                    aria-pressed={selected}
                    aria-label={`Show #${c.rank} ${c.venue.name} on the map`}
                    className="flex min-w-0 items-start gap-3 rounded-md text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <span
                      aria-hidden="true"
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${
                        isConfirmed ? 'bg-green-600' : selected ? 'bg-red-600' : 'bg-gray-700'
                      }`}
                    >
                      {c.rank}
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="font-medium break-words text-gray-900">
                        #{c.rank} {c.venue.name}
                        {isConfirmed ? (
                          <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800">
                            Confirmed
                          </span>
                        ) : null}
                        {mine ? (
                          <span className="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-700">
                            Your vote
                          </span>
                        ) : null}
                      </span>
                      <span className="text-gray-600 break-words">
                        {c.venue.category.name}
                        {c.venue.district ? ` · ${c.venue.district}` : ''}
                      </span>
                    </span>
                  </button>

                  <p className="text-gray-700">
                    Total {formatMinutes(c.totalSec)} · spread {(c.spreadSec / 60).toFixed(1)} min
                  </p>
                  <ul aria-label="Travel time per member" className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-600">
                    {c.members.map((m) => (
                      <li key={m.userId}>
                        {m.name}: {formatMinutes(m.seconds)}
                      </li>
                    ))}
                  </ul>

                  {result ? (
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between gap-2 text-xs text-gray-700">
                        <span>
                          {votes} {votes === 1 ? 'vote' : 'votes'}
                        </span>
                        {result.voters.length > 0 ? (
                          <span className="truncate text-gray-500">
                            {result.voters.map((v) => v.name).join(', ')}
                          </span>
                        ) : null}
                      </div>
                      <div
                        role="meter"
                        aria-label={`Votes for ${c.venue.name}`}
                        aria-valuemin={0}
                        aria-valuemax={participantCount}
                        aria-valuenow={votes}
                        className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100"
                      >
                        <div
                          className="h-full rounded-full bg-blue-500"
                          style={{ width: `${Math.min(100, (votes / participantCount) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-start gap-2">
                    {isOpen && result ? (
                      <button
                        type="button"
                        className={SECONDARY_BUTTON_CLASS}
                        disabled={busy || mine}
                        onClick={() => {
                          onError(null);
                          castVote.mutate(result.candidateId);
                        }}
                      >
                        {castVote.isPending && castVote.variables === result.candidateId
                          ? 'Voting…'
                          : 'Vote'}
                      </button>
                    ) : null}
                    {isOpen && isLeader && result ? (
                      <button
                        type="button"
                        className={PRIMARY_BUTTON_CLASS}
                        disabled={busy}
                        onClick={() => handleConfirm(result.candidateId, c.venue.name)}
                      >
                        {confirm.isPending && confirm.variables === result.candidateId
                          ? 'Confirming…'
                          : 'Confirm this venue'}
                      </button>
                    ) : null}
                    <div className="w-full">
                      <MeetupRoute
                        meetupId={meetupId}
                        venueId={c.venue.id}
                        venueName={c.venue.name}
                        hasLocation={hasLocation}
                        showMap={false}
                        {...routeToggle(`candidate-${c.venue.id}`, c.venue.id)}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}
