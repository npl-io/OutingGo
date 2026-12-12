import { useMemo } from 'react';
import type { ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getMyRoute } from '../api/meetups';
import { ApiError } from '../api/types';
import { formatRouteSummary, messageForErrorCode } from '../lib/meetupFormat';
import LeafletMap from './LeafletMap';
import type { MapMarker, MapPolyline } from './LeafletMap';

interface Props {
  meetupId: number;
  venueId: number;
  venueName: string;
  hasLocation: boolean;
  open: boolean;
  onToggle: () => void;
}

export default function MeetupRoute({
  meetupId,
  venueId,
  venueName,
  hasLocation,
  open,
  onToggle,
}: Props): ReactElement {
  const shown = open && hasLocation;
  // Under the ['meetup', id] prefix so that invalidating the meetup refetches the route too.
  const query = useQuery({
    queryKey: ['meetup', meetupId, 'route', venueId],
    queryFn: () => getMyRoute(meetupId, venueId),
    enabled: shown,
    retry: false,
    gcTime: 0,
  });
  const loading = shown && query.isFetching && !query.data;
  const route = shown && !query.isError ? query.data : undefined;

  const map = useMemo((): { markers: MapMarker[]; polylines: MapPolyline[] } | null => {
    const start = route?.path[0];
    const end = route?.path[route.path.length - 1];
    if (!route || !start || !end) return null;
    return {
      markers: [
        { id: 'route-start', lat: start[0], lng: start[1], label: 'Your start', kind: 'me' },
        { id: 'route-end', lat: end[0], lng: end[1], label: venueName, kind: 'selected' },
      ],
      polylines: [{ id: 'route', points: route.path }],
    };
  }, [route, venueName]);

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={!hasLocation || loading}
          onClick={onToggle}
        >
          {loading ? 'Loading...' : shown ? 'Hide route' : 'Show my route'}
        </button>
        {!hasLocation ? <span className="text-gray-500">Pin your location first</span> : null}
        {route ? (
          <span className="text-gray-700" aria-live="polite">
            {formatRouteSummary(route.seconds, route.distanceM)}
          </span>
        ) : null}
        {shown && query.isError ? (
          <span className="text-red-700" aria-live="polite">
            {messageForErrorCode(query.error instanceof ApiError ? query.error.code : undefined)}
          </span>
        ) : null}
      </div>
      {map ? <LeafletMap markers={map.markers} polylines={map.polylines} className="h-64" /> : null}
    </div>
  );
}
