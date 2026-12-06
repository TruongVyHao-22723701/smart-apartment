import { type DynamicModule, Module } from '@nestjs/common';
import { AccessPassController } from './access-pass.controller';
import { AccessPassService } from './access-pass.service';
import { GateController } from './gate.controller';
import { GateScanRetentionHandler } from './gate-scan-retention';
import { ParcelRetentionHandler } from './parcel-retention';
import { GateScanService } from './gate-scan.service';
import { GateService } from './gate.service';
import { MoveRequestController } from './move-request.controller';
import { MoveRequestService } from './move-request.service';
import { QR_HASH_KEY } from './qr.module-tokens';
import { QrSettings } from './qr.settings';
import { QrResidencyEndedHandler } from './residency-ended.handler';
import { GateLogController } from './gate-log.controller';
import { GateLogService } from './gate-log.service';
import { ParcelController } from './parcel.controller';
import { ParcelJobsService } from './parcel-jobs.service';
import { ParcelService } from './parcel.service';

/**
 * QR (layer L3, data-model §6A, TableGroup `access`): guest/shipper passes (S14-1), move requests (S14-2) and
 * the guard scan (S14-3). `auth`, `space` (UnitAreaReader) and `cfg` (ConfigReader) are the app's module instances;
 * `hashKey` is the app hash key (domain-separated HMAC for move pass codes).
 */
@Module({})
export class QrModule {
  static register(
    auth: DynamicModule,
    space: DynamicModule,
    cfg: DynamicModule,
    ntf: DynamicModule,
    hashKey: Buffer,
  ): DynamicModule {
    return {
      module: QrModule,
      imports: [auth, space, cfg, ntf],
      controllers: [
        AccessPassController,
        MoveRequestController,
        GateController,
        GateLogController,
        ParcelController,
      ],
      providers: [
        AccessPassService,
        MoveRequestService,
        GateService,
        GateScanService,
        GateLogService,
        ParcelService,
        ParcelJobsService,
        QrSettings,
        QrResidencyEndedHandler,
        GateScanRetentionHandler,
        ParcelRetentionHandler,
        { provide: QR_HASH_KEY, useValue: hashKey },
      ],
    };
  }
}
