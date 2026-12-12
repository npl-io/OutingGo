/**
 * Address search through OpenStreetMap Nominatim.
 * Usage policy: at most 1 request per second, no search-as-you-type. Callers must only search on an
 * explicit submit and keep at least MIN_REQUEST_GAP_MS between requests.
 */

export const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';

/** Ho Chi Minh City, west,north,east,south (Nominatim's viewbox order: x1,y1,x2,y2). */
export const HCMC_VIEWBOX = '106.35,11.2,107.05,10.35';
export const MAX_PLACE_RESULTS = 5;
export const MIN_REQUEST_GAP_MS = 1000;

export interface PlaceResult {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

export function buildSearchUrl(query: string): string {
  const params = new URLSearchParams({
    format: 'jsonv2',
    q: query,
    countrycodes: 'vn',
    viewbox: HCMC_VIEWBOX,
    bounded: '1',
    limit: String(MAX_PLACE_RESULTS),
    'accept-language': 'vi,en',
  });
  return `${NOMINATIM_SEARCH_URL}?${params.toString()}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function toNumber(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Keeps only well-formed rows; Nominatim sends lat/lon as strings. */
export function parsePlaces(body: unknown): PlaceResult[] {
  if (!Array.isArray(body)) return [];
  const places: PlaceResult[] = [];
  for (const row of body) {
    if (!isRecord(row)) continue;
    const lat = toNumber(row.lat);
    const lng = toNumber(row.lon);
    const label = typeof row.display_name === 'string' ? row.display_name : null;
    if (lat === null || lng === null || !label) continue;
    const id = row.place_id === undefined ? `${lat},${lng}` : String(row.place_id);
    places.push({ id, label, lat, lng });
    if (places.length >= MAX_PLACE_RESULTS) break;
  }
  return places;
}

export class PlaceSearchError extends Error {}

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  let res: Response;
  try {
    res = await fetch(buildSearchUrl(query), { headers: { Accept: 'application/json' }, signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new PlaceSearchError('network');
  }
  if (!res.ok) throw new PlaceSearchError(`status ${res.status}`);
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new PlaceSearchError('bad json');
  }
  return parsePlaces(body);
}
