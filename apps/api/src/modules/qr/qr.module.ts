import { type DynamicModule, Module } from '@nestjs/common';
import { AccessPassController } from './access-pass.controller';
import { AccessPassService } from './access-pass.service';
import { QrSettings } from './qr.settings';
import { QrResidencyEndedHandler } from './residency-ended.handler';

/**
 * QR (layer L3, data-model §6A, TableGroup `access`): guest/shipper passes (S14-1), move requests (S14-2) and
 * the guard scan (S14-3). `auth`, `space` (UnitAreaReader) and `cfg` (ConfigReader) are the app's module instances.
 */
@Module({})
export class QrModule {
  static register(auth: DynamicModule, space: DynamicModule, cfg: DynamicModule): DynamicModule {
    return {
      module: QrModule,
      imports: [auth, space, cfg],
      controllers: [AccessPassController],
      providers: [AccessPassService, QrSettings, QrResidencyEndedHandler],
    };
  }
}
