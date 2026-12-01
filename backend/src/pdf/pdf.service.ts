import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import type { User } from '../commerce/auth.js';
import { ConfigService } from '../commerce/config.service.js';
import { DatabaseService } from '../commerce/database.service.js';
import type { SavedQuote } from '../commerce/services.service.js';
import { callService } from '../rpc.js';
import { PDF_SERVICE } from './pdf.constants.js';

interface PdfReply {
  filename: string;
  contentType: string;
  size: number;
  base64: string;
}

@Injectable()
export class PdfGatewayService {
  constructor(
    @Inject(PDF_SERVICE) private readonly client: ClientProxy,
    private readonly db: DatabaseService,
    private readonly config: ConfigService,
  ) {}

  renderRaw(payload: object) {
    return callService(
      this.client,
      'pdf.generate',
      payload,
    ) as Promise<PdfReply>;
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
    const subtotalPaise = order.total_paise - order.tax_paise - deliveryPaise;

    return this.renderRaw({
      type: 'INVOICE',
      documentNo: `ORD-${order.id.slice(0, 8).toUpperCase()}`,
      issuedAt: new Date(order.created_at).toISOString().slice(0, 10),
      brandName: cfg.appName,
      brandSubtitle: 'Local Commerce & Home Services',
      customer: {
        name: order.address.name,
        phone: order.address.phone,
        address: `${order.address.street}, ${order.address.city}, ${order.address.state} - ${order.address.pincode}`,
      },
      lines: items.map((i) => ({
        title: i.name,
        subtitle: `Sold by ${i.shop_name}`,
        hsn: i.hsn_code || undefined,
        qty: i.qty,
        unit: 'pcs',
        ratePaise: Number(i.unit_price_paise),
        taxPaise: Number(i.tax_paise),
        totalPaise: Number(i.unit_price_paise) * i.qty,
      })),
      summary: {
        subtotalPaise,
        deliveryPaise,
        gstPaise: order.tax_paise,
        totalPaise: order.total_paise,
      },
      meta: { status: order.status },
    });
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
    const cfg = await this.config.get();

    return this.renderRaw({
      type: 'POS_RECEIPT',
      documentNo: bill.bill_no,
      issuedAt: new Date(bill.billed_at)
        .toISOString()
        .slice(0, 16)
        .replace('T', ' '),
      brandName: cfg.appName,
      seller: {
        name: bill.shop_name,
        phone: bill.shop_phone,
        address: `${bill.street}, ${bill.city} - ${bill.pincode}`,
      },
      customer: {
        name: bill.customer_name || 'Walk-in',
        phone: bill.customer_phone || undefined,
      },
      lines: items.map((i) => ({
        title: i.name,
        qty: i.qty,
        unit: 'pcs',
        ratePaise: Number(i.unit_price_paise),
        taxPaise: Number(i.tax_paise),
        totalPaise: Number(i.unit_price_paise) * i.qty,
      })),
      summary: {
        subtotalPaise: Number(bill.subtotal_paise),
        gstPaise: Number(bill.tax_paise),
        totalPaise: Number(bill.total_paise),
      },
      meta: { paymentMode: bill.payment_mode },
    });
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

    return this.renderRaw({
      type: mode === 'CONTRACT' ? 'SERVICE_CONTRACT' : 'SERVICE_QUOTE',
      documentNo: `${mode === 'CONTRACT' ? 'CTR' : 'QT'}-${enq.id.slice(0, 8).toUpperCase()}-V${enq.quote_version || 1}`,
      issuedAt: new Date(enq.signed_at || enq.created_at)
        .toISOString()
        .slice(0, 10),
      brandName: cfg.appName,
      brandSubtitle: `${enq.category} Service`,
      customer: {
        name: enq.address.name,
        phone: enq.address.phone,
        address: `${enq.address.street}, ${enq.address.city}, ${enq.address.state} - ${enq.address.pincode}`,
      },
      lines: enq.quote.lines.map((l) => ({
        title: l.description,
        subtitle: l.lengthFt
          ? `${l.lengthFt} ft${l.widthFt ? ` x ${l.widthFt} ft` : ''}`
          : undefined,
        qty: l.units,
        unit: l.unit.toLowerCase(),
        ratePaise: Number(l.ratePaise),
        taxPaise: 0,
        totalPaise: Number(l.amountPaise),
      })),
      summary: {
        subtotalPaise: Number(enq.quote.subtotalPaise),
        gstPaise: Number(enq.quote.gstPaise),
        totalPaise,
        advancePaidPaise: paidPaise,
        balanceDuePaise: Math.max(0, totalPaise - paidPaise),
      },
      meta: {
        status: enq.status,
        otpVerified: enq.contract?.otpVerified,
        signedAt: enq.contract?.signedAt?.slice(0, 10),
        terms: enq.contract?.terms,
      },
    });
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
    return this.renderRaw({
      type: 'SETTLEMENT_STATEMENT',
      documentNo: `STL-${row.id.slice(0, 8).toUpperCase()}`,
      issuedAt: new Date(row.created_at).toISOString().slice(0, 10),
      brandName: cfg.appName,
      brandSubtitle: 'Partner Settlement Statement',
      customer: {
        name: `${row.party_name} (${row.party_type})`,
      },
      lines: [
        {
          title: `${row.party_type} Settlement Payout`,
          subtitle: row.payout_ref
            ? `Payout Ref: ${row.payout_ref}`
            : 'Pending transfer',
          qty: 1,
          unit: 'batch',
          ratePaise: Number(row.gross_paise),
          taxPaise: 0,
          totalPaise: Number(row.gross_paise),
        },
      ],
      summary: {
        subtotalPaise: Number(row.gross_paise),
        commissionPaise: Number(row.commission_paise),
        refundsPaise: Number(row.refunds_paise),
        totalPaise: Number(row.net_payable_paise),
      },
      meta: { status: row.status },
    });
  }
}
