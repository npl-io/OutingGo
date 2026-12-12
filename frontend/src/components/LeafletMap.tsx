import { useEffect, useRef } from 'react';
import type { ReactElement } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const TILE_LAYER = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© OpenStreetMap contributors',
};

const HCMC_CENTER: [number, number] = [10.7769, 106.7009];
const DEFAULT_ZOOM = 12;

export type MarkerKind = 'me' | 'venue' | 'selected';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  kind: MarkerKind;
}

export interface MapPolyline {
  id: string;
  points: [number, number][];
}

interface LeafletMapProps {
  center?: [number, number];
  zoom?: number;
  markers: MapMarker[];
  /** Keep the array reference stable: a new one redraws the lines and refits the view. */
  polylines?: MapPolyline[];
  onMapClick?: (lat: number, lng: number) => void;
  selectedMarkerId?: string | null;
  className?: string;
}

const KIND_CLASS: Record<MarkerKind, string> = {
  me: 'h-4 w-4 border-2 border-white bg-blue-600 shadow',
  venue: 'h-3.5 w-3.5 border-2 border-white bg-gray-500 shadow',
  selected: 'h-5 w-5 border-2 border-white bg-red-600 shadow-lg ring-2 ring-red-300',
};
const KIND_SIZE: Record<MarkerKind, number> = { me: 16, venue: 14, selected: 20 };

// divIcon avoids the bundler problem with Leaflet's default marker images.
function createIcon(kind: MarkerKind): L.DivIcon {
  const size = KIND_SIZE[kind];
  return L.divIcon({
    className: '',
    html: `<div class="rounded-full ${KIND_CLASS[kind]}"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export default function LeafletMap({
  center = HCMC_CENTER,
  zoom = DEFAULT_ZOOM,
  markers,
  polylines,
  onMapClick,
  selectedMarkerId = null,
  className = 'h-80',
}: LeafletMapProps): ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const markerRefs = useRef(new Map<string, { marker: L.Marker; sig: string }>());
  const clickRef = useRef(onMapClick);
  const initialView = useRef({ center, zoom });

  useEffect(() => {
    clickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = L.map(container).setView(initialView.current.center, initialView.current.zoom);
    L.tileLayer(TILE_LAYER.url, { attribution: TILE_LAYER.attribution, maxZoom: 19 }).addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => clickRef.current?.(e.latlng.lat, e.latlng.lng));
    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;
    const markerMap = markerRefs.current;
    map.invalidateSize();
    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      markerMap.clear();
    };
  }, []);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const existing = markerRefs.current;
    const wanted = new Set(markers.map((m) => m.id));
    for (const [id, entry] of existing) {
      if (!wanted.has(id)) {
        layer.removeLayer(entry.marker);
        existing.delete(id);
      }
    }
    for (const m of markers) {
      const kind: MarkerKind = m.id === selectedMarkerId ? 'selected' : m.kind;
      const sig = `${kind}|${m.label}`;
      const entry = existing.get(m.id);
      if (entry) {
        entry.marker.setLatLng([m.lat, m.lng]);
        if (entry.sig !== sig) {
          entry.marker.setIcon(createIcon(kind));
          entry.marker.bindTooltip(m.label);
          entry.sig = sig;
        }
      } else {
        const marker = L.marker([m.lat, m.lng], {
          icon: createIcon(kind),
          interactive: true,
          keyboard: false,
        })
          .bindTooltip(m.label)
          .addTo(layer);
        existing.set(m.id, { marker, sig });
      }
    }
  }, [markers, selectedMarkerId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !polylines) return;
    const lines = polylines.map((p) => L.polyline(p.points, { weight: 4 }).addTo(map));
    const points = polylines.flatMap((p) => p.points);
    if (points.length > 0) map.fitBounds(L.latLngBounds(points), { padding: [24, 24] });
    return () => {
      for (const line of lines) line.remove();
    };
  }, [polylines]);

  return <div ref={containerRef} className={`w-full rounded-md ${className}`} />;
}
