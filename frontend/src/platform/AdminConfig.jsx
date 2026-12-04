import { useState } from 'react'
import { call, CATEGORIES, useData } from './shared.js'
import { Problem } from './ui.jsx'

export default function AdminConfig() {
  const { data, error, reload } = useData('/app-config')
  const [draft, setDraft] = useState(null)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  const [saveError, setSaveError] = useState('')

  const form = draft ?? data
  const setForm = setDraft
  if (!form) return <Problem text={error} />

  function toggleCat(cat) {
    const exists = form.enabledServiceCategories.includes(cat)
    const next = exists
      ? form.enabledServiceCategories.filter((c) => c !== cat)
      : [...form.enabledServiceCategories, cat]
    if (next.length === 0) return
    setForm({ ...form, enabledServiceCategories: next })
  }

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setStatus('')
    setSaveError('')
    try {
      await call(
        '/admin/app-config',
        {
          appName: form.appName,
          customerAppMode: form.customerAppMode,
          enabledServiceCategories: form.enabledServiceCategories,
          serviceGstPercent: Number(form.serviceGstPercent),
          advancePercent: Number(form.advancePercent),
          leadExpiryMinutes: Number(form.leadExpiryMinutes),
          leadLockMonths: Number(form.leadLockMonths),
          defaultCommerceCommissionBps: Number(
            form.defaultCommerceCommissionBps,
          ),
          dealerCommissionBps: Number(form.dealerCommissionBps),
          shopAcceptMinutes: Number(form.shopAcceptMinutes),
          returnWindowDays: Number(form.returnWindowDays),
        },
        'PATCH',
      )
      setStatus('Platform configuration saved — Customer App updated live.')
      reload()
    } catch (err) {
      setSaveError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="admin-section" onSubmit={save}>
      <h2>Customer App &amp; Platform Configuration</h2>
      <p>
        Configure what the Customer App (<code>ecomService</code>) displays and
        the platform commission, GST, and lead rules.
      </p>

      <label>
        Brand / App Name
        <input
          value={form.appName}
          onChange={(e) => setForm({ ...form, appName: e.target.value })}
          required
        />
      </label>

      <label>
        Customer App Display Mode
        <select
          value={form.customerAppMode}
          onChange={(e) =>
            setForm({ ...form, customerAppMode: e.target.value })
          }
        >
          <option value="BOTH">Both Shop &amp; Home Services</option>
          <option value="SERVICES_ONLY">Home Services Only</option>
          <option value="COMMERCE_ONLY">Shop Products Only</option>
        </select>
      </label>

      <fieldset className="stop">
        <legend>Enabled Service Categories</legend>
        {Object.entries(CATEGORIES).map(([key, label]) => (
          <label className="choice" key={key}>
            <input
              type="checkbox"
              checked={form.enabledServiceCategories.includes(key)}
              onChange={() => toggleCat(key)}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>

      <div className="kpi-grid">
        <label>
          Service GST %
          <input
            type="number"
            min="0"
            max="28"
            step="0.5"
            value={form.serviceGstPercent}
            onChange={(e) =>
              setForm({ ...form, serviceGstPercent: e.target.value })
            }
          />
        </label>
        <label>
          Service Advance %
          <input
            type="number"
            min="10"
            max="100"
            value={form.advancePercent}
            onChange={(e) =>
              setForm({ ...form, advancePercent: e.target.value })
            }
          />
        </label>
        <label>
          Default Shop Commission (bps, 800 = 8%)
          <input
            type="number"
            min="0"
            max="10000"
            value={form.defaultCommerceCommissionBps}
            onChange={(e) =>
              setForm({ ...form, defaultCommerceCommissionBps: e.target.value })
            }
          />
        </label>
        <label>
          Default Dealer Commission (bps, 1000 = 10%)
          <input
            type="number"
            min="0"
            max="10000"
            value={form.dealerCommissionBps}
            onChange={(e) =>
              setForm({ ...form, dealerCommissionBps: e.target.value })
            }
          />
        </label>
        <label>
          Lead Expiry (minutes)
          <input
            type="number"
            min="5"
            max="1440"
            value={form.leadExpiryMinutes}
            onChange={(e) =>
              setForm({ ...form, leadExpiryMinutes: e.target.value })
            }
          />
        </label>
        <label>
          Customer-Dealer Lock (months)
          <input
            type="number"
            min="1"
            max="60"
            value={form.leadLockMonths}
            onChange={(e) =>
              setForm({ ...form, leadLockMonths: e.target.value })
            }
          />
        </label>
        <label>
          Shop Accept SLA (minutes)
          <input
            type="number"
            min="1"
            max="120"
            value={form.shopAcceptMinutes}
            onChange={(e) =>
              setForm({ ...form, shopAcceptMinutes: e.target.value })
            }
          />
        </label>
        <label>
          Return Window (days)
          <input
            type="number"
            min="0"
            max="60"
            value={form.returnWindowDays}
            onChange={(e) =>
              setForm({ ...form, returnWindowDays: e.target.value })
            }
          />
        </label>
      </div>

      <Problem text={saveError} />
      {status && <p role="status">{status}</p>}
      <button type="submit" disabled={saving}>
        {saving ? 'Saving…' : 'Save Platform Config'}
      </button>
    </form>
  )
}
