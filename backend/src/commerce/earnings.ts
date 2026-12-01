import type { Query } from './database.service.js';
import { postLedger } from './ledger.js';
import { commission } from './money.js';

export interface JobMoney {
  /** Quote total after change orders. */
  totalPaise: number;
  /** GST share of the quote, used to split every amount. */
  gstPaise: number;
  quoteTotalPaise: number;
}

/** GST inside `amount`, in the same proportion as the quote. */
export function gstShare(amountPaise: number, job: JobMoney) {
  return job.quoteTotalPaise > 0
    ? Math.round((amountPaise * job.gstPaise) / job.quoteTotalPaise)
    : 0;
}

/**
 * How newly released money is split. Worked out on running totals, so rounding
 * never drifts over several releases.
 */
export function splitRelease(
  alreadyPaise: number,
  releasablePaise: number,
  job: JobMoney,
  dealerBps?: number,
) {
  const fee = (amount: number) =>
    dealerBps === undefined
      ? 0
      : commission(amount - gstShare(amount, job), dealerBps);
  const amount = releasablePaise - alreadyPaise;
  const gst = gstShare(releasablePaise, job) - gstShare(alreadyPaise, job);
  return {
    amount,
    gst,
    withoutGst: amount - gst,
    commission: fee(releasablePaise) - fee(alreadyPaise),
  };
}

/**
 * Money a customer paid is held until the work it covers is approved: a
 * milestone approved by the office, or the final inspection. Only then does a
 * dealer become owed, or a direct job count as income. Safe to call often.
 */
export async function releaseEarnings(
  query: Query,
  enquiryId: string,
  defaultDealerBps: number,
) {
  const [job] = await query<{
    status: string;
    total_paise: number | null;
    quote: { gstPaise: number; totalPaise: number } | null;
    fulfilment_type: string;
    dealer_id: string | null;
    commission_bps: number | null;
  }>(
    `SELECT e.status, e.total_paise, e.quote, e.fulfilment_type, e.dealer_id,
            d.commission_bps
       FROM ~.enquiries e
       LEFT JOIN ~.dealers d ON d.id = e.dealer_id
      WHERE e.id = $1 FOR UPDATE OF e`,
    [enquiryId],
  );
  if (!job?.quote || !job.total_paise) return;

  const ref = `release:${enquiryId}`;
  const [sums] = await query<{
    paid: number;
    approved: number;
    released: number;
  }>(
    `SELECT
       (SELECT COALESCE(sum(amount_paise), 0) FROM ~.service_payments
         WHERE enquiry_id = $1 AND status = 'PAID')::bigint AS paid,
       (SELECT COALESCE(sum(amount_paise), 0) FROM ~.service_milestones
         WHERE enquiry_id = $1 AND approved_at IS NOT NULL)::bigint AS approved,
       (SELECT COALESCE(sum(debit_paise), 0) FROM ~.ledger_entries
         WHERE ref = $2 AND account = 'CUSTOMER_LIABILITY')::bigint AS released`,
    [enquiryId, ref],
  );
  const finished = ['COMPLETED', 'CLOSED'].includes(job.status);
  const approved = finished ? job.total_paise : sums.approved;
  const releasable = Math.min(sums.paid, approved);
  if (releasable <= sums.released) return;

  const dealer = job.fulfilment_type === 'DEALER' ? job.dealer_id : null;
  const bps = job.commission_bps ?? defaultDealerBps;
  const share = splitRelease(
    sums.released,
    releasable,
    {
      totalPaise: job.total_paise,
      gstPaise: job.quote.gstPaise,
      quoteTotalPaise: job.quote.totalPaise,
    },
    dealer ? bps : undefined,
  );

  if (!dealer) {
    await postLedger(query, ref, [
      { account: 'CUSTOMER_LIABILITY', debit: share.amount },
      { account: 'SERVICE_INCOME', credit: share.withoutGst },
      { account: 'GST_PAYABLE', credit: share.gst },
    ]);
    return;
  }
  // The dealer sells the work, so receives its GST; we keep the commission.
  await postLedger(query, ref, [
    { account: 'CUSTOMER_LIABILITY', debit: share.amount },
    {
      account: 'DEALER_PAYABLE',
      partyId: dealer,
      credit: share.amount - share.commission,
    },
    { account: 'COMMISSION_INCOME', credit: share.commission },
  ]);
  await query(
    `INSERT INTO ~.commission_records (source_type, source_id, party_type,
       party_id, base_paise, rate_bps, commission_paise)
     VALUES ('DEALER_LEAD', $1, 'DEALER', $2, $3, $4, $5)`,
    [enquiryId, dealer, share.withoutGst, bps, share.commission],
  );
}
