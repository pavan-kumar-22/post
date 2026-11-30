import { useEffect, useState } from 'react'
import { api } from './api.js'
import MapView from './MapView.jsx'

const START = { lat: 12.9716, lng: 77.5946 }
const MODE_NOTES = {
  test: 'TEST MODE: sample places and straight-line routes. Google is not contacted.',
  live: 'LIVE MODE: real Google Maps requests, billed to your Google account.',
}
const NONE = []

const km = (metres) => `${(metres / 1000).toFixed(1)} km`
const minutes = (seconds) => `${Math.max(1, Math.round(seconds / 60))} min`

export default function Maps() {
  const [mode, setMode] = useState('')
  const [here, setHere] = useState({ ...START, address: 'Bengaluru' })
  const [address, setAddress] = useState('')
  const [suggestions, setSuggestions] = useState(NONE)
  const [places, setPlaces] = useState(NONE)
  const [route, setRoute] = useState(null)
  const [travelMode, setTravelMode] = useState('DRIVE')
  const [error, setError] = useState('')

  useEffect(() => {
    api('/maps/mode')
      .then((data) => setMode(data.mode))
      .catch((err) => setError(err.message))
  }, [])

  // Suggest addresses once typing pauses, to avoid a request per key.
  useEffect(() => {
    if (address.trim().length < 3) return
    let cancelled = false
    const timer = setTimeout(() => {
      const query = new URLSearchParams({
        input: address,
        lat: here.lat,
        lng: here.lng,
      })
      api(`/maps/autocomplete?${query}`)
        .then((data) => !cancelled && setSuggestions(data))
        .catch((err) => !cancelled && setError(err.message))
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [address, here])

  async function attempt(action) {
    setError('')
    try {
      await action()
    } catch (err) {
      setError(err.message)
    }
  }

  function moveTo(place) {
    setHere(place)
    setAddress('')
    setSuggestions(NONE)
    setPlaces(NONE)
    setRoute(null)
  }

  const choose = (placeId) =>
    attempt(async () => moveTo(await api(`/maps/places/${placeId}`)))

  function findAddress(event) {
    event.preventDefault()
    attempt(async () => {
      const [first] = await api(
        `/maps/geocode?${new URLSearchParams({ address })}`,
      )
      if (!first) throw new Error('Address not found')
      moveTo(first)
    })
  }

  function useMyLocation() {
    setError('')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        attempt(async () => {
          const point = { lat: coords.latitude, lng: coords.longitude }
          const [found] = await api(
            `/maps/reverse?${new URLSearchParams(point)}`,
          )
          moveTo({ ...point, address: found?.address ?? 'Your location' })
        }),
      () => setError('Could not read your location'),
    )
  }

  function search(event) {
    event.preventDefault()
    const { query } = Object.fromEntries(new FormData(event.currentTarget))
    attempt(async () => {
      const params = new URLSearchParams({
        query,
        lat: here.lat,
        lng: here.lng,
      })
      const found = await api(`/maps/search?${params}`)
      setPlaces(found)
      setRoute(null)
      if (!found.length) throw new Error('No places found nearby')
    })
  }

  const directions = (place) =>
    attempt(async () => {
      setRoute(
        await api('/maps/route', {
          method: 'POST',
          body: JSON.stringify({
            origin: { lat: here.lat, lng: here.lng },
            destination: { lat: place.lat, lng: place.lng },
            mode: travelMode,
          }),
        }),
      )
    })

  return (
    <div className="card wide">
      <h1>Maps</h1>
      {mode && <p role="status">{MODE_NOTES[mode]}</p>}

      <form className="card wide" onSubmit={findAddress}>
        <label>
          Your location
          <input
            value={address}
            onChange={(event) => {
              setAddress(event.target.value)
              setSuggestions(NONE)
            }}
            placeholder="Type an address"
            required
            minLength={2}
          />
        </label>
        {suggestions.map((item) => (
          <button
            type="button"
            className="suggestion"
            key={item.placeId}
            onClick={() => choose(item.placeId)}
          >
            {item.text}
          </button>
        ))}
        <button type="submit">Find address</button>
        <button type="button" onClick={useMyLocation}>
          Use my location
        </button>
      </form>
      <p>Now at: {here.address}</p>

      <MapView
        mode={mode}
        center={here}
        places={places}
        path={route?.path ?? NONE}
      />
      {route && (
        <p role="status">
          Route: {km(route.distanceMeters)}, about{' '}
          {minutes(route.durationSeconds)}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <form className="card wide" onSubmit={search}>
        <label>
          Find services nearby
          <input
            name="query"
            placeholder="plumber, electrician, hospital…"
            required
            minLength={2}
          />
        </label>
        <label>
          Travel by
          <select
            value={travelMode}
            onChange={(event) => setTravelMode(event.target.value)}
          >
            <option value="DRIVE">Car</option>
            <option value="TWO_WHEELER">Two-wheeler</option>
            <option value="WALK">Walking</option>
          </select>
        </label>
        <button type="submit">Search</button>
      </form>

      {places.map((place, index) => (
        <div className="price" key={place.id}>
          <span>
            <strong>
              {index + 1}. {place.name}
            </strong>
            <br />
            {place.address}
            <br />
            {[
              place.distanceMeters !== undefined &&
                `${km(place.distanceMeters)} by car`,
              place.rating && `Rating ${place.rating.toFixed(1)}`,
              place.phone,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <button type="button" onClick={() => directions(place)}>
            Directions
          </button>
        </div>
      ))}
    </div>
  )
}
