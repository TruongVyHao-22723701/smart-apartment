import { type DynamicModule } from '@nestjs/common';
import { ConfigMissingError, ConfigReader } from './modules/cfg';
import { VehicleLimitSource } from './modules/res/vehicle';
import type { TxContext } from './platform';

/** Config key of the per-unit vehicle limit (FR-RES-14); the value is effective-dated and approved (S02). */
const LIMIT_KEY = 'res.max_vehicles_per_unit';

/**
 * App wiring (RES and CFG are both layer L2, so RES may not import CFG): answers "how many vehicles may
 * a unit have today?" from `ConfigReader`. No version in force ⇒ `null`, and RES gives no limit warning.
 */
export function vehicleLimit(cfg: DynamicModule) {
  return {
    imports: [cfg as DynamicModule],
    provider: {
      provide: VehicleLimitSource,
      inject: [ConfigReader],
      useFactory: (config: ConfigReader): VehicleLimitSource => ({
        async maxPerUnit(tx: TxContext, buildingId: string, date: string) {
          try {
            return await config.int(tx, LIMIT_KEY, date, buildingId);
          } catch (err) {
            if (err instanceof ConfigMissingError) return null;
            throw err;
          }
        },
      }),
    },
  };
}
