import { useState } from 'react';
import type { ReactElement } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getMeetup, leaveMeetup, removeParticipant } from '../api/meetups';
import { ApiError } from '../api/types';
import { useAuth } from '../auth/useAuth';
import MeetupLocationSection from '../components/MeetupLocationSection';
import MeetupResultsSection from '../components/MeetupResultsSection';
import MeetupStatusBadge from '../components/MeetupStatusBadge';
import { OBJECTIVE_LABELS, formatVietnamDate, formatVietnamTime } from '../lib/meetupFormat';

const SECONDARY_BUTTON_CLASS =
  'rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50';

export default function MeetupDetailPage(): ReactElement {
  const { id } = useParams();
  const meetupId = Number(id);
  const validId = Number.isInteger(meetupId) && meetupId >= 1;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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
      <div className="rounded-lg border border-gray-200 bg-white p-6 text-center">
        <h1 className="text-xl font-bold text-gray-900">Meetup not found</h1>
        <Link
          to="/meetups"
          className="mt-3 inline-block text-sm font-medium text-blue-600 hover:text-blue-700"
        >
          Back to meetups
        </Link>
      </div>
    );
  }

  if (isPending) {
    return <p className="py-8 text-center text-gray-600">Loading…</p>;
  }

  if (isError) {
    return (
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
    );
  }

  const me = meetup.participants.find((participant) => participant.userId === user?.id);
  const isLeader = me?.role === 'LEADER';
  const isOpen = meetup.status === 'OPEN';
  const busy = leave.isPending || remove.isPending;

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

  return (
    <div className="flex flex-col gap-4">
      <Link to="/meetups" className="text-sm font-medium text-blue-600 hover:text-blue-700">
        ← Back to meetups
      </Link>

      <section className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-white p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-gray-900">{meetup.title}</h1>
          <MeetupStatusBadge status={meetup.status} />
        </div>
        <p className="text-sm text-gray-700">When: {formatVietnamTime(meetup.meetingTime)}</p>
        <p className="text-sm text-gray-700">Category: {meetup.category?.name ?? '—'}</p>
        <p className="text-sm text-gray-700">Goal: {OBJECTIVE_LABELS[meetup.objective]}</p>
        {me ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
            <span>Invite code:</span>
            <code className="rounded bg-gray-100 px-2 py-1 font-mono text-gray-900">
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

      <section className="rounded-lg border border-gray-200 bg-white p-6">
        <h2 className="mb-3 text-lg font-semibold text-gray-900">
          Participants ({meetup.participants.length})
        </h2>
        <ul className="flex flex-col divide-y divide-gray-100">
          {meetup.participants.map((participant) => (
            <li
              key={participant.userId}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-gray-900">{participant.name}</span>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-700">
                  {participant.role}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    participant.hasLocation
                      ? 'bg-green-100 text-green-700'
                      : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {participant.hasLocation ? 'Location set' : 'No location yet'}
                </span>
                <span className="text-xs text-gray-500">
                  Joined {formatVietnamDate(participant.joinedAt)}
                </span>
              </div>
              {isLeader && isOpen && participant.role !== 'LEADER' ? (
                <button
                  type="button"
                  onClick={() => handleRemove(participant.userId, participant.name)}
                  disabled={busy}
                  className={SECONDARY_BUTTON_CLASS}
                >
                  Remove
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {me ? (
        <>
          <MeetupResultsSection
            meetupId={meetupId}
            status={meetup.status}
            isLeader={isLeader}
            confirmedVenue={meetup.confirmedVenue}
            hasLocation={me.hasLocation}
            onError={setActionError}
          />
          <MeetupLocationSection
            meetupId={meetupId}
            isOpen={isOpen}
            isLeader={isLeader}
            confirmedVenueId={meetup.confirmedVenue?.id ?? null}
          />
        </>
      ) : null}
    </div>
  );
}
