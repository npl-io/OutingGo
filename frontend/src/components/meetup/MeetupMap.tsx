import { useEffect, useImperativeHandle, useRef } from 'react';
import type { ReactElement, Ref } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION = '© OpenStreetMap contributors';
const HCMC_CENTER: L.LatLngTuple = [10.7769, 106.7009];
const DEFAULT_ZOOM = 12;
const FOCUS_ZOOM = 16;

export interface MapPoint {
  lat: number;
  lng: number;
}

export interface CandidatePin extends MapPoint {
  venueId: number;
  rank: number;
  name: string;
}

export interface ConfirmedPin extends MapPoint {
  venueId: number;
  name: string;
}

/** Another member's pinned start (read-only). */
export interface MemberPin extends MapPoint {
  userId: number;
  name: string;
  color: string;
}

/** One member's route, drawn in that member's colour. */
export interface MapRoute {
  userId: number;
  color: string;
  path: [number, number][];
}

export interface MeetupMapHandle {
  flyTo: (point: MapPoint, zoom?: number) => void;
}

interface Props {
  ref?: Ref<MeetupMapHandle>;
  myPin: MapPoint | null;
  myColor: string;
  /** True while the pin has been moved but not saved yet. */
  myPinPending: boolean;
  /** Everyone else who has pinned a start. Never draggable. */
  members: MemberPin[];
  /** When set, the pin can be dragged and a map click moves it. */
  onMyPinMove?: (point: MapPoint) => void;
  candidates: CandidatePin[];
  selectedVenueId: number | null;
  confirmedVenue: ConfirmedPin | null;
  /** Routes that are shown, all ending at the same venue, or null. */
  routes: MapRoute[] | null;
  routeEndLabel: string | null;
  onSelectVenue: (venueId: number) => void;
  className?: string;
}

/** Text goes in with textContent, so names from the API are never parsed as HTML. */
function textElement(text: string, className = ''): HTMLElement {
  const element = document.createElement('div');
  element.className = className;
  element.textContent = text;
  return element;
}

function circleIcon(text: string, className: string, size: number, color?: string): L.DivIcon {
  const html = textElement(
    text,
    `flex items-center justify-center rounded-full border-2 border-white font-bold shadow-md ${className}`,
  );
  if (color) html.style.backgroundColor = color;
  return L.divIcon({
    className: '',
    html,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    tooltipAnchor: [size / 2, 0],
  });
}

function candidateIcon(rank: number, selected: boolean): L.DivIcon {
  return selected
    ? circleIcon(String(rank), 'h-9 w-9 bg-red-600 text-sm text-white ring-4 ring-red-300', 36)
    : circleIcon(String(rank), 'h-7 w-7 bg-gray-700 text-xs text-white', 28);
}

function memberIcon(color: string, ringClass: string): L.DivIcon {
  return circleIcon('', `h-6 w-6 ${ringClass}`, 24, color);
}

function tooltip(marker: L.Marker, label: string): L.Marker {
  return marker.bindTooltip(textElement(label), { direction: 'top' });
}

/** Member pins keep their name visible, so the colours can be read without hovering. */
function nameLabel(marker: L.Marker, label: string): L.Marker {
  return marker.bindTooltip(textElement(label), { direction: 'top', permanent: true });
}

export default function MeetupMap({
  ref,
  myPin,
  myColor,
  myPinPending,
  members,
  onMyPinMove,
  candidates,
  selectedVenueId,
  confirmedVenue,
  routes,
  routeEndLabel,
  onSelectVenue,
  className = '',
}: Props): ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const venueLayerRef = useRef<L.LayerGroup | null>(null);
  const meLayerRef = useRef<L.LayerGroup | null>(null);
  const membersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const moveRef = useRef(onMyPinMove);
  const selectRef = useRef(onSelectVenue);
  const fittedRef = useRef(false);

  useEffect(() => {
    moveRef.current = onMyPinMove;
    selectRef.current = onSelectVenue;
  }, [onMyPinMove, onSelectVenue]);

  useImperativeHandle(
    ref,
    () => ({
      flyTo: (point, zoom = FOCUS_ZOOM) => {
        const map = mapRef.current;
        if (!map) return;
        map.flyTo([point.lat, point.lng], Math.max(zoom, map.getZoom()), { duration: 0.6 });
      },
    }),
    [],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = L.map(container).setView(HCMC_CENTER, DEFAULT_ZOOM);
    L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 }).addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) =>
      moveRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }),
    );
    routeLayerRef.current = L.layerGroup().addTo(map);
    venueLayerRef.current = L.layerGroup().addTo(map);
    membersLayerRef.current = L.layerGroup().addTo(map);
    meLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    // The split layout changes the map's size (breakpoints, panel scrollbars): keep tiles in step.
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => map.invalidateSize());
    observer?.observe(container);
    map.invalidateSize();
    return () => {
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
      venueLayerRef.current = null;
      meLayerRef.current = null;
      membersLayerRef.current = null;
      routeLayerRef.current = null;
    };
  }, []);

  // Candidate and confirmed venue markers. The list is short (top N), so a rebuild is cheap.
  useEffect(() => {
    const layer = venueLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const c of candidates) {
      if (c.venueId === confirmedVenue?.venueId) continue;
      const selected = c.venueId === selectedVenueId;
      const marker = L.marker([c.lat, c.lng], {
        icon: candidateIcon(c.rank, selected),
        zIndexOffset: selected ? 1000 : 0,
        title: `${c.rank}. ${c.name}`,
        alt: `${c.rank}. ${c.name}`,
      });
      tooltip(marker, `${c.rank}. ${c.name}`)
        .on('click', () => selectRef.current(c.venueId))
        .addTo(layer);
    }
    if (confirmedVenue) {
      const marker = L.marker([confirmedVenue.lat, confirmedVenue.lng], {
        icon: circleIcon('✓', 'h-10 w-10 bg-green-600 text-lg text-white ring-4 ring-green-300', 40),
        zIndexOffset: 2000,
        title: `Confirmed: ${confirmedVenue.name}`,
        alt: `Confirmed: ${confirmedVenue.name}`,
      });
      tooltip(marker, `Confirmed: ${confirmedVenue.name}`)
        .on('click', () => selectRef.current(confirmedVenue.venueId))
        .addTo(layer);
    }
  }, [candidates, selectedVenueId, confirmedVenue]);

  // Other members' starts, in their colours. Read-only.
  useEffect(() => {
    const layer = membersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const m of members) {
      const marker = L.marker([m.lat, m.lng], {
        icon: memberIcon(m.color, 'ring-2 ring-white/70'),
        zIndexOffset: 2500,
        title: `${m.name}'s start`,
        alt: `${m.name}'s start`,
      });
      nameLabel(marker, m.name).addTo(layer);
    }
  }, [members]);

  // My start pin. Draggable only while it may still be changed (meetup OPEN).
  const draggable = onMyPinMove !== undefined;
  useEffect(() => {
    const layer = meLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!myPin) return;
    const marker = L.marker([myPin.lat, myPin.lng], {
      icon: memberIcon(myColor, myPinPending ? 'ring-4 ring-amber-400' : 'ring-4 ring-white/70'),
      draggable,
      zIndexOffset: 3000,
      title: 'Your start',
      alt: 'Your start',
    });
    nameLabel(marker, myPinPending ? 'You (not saved yet)' : 'You');
    marker.on('dragend', () => {
      const p = marker.getLatLng();
      moveRef.current?.({ lat: p.lat, lng: p.lng });
    });
    marker.addTo(layer);
  }, [myPin, myColor, myPinPending, draggable]);

  // Routes: a white casing under a thick line in each member's colour, fitted into view together.
  useEffect(() => {
    const layer = routeLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();
    const drawn = (routes ?? []).filter((r) => r.path.length >= 2);
    if (drawn.length === 0) return;
    for (const r of drawn) {
      L.polyline(r.path, { color: '#ffffff', weight: 10, opacity: 0.95, interactive: false }).addTo(
        layer,
      );
    }
    for (const r of drawn) {
      L.polyline(r.path, { color: r.color, weight: 6, opacity: 1, interactive: false }).addTo(layer);
    }
    const end = drawn[0]?.path[drawn[0].path.length - 1];
    if (end) {
      tooltip(
        L.marker(end, { icon: circleIcon('B', 'h-6 w-6 bg-gray-900 text-xs text-white', 24) }),
        routeEndLabel ?? 'Venue',
      ).addTo(layer);
    }
    map.fitBounds(L.latLngBounds(drawn.flatMap((r) => r.path)), { padding: [48, 48] });
    fittedRef.current = true;
  }, [routes, routeEndLabel]);

  // First time there is something to show, frame it once; later changes keep the user's view.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || fittedRef.current) return;
    const points: L.LatLngTuple[] = candidates.map((c) => [c.lat, c.lng]);
    if (confirmedVenue) points.push([confirmedVenue.lat, confirmedVenue.lng]);
    if (myPin) points.push([myPin.lat, myPin.lng]);
    for (const m of members) points.push([m.lat, m.lng]);
    if (points.length === 0) return;
    fittedRef.current = true;
    if (points.length === 1 && points[0]) map.setView(points[0], 15);
    else map.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 15 });
  }, [candidates, confirmedVenue, myPin, members]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Meetup map"
      className={`z-0 w-full ${className}`}
    />
  );
}
