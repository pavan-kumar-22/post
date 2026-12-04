import { useState } from 'react'
import { call, openPdf, rupees, useData } from './shared.js'
import { Action, Problem } from './ui.jsx'

export default function AdminMonitor() {
  const { data, error, reload } = useData('/admin/commissions')
  const settlements = useData('/admin/settlements')
  const [payoutRef, setPayoutRef] = useState({})

  if (!data) return <Problem text={error} />
  const { totals, ops, byShop, byDealer, recentRecords, recentAudits } = data

  const refreshAll = () => {
    reload()
    settlements.reload()
  }

  return (
    <div className="admin-section">
      <h2>Live Platform Monitor &amp; Commissions</h2>
      <div className="kpi-grid">
        <div className="kpi-box">
          <small>Total Commission &amp; Margin</small>
          <strong>{rupees(totals.totalCommissionPaise)}</strong>
        </div>
        <div className="kpi-box">
          <small>E-Commerce Commission</small>
          <strong>{rupees(totals.ecommerceCommissionPaise)}</strong>
        </div>
        <div className="kpi-box">
          <small>Dealer Lead Commission</small>
          <strong>{rupees(totals.dealerCommissionPaise)}</strong>
        </div>
        <div className="kpi-box">
          <small>Direct Service Margin</small>
          <strong>{rupees(totals.directServiceMarginPaise)}</strong>
        </div>
        <div className="kpi-box">
          <small>Online GMV</small>
          <strong>{rupees(ops.onlineGmvPaise)}</strong>
        </div>
        <div className="kpi-box">
          <small>POS Counter Sales ({ops.posBillsCount})</small>
          <strong>{rupees(ops.posSalesPaise)}</strong>
        </div>
        <div className="kpi-box">
          <small>Active Shops / Dealers</small>
          <strong>
            {ops.activeShops} / {ops.activeDealers}
          </strong>
        </div>
        <div className="kpi-box">
          <small>POS Conflicts / Pending Returns</small>
          <strong>
            {ops.posConflicts} / {ops.pendingReturns}
          </strong>
        </div>
      </div>

      <h3>Shops — Online + Counter Sales &amp; Commission</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Shop</th>
              <th>Delivered</th>
              <th>Online Sales</th>
              <th>POS Counter</th>
              <th>Commission</th>
              <th>Payable</th>
              <th>Settle</th>
            </tr>
          </thead>
          <tbody>
            {byShop.map((shop) => (
              <tr key={shop.id}>
                <td>
                  {shop.name} ({shop.city})
                </td>
                <td>{shop.deliveredOrders}</td>
                <td>{rupees(shop.onlineSalesPaise)}</td>
                <td>{rupees(shop.posSalesPaise)}</td>
                <td>{rupees(shop.commissionPaise)}</td>
                <td>{rupees(shop.payablePaise)}</td>
                <td>
                  <Action
                    run={async () => {
                      await call('/admin/settlements/run', {
                        partyType: 'SHOP',
                        partyId: shop.id,
                      })
                      refreshAll()
                    }}
                  >
                    Run settlement
                  </Action>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Dealers — Lead Conversions &amp; Commission</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Dealer</th>
              <th>Rate</th>
              <th>Won Leads</th>
              <th>Paid Volume</th>
              <th>Commission</th>
              <th>Settle</th>
            </tr>
          </thead>
          <tbody>
            {byDealer.map((dealer) => (
              <tr key={dealer.id}>
                <td>
                  {dealer.businessName} ({dealer.city})
                </td>
                <td>{dealer.commissionBps / 100}%</td>
                <td>{dealer.wonLeads}</td>
                <td>{rupees(dealer.paidVolumePaise)}</td>
                <td>{rupees(dealer.commissionPaise)}</td>
                <td>
                  <Action
                    run={async () => {
                      await call('/admin/settlements/run', {
                        partyType: 'DEALER',
                        partyId: dealer.id,
                      })
                      refreshAll()
                    }}
                  >
                    Run settlement
                  </Action>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Settlements &amp; Payouts</h3>
      <Problem text={settlements.error} />
      {settlements.data?.map((stl) => (
        <div className="stop" key={stl.id}>
          <p className="price">
            <span>
              <strong>{stl.partyName}</strong> ({stl.partyType}) ·{' '}
              <span className={`badge ${stl.status.toLowerCase()}`}>
                {stl.status}
              </span>
              <br />
              Gross {rupees(stl.grossPaise)} − Commission{' '}
              {rupees(stl.commissionPaise)} ={' '}
              <strong>Net {rupees(stl.netPayablePaise)}</strong>
              {stl.payoutRef && ` · Ref: ${stl.payoutRef}`}
            </span>
            <button
              type="button"
              onClick={() => openPdf(`/pdf/settlements/${stl.id}`)}
            >
              Statement PDF
            </button>
          </p>
          {stl.status === 'PENDING' && (
            <div className="row-inline">
              <input
                placeholder="UTR / Bank Reference"
                value={payoutRef[stl.id] ?? ''}
                onChange={(e) =>
                  setPayoutRef({ ...payoutRef, [stl.id]: e.target.value })
                }
              />
              <Action
                run={async () => {
                  await call(`/admin/settlements/${stl.id}/pay`, {
                    payoutRef: payoutRef[stl.id] || 'BANK-TRANSFER',
                  })
                  refreshAll()
                }}
              >
                Mark Paid
              </Action>
            </div>
          )}
        </div>
      ))}

      <h3>Recent Commission Ledger</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Source</th>
              <th>Party</th>
              <th>Base</th>
              <th>Rate</th>
              <th>Commission</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {recentRecords.map((rec) => (
              <tr key={rec.id}>
                <td>{rec.sourceType}</td>
                <td>{rec.partyType}</td>
                <td>{rupees(rec.basePaise)}</td>
                <td>{rec.rateBps / 100}%</td>
                <td>{rupees(rec.commissionPaise)}</td>
                <td>{rec.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <details>
        <summary>Recent Audit Logs ({recentAudits.length})</summary>
        {recentAudits.map((log) => (
          <p className="price" key={log.id}>
            <span>
              <strong>{log.action}</strong> on {log.entity} (
              {log.entityId.slice(0, 8)})
            </span>
            <small>{new Date(log.at).toLocaleString()}</small>
          </p>
        ))}
      </details>

      <button type="button" onClick={refreshAll}>
        Refresh Monitor
      </button>
    </div>
  )
}
