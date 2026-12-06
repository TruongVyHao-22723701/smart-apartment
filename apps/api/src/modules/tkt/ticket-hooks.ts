import { Injectable, Logger } from '@nestjs/common';

export interface CategorySetEvent {
  ticketId: string;
  /** The category the staff member chose (already saved). */
  category: string;
  actorUserId: string;
}

/** F5 (flagship): a ticket reached a new stage; the AI layer tells the other residents of its incident cluster. */
export interface StatusChangedEvent {
  ticketId: string;
  status: 'assigned';
  actorUserId: string;
}

/**
 * In-process hooks other layers may subscribe to without TKT importing them (the AI layer sits above TKT). A handler
 * runs after the ticket transaction committed; a failing handler never fails the ticket request.
 */
@Injectable()
export class TicketHooks {
  private readonly log = new Logger('ticket-hooks');
  private readonly categoryHandlers: Array<(e: CategorySetEvent) => Promise<void>> = [];

  onCategorySet(handler: (e: CategorySetEvent) => Promise<void>): void {
    this.categoryHandlers.push(handler);
  }

  async categorySet(e: CategorySetEvent): Promise<void> {
    for (const h of this.categoryHandlers) {
      try {
        await h(e);
      } catch (err) {
        this.log.warn(`category hook failed: ${err instanceof Error ? err.message : 'unknown'}`);
      }
    }
  }

  private readonly statusHandlers: Array<(e: StatusChangedEvent) => Promise<void>> = [];

  onStatusChanged(handler: (e: StatusChangedEvent) => Promise<void>): void {
    this.statusHandlers.push(handler);
  }

  async statusChanged(e: StatusChangedEvent): Promise<void> {
    for (const h of this.statusHandlers) {
      try {
        await h(e);
      } catch (err) {
        this.log.warn(`status hook failed: ${err instanceof Error ? err.message : 'unknown'}`);
      }
    }
  }
}
