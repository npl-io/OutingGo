// @vitest-environment jsdom
import { createElement, useState } from 'react';
import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMyRoute } from '../api/meetups';
import { ApiError } from '../api/types';
import MeetupRoute from './MeetupRoute';

vi.mock('../api/meetups', () => ({ getMyRoute: vi.fn() }));
vi.mock('./LeafletMap', () => ({
  default: () => createElement('div', { 'data-testid': 'route-map' }),
}));

function Harness({ hasLocation }: { hasLocation: boolean }): ReactElement {
  const [open, setOpen] = useState(false);
  return createElement(MeetupRoute, {
    meetupId: 1,
    venueId: 12,
    venueName: 'Cafe',
    hasLocation,
    open,
    onToggle: () => setOpen((value) => !value),
  });
}

function renderRoute(hasLocation = true): void {
  render(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(Harness, { hasLocation }),
    ),
  );
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>('button', { name });
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('MeetupRoute', () => {
  it('shows the route summary and map, then hides them', async () => {
    vi.mocked(getMyRoute).mockResolvedValue({
      venueId: 12,
      seconds: 1080,
      distanceM: 7400,
      path: [
        [10.78, 106.68],
        [10.77, 106.69],
      ],
    });
    renderRoute();

    fireEvent.click(button('Show my route'));
    expect(button('Loading...').disabled).toBe(true);
    expect(await screen.findByText('About 18 min, 7.4 km')).toBeTruthy();
    expect(screen.getByTestId('route-map')).toBeTruthy();
    expect(getMyRoute).toHaveBeenCalledWith(1, 12);

    fireEvent.click(button('Hide route'));
    expect(screen.queryByText('About 18 min, 7.4 km')).toBeNull();
    expect(screen.queryByTestId('route-map')).toBeNull();
  });

  it('is disabled with a hint and calls no API without a pinned location', () => {
    renderRoute(false);

    expect(button('Show my route').disabled).toBe(true);
    expect(screen.getByText('Pin your location first')).toBeTruthy();
    expect(getMyRoute).not.toHaveBeenCalled();
  });

  it('shows a friendly message inline on an API error', async () => {
    // Built from the prototype so the test does not depend on the constructor signature.
    const error: ApiError = Object.assign(Object.create(ApiError.prototype) as ApiError, {
      code: 'ROUTE_NOT_FOUND',
    });
    vi.mocked(getMyRoute).mockRejectedValue(error);
    renderRoute();

    fireEvent.click(button('Show my route'));

    expect(await screen.findByText('No route could be found for this venue.')).toBeTruthy();
    expect(screen.queryByTestId('route-map')).toBeNull();
  });
});
