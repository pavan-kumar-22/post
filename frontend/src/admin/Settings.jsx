import { useState } from 'react'
import { call, useData } from '@shared/api.js'
import { Field, Loading, PageTitle, SubmitForm } from '@shared/ui.jsx'

export default function Settings() {
  const { data, error, reload } = useData('/app-config')
  const [saved, setSaved] = useState(false)
  if (!data) return <Loading error={error} />

  return (
    <>
      <PageTitle title="Settings" />
      <section className="card max-w-lg">
        <SubmitForm
          button="Save"
          run={async (v) => {
            setSaved(false)
            await call('/admin/app-config', {
              method: 'PATCH',
              body: {
                appName: v.appName,
                serviceGstPercent: Number(v.gst),
              },
            })
            setSaved(true)
            reload()
          }}
        >
          <Field
            label="Company name on quotations and contracts"
            name="appName"
            defaultValue={data.appName}
            required
          />
          <Field
            label="GST added to estimates (%)"
            name="gst"
            type="number"
            min="0"
            max="28"
            step="0.5"
            defaultValue={data.serviceGstPercent}
            required
          />
          {saved && (
            <p className="note" role="status">
              Saved
            </p>
          )}
        </SubmitForm>
      </section>
      <p className="mt-4 max-w-lg text-sm text-muted">
        The website name, phone, WhatsApp number and photos are in{' '}
        <code>shared/business.js</code>; colours are in{' '}
        <code>shared/theme.css</code>.
      </p>
    </>
  )
}
