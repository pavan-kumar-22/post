import { importLibrary, setOptions } from '@googlemaps/js-api-loader'
import { useEffect, useRef, useState } from 'react'

const KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY
// Google's demo ID works for trying markers; create your own for production.
const MAP_ID = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID'

if (KEY) setOptions({ key: KEY })

/** A Google map in live mode with a browser key, otherwise a simple sketch. */
export default function MapView({ mode, center, places, path }) {
  if (mode === 'live' && KEY) {
    return <GoogleMap center={center} places={places} path={path} />
  }
  return <Sketch center={center} places={places} path={path} />
}

function GoogleMap({ center, places, path }) {
  const element = useRef(null)
  const [libraries, setLibraries] = useState(null)
  const [map, setMap] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    Promise.all([importLibrary('maps'), importLibrary('marker')])
      .then(([maps, marker]) => {
        if (cancelled) return
        setLibraries({ ...maps, ...marker })
        setMap(
          new maps.Map(element.current, {
            center: { lat: 0, lng: 0 },
            zoom: 13,
            mapId: MAP_ID,
          }),
        )
      })
      .catch(() => setError('Could not load Google Maps'))
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    map?.setCenter(center)
  }, [map, center])

  useEffect(() => {
    if (!map) return
    const { AdvancedMarkerElement, Polyline } = libraries
    const markers = [
      new AdvancedMarkerElement({ map, position: center, title: 'You' }),
      ...places.map(
        (place, index) =>
          new AdvancedMarkerElement({
            map,
            position: { lat: place.lat, lng: place.lng },
            title: `${index + 1}. ${place.name}`,
          }),
      ),
    ]
    const line = new Polyline({ map, path, strokeColor: '#7c3aed' })
    return () => {
      markers.forEach((marker) => (marker.map = null))
      line.setMap(null)
    }
  }, [map, libraries, center, places, path])

  return (
    <>
      <div ref={element} className="map" />
      {error && <p className="error">{error}</p>}
    </>
  )
}

function Sketch({ center, places, path }) {
  const points = [center, ...places, ...path]
  const lats = points.map((point) => point.lat)
  const lngs = points.map((point) => point.lng)
  const span = Math.max(
    Math.max(...lats) - Math.min(...lats),
    Math.max(...lngs) - Math.min(...lngs),
    0.02,
  )
  const midLat = (Math.max(...lats) + Math.min(...lats)) / 2
  const midLng = (Math.max(...lngs) + Math.min(...lngs)) / 2
  const x = (point) => 200 + ((point.lng - midLng) / span) * 340
  const y = (point) => 200 - ((point.lat - midLat) / span) * 340

  return (
    <svg
      className="map"
      viewBox="0 0 400 400"
      role="img"
      aria-label="Sketch of your location, places and route"
    >
      <polyline
        points={path.map((point) => `${x(point)},${y(point)}`).join(' ')}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="3"
      />
      {places.map((place, index) => (
        <g key={place.id} transform={`translate(${x(place)} ${y(place)})`}>
          <circle r="11" fill="var(--accent)" />
          <text textAnchor="middle" dy="5" fill="var(--bg)" fontSize="13">
            {index + 1}
          </text>
        </g>
      ))}
      <circle cx={x(center)} cy={y(center)} r="8" fill="#16a34a" />
      <text x={x(center)} y={y(center) - 14} textAnchor="middle" fontSize="13">
        You
      </text>
    </svg>
  )
}
