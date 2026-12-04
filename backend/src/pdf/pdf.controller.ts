import { Controller, Get, Param, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, SignedIn } from '../commerce/auth.js';
import type { User } from '../commerce/auth.js';
import { id } from '../commerce/schemas.js';
import { PdfGatewayService } from './pdf.service.js';

function sendPdf(
  res: Response,
  pdf: { filename: string; contentType: string; base64: string },
) {
  const buffer = Buffer.from(pdf.base64, 'base64');
  res.setHeader('Content-Type', pdf.contentType);
  res.setHeader('Content-Disposition', `inline; filename="${pdf.filename}"`);
  res.send(buffer);
}

@Controller('pdf')
@UseGuards(SignedIn())
export class PdfController {
  constructor(private readonly pdf: PdfGatewayService) {}

  @Get('orders/:id')
  async orderInvoice(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) orderId: string,
    @Res() res: Response,
  ) {
    sendPdf(res, await this.pdf.orderInvoice(user, orderId));
  }

  @Get('pos/:id')
  async posReceipt(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) billId: string,
    @Res() res: Response,
  ) {
    sendPdf(res, await this.pdf.posReceipt(user, billId));
  }

  @Get('enquiries/:id/quote')
  async quotePdf(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Res() res: Response,
  ) {
    sendPdf(res, await this.pdf.serviceDocument(user, enquiryId, 'QUOTE'));
  }

  @Get('enquiries/:id/contract')
  async contractPdf(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Res() res: Response,
  ) {
    sendPdf(res, await this.pdf.serviceDocument(user, enquiryId, 'CONTRACT'));
  }

  @Get('enquiries/:id/payments/:paymentId')
  async receiptPdf(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Param('paymentId', { schema: id }) paymentId: string,
    @Res() res: Response,
  ) {
    sendPdf(res, await this.pdf.paymentReceipt(user, enquiryId, paymentId));
  }

  @Get('settlements/:id')
  async settlementPdf(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) settlementId: string,
    @Res() res: Response,
  ) {
    sendPdf(res, await this.pdf.settlementStatement(user, settlementId));
  }
}
