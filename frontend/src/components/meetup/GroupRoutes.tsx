import type { ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { MemberRoute } from '../../api/meetups';
import { ApiError } from '../../api/types';
import { groupRoutesQueryOptions } from '../../lib/groupRoutesQuery';
import { FALLBACK_MEMBER_COLOR } from '../../lib/memberColors';
import { formatRouteSummary, messageForErrorCode } from '../../lib/meetupFormat';
import { SECONDARY_BUTTON_CLASS } from './styles';

export interface RouteToggle {
  open: boolean;
  onToggle: () => void;
}

interface Props extends RouteToggle {
  meetupId: number;
  venueId: number;
  pinnedCount: number;
  memberColors: ReadonlyMap<number, string>;
}

export function ColorDot({ color }: { color: string }): ReactElement {
  return (
    <span
      aria-hidden="true"
      data-color={color}
      className="inline-block h-3 w-3 shrink-0 rounded-full border border-white shadow ring-1 ring-gray-300"
      style={{ backgroundColor: color }}
    />
  );
}

/** Fastest first; ties keep participant order. */
export function RoutesLegend({
  routes,
  memberColors,
}: {
  routes: MemberRoute[];
  memberColors: ReadonlyMap<number, string>;
}): ReactElement {
  const sorted = [...routes].sort((a, b) => a.seconds - b.seconds);
  return (
    <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
      <ul aria-label="Routes legend" className="flex flex-col gap-1.5">
        {sorted.map((route) => (
          <li key={route.userId} className="flex items-center gap-2 text-sm">
            <ColorDot color={memberColors.get(route.userId) ?? FALLBACK_MEMBER_COLOR} />
            <span className="font-medium break-words text-gray-900">{route.name}</span>
            <span className="text-gray-600">
              {formatRouteSummary(route.seconds, route.distanceM)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "Show routes" for one venue: every pinned member's route on the page map, plus a legend. */
export default function GroupRoutes({
  meetupId,
  venueId,
  pinnedCount,
  memberColors,
  open,
  onToggle,
}: Props): ReactElement {
  const canShow = pinnedCount > 0;
  const shown = open && canShow;
  const query = useQuery(groupRoutesQueryOptions(meetupId, venueId, shown));
  const loading = shown && query.isFetching && !query.data;
  const routes = shown && !query.isError ? query.data : undefined;

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          className={SECONDARY_BUTTON_CLASS}
          disabled={!canShow || loading}
          onClick={onToggle}
        >
          {loading ? 'Loading…' : shown ? 'Hide routes' : 'Show routes'}
        </button>
        {!canShow ? <span className="text-gray-500">No member has pinned a location yet</span> : null}
        {shown && query.isError ? (
          <span className="text-red-700" aria-live="polite">
            {messageForErrorCode(query.error instanceof ApiError ? query.error.code : undefined)}
          </span>
        ) : null}
      </div>
      {routes ? <RoutesLegend routes={routes} memberColors={memberColors} /> : null}
    </div>
  );
}
