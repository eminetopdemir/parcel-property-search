import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { compactMoney, type BBox } from '@/lib/filters'
import type { ListingRow } from '@/lib/types'

const US_CENTER: [number, number] = [39.5, -98.35]

function pinIcon(price: number, active: boolean) {
  return L.divIcon({
    className: '',
    html: `<span class="price-pin" data-active="${active}">${compactMoney(price)}</span>`,
    iconSize: [0, 0],
  })
}

/** Fits the view to the results, unless the user is searching a drawn area. */
function FitToResults({ rows, locked }: { rows: ListingRow[]; locked: boolean }) {
  const map = useMap()
  const key = rows.map((r) => r.id).join(',')
  useEffect(() => {
    if (locked || rows.length === 0) return
    const bounds = L.latLngBounds(rows.map((r) => [r.lat, r.lng]))
    map.fitBounds(bounds, { padding: [32, 32], maxZoom: 13, animate: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, locked])
  return null
}

function WatchMoves({ onMoved }: { onMoved: (b: BBox) => void }) {
  const userMoved = useRef(false)
  useMapEvents({
    dragstart: () => (userMoved.current = true),
    zoomstart: (e) => {
      if ((e as unknown as { originalEvent?: Event }).originalEvent) userMoved.current = true
    },
    moveend: (e) => {
      if (!userMoved.current) return
      const b = e.target.getBounds() as L.LatLngBounds
      onMoved({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() })
    },
  })
  return null
}

export function ResultsMap({
  rows,
  bbox,
  hoveredId,
  onSearchArea,
  onClearArea,
}: {
  rows: ListingRow[]
  bbox?: BBox
  hoveredId: string | null
  onSearchArea: (b: BBox) => void
  onClearArea: () => void
}) {
  const navigate = useNavigate()
  const [pending, setPending] = useState<BBox | null>(null)
  const initialBounds = useMemo<L.LatLngBoundsExpression | undefined>(
    () => (bbox ? [[bbox.south, bbox.west], [bbox.north, bbox.east]] : undefined),
    // only on first render
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  return (
    <div className="relative h-full min-h-80">
      <MapContainer
        className="h-full w-full"
        center={US_CENTER}
        zoom={4}
        bounds={initialBounds}
        scrollWheelZoom
        aria-label="Map of the results"
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          maxZoom={19}
        />
        <FitToResults rows={rows} locked={Boolean(bbox)} />
        <WatchMoves onMoved={setPending} />
        {rows.map((r) => (
          <Marker
            key={r.id}
            position={[r.lat, r.lng]}
            icon={pinIcon(r.price, r.id === hoveredId)}
            zIndexOffset={r.id === hoveredId ? 1000 : 0}
            title={`${r.address}, ${compactMoney(r.price)}`}
            eventHandlers={{ click: () => navigate(`/listing/${r.id}`) }}
          />
        ))}
      </MapContainer>
      <div className="pointer-events-none absolute inset-x-0 top-3 z-[500] flex justify-center gap-2">
        {pending && (
          <Button
            type="button"
            className="pointer-events-auto shadow-sm"
            onClick={() => {
              onSearchArea(pending)
              setPending(null)
            }}
          >
            Search this area
          </Button>
        )}
        {bbox && !pending && (
          <Button type="button" variant="outline" className="pointer-events-auto bg-card shadow-sm" onClick={onClearArea}>
            Clear map area
          </Button>
        )}
      </div>
    </div>
  )
}
