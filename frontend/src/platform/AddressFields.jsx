import { useState } from 'react'
import { Field } from './ui.jsx'

/** Address inputs for use inside a <Form>; read them with `addressFrom`. */
export default function AddressFields({ nameLabel = 'Name' }) {
  const [point, setPoint] = useState({ lat: '', lng: '' })
  const [problem, setProblem] = useState('')

  const locate = () =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        setPoint({ lat: coords.latitude, lng: coords.longitude }),
      () => setProblem('Could not read your location: type it instead'),
    )

  return (
    <>
      <Field label={nameLabel} name="name" />
      <Field label="Mobile number" name="phone" type="tel" />
      <Field label="Street and area" name="street" />
      <Field label="Town or village" name="city" />
      <Field label="State" name="state" defaultValue="Andhra Pradesh" />
      <Field label="Pincode" name="pincode" pattern="[1-9][0-9]{5}" />
      <button type="button" onClick={locate}>
        Use my location
      </button>
      {problem && <p>{problem}</p>}
      {['lat', 'lng'].map((key) => (
        <Field
          key={key}
          label={key === 'lat' ? 'Latitude' : 'Longitude'}
          name={key}
          type="number"
          step="any"
          value={point[key]}
          onChange={(event) =>
            setPoint({ ...point, [key]: event.target.value })
          }
        />
      ))}
    </>
  )
}
