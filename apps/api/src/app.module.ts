import { type DynamicModule, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { DestinationStream } from 'pino';
import { type AuthConfig, AuthModule, authConfigFromEnv } from './auth';
import { FilesModule, type FileConfig, fileConfigFromEnv } from './files';
import { filesScope } from './files-scope';
import { HealthController } from './health/health.controller';
import { ApprovalConfigModule } from './approval-config';
import { CfgModule } from './modules/cfg';
import { AnomalyModule } from './modules/ai/anomaly';
import { WaterForecastModule, WaterLeakCheckModule } from './modules/ai/forecast';
import { AiA1Module, A1LocalAi } from './modules/ai/a1';
import { AiControlModule } from './modules/ai/control';
import { AiGatewayModule } from './modules/ai/gateway';
import { AiTriageModule } from './modules/ai/triage';
import { EmbeddingModule } from './modules/ai/embedding';
import { AiAssistantModule, LlmModule } from './modules/ai/assistant';
import { KbModule } from './modules/ai/kb';
import { AnalyticsModule } from './modules/analytics';
import { FeeModule } from './modules/fee';
import { MtrModule } from './modules/mtr';
import { PayModule } from './modules/pay';
import { AmnModule } from './modules/amn';
import { QrModule } from './modules/qr';
import { MntModule } from './modules/mnt';
import { OpsModule } from './modules/ops';
import { TktModule } from './modules/tkt';
import { HouseholdModule } from './modules/res/household/household.module';
import { NtfModule } from './modules/ntf';
import { HistoryModule } from './modules/res/history/history.module';
import { PeopleModule, PgResidencyReader } from './modules/res/people';
import { SpaceModule } from './modules/res/space';
import { VehicleModule } from './modules/res/vehicle';
import { DbModule } from './platform/db/db.module';
import { ocrGate } from './ocr-gate';
import { payPeriod } from './pay-period';
import { vehicleLimit } from './vehicle-limit';
import { loggerParams } from './platform/logging/logger.params';
import { PlatformModule } from './platform/platform.module';
import { RetentionModule } from './platform/retention';
import { RetentionController } from './retention.controller';

export interface AppOptions {
  databaseUrl: string;
  /** Tests capture log lines here; default is stdout. */
  logStream?: DestinationStream;
  /** Default: read from the environment (AUTH_HASH_KEY, session placeholders). */
  auth?: AuthConfig;
  /** Default: read from the environment (FILE_STORAGE_DIR). */
  files?: FileConfig;
}

@Module({})
export class AppModule {
  static forRoot(options: AppOptions): DynamicModule {
    // One instance, shared by AppModule and FilesModule (the scope adapter needs PolicyPort).
    const authConfig = options.auth ?? authConfigFromEnv();
    const auth = AuthModule.forRoot(authConfig, {
      residencyReader: PgResidencyReader,
    });
    const files = FilesModule.forRoot({
      retention: true,
      config: options.files ?? fileConfigFromEnv(),
      ...filesScope(auth),
    });
    const space = SpaceModule.register(auth);
    const cfg = CfgModule.register(auth, files);
    const vehicle = VehicleModule.register(auth, vehicleLimit(cfg));
    const aiControl = AiControlModule.register(auth);
    const mtr = MtrModule.register(auth, files, cfg, space, ocrGate(aiControl));
    const ntf = NtfModule.register(auth, files);
    const pay = PayModule.register(auth, files, cfg, space, ntf, payPeriod(mtr));
    const tkt = TktModule.register(auth, files, cfg, space, ntf);
    const fee = FeeModule.register(auth, cfg, mtr, vehicle, space, pay, ntf);
    const kb = KbModule.register(auth, aiControl);
    const amn = AmnModule.register(auth, space, ntf, pay);
    const aiGateway = AiGatewayModule.register(auth, aiControl, A1LocalAi);
    return {
      module: AppModule,
      imports: [
        LoggerModule.forRoot(loggerParams(options.logStream)),
        DbModule.forRoot(options.databaseUrl),
        PlatformModule,
        RetentionModule.forRoot(process.env.RETENTION_DATABASE_URL),
        auth,
        aiControl,
        aiGateway,
        AnomalyModule.register(auth, aiControl, aiGateway, cfg, mtr),
        kb,
        AiA1Module.register(auth, aiGateway, tkt, cfg, ntf),
        AiAssistantModule.register(auth, aiControl, kb, pay, tkt, fee, amn, cfg),
        AiTriageModule.register(auth, aiGateway, aiControl, tkt, ntf),
        files,
        space,
        PeopleModule.register(auth, pay),
        HouseholdModule.register(auth, files),
        HistoryModule.register(auth),
        cfg,
        ApprovalConfigModule.register(cfg),
        vehicle,
        mtr,
        ntf,
        pay,
        fee,
        tkt,
        MntModule.register(auth, files, tkt, ntf, cfg, authConfig.hashKey),
        amn,
        QrModule.register(auth, space, cfg, ntf, authConfig.hashKey),
        OpsModule.register(auth),
        EmbeddingModule,
        WaterForecastModule.register(auth, aiControl, aiGateway, cfg, mtr, space),
        WaterLeakCheckModule.register(auth, aiControl, aiGateway, cfg, mtr, tkt, space),
        LlmModule,
        AnalyticsModule.register(auth, aiControl, aiGateway, cfg, mtr, tkt, space),
      ],
      controllers: [HealthController, RetentionController],
    };
  }
}
