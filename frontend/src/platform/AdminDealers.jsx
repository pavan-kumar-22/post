import { useState } from 'react'
import { call, CATEGORIES, useData } from './shared.js'
import { Field, Form, Problem } from './ui.jsx'

export default function AdminDealers() {
  const dealers = useData('/admin/dealers')
  const leads = useData('/admin/leads')
  const [selectedCats, setSelectedCats] = useState(['ROOFING', 'FENCING'])

  function toggleCat(cat) {
    setSelectedCats((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
    )
  }

  return (
    <div className="admin-section">
      <h2>Service Dealers ({dealers.data?.length ?? 0})</h2>
      <Problem text={dealers.error} />
      {dealers.data?.map((d) => (
        <p className="price" key={d.id}>
          <span>
            <strong>{d.businessName}</strong> ({d.city} · {d.pincode})
            <br />
            {d.phone} · {d.categories.join(', ')}
          </span>
          <strong>{d.commissionBps / 100}% comm</strong>
        </p>
      ))}

      <Form
        button="Register / Update Dealer"
        run={async (v) => {
          await call('/admin/dealers', {
            businessName: v.businessName,
            phone: v.phone,
            city: v.city,
            pincode: v.pincode,
            lat: Number(v.lat),
            lng: Number(v.lng),
            categories: selectedCats.length ? selectedCats : ['OTHER'],
            commissionBps: Math.round(Number(v.commission) * 100),
          })
          dealers.reload()
        }}
      >
        <h3>Add Service Dealer</h3>
        <Field label="Business name" name="businessName" />
        <Field label="Dealer mobile" name="phone" type="tel" />
        <Field label="City" name="city" />
        <Field label="Pincode" name="pincode" pattern="[1-9][0-9]{5}" />
        <Field
          label="Latitude"
          name="lat"
          type="number"
          step="any"
          defaultValue="17.9689"
        />
        <Field
          label="Longitude"
          name="lng"
          type="number"
          step="any"
          defaultValue="79.5941"
        />
        <Field
          label="Lead commission %"
          name="commission"
          type="number"
          min="0"
          max="100"
          step="0.1"
          defaultValue="10"
        />
        <fieldset className="stop">
          <legend>Service categories</legend>
          {Object.entries(CATEGORIES).map(([key, label]) => (
            <label className="choice" key={key}>
              <input
                type="checkbox"
                checked={selectedCats.includes(key)}
                onChange={() => toggleCat(key)}
              />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
      </Form>

      <h3>Dealer Leads Log</h3>
      <Problem text={leads.error} />
      {leads.data?.map((lead) => (
        <p className="price" key={lead.id}>
          <span>
            <strong>{lead.dealerName}</strong> · {lead.category} ({lead.city})
            <br />
            Sent {new Date(lead.sentAt).toLocaleString()} · Expires{' '}
            {new Date(lead.expiresAt).toLocaleTimeString()}
            {lead.lockedUntil &&
              ` · Locked until ${new Date(lead.lockedUntil).toLocaleDateString()}`}
          </span>
          <strong>{lead.status}</strong>
        </p>
      ))}
    </div>
  )
}
