import { useState } from 'react';
import type { ReactElement } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cancelMeetup, completeMeetup, confirmMeetup, getResults, vote } from '../api/meetups';
import { ApiError } from '../api/types';
import type { ConfirmedVenue, MeetupStatus } from '../api/types';
import { messageForErrorCode } from '../lib/meetupFormat';
import { findLeaders } from '../lib/voteLeaders';
import MeetupRoute from './MeetupRoute';

const PRIMARY_BUTTON_CLASS =
  'rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50';
const SECONDARY_BUTTON_CLASS =
  'rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50';
const DANGER_BUTTON_CLASS =
  'rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 focus:outline-none focus:ring-1 focus:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50';

interface Props {
  meetupId: number;
  status: MeetupStatus;
  isLeader: boolean;
  confirmedVenue: ConfirmedVenue | null;
  hasLocation: boolean;
  onError: (message: string | null) => void;
}

function errorText(err: unknown): string {
  return err instanceof ApiError ? messageForErrorCode(err.code) : messageForErrorCode(undefined);
}

export default function MeetupResultsSection({
  meetupId,
  status,
  isLeader,
  confirmedVenue,
  hasLocation,
  onError,
}: Props): ReactElement {
  const queryClient = useQueryClient();
  const isOpen = status === 'OPEN';

  const resultsQuery = useQuery({
    queryKey: ['results', meetupId],
    queryFn: () => getResults(meetupId),
  });

  async function refresh(): Promise<void> {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['results', meetupId] }),
      queryClient.invalidateQueries({ queryKey: ['meetup', meetupId] }),
      queryClient.invalidateQueries({ queryKey: ['meetups'] }),
    ]);
  }

  const options = {
    onSuccess: async (): Promise<void> => {
      onError(null);
      await refresh();
    },
    onError: (err: unknown): void => onError(errorText(err)),
  };

  const castVote = useMutation({
    mutationFn: (candidateId: number) => vote(meetupId, candidateId),
    ...options,
  });
  const confirm = useMutation({
    mutationFn: (candidateId: number) => confirmMeetup(meetupId, candidateId),
    ...options,
  });
  const cancel = useMutation({ mutationFn: () => cancelMeetup(meetupId), ...options });
  const complete = useMutation({ mutationFn: () => completeMeetup(meetupId), ...options });

  const busy = castVote.isPending || confirm.isPending || cancel.isPending || complete.isPending;
  const results = resultsQuery.data;
  const candidates = results?.candidates ?? [];
  const myVote = results?.meta.myVoteCandidateId ?? null;
  const { leaders, isTie } = findLeaders(candidates);
  const confirmedDistrict =
    candidates.find((c) => c.venue.id === confirmedVenue?.id)?.venue.district ?? null;
  const canCancel = isLeader && (isOpen || status === 'CONFIRMED');

  // One open route at a time; `slot` tells apart the banner button and the row buttons.
  const [openRoute, setOpenRoute] = useState<{ slot: string; listKey: string } | null>(null);
  const venueIds = candidates.map((c) => c.venue.id).sort((a, b) => a - b);
  const listKey = `${status}|${venueIds.join(',')}`;
  if (openRoute && openRoute.listKey !== listKey) setOpenRoute(null);

  function routeProps(slot: string): { open: boolean; onToggle: () => void } {
    const open = openRoute?.slot === slot;
    return { open, onToggle: () => setOpenRoute(open ? null : { slot, listKey }) };
  }

  function handleConfirm(candidateId: number, name: string): void {
    const ok = window.confirm(
      `Confirm "${name}" as the venue? Votes are advisory, and this choice is final.`,
    );
    if (ok) {
      onError(null);
      confirm.mutate(candidateId);
    }
  }

  function handleCancel(): void {
    if (window.confirm('Cancel this meetup? This cannot be undone.')) {
      onError(null);
      cancel.mutate();
    }
  }

  function handleComplete(): void {
    if (window.confirm('Mark this meetup as completed?')) {
      onError(null);
      complete.mutate();
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-6">
      {status === 'CANCELLED' ? (
        <div
          role="status"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-base font-semibold text-red-800"
        >
          This meetup was cancelled
        </div>
      ) : null}
      {(status === 'CONFIRMED' || status === 'COMPLETED') && confirmedVenue ? (
        <div
          role="status"
          className="rounded-md border border-green-300 bg-green-50 px-4 py-3 text-green-900"
        >
          <p className="text-xs font-semibold uppercase tracking-wide">
            {status === 'COMPLETED' ? 'Completed at' : 'Confirmed venue'}
          </p>
          <p className="text-lg font-bold">{confirmedVenue.name}</p>
          <p className="text-sm">
            {confirmedVenue.address}
            {confirmedDistrict ? ` · ${confirmedDistrict}` : ''}
          </p>
        </div>
      ) : null}
      {(status === 'CONFIRMED' || status === 'COMPLETED') &&
      confirmedVenue &&
      !resultsQuery.isPending ? (
        <MeetupRoute
          meetupId={meetupId}
          venueId={confirmedVenue.id}
          venueName={confirmedVenue.name}
          hasLocation={hasLocation}
          {...routeProps('confirmed')}
        />
      ) : null}

      <h2 className="text-lg font-semibold text-gray-900">Voting</h2>

      {resultsQuery.isPending ? (
        <p className="text-sm text-gray-600">Loading…</p>
      ) : resultsQuery.isError ? (
        <p className="text-sm text-red-700">{errorText(resultsQuery.error)}</p>
      ) : candidates.length === 0 ? (
        <p className="text-sm text-gray-500">No venues to vote on yet</p>
      ) : (
        <>
          <p className="text-sm text-gray-700">
            {results?.meta.votedCount} of {results?.meta.participantCount} members have voted
          </p>
          {isOpen && isLeader && leaders.length > 0 ? (
            <p className="text-sm text-gray-700" aria-live="polite">
              {isTie
                ? `Tie between ${leaders.map((c) => c.venue.name).join(', ')}`
                : `Leading: ${leaders[0]?.venue.name}`}
            </p>
          ) : null}
          <ul className="flex flex-col gap-2">
            {candidates.map((c) => {
              const mine = myVote === c.candidateId;
              const isConfirmed = confirmedVenue?.id === c.venue.id;
              return (
                <li
                  key={c.candidateId}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm ${
                    isConfirmed ? 'border-green-400 bg-green-50' : 'border-gray-200'
                  }`}
                >
                  <div className="flex flex-col gap-0.5">
                    <div className="font-medium text-gray-900">
                      #{c.rank} {c.venue.name}
                      {mine ? (
                        <span className="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-700">
                          Your vote
                        </span>
                      ) : null}
                    </div>
                    <div className="text-gray-700">
                      {c.voteCount} {c.voteCount === 1 ? 'vote' : 'votes'}
                      {c.voters.length > 0 ? ` · ${c.voters.map((v) => v.name).join(', ')}` : ''}
                    </div>
                  </div>
                  {isOpen ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={SECONDARY_BUTTON_CLASS}
                        disabled={busy || mine}
                        onClick={() => {
                          onError(null);
                          castVote.mutate(c.candidateId);
                        }}
                      >
                        {castVote.isPending && castVote.variables === c.candidateId
                          ? 'Voting…'
                          : 'Vote'}
                      </button>
                      {isLeader ? (
                        <button
                          type="button"
                          className={PRIMARY_BUTTON_CLASS}
                          disabled={busy}
                          onClick={() => handleConfirm(c.candidateId, c.venue.name)}
                        >
                          {confirm.isPending && confirm.variables === c.candidateId
                            ? 'Confirming…'
                            : 'Confirm this venue'}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  <MeetupRoute
                    meetupId={meetupId}
                    venueId={c.venue.id}
                    venueName={c.venue.name}
                    hasLocation={hasLocation}
                    {...routeProps(`candidate-${c.candidateId}`)}
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}

      {canCancel || (isLeader && status === 'CONFIRMED') ? (
        <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-3">
          {isLeader && status === 'CONFIRMED' ? (
            <button
              type="button"
              className={PRIMARY_BUTTON_CLASS}
              disabled={busy}
              onClick={handleComplete}
            >
              {complete.isPending ? 'Completing…' : 'Mark as completed'}
            </button>
          ) : null}
          {canCancel ? (
            <button
              type="button"
              className={DANGER_BUTTON_CLASS}
              disabled={busy}
              onClick={handleCancel}
            >
              {cancel.isPending ? 'Cancelling…' : 'Cancel meetup'}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
