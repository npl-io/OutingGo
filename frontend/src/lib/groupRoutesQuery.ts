import { getGroupRoutes } from '../api/meetups';

/** Shared by the toggle (legend) and the page (big map), so both read one cached request. */
export function groupRoutesQueryOptions(meetupId: number, venueId: number, enabled: boolean) {
  return {
    // Under the ['meetup', id] prefix so that invalidating the meetup refetches the routes too.
    queryKey: ['meetup', meetupId, 'routes', venueId] as const,
    queryFn: () => getGroupRoutes(meetupId, venueId),
    enabled,
    retry: false,
    gcTime: 0,
  };
}
