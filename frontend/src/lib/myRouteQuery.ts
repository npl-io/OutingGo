import { getMyRoute } from '../api/meetups';

/** Shared with the page so its big map reads the same cached route (one request). */
export function myRouteQueryOptions(meetupId: number, venueId: number, enabled: boolean) {
  return {
    // Under the ['meetup', id] prefix so that invalidating the meetup refetches the route too.
    queryKey: ['meetup', meetupId, 'route', venueId] as const,
    queryFn: () => getMyRoute(meetupId, venueId),
    enabled,
    retry: false,
    gcTime: 0,
  };
}
