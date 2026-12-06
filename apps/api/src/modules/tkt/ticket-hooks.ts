import { Injectable, Logger } from '@nestjs/common';

export interface CategorySetEvent {
  ticketId: string;
  /** The category the staff member chose (already saved). */
  category: string;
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
}
