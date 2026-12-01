import { randomUUID } from 'node:crypto';
import type { Query } from './database.service.js';

export interface LedgerLine {
  account:
    | 'GATEWAY_RECEIVABLE'
    | 'CUSTOMER_LIABILITY'
    | 'SHOP_PAYABLE'
    | 'DEALER_PAYABLE'
    | 'COMMISSION_INCOME'
    | 'SERVICE_INCOME'
    | 'GST_PAYABLE'
    | 'DELIVERY_INCOME'
    | 'REFUND_PAYABLE'
    | 'SETTLEMENT_CLEARING'
    | 'BANK';
  debit?: number;
  credit?: number;
  partyId?: string;
}

/** Writes one balanced money transaction; entries are never edited. */
export async function postLedger(
  query: Query,
  ref: string,
  lines: LedgerLine[],
) {
  const sum = (side: 'debit' | 'credit') =>
    lines.reduce((total, line) => total + (line[side] ?? 0), 0);
  if (sum('debit') !== sum('credit')) {
    throw new Error(`Unbalanced ledger transaction for ${ref}`);
  }
  const txn = randomUUID();
  for (const line of lines) {
    if (!line.debit && !line.credit) continue;
    await query(
      `INSERT INTO ~.ledger_entries
         (txn_id, account, party_id, debit_paise, credit_paise, ref)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        txn,
        line.account,
        line.partyId ?? null,
        line.debit ?? 0,
        line.credit ?? 0,
        ref,
      ],
    );
  }
}
