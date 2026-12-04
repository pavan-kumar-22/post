import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService, CurrentUser, SignedIn } from './auth.js';
import type { User } from './auth.js';
import { CatalogueService } from './catalogue.service.js';
import { CheckoutService } from './checkout.service.js';
import { CommissionsService } from './commissions.service.js';
import { ConfigService } from './config.service.js';
import { DatabaseService } from './database.service.js';
import { DealersService } from './dealers.service.js';
import { FulfilmentService } from './fulfilment.service.js';
import { OrdersService } from './orders.service.js';
import { PosService } from './pos.service.js';
import { RateCardService } from './rate-card.service.js';
import { Limit } from '../rate-limit.js';
import * as schemas from './schemas.js';
import type {
  Hold,
  ReportRange,
  WorkOrder,
  ManualPayment,
  MaterialChange,
  NewMaterial,
  Refund,
  Assignment,
  ChangeOrderCreate,
  ChangeOrderDecision,
  Checkout,
  DispatchLeads,
  Expense,
  LeadResponse,
  Login,
  Measurements,
  MilestonesSetup,
  NewCategory,
  NewDealer,
  NewEnquiry,
  NewOrder,
  NewProduct,
  NewShop,
  PlatformConfigUpdate,
  PosSync,
  ProductChange,
  ProductSearch,
  Progress,
  Quote,
  ReturnDecision,
  ReturnRequest,
  ServiceItem,
  ServiceItemChange,
  SettlementPay,
  SettlementRun,
  ShopOrderAction,
  SignContract,
  StaffMember,
  StockChange,
} from './schemas.js';
import { ServicesService } from './services.service.js';

const { id } = schemas;

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('otp')
  @UseGuards(Limit('OTP_LIMIT', 6, 10))
  otp(@Body({ schema: schemas.otpRequest }) body: { phone: string }) {
    return this.auth.requestOtp(body.phone);
  }

  @Post('login')
  @HttpCode(200)
  @UseGuards(Limit('LOGIN_LIMIT', 20, 10))
  login(@Body({ schema: schemas.login }) body: Login) {
    return this.auth.login(body);
  }

  @Get('me')
  @UseGuards(SignedIn())
  me(@CurrentUser() user: User) {
    return user;
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(SignedIn())
  async logout(@Req() request: Request) {
    await this.auth.logout(request);
  }
}

/** Public platform config consumed by Customer, Worker, and Shop apps. */
@Controller()
export class ConfigController {
  constructor(private readonly config: ConfigService) {}

  @Get('app-config')
  getConfig() {
    return this.config.get();
  }

  @Patch('admin/app-config')
  @UseGuards(SignedIn('ADMIN'))
  updateConfig(
    @CurrentUser() user: User,
    @Body({ schema: schemas.platformConfigUpdate }) body: PlatformConfigUpdate,
  ) {
    return this.config.update(user.id, body);
  }
}

/** What anyone may browse. */
@Controller()
export class CatalogueController {
  constructor(private readonly catalogue: CatalogueService) {}

  @Get('categories')
  categories() {
    return this.catalogue.categories();
  }

  @Get('shops')
  shops() {
    return this.catalogue.shops();
  }

  @Get('products')
  products(@Query({ schema: schemas.productSearch }) query: ProductSearch) {
    return this.catalogue.products(query);
  }
}

/** The service price list and calculator, open to everyone. */
@Controller()
export class RateCardController {
  constructor(private readonly rates: RateCardService) {}

  @Get('service-items')
  items() {
    return this.rates.publicItems();
  }

  @Post('estimate')
  @HttpCode(200)
  estimate(@Body({ schema: schemas.quote }) body: Quote) {
    return this.rates.estimate(body.lines);
  }
}

/** The customer's cart, orders, and returns. */
@Controller()
export class OrdersController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly orders: OrdersService,
  ) {}

  @Post('checkout/options')
  @HttpCode(200)
  @UseGuards(SignedIn())
  options(@Body({ schema: schemas.checkout }) body: Checkout) {
    return this.checkout.options(body);
  }

  @Post('orders')
  @UseGuards(SignedIn())
  create(
    @CurrentUser() user: User,
    @Body({ schema: schemas.newOrder }) body: NewOrder,
  ) {
    return this.orders.create(user, body);
  }

  @Get('orders')
  @UseGuards(SignedIn())
  list(@CurrentUser() user: User) {
    return this.orders.list(user.id);
  }

  @Get('orders/:id')
  @UseGuards(SignedIn())
  get(@CurrentUser() user: User, @Param('id', { schema: id }) orderId: string) {
    return this.orders.get(user.id, orderId);
  }

  @Post('shop-orders/:id/return')
  @UseGuards(SignedIn())
  requestReturn(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) shopOrderId: string,
    @Body({ schema: schemas.returnRequest }) body: ReturnRequest,
  ) {
    return this.orders.requestReturn(
      user.id,
      shopOrderId,
      body.reason,
      body.items,
    );
  }
}

@Controller('shop')
@UseGuards(SignedIn('SHOP_OWNER'))
export class ShopController {
  constructor(
    private readonly catalogue: CatalogueService,
    private readonly fulfilment: FulfilmentService,
    private readonly commissions: CommissionsService,
  ) {}

  @Get('summary')
  summary(@CurrentUser() user: User) {
    return this.fulfilment.summary(user.id);
  }

  @Get('products')
  products(@CurrentUser() user: User) {
    return this.catalogue.ownProducts(user.id);
  }

  @Post('products')
  addProduct(
    @CurrentUser() user: User,
    @Body({ schema: schemas.newProduct }) body: NewProduct,
  ) {
    return this.catalogue.addProduct(user.id, body);
  }

  @Patch('products/:id')
  changeProduct(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) productId: string,
    @Body({ schema: schemas.productChange }) body: ProductChange,
  ) {
    return this.catalogue.changeProduct(user.id, productId, body);
  }

  @Post('products/:id/stock')
  @HttpCode(200)
  stock(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) productId: string,
    @Body({ schema: schemas.stockChange }) body: StockChange,
  ) {
    return this.catalogue.adjustStock(user.id, productId, body);
  }

  @Get('orders')
  orders(@CurrentUser() user: User) {
    return this.fulfilment.orders(user.id);
  }

  @Post('orders/:id')
  @HttpCode(200)
  act(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) orderId: string,
    @Body({ schema: schemas.shopOrderAction })
    body: { action: ShopOrderAction },
  ) {
    return this.fulfilment.act(user.id, orderId, body.action);
  }

  @Get('settlements')
  async settlements(@CurrentUser() user: User) {
    const shopId = await this.catalogue.shopOf(user.id);
    return this.commissions.listSettlements(shopId);
  }
}

@Controller('pos')
@UseGuards(SignedIn('SHOP_OWNER'))
export class PosController {
  constructor(private readonly pos: PosService) {}

  @Post('sync')
  @HttpCode(200)
  sync(
    @CurrentUser() user: User,
    @Body({ schema: schemas.posSync }) body: PosSync,
  ) {
    return this.pos.sync(user.id, body);
  }

  @Get('bills')
  bills(@CurrentUser() user: User) {
    return this.pos.shopBills(user.id);
  }

  @Get('summary')
  summary(@CurrentUser() user: User) {
    return this.pos.shopDaySummary(user.id);
  }
}

@Controller('dealer')
@UseGuards(SignedIn('DEALER'))
export class DealerController {
  constructor(
    private readonly dealers: DealersService,
    private readonly services: ServicesService,
  ) {}

  /** A dealer reports on a job it has won. */
  @Post('jobs/:id/progress')
  @HttpCode(200)
  progress(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Body({ schema: schemas.progress }) body: Progress,
  ) {
    return this.services.addProgress(user, enquiryId, body);
  }

  @Get('leads')
  leads(@CurrentUser() user: User) {
    return this.dealers.myLeads(user);
  }

  @Post('leads/:id/respond')
  @HttpCode(200)
  respond(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) leadId: string,
    @Body({ schema: schemas.leadResponse }) body: LeadResponse,
  ) {
    return this.dealers.respond(user, leadId, body);
  }

  @Post('jobs/:id/quote')
  @HttpCode(200)
  quote(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Body({ schema: schemas.quote }) body: Quote,
  ) {
    return this.dealers.dealerQuote(user, enquiryId, body);
  }
}

/** The customer's side of home services. */
@Controller('enquiries')
@UseGuards(SignedIn())
export class EnquiriesController {
  constructor(private readonly services: ServicesService) {}

  @Post()
  create(
    @CurrentUser() user: User,
    @Body({ schema: schemas.newEnquiry }) body: NewEnquiry,
  ) {
    return this.services.create(user, body);
  }

  @Get()
  mine(@CurrentUser() user: User) {
    return this.services.mine(user.id);
  }

  /** Also used by assigned staff, dealers, and admins. */
  @Get(':id')
  get(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
  ) {
    return this.services.get(user, enquiryId);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
  ) {
    return this.services.decide(user.id, enquiryId, true);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
  ) {
    return this.services.decide(user.id, enquiryId, false);
  }

  @Post(':id/contract/otp')
  @HttpCode(200)
  contractOtp(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
  ) {
    return this.services.requestContractOtp(user, enquiryId);
  }

  @Post(':id/contract/sign')
  @HttpCode(200)
  signContract(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Body({ schema: schemas.signContract }) body: SignContract,
  ) {
    return this.services.signContract(user, enquiryId, body);
  }

  @Post(':id/change-orders/:changeId/decide')
  @HttpCode(200)
  decideChangeOrder(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Param('changeId', { schema: id }) changeId: string,
    @Body({ schema: schemas.changeOrderDecision }) body: ChangeOrderDecision,
  ) {
    return this.services.decideChangeOrder(
      user.id,
      enquiryId,
      changeId,
      body.approve,
    );
  }

  @Post(':id/pay')
  pay(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
  ) {
    return this.services.pay(user, enquiryId);
  }
}

@Controller('staff/jobs')
@UseGuards(SignedIn('FIELD_STAFF'))
export class StaffController {
  constructor(private readonly services: ServicesService) {}

  @Get()
  jobs(@CurrentUser() user: User) {
    return this.services.assignedTo(user.id);
  }

  @Post(':id/measurements')
  @HttpCode(200)
  measure(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) jobId: string,
    @Body({ schema: schemas.measurements }) body: Measurements,
  ) {
    return this.services.measure(user, jobId, body);
  }

  @Post(':id/quote')
  @HttpCode(200)
  quote(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) jobId: string,
    @Body({ schema: schemas.quote }) body: Quote,
  ) {
    return this.services.quote(user, jobId, body);
  }

  @Post(':id/expenses')
  expense(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) jobId: string,
    @Body({ schema: schemas.expense }) body: Expense,
  ) {
    return this.services.addExpense(user, jobId, body);
  }

  @Post(':id/progress')
  @HttpCode(200)
  progress(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) jobId: string,
    @Body({ schema: schemas.progress }) body: Progress,
  ) {
    return this.services.addProgress(user, jobId, body);
  }

  @Post(':id/change-orders')
  changeOrder(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) jobId: string,
    @Body({ schema: schemas.changeOrderCreate }) body: ChangeOrderCreate,
  ) {
    return this.services.addChangeOrder(user, jobId, body);
  }
}

@Controller('admin')
@UseGuards(SignedIn('ADMIN'))
export class AdminController {
  constructor(
    private readonly catalogue: CatalogueService,
    private readonly services: ServicesService,
    private readonly db: DatabaseService,
    private readonly rates: RateCardService,
    private readonly ordersService: OrdersService,
    private readonly posService: PosService,
    private readonly dealersService: DealersService,
    private readonly commissionsService: CommissionsService,
    private readonly fulfilmentService: FulfilmentService,
  ) {}

  @Get('materials')
  materials() {
    return this.rates.materials();
  }

  @Post('materials')
  addMaterial(
    @CurrentUser() user: User,
    @Body({ schema: schemas.newMaterial }) body: NewMaterial,
  ) {
    return this.rates.addMaterial(user.id, body);
  }

  @Patch('materials/:id')
  changeMaterial(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) materialId: string,
    @Body({ schema: schemas.materialChange }) body: MaterialChange,
  ) {
    return this.rates.changeMaterial(user.id, materialId, body);
  }

  /** Price, our cost and the material list for any size, before saving a quote. */
  @Post('price-preview')
  @HttpCode(200)
  pricePreview(@Body({ schema: schemas.quote }) body: Quote) {
    return this.rates.price(body.lines);
  }

  @Get('service-items')
  serviceItems() {
    return this.rates.items();
  }

  @Post('service-items')
  addServiceItem(@Body({ schema: schemas.serviceItem }) body: ServiceItem) {
    return this.rates.add(body);
  }

  @Patch('service-items/:id')
  changeServiceItem(
    @Param('id', { schema: id }) itemId: string,
    @Body({ schema: schemas.serviceItemChange }) body: ServiceItemChange,
  ) {
    return this.rates.change(itemId, body);
  }

  /** Site measurements, kept beside what the customer first sent. */
  @Post('enquiries/:id/measurements')
  @HttpCode(200)
  adminMeasure(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Body({ schema: schemas.measurements }) body: Measurements,
  ) {
    return this.services.measure(user, enquiryId, body);
  }

  @Get('reports')
  reports(@Query({ schema: schemas.reportRange }) range: ReportRange) {
    return this.services.reports(range);
  }

  @Post('enquiries/:id/work-order')
  @HttpCode(200)
  workOrder(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Body({ schema: schemas.workOrder }) body: WorkOrder,
  ) {
    return this.services.saveWorkOrder(user.id, enquiryId, body);
  }

  @Post('enquiries/:id/hold')
  @HttpCode(200)
  hold(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Body({ schema: schemas.hold }) body: Hold,
  ) {
    return this.services.setHold(user.id, enquiryId, body);
  }

  @Post('enquiries/:id/quote-shared')
  @HttpCode(200)
  quoteShared(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
  ) {
    return this.services.markShared(user.id, enquiryId);
  }

  @Post('enquiries/:id/payments')
  recordPayment(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Body({ schema: schemas.manualPayment }) body: ManualPayment,
  ) {
    return this.services.recordPayment(user.id, enquiryId, body);
  }

  /** Counts and money for the dashboard. */
  @Get('overview')
  overview() {
    return this.services.overview();
  }

  @Post('enquiries/:id/progress')
  @HttpCode(200)
  adminProgress(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Body({ schema: schemas.progress }) body: Progress,
  ) {
    return this.services.addProgress(user, enquiryId, body);
  }

  @Get('enquiries/:id/costing')
  costing(@Param('id', { schema: id }) enquiryId: string) {
    return this.services.costing(enquiryId);
  }

  @Post('enquiries/:id/expenses')
  expense(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Body({ schema: schemas.expense }) body: Expense,
  ) {
    return this.services.addExpense(user, enquiryId, body);
  }

  @Get('summary')
  async summary() {
    const accounts = await this.db.query(
      `SELECT account,
              sum(debit_paise)::bigint AS "debitPaise",
              sum(credit_paise)::bigint AS "creditPaise"
         FROM ~.ledger_entries GROUP BY account ORDER BY account`,
    );
    const [counts] = await this.db.query(
      `SELECT
         (SELECT count(*) FROM ~.shops)::int AS shops,
         (SELECT count(*) FROM ~.dealers)::int AS dealers,
         (SELECT count(*) FROM ~.orders WHERE status = 'PAID')::int
           AS "paidOrders",
         (SELECT COALESCE(sum(refund_due_paise), 0) FROM ~.orders)::bigint
           AS "refundDuePaise",
         (SELECT count(*) FROM ~.enquiries WHERE status = 'NEW')::int
           AS "newEnquiries"`,
    );
    return { ...counts, accounts };
  }

  @Get('commissions')
  commissions() {
    return this.commissionsService.overview();
  }

  @Get('settlements')
  settlements() {
    return this.commissionsService.listSettlements();
  }

  @Post('settlements/run')
  runSettlement(
    @CurrentUser() user: User,
    @Body({ schema: schemas.settlementRun }) body: SettlementRun,
  ) {
    return this.commissionsService.runSettlement(user.id, body);
  }

  @Post('settlements/:id/pay')
  @HttpCode(200)
  paySettlement(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) settlementId: string,
    @Body({ schema: schemas.settlementPay }) body: SettlementPay,
  ) {
    return this.commissionsService.markPaid(user.id, settlementId, body);
  }

  @Get('orders')
  orders() {
    return this.ordersService.allOrders();
  }

  @Post('orders/:id/refund')
  refund(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) orderId: string,
    @Body({ schema: schemas.refund }) body: Refund,
  ) {
    return this.ordersService.recordRefund(
      user.id,
      orderId,
      body.amountPaise,
      body.reference,
    );
  }

  @Post('shop-orders/:id/cancel')
  @HttpCode(200)
  cancelOverdue(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) shopOrderId: string,
  ) {
    return this.fulfilmentService.cancelOverdue(user.id, shopOrderId);
  }

  @Get('pos-bills')
  posBills() {
    return this.posService.allBills();
  }

  @Get('returns')
  returns() {
    return this.ordersService.listReturns();
  }

  @Post('returns/:id/resolve')
  @HttpCode(200)
  resolveReturn(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) returnId: string,
    @Body({ schema: schemas.returnDecision }) body: ReturnDecision,
  ) {
    return this.ordersService.resolveReturn(
      user.id,
      returnId,
      body.approve,
      body.restock,
    );
  }

  @Get('shops')
  shops() {
    return this.catalogue.allShops();
  }

  @Post('categories')
  addCategory(@Body({ schema: schemas.newCategory }) body: NewCategory) {
    return this.catalogue.addCategory(body);
  }

  @Post('shops')
  addShop(@Body({ schema: schemas.newShop }) body: NewShop) {
    return this.catalogue.addShop(body);
  }

  @Get('staff')
  staff() {
    return this.catalogue.staff();
  }

  @Post('staff')
  addStaff(@Body({ schema: schemas.staffMember }) body: StaffMember) {
    return this.catalogue.addStaff(body);
  }

  @Get('dealers')
  dealers() {
    return this.dealersService.list();
  }

  @Post('dealers')
  addDealer(@Body({ schema: schemas.newDealer }) body: NewDealer) {
    return this.dealersService.register(body);
  }

  @Get('leads')
  leads() {
    return this.dealersService.allLeads();
  }

  @Get('enquiries')
  enquiries() {
    return this.services.all();
  }

  @Post('enquiries/:id/assign')
  @HttpCode(200)
  assign(
    @Param('id', { schema: id }) enquiryId: string,
    @Body({ schema: schemas.assignment }) body: Assignment,
  ) {
    return this.services.assign(enquiryId, body);
  }

  @Post('enquiries/:id/dispatch-leads')
  @HttpCode(200)
  dispatchLeads(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Body({ schema: schemas.dispatchLeads }) body: DispatchLeads,
  ) {
    return this.dealersService.dispatchLeads(user.id, enquiryId, body);
  }

  @Post('enquiries/:id/quote')
  @HttpCode(200)
  quote(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Body({ schema: schemas.quote }) body: Quote,
  ) {
    return this.services.quote(user, enquiryId, body);
  }

  @Post('enquiries/:id/send-quote')
  @HttpCode(200)
  sendQuote(@Param('id', { schema: id }) enquiryId: string) {
    return this.services.sendQuote(enquiryId);
  }

  @Post('enquiries/:id/milestones')
  setupMilestones(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Body({ schema: schemas.milestonesSetup }) body: MilestonesSetup,
  ) {
    return this.services.setupMilestones(user.id, enquiryId, body);
  }

  @Post('enquiries/:id/change-orders')
  addChangeOrder(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Body({ schema: schemas.changeOrderCreate }) body: ChangeOrderCreate,
  ) {
    return this.services.addChangeOrder(user, enquiryId, body);
  }

  @Post('enquiries/:id/milestones/:milestoneId/approve')
  @HttpCode(200)
  approveMilestone(
    @CurrentUser() user: User,
    @Param('id', { schema: id }) enquiryId: string,
    @Param('milestoneId', { schema: id }) milestoneId: string,
  ) {
    return this.services.approveMilestone(user.id, enquiryId, milestoneId);
  }

  @Post('enquiries/:id/inspection')
  @HttpCode(200)
  inspection(@Param('id', { schema: id }) enquiryId: string) {
    return this.services.passInspection(enquiryId);
  }
}
