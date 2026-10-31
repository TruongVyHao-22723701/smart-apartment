import { type DynamicModule } from '@nestjs/common';
import { type Actor, PolicyPort } from './auth';
import { type FileCaller, FileScopePort } from './files';

/**
 * App wiring (FILES and AUTH are both layer L1, so neither may import the other): answers "is this
 * building in the caller's Policy scope?" for an upload, by asking Policy for the catalogue actions
 * that go with the purpose. A unit-scoped list (a resident) names no building, so it does not match.
 */
export function filesScope(auth: DynamicModule) {
  return {
    imports: [auth],
    scope: {
      inject: [PolicyPort],
      useFactory: (policy: PolicyPort): FileScopePort => ({
        async buildingAllowed(caller: FileCaller, actions: readonly string[], buildingId: string) {
          // A caller without a full actor is refused (fail closed), never a 500.
          if (!isActor(caller.actor)) return false;
          const actor = caller.actor;
          for (const action of actions) {
            const filter = await policy.scopeFor(actor, action);
            if (filter.kind === 'all') return true;
            if (filter.kind === 'buildings' && filter.ids.includes(buildingId)) return true;
          }
          return false;
        },
      }),
    },
  };
}

const isActor = (value: unknown): value is Actor =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Actor).userId === 'string' &&
  Array.isArray((value as Actor).assignments);
