import type { ReactElement } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { cancelMeetup, completeMeetup } from '../../api/meetups';
import { ApiError } from '../../api/types';
import type { ConfirmedVenue, MeetupStatus } from '../../api/types';
import { messageForErrorCode } from '../../lib/meetupFormat';
import GroupRoutes from './GroupRoutes';
import type { RouteToggle } from './GroupRoutes';
import { CARD_CLASS, DANGER_BUTTON_CLASS, PRIMARY_BUTTON_CLASS } from './styles';

interface Props {
  meetupId: number;
  status: MeetupStatus;
  isLeader: boolean;
  confirmedVenue: ConfirmedVenue | null;
  confirmedDistrict: string | null;
  pinnedCount: number;
  memberColors: ReadonlyMap<number, string>;
  routeToggle: (slot: string, venueId: number) => RouteToggle;
  onError: (message: string | null) => void;
}

function errorText(err: unknown): string {
  return messageForErrorCode(err instanceof ApiError ? err.code : undefined);
}

/** Confirmed / cancelled banner and the Leader's complete and cancel actions. */
export default function StatusPanel({
  meetupId,
  status,
  isLeader,
  confirmedVenue,
  confirmedDistrict,
  pinnedCount,
  memberColors,
  routeToggle,
  onError,
}: Props): ReactElement | null {
  const queryClient = useQueryClient();
  const isOpen = status === 'OPEN';

  const options = {
    onSuccess: async (): Promise<void> => {
      onError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['results', meetupId] }),
        queryClient.invalidateQueries({ queryKey: ['meetup', meetupId] }),
        queryClient.invalidateQueries({ queryKey: ['meetups'] }),
      ]);
    },
    onError: (err: unknown): void => onError(errorText(err)),
  };
  const cancel = useMutation({ mutationFn: () => cancelMeetup(meetupId), ...options });
  const complete = useMutation({ mutationFn: () => completeMeetup(meetupId), ...options });
  const busy = cancel.isPending || complete.isPending;

  const showConfirmed = (status === 'CONFIRMED' || status === 'COMPLETED') && confirmedVenue;
  const canComplete = isLeader && status === 'CONFIRMED';
  const canCancel = isLeader && (isOpen || status === 'CONFIRMED');

  if (status !== 'CANCELLED' && !showConfirmed && !canComplete && !canCancel) return null;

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
    <section aria-label="Meetup status" className={CARD_CLASS}>
      {status === 'CANCELLED' ? (
        <div
          role="status"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-base font-semibold text-red-800"
        >
          This meetup was cancelled
        </div>
      ) : null}
      {showConfirmed ? (
        <>
          <div
            role="status"
            className="rounded-md border border-green-300 bg-green-50 px-4 py-3 text-green-900"
          >
            <p className="text-xs font-semibold tracking-wide uppercase">
              {status === 'COMPLETED' ? 'Completed at' : 'Confirmed venue'}
            </p>
            <p className="text-lg font-bold break-words">{confirmedVenue.name}</p>
            <p className="text-sm break-words">
              {confirmedVenue.address}
              {confirmedDistrict ? ` · ${confirmedDistrict}` : ''}
            </p>
          </div>
          <GroupRoutes
            meetupId={meetupId}
            venueId={confirmedVenue.id}
            pinnedCount={pinnedCount}
            memberColors={memberColors}
            {...routeToggle('confirmed', confirmedVenue.id)}
          />
        </>
      ) : null}
      {canComplete || canCancel ? (
        <div className="flex flex-wrap gap-2">
          {canComplete ? (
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
