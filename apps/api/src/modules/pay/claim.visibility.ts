import type { Actor } from '../../auth';
import type { TxContext } from '../../platform';
import type { ResidencyHistoryReader } from '../res';

/**
 * Which transfer reports of a unit a resident may see (P0-5 review M2): the ones they sent, and the ones sent since
 * their current relation with the unit began. A household that moved in later must not read the previous
 * household's reports or bank slips (D-022), even though `receivable.read_own` on the unit now allows them.
 */
export interface HouseholdWindow {
  userId: string;
  /** Start of the current relation as an instant (00:00 Vietnam time of `valid_from`); `null` = own reports only. */
  since: Date | null;
}

export async function householdWindow(
  reader: ResidencyHistoryReader,
  tx: TxContext,
  actor: Actor,
  unitId: string,
  today: string,
): Promise<HouseholdWindow> {
  const day =
    actor.personId === undefined
      ? null
      : await reader.effectiveSince(tx, actor.personId, unitId, today);
  return { userId: actor.userId, since: day === null ? null : new Date(`${day}T00:00:00+07:00`) };
}

export const claimVisible = (w: HouseholdWindow, createdBy: string, createdAt: Date): boolean =>
  String(createdBy) === w.userId || (w.since !== null && createdAt.getTime() >= w.since.getTime());
