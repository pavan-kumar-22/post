import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { callService } from '../rpc.js';
import { MAPS_SERVICE } from './maps.constants.js';
import {
  autocompleteSchema,
  geocodeSchema,
  placeIdSchema,
  reverseSchema,
  routeSchema,
  searchSchema,
} from './maps.schemas.js';
import type {
  Autocomplete,
  Geocode,
  Reverse,
  RouteRequest,
  Search,
} from './maps.schemas.js';

/**
 * HTTP front door; the work happens in the maps microservice.
 * No sign-in or rate limit yet: live requests are billed, so add both before
 * exposing these publicly.
 */
@Controller('maps')
export class MapsController {
  constructor(@Inject(MAPS_SERVICE) private readonly client: ClientProxy) {}

  @Get('mode')
  mode() {
    return this.send('maps.mode', {});
  }

  @Get('autocomplete')
  autocomplete(
    @Query({ schema: autocompleteSchema }) { input, lat, lng }: Autocomplete,
  ) {
    const near =
      lat !== undefined && lng !== undefined ? { lat, lng } : undefined;
    return this.send('maps.autocomplete', { input, near });
  }

  @Get('places/:placeId')
  place(@Param('placeId', { schema: placeIdSchema }) placeId: string) {
    return this.send('maps.place', { placeId });
  }

  @Get('search')
  search(@Query({ schema: searchSchema }) { query, lat, lng }: Search) {
    return this.send('maps.search', { query, near: { lat, lng } });
  }

  @Get('geocode')
  geocode(@Query({ schema: geocodeSchema }) query: Geocode) {
    return this.send('maps.geocode', query);
  }

  @Get('reverse')
  reverse(@Query({ schema: reverseSchema }) query: Reverse) {
    return this.send('maps.reverse', query);
  }

  @Post('route')
  @HttpCode(200)
  route(@Body({ schema: routeSchema }) body: RouteRequest) {
    return this.send('maps.route', body);
  }

  private send(pattern: string, payload: object) {
    return callService(this.client, pattern, payload);
  }
}
