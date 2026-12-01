import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import type { GeneratePdfInput } from './pdf.schemas.js';

const TITLES: Record<GeneratePdfInput['type'], string> = {
  INVOICE: 'TAX INVOICE',
  POS_RECEIPT: 'COUNTER BILL / RECEIPT',
  SERVICE_QUOTE: 'SERVICE QUOTATION',
  SERVICE_CONTRACT: 'SIGNED SERVICE CONTRACT',
  SETTLEMENT_STATEMENT: 'COMMISSION & SETTLEMENT STATEMENT',
};

function formatInr(paise: number) {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise) / 100;
  return `${sign}Rs. ${abs.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

@Injectable()
export class PdfService {
  health() {
    return { ok: true, service: 'pdf-service' };
  }

  async generate(input: GeneratePdfInput) {
    const buffer = await this.renderPdf(input);
    const safeDoc = input.documentNo.replace(/[^A-Za-z0-9_-]+/g, '-');
    const filename = `${input.type.toLowerCase()}-${safeDoc}.pdf`;
    return {
      filename,
      contentType: 'application/pdf',
      size: buffer.length,
      base64: buffer.toString('base64'),
    };
  }

  private renderPdf(input: GeneratePdfInput): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: input.type === 'POS_RECEIPT' ? [226, 620] : 'A4',
        margin: input.type === 'POS_RECEIPT' ? 14 : 42,
        info: {
          Title: `${TITLES[input.type]} - ${input.documentNo}`,
          Author: input.brandName,
        },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      if (input.type === 'POS_RECEIPT') {
        this.drawPosReceipt(doc, input);
      } else {
        this.drawA4Document(doc, input);
      }
      doc.end();
    });
  }

  private drawPosReceipt(doc: PDFKit.PDFDocument, input: GeneratePdfInput) {
    const w = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    doc.fontSize(11).font('Helvetica-Bold').text(input.seller?.name || input.brandName, { align: 'center' });
    if (input.seller?.address) {
      doc.fontSize(7.5).font('Helvetica').text(input.seller.address, { align: 'center' });
    }
    if (input.seller?.phone) {
      doc.fontSize(7.5).text(`Ph: ${input.seller.phone}`, { align: 'center' });
    }
    if (input.seller?.gstin) {
      doc.fontSize(7.5).text(`GSTIN: ${input.seller.gstin}`, { align: 'center' });
    }
    doc.moveDown(0.4);
    doc.fontSize(8.5).font('Helvetica-Bold').text(TITLES[input.type], { align: 'center' });
    doc.fontSize(7.5).font('Helvetica');
    doc.text(`Bill: ${input.documentNo}`);
    doc.text(`Date: ${input.issuedAt}`);
    if (input.customer.phone || input.customer.name) {
      doc.text(`Customer: ${input.customer.name}${input.customer.phone ? ` (${input.customer.phone})` : ''}`);
    }
    doc.moveTo(doc.page.margins.left, doc.y + 3).lineTo(doc.page.margins.left + w, doc.y + 3).stroke();
    doc.moveDown(0.5);

    for (const line of input.lines) {
      doc.font('Helvetica-Bold').fontSize(8).text(line.title);
      doc.font('Helvetica').fontSize(7.5).text(
        `${line.qty} ${line.unit ?? 'pcs'} x ${formatInr(line.ratePaise)} = ${formatInr(line.totalPaise)}`,
        { align: 'right' },
      );
    }

    doc.moveDown(0.3);
    doc.moveTo(doc.page.margins.left, doc.y).lineTo(doc.page.margins.left + w, doc.y).stroke();
    doc.moveDown(0.4);

    if (input.summary.gstPaise > 0) {
      doc.fontSize(8).text(`Subtotal: ${formatInr(input.summary.subtotalPaise)}`, { align: 'right' });
      doc.text(`GST: ${formatInr(input.summary.gstPaise)}`, { align: 'right' });
    }
    doc.font('Helvetica-Bold').fontSize(9.5).text(`TOTAL: ${formatInr(input.summary.totalPaise)}`, { align: 'right' });
    if (input.meta?.paymentMode) {
      doc.font('Helvetica').fontSize(7.5).text(`Paid via: ${input.meta.paymentMode}`, { align: 'right' });
    }
    doc.moveDown(0.6);
    doc.fontSize(7.5).text('Thank you for your business!', { align: 'center' });
  }

  private drawA4Document(doc: PDFKit.PDFDocument, input: GeneratePdfInput) {
    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;

    // Header
    doc.font('Helvetica-Bold').fontSize(18).fillColor('#0f172a').text(input.brandName);
    if (input.brandSubtitle) {
      doc.font('Helvetica').fontSize(9.5).fillColor('#475569').text(input.brandSubtitle);
    }
    if (input.brandGstin) {
      doc.font('Helvetica').fontSize(9).fillColor('#475569').text(`Platform GSTIN: ${input.brandGstin}`);
    }

    doc.moveUp(input.brandSubtitle ? 2 : 1);
    doc.font('Helvetica-Bold').fontSize(13).fillColor('#1d4ed8').text(TITLES[input.type], { align: 'right' });
    doc.font('Helvetica').fontSize(9.5).fillColor('#334155').text(`Doc #: ${input.documentNo}`, { align: 'right' });
    doc.text(`Date: ${input.issuedAt}`, { align: 'right' });
    if (input.meta?.status) {
      doc.text(`Status: ${input.meta.status}`, { align: 'right' });
    }
    if (input.meta?.validUntil) {
      doc.text(`Valid Until: ${input.meta.validUntil}`, { align: 'right' });
    }

    doc.moveDown(1);
    doc.strokeColor('#cbd5e1').moveTo(left, doc.y).lineTo(left + width, doc.y).stroke();
    doc.moveDown(0.8);

    // Parties
    const partyY = doc.y;
    const colW = width / 2 - 10;
    if (input.seller) {
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#64748b').text('FROM / PARTNER', left, partyY, { width: colW });
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a').text(input.seller.name, { width: colW });
      doc.font('Helvetica').fontSize(9).fillColor('#334155');
      if (input.seller.phone) doc.text(`Phone: ${input.seller.phone}`, { width: colW });
      if (input.seller.address) doc.text(input.seller.address, { width: colW });
      if (input.seller.gstin) doc.text(`GSTIN: ${input.seller.gstin}`, { width: colW });
    }

    const rightX = input.seller ? left + width / 2 + 10 : left;
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#64748b').text('BILLED / ISSUED TO', rightX, partyY, { width: colW });
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a').text(input.customer.name, rightX, doc.y, { width: colW });
    doc.font('Helvetica').fontSize(9).fillColor('#334155');
    if (input.customer.phone) doc.text(`Phone: ${input.customer.phone}`, rightX, doc.y, { width: colW });
    if (input.customer.address) doc.text(input.customer.address, rightX, doc.y, { width: colW });
    if (input.customer.gstin) doc.text(`GSTIN: ${input.customer.gstin}`, rightX, doc.y, { width: colW });

    doc.y = Math.max(doc.y, partyY + 68) + 12;

    // Table header
    const cols = {
      item: left,
      qty: left + width * 0.50,
      rate: left + width * 0.63,
      tax: left + width * 0.77,
      total: left + width * 0.87,
    };

    const headerY = doc.y;
    doc.rect(left, headerY, width, 22).fill('#f1f5f9');
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.5);
    doc.text('ITEM / DESCRIPTION', cols.item + 6, headerY + 6);
    doc.text('QTY', cols.qty, headerY + 6, { width: 55, align: 'right' });
    doc.text('RATE', cols.rate, headerY + 6, { width: 65, align: 'right' });
    doc.text('GST', cols.tax, headerY + 6, { width: 45, align: 'right' });
    doc.text('AMOUNT', cols.total - 6, headerY + 6, { width: 70, align: 'right' });
    doc.y = headerY + 26;

    // Rows
    for (const line of input.lines) {
      if (doc.y > doc.page.height - 170) {
        doc.addPage();
      }
      const rowY = doc.y;
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0f172a');
      doc.text(line.title, cols.item + 6, rowY, { width: width * 0.46 });
      const titleEnd = doc.y;
      if (line.subtitle || line.hsn) {
        const sub = [line.subtitle, line.hsn ? `HSN: ${line.hsn}` : ''].filter(Boolean).join(' · ');
        doc.font('Helvetica').fontSize(8).fillColor('#64748b').text(sub, cols.item + 6, titleEnd, { width: width * 0.46 });
      }
      const endY = Math.max(doc.y, rowY + 18);

      doc.font('Helvetica').fontSize(9).fillColor('#1e293b');
      doc.text(`${line.qty}${line.unit ? ` ${line.unit}` : ''}`, cols.qty, rowY, { width: 55, align: 'right' });
      doc.text(formatInr(line.ratePaise), cols.rate, rowY, { width: 65, align: 'right' });
      doc.text(formatInr(line.taxPaise), cols.tax, rowY, { width: 45, align: 'right' });
      doc.font('Helvetica-Bold').text(formatInr(line.totalPaise), cols.total - 6, rowY, { width: 70, align: 'right' });

      doc.strokeColor('#e2e8f0').moveTo(left, endY + 4).lineTo(left + width, endY + 4).stroke();
      doc.y = endY + 9;
    }

    // Totals block
    doc.moveDown(0.6);
    const sumX = left + width * 0.55;
    const sumW = width * 0.45;
    const drawSummaryRow = (label: string, value: string, bold = false) => {
      const y = doc.y;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 11 : 9.5).fillColor(bold ? '#0f172a' : '#334155');
      doc.text(label, sumX, y, { width: sumW * 0.55 });
      doc.text(value, sumX + sumW * 0.55, y, { width: sumW * 0.45, align: 'right' });
      doc.moveDown(0.35);
    };

    drawSummaryRow('Subtotal', formatInr(input.summary.subtotalPaise));
    if (input.summary.deliveryPaise > 0) drawSummaryRow('Delivery Fee', formatInr(input.summary.deliveryPaise));
    if (input.summary.gstPaise > 0) drawSummaryRow('GST', formatInr(input.summary.gstPaise));
    if (input.summary.commissionPaise > 0) drawSummaryRow('Platform Commission', `-${formatInr(input.summary.commissionPaise)}`);
    if (input.summary.refundsPaise > 0) drawSummaryRow('Refund Adjustments', `-${formatInr(input.summary.refundsPaise)}`);
    drawSummaryRow('Total Amount', formatInr(input.summary.totalPaise), true);
    if (input.summary.advancePaidPaise > 0) drawSummaryRow('Amount Paid', formatInr(input.summary.advancePaidPaise));
    if (input.summary.balanceDuePaise !== undefined) drawSummaryRow('Balance Due', formatInr(input.summary.balanceDuePaise), true);

    // Contract signature / terms / notes
    if (input.meta?.otpVerified || input.meta?.signedAt) {
      doc.moveDown(0.8);
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#15803d').text(
        `Digital Signature Verified${input.meta.otpVerified ? ' via Customer OTP' : ''}${input.meta.signedAt ? ` on ${input.meta.signedAt}` : ''}`,
        left,
      );
    }

    if (input.meta?.terms?.length) {
      doc.moveDown(0.8);
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text('Terms & Conditions:', left);
      doc.font('Helvetica').fontSize(8.5).fillColor('#475569');
      input.meta.terms.forEach((term, idx) => {
        doc.text(`${idx + 1}. ${term}`, left, doc.y, { width });
      });
    }

    if (input.meta?.notes) {
      doc.moveDown(0.6);
      doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(`Notes: ${input.meta.notes}`, left, doc.y, { width });
    }
  }
}
