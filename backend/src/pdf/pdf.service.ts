import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { User } from '../commerce/auth.js';
import { ConfigService } from '../commerce/config.service.js';
import { DatabaseService } from '../commerce/database.service.js';
import type { SavedQuote } from '../commerce/services.service.js';
import { PdfService } from '../integrations/pdf/pdf.service.js';
import {
  counterReceipt,
  paymentReceipt,
  orderInvoice,
  serviceDocument,
  settlementStatement,
} from './documents.js';

@Injectable()
export class PdfGatewayService {
  constructor(
    private readonly engine: PdfService,
    private readonly db: DatabaseService,
    private readonly config: ConfigService,
  ) {}

  renderRaw(payload: object) {
    // The PDF code reads plain JSON: database dates become text first.
    const plain: unknown = JSON.parse(JSON.stringify(payload));
    return this.engine.generate(plain);
  }

  async orderInvoice(user: User, orderId: string) {
    const [order] = await this.db.query<{
      id: string;
      customer_id: string;
      status: string;
      total_paise: number;
      tax_paise: number;
      address: {
        name: string;
        phone: string;
        street: string;
        city: string;
        state: string;
        pincode: string;
      };
      created_at: string;
    }>('SELECT * FROM ~.orders WHERE id = $1', [orderId]);
    if (!order) throw new NotFoundException('Order not found');
    const isAdmin = user.roles.includes('ADMIN');
    if (!isAdmin && order.customer_id !== user.id) {
      throw new ForbiddenException('You do not have access to this invoice');
    }

    const items = await this.db.query<{
      name: string;
      qty: number;
      unit_price_paise: number;
      tax_paise: number;
      hsn_code: string;
      shop_name: string;
    }>(
      `SELECT i.name, i.qty, i.unit_price_paise, i.tax_paise, i.hsn_code,
              s.name AS shop_name
         FROM ~.order_items i
         JOIN ~.shop_orders so ON so.id = i.shop_order_id
         JOIN ~.shops s ON s.id = so.shop_id
        WHERE so.order_id = $1`,
      [orderId],
    );
    const [delivery] = await this.db.query<{ delivery: number }>(
      'SELECT COALESCE(sum(delivery_paise), 0)::bigint AS delivery FROM ~.shop_orders WHERE order_id = $1',
      [orderId],
    );
    const cfg = await this.config.get();
    const deliveryPaise = Number(delivery?.delivery ?? 0);

    return this.renderRaw(
      orderInvoice(cfg, {
        number: `ORD-${order.id.slice(0, 8).toUpperCase()}`,
        date: order.created_at,
        status: order.status,
        customer: order.address,
        lines: items.map((i) => ({
          name: i.name,
          shop: i.shop_name,
          qty: String(i.qty),
          ratePaise: i.unit_price_paise,
          amountPaise: i.unit_price_paise * i.qty,
        })),
        taxPaise: order.tax_paise,
        deliveryPaise,
        totalPaise: order.total_paise,
      }),
    );
  }

  async posReceipt(user: User, billId: string) {
    const [bill] = await this.db.query<{
      id: string;
      bill_no: string;
      customer_name: string;
      customer_phone: string;
      subtotal_paise: number;
      tax_paise: number;
      total_paise: number;
      payment_mode: string;
      billed_at: string;
      shop_name: string;
      shop_phone: string;
      street: string;
      city: string;
      pincode: string;
      owner_id: string;
    }>(
      `SELECT b.*, s.name AS shop_name, s.phone AS shop_phone,
              s.street, s.city, s.pincode, s.owner_id
         FROM ~.pos_bills b
         JOIN ~.shops s ON s.id = b.shop_id
        WHERE b.id = $1`,
      [billId],
    );
    if (!bill) throw new NotFoundException('POS bill not found');
    if (!user.roles.includes('ADMIN') && bill.owner_id !== user.id) {
      throw new ForbiddenException('You do not have access to this bill');
    }
    const items = await this.db.query<{
      name: string;
      qty: number;
      unit_price_paise: number;
      tax_paise: number;
    }>(
      'SELECT name, qty, unit_price_paise, tax_paise FROM ~.pos_bill_items WHERE bill_id = $1',
      [billId],
    );

    return this.renderRaw(
      counterReceipt({
        number: bill.bill_no,
        date: bill.billed_at,
        paymentMode: bill.payment_mode,
        shop: {
          name: bill.shop_name,
          phone: bill.shop_phone,
          street: bill.street,
          city: bill.city,
          pincode: bill.pincode,
        },
        customer: {
          name: bill.customer_name || 'Walk-in',
          phone: bill.customer_phone,
        },
        lines: items.map((i) => ({
          name: i.name,
          qty: String(i.qty),
          ratePaise: i.unit_price_paise,
          amountPaise: i.unit_price_paise * i.qty,
        })),
        taxPaise: bill.tax_paise,
        totalPaise: bill.total_paise,
      }),
    );
  }

  async serviceDocument(
    user: User,
    enquiryId: string,
    mode: 'QUOTE' | 'CONTRACT',
  ) {
    const [enq] = await this.db.query<{
      id: string;
      customer_id: string;
      staff_id: string | null;
      dealer_user_id: string | null;
      category: string;
      status: string;
      quote: SavedQuote | null;
      quote_version: number;
      total_paise: number | null;
      contract: {
        otpVerified?: boolean;
        signedAt?: string;
        terms?: string[];
      } | null;
      signed_at: string | null;
      address: {
        name: string;
        phone: string;
        street: string;
        city: string;
        state: string;
        pincode: string;
      };
      created_at: string;
    }>(
      `SELECT e.*, d.user_id AS dealer_user_id
         FROM ~.enquiries e
         LEFT JOIN ~.dealers d ON d.id = e.dealer_id
        WHERE e.id = $1`,
      [enquiryId],
    );
    if (!enq) throw new NotFoundException('Enquiry not found');
    const allowed =
      user.roles.includes('ADMIN') ||
      enq.customer_id === user.id ||
      enq.staff_id === user.id ||
      enq.dealer_user_id === user.id;
    if (!allowed) throw new ForbiddenException('Access denied');
    if (!enq.quote) throw new NotFoundException('Quote not created yet');
    if (mode === 'CONTRACT' && !enq.contract) {
      throw new NotFoundException('Contract is not signed yet');
    }

    const [paid] = await this.db.query<{ total: number }>(
      `SELECT COALESCE(sum(amount_paise), 0)::bigint AS total
         FROM ~.service_payments WHERE enquiry_id = $1 AND status = 'PAID'`,
      [enquiryId],
    );
    const cfg = await this.config.get();
    const totalPaise = Number(enq.total_paise ?? enq.quote.totalPaise);
    const paidPaise = Number(paid?.total ?? 0);

    return this.renderRaw(
      serviceDocument(cfg, {
        kind: mode,
        number: `${mode === 'CONTRACT' ? 'CTR' : 'QT'}-${enq.id.slice(0, 8).toUpperCase()}-V${enq.quote_version || 1}`,
        date: enq.signed_at || enq.created_at,
        category: enq.category,
        customer: enq.address,
        lines: enq.quote.lines.map((l) => ({
          name: l.lengthFt
            ? `${l.description}\n${l.lengthFt} ft${l.widthFt ? ` x ${l.widthFt} ft` : ''} x ${l.qty}`
            : l.description,
          qty: `${l.units} ${l.unit === 'CUSTOM' ? '' : l.unit.toLowerCase()}`.trim(),
          ratePaise: l.ratePaise,
          amountPaise: l.amountPaise,
        })),
        subtotalPaise: enq.quote.subtotalPaise,
        gstPaise: enq.quote.gstPaise,
        totalPaise,
        paidPaise,
        terms: enq.contract?.terms ?? [],
        signedAt: enq.contract?.signedAt?.slice(0, 10),
      }),
    );
  }

  async settlementStatement(user: User, settlementId: string) {
    const [row] = await this.db.query<{
      id: string;
      party_type: 'SHOP' | 'DEALER';
      party_id: string;
      party_name: string;
      gross_paise: number;
      commission_paise: number;
      refunds_paise: number;
      net_payable_paise: number;
      status: string;
      payout_ref: string;
      created_at: string;
    }>('SELECT * FROM ~.settlements WHERE id = $1', [settlementId]);
    if (!row) throw new NotFoundException('Settlement not found');
    const isAdmin = user.roles.includes('ADMIN');
    if (!isAdmin) {
      const [owns] = await this.db.query(
        row.party_type === 'SHOP'
          ? 'SELECT 1 FROM ~.shops WHERE id = $1 AND owner_id = $2'
          : 'SELECT 1 FROM ~.dealers WHERE id = $1 AND user_id = $2',
        [row.party_id, user.id],
      );
      if (!owns) throw new ForbiddenException('Access denied');
    }
    const cfg = await this.config.get();
    return this.renderRaw(
      settlementStatement(cfg, {
        number: `STL-${row.id.slice(0, 8).toUpperCase()}`,
        date: row.created_at,
        partyName: row.party_name,
        partyType: row.party_type,
        status: row.status,
        payoutRef: row.payout_ref,
        grossPaise: row.gross_paise,
        commissionPaise: row.commission_paise,
        refundsPaise: row.refunds_paise,
        netPaise: row.net_payable_paise,
      }),
    );
  }

  /** The receipt of one payment that has really been received. */
  async paymentReceipt(user: User, enquiryId: string, paymentId: string) {
    const [row] = await this.db.query<{
      customer_id: string;
      request_no: string;
      address: { name: string; phone: string };
      total_paise: number;
      purpose: string;
      method: string;
      reference: string;
      amount_paise: number;
      created_at: string;
      earlier: number;
      position: number;
    }>(
      `SELECT e.customer_id, e.request_no, e.address, e.total_paise,
              p.purpose, p.method, p.reference, p.amount_paise, p.created_at,
              (SELECT COALESCE(sum(x.amount_paise), 0)::bigint
                 FROM ~.service_payments x
                WHERE x.enquiry_id = e.id AND x.status = 'PAID'
                  AND x.created_at <= p.created_at) AS earlier,
              (SELECT count(*)::int FROM ~.service_payments x
                WHERE x.enquiry_id = e.id AND x.status = 'PAID'
                  AND x.created_at <= p.created_at) AS position
         FROM ~.service_payments p
         JOIN ~.enquiries e ON e.id = p.enquiry_id
        WHERE p.id = $1 AND p.enquiry_id = $2 AND p.status = 'PAID'`,
      [paymentId, enquiryId],
    );
    if (!row) throw new NotFoundException('Receipt not found');
    if (!user.roles.includes('ADMIN') && row.customer_id !== user.id) {
      throw new NotFoundException('Receipt not found');
    }
    const names: Record<string, string> = {
      ADVANCE: 'Advance',
      MILESTONE: 'Stage payment',
      FINAL: 'Final payment',
    };
    return this.renderRaw(
      paymentReceipt(await this.config.get(), {
        number: `RCT-${row.request_no}-${row.position}`,
        date: row.created_at,
        requestNo: row.request_no,
        customer: row.address,
        purpose: names[row.purpose] ?? row.purpose,
        method: row.method,
        reference: row.reference,
        receivedPaise: row.amount_paise,
        paidTillNowPaise: row.earlier,
        contractPaise: row.total_paise,
      }),
    );
  }
}
