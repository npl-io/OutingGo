import { useEffect, useRef } from 'react'
import type { ReactElement } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export interface MapMarker {
  lat: number
  lng: number
  label: string
  color?: 'blue' | 'green' | 'red'
}

interface LeafletMapProps {
  center?: [number, number]
  zoom?: number
  markers?: MapMarker[]
  selectedPin?: { lat: number; lng: number } | null
  onSelectPin?: (lat: number, lng: number) => void
  className?: string
}

const DEFAULT_CENTER: [number, number] = [10.7769, 106.7009]

const MARKER_COLORS = {
  blue: '#2563eb',
  green: '#16a34a',
  red: '#dc2626',
} as const

export default function LeafletMap({
  center = DEFAULT_CENTER,
  zoom = 13,
  markers = [],
  selectedPin = null,
  onSelectPin,
  className = 'h-80 w-full rounded-lg border border-gray-300',
}: LeafletMapProps): ReactElement {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerGroupRef = useRef<L.LayerGroup | null>(null)
  const onSelectPinRef = useRef(onSelectPin)

  useEffect(() => {
    onSelectPinRef.current = onSelectPin
  }, [onSelectPin])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current).setView(center, zoom)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map)

    const layerGroup = L.layerGroup().addTo(map)
    map.on('click', (event: L.LeafletMouseEvent) => {
      if (onSelectPinRef.current) {
        onSelectPinRef.current(event.latlng.lat, event.latlng.lng)
      }
    })

    mapRef.current = map
    layerGroupRef.current = layerGroup

    return () => {
      map.remove()
      mapRef.current = null
      layerGroupRef.current = null
    }
  }, [center, zoom])

  useEffect(() => {
    const layerGroup = layerGroupRef.current
    if (!layerGroup) return

    layerGroup.clearLayers()

    for (const marker of markers) {
      const color = MARKER_COLORS[marker.color ?? 'green']
      L.circleMarker([marker.lat, marker.lng], {
        radius: 8,
        color,
        fillColor: color,
        fillOpacity: 0.85,
        weight: 2,
      })
        .bindPopup(marker.label)
        .addTo(layerGroup)
    }

    if (selectedPin) {
      L.circleMarker([selectedPin.lat, selectedPin.lng], {
        radius: 9,
        color: MARKER_COLORS.blue,
        fillColor: MARKER_COLORS.blue,
        fillOpacity: 0.9,
        weight: 2,
      })
        .bindPopup('Your pinned location')
        .addTo(layerGroup)
    }
  }, [markers, selectedPin])

  return <div ref={containerRef} className={className} />
}
