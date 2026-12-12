import type { ReactElement } from 'react';
import type { MeetupParticipant } from '../../api/types';
import { FALLBACK_MEMBER_COLOR } from '../../lib/memberColors';
import { formatVietnamDate } from '../../lib/meetupFormat';
import { ColorDot } from './GroupRoutes';
import { CARD_CLASS, SECONDARY_BUTTON_CLASS } from './styles';

interface Props {
  participants: MeetupParticipant[];
  memberColors: ReadonlyMap<number, string>;
  canRemove: boolean;
  busy: boolean;
  onRemove: (userId: number, name: string) => void;
}

export default function MembersCard({
  participants,
  memberColors,
  canRemove,
  busy,
  onRemove,
}: Props): ReactElement {
  return (
    <section aria-labelledby="members-title" className={CARD_CLASS}>
      <h2 id="members-title" className="text-lg font-semibold text-gray-900">
        Participants ({participants.length})
      </h2>
      <ul className="flex flex-col divide-y divide-gray-100">
        {participants.map((participant) => (
          <li
            key={participant.userId}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <ColorDot color={memberColors.get(participant.userId) ?? FALLBACK_MEMBER_COLOR} />
              <span className="text-sm font-medium break-words text-gray-900">
                {participant.name}
              </span>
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
            {canRemove && participant.role !== 'LEADER' ? (
              <button
                type="button"
                onClick={() => onRemove(participant.userId, participant.name)}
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
  );
}
