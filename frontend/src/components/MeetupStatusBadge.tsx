import type { ReactElement } from 'react';
import type { MeetupStatus } from '../api/types';

const STATUS_CLASS: Record<MeetupStatus, string> = {
  OPEN: 'bg-green-100 text-green-700',
  CONFIRMED: 'bg-blue-100 text-blue-700',
  COMPLETED: 'bg-gray-200 text-gray-700',
  CANCELLED: 'bg-red-100 text-red-700',
};

export default function MeetupStatusBadge({ status }: { status: MeetupStatus }): ReactElement {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_CLASS[status]}`}>
      {status}
    </span>
  );
}
