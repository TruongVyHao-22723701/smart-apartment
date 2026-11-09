import { Injectable } from '@nestjs/common';
import type { RetentionCutoff } from './retention.database';

export interface RetentionCounts {
  marked: number;
  removed: number;
}
export interface RetentionHandler {
  kind: string;
  sweep(cutoff: RetentionCutoff): Promise<RetentionCounts>;
}

@Injectable()
export class RetentionRegistry {
  private readonly handlers = new Map<string, RetentionHandler>();
  register(handler: RetentionHandler): void {
    if (!/^[a-z][a-z0-9_-]{0,39}$/.test(handler.kind) || this.handlers.has(handler.kind))
      throw new Error('Invalid or duplicate retention handler');
    this.handlers.set(handler.kind, handler);
  }
  async sweep(cutoff: RetentionCutoff): Promise<RetentionCounts & { handlers: number }> {
    if (!this.handlers.size) throw new Error('No retention handler registered');
    const total = { marked: 0, removed: 0, handlers: this.handlers.size };
    for (const handler of this.handlers.values()) {
      const result = await handler.sweep(cutoff);
      total.marked += result.marked;
      total.removed += result.removed;
    }
    return total;
  }
}
