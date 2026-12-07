import type { Utility } from './analytics.dto';
import {
  householdGroup,
  median,
  peerGroup,
  round,
  type PeerResult,
  u2,
  u3,
  u4,
  u5,
  u5b,
  u6,
  type Rank,
} from './metrics';
import type { Snapshot } from './analytics.data';

export interface UnitMetrics {
  c: number | null;
  u2: number | null;
  u2From: number | null;
  u3: number | null;
  u4: number | null;
  u5: number | null;
  u5b: Rank | null;
  u6: number | null;
  peer: PeerResult | null;
}

/** U2…U6 of one unit in period index `k`; peers are every unit of the project (same type, kind, household group). */
export function unitMetrics(
  snap: Snapshot,
  utility: Utility,
  unitId: string,
  k: number,
): UnitMetrics {
  const u = snap.byId.get(unitId)!;
  const pts = snap.pts(utility, unitId);
  const c = pts[k]?.value ?? null;
  const peer = peerGroup(
    {
      unitId,
      unitType: u.unitType,
      household: u.household,
      vacant: u.tenure === 'vacant',
      value: c,
    },
    snap.peers(utility, k),
  );
  const d2 = u2(pts, k);
  return {
    c,
    u2: d2?.pct ?? null,
    u2From: d2?.fromIndex ?? null,
    u3: u3(pts, k),
    u4: u4(pts, k),
    u5: u5(c, peer),
    u5b: u5b(c, peer),
    u6: utility === 'water' ? u6(c, u.household) : u6(c, u.areaM2),
    peer,
  };
}

/**
 * K1: intensity (U6) of every unit in the peer group, sorted ascending and stripped of ids. A unit with no divisor
 * (nobody living there, no area) has no intensity and is left out. `null` when there is no peer group or nothing is left.
 */
export function peerStrip(
  snap: Snapshot,
  utility: Utility,
  peer: PeerResult | null,
  self: number | null,
): { values: number[]; median: number; self: number | null } | null {
  if (peer === null) return null;
  const values = peer.ids
    .map((id, i) => {
      const u = snap.byId.get(id);
      return u === undefined
        ? null
        : u6(peer.values[i] ?? null, utility === 'water' ? u.household : u.areaM2);
    })
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  const mid = median(values);
  return mid === null ? null : { values, median: round(mid, 2), self };
}

/** The household group label of the peer set, or null when it was dropped because the group was small. */
export const peerHousehold = (
  snap: Snapshot,
  unitId: string,
  peer: PeerResult | null,
): string | null =>
  peer?.byHousehold ? householdGroup(snap.byId.get(unitId)?.household ?? 0) : null;
