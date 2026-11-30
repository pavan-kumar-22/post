import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { callService } from '../rpc.js';
import { DELHIVERY_SERVICE, SHIPPING_SERVICE } from './shipping.constants.js';
import {
  awbSchema,
  createShipmentSchema,
  providerSchema,
  serviceabilitySchema,
} from './shipping.schemas.js';
import type {
  CreateShipment,
  Provider,
  Serviceability,
} from './shipping.schemas.js';

/**
 * HTTP front door. The caller picks the shipping company with "provider";
 * each company has its own microservice that answers the same messages.
 */
@Controller('shipping')
export class ShippingController {
  private readonly providers: Record<
    Provider,
    { name: string; client: ClientProxy }
  >;

  constructor(
    @Inject(SHIPPING_SERVICE) shiprocket: ClientProxy,
    @Inject(DELHIVERY_SERVICE) delhivery: ClientProxy,
  ) {
    this.providers = {
      shiprocket: { name: 'Shiprocket', client: shiprocket },
      delhivery: { name: 'Delhivery', client: delhivery },
    };
  }

  /** The companies to choose from; mode is null when one is not running. */
  @Get('providers')
  list() {
    return Promise.all(
      Object.entries(this.providers).map(async ([id, { name, client }]) => {
        const reply = (await callService(client, 'shipping.mode', {}).catch(
          () => null,
        )) as { mode: string } | null;
        return { id, name, mode: reply?.mode ?? null };
      }),
    );
  }

  @Get('serviceability')
  serviceability(
    @Query({ schema: serviceabilitySchema })
    { provider, ...query }: Serviceability,
  ) {
    return this.send(provider, 'shipping.serviceability', query);
  }

  // No sign-in yet: this creates real orders, so add authentication
  // before exposing it publicly.
  @Post('orders')
  createOrder(
    @Body({ schema: createShipmentSchema })
    { provider, ...order }: CreateShipment,
  ) {
    return this.send(provider, 'shipping.create-order', order);
  }

  @Get('track/:awb')
  track(
    @Param('awb', { schema: awbSchema }) awb: string,
    @Query('provider', { schema: providerSchema }) provider: Provider,
  ) {
    return this.send(provider, 'shipping.track', { awb });
  }

  private send(provider: Provider, pattern: string, payload: object) {
    return callService(this.providers[provider].client, pattern, payload);
  }
}
