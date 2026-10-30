import { Injectable } from '@nestjs/common';
import type { TxContext } from '../tx/tx-context';

/**
 * Event name → payload. L0 owns the event types (data-model §6A); a module adds its events by
 * declaration merging, e.g. `declare module '…/event-bus' { interface DomainEvents { … } }`.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface DomainEvents {}

export type EventName = keyof DomainEvents;
export type EventHandler<N extends EventName> = (
  tx: TxContext,
  payload: DomainEvents[N],
) => Promise<void>;

/**
 * Synchronous domain events in the publisher's transaction (data-model §6A, mechanism B), used to
 * revoke dependants without an import back to the publisher. Handlers run one after another; a
 * failing handler rejects `publish`, so the whole transaction rolls back. Never for money flows.
 */
@Injectable()
export class EventBus {
  private readonly handlers = new Map<EventName, EventHandler<EventName>[]>();

  subscribe<N extends EventName>(name: N, handler: EventHandler<N>): void {
    const list = this.handlers.get(name) ?? [];
    list.push(handler as unknown as EventHandler<EventName>);
    this.handlers.set(name, list);
  }

  async publish<N extends EventName>(
    tx: TxContext,
    name: N,
    payload: DomainEvents[N],
  ): Promise<void> {
    for (const handler of this.handlers.get(name) ?? []) {
      await handler(tx, payload);
    }
  }
}
