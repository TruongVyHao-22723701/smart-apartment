import type { Actor, Resource } from '../../../auth';
import type { TxContext } from '../../../platform';
import type { HistoryItemDto, HistoryQuery } from './history.dto';

/** Future slice owners provide their own source; they query only their own module's tables.
 * Filter by the caller before pagination; verify direct linkage and retention for every row.
 * Cursors belong to one source, never combine unrelated tables or infer total counts.
 */
export interface HistorySource {
  readonly key: string;
  list(
    tx: TxContext,
    actor: Actor,
    query: HistoryQuery,
  ): Promise<{
    items: { view: HistoryItemDto; resource: Resource }[];
    next_cursor: string | null;
  }>;
}

export const HISTORY_SOURCES = Symbol('HISTORY_SOURCES');
