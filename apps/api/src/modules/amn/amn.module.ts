import { type DynamicModule, Module } from '@nestjs/common';
import { AmenityPublicReader } from './amenity-public.reader';
import { AmenityService } from './amenity.service';
import { AmnJobsService } from './amn-jobs.service';
import { AmnController } from './amn.controller';
import { BookingService } from './booking.service';
import { AmnResidencyEndedHandler } from './residency-ended.handler';

/**
 * AMN (layer L3, data-model §6A): amenities, rule versions, bookings, the `ResidencyEnded` handler and
 * the hourly completion job. `auth`, `space` (UnitAreaReader, ProjectReader), `ntf` and `pay`
 * (DebtSummaryReader, read only) are the app's module instances.
 */
@Module({})
export class AmnModule {
  static register(
    auth: DynamicModule,
    space: DynamicModule,
    ntf: DynamicModule,
    pay: DynamicModule,
  ): DynamicModule {
    return {
      module: AmnModule,
      imports: [auth, space, ntf, pay],
      controllers: [AmnController],
      providers: [
        AmenityService,
        AmenityPublicReader,
        BookingService,
        AmnJobsService,
        AmnResidencyEndedHandler,
      ],
      exports: [AmenityPublicReader],
    };
  }
}
