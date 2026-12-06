import { describe, expect, it } from 'vitest';
import {
  advisePriority,
  clusterTitle,
  floorSummary,
  groupPairs,
  groupingSentence,
  incidentCategory,
  latenessRisk,
  majority,
  sameIncident,
  sameIncidentByRules,
} from '../../src/modules/ai/triage/incident-center.logic';

describe('incident center rules', () => {
  it('groups connected pairs and drops singletons', () => {
    const g = groupPairs(
      ['1', '2', '3', '4', '5'],
      [
        ['1', '2'],
        ['2', '3'],
      ],
    );
    expect(g).toEqual([['1', '2', '3']]);
  });
  it('majority ignores nulls and ties go to the first seen', () => {
    expect(majority([null, 'water', 'elevator', 'water'])).toBe('water');
    expect(majority([null, null])).toBeNull();
  });
  it('summarises floors from unit codes', () => {
    expect(floorSummary(['A-0201', 'A-0302', 'A-0203'])).toBe('tầng 2–3');
    expect(floorSummary(['A-0201', 'A-0501'])).toBe('tầng 2, 5');
    expect(floorSummary([null])).toBe('');
    expect(clusterTitle('water', 4, ['A-0201', 'A-0302'])).toBe(
      'Cấp thoát nước: 4 hộ cùng báo (tầng 2–3)',
    );
  });
  it('never advises urgent, and a shared-service fault reported twice is high', () => {
    const a = advisePriority({
      category: 'water',
      households: 3,
      ageHours: 7,
      residentChose: null,
    });
    expect(a.priority).toBe('high');
    expect(a.reasons.join(' ')).toContain('3 hộ cùng báo');
    expect(
      advisePriority({ category: 'noise', households: 1, ageHours: 1, residentChose: null })
        .priority,
    ).toBe('normal');
  });
  it('lateness uses the due time, then the group median, then the default', () => {
    const now = new Date('2026-12-06T12:00:00Z');
    const createdAt = new Date('2026-12-06T00:00:00Z');
    const base = { createdAt, now, priority: 'high' as const, category: 'water' };
    const withDue = latenessRisk({
      ...base,
      dueAt: new Date('2026-12-06T16:00:00Z'),
      medianHours: new Map(),
    });
    expect(withDue.basis).toBe('due_at');
    expect(withDue.level).toBe('high');
    const median = latenessRisk({ ...base, dueAt: null, medianHours: new Map([['water', 10]]) });
    expect(median.basis).toBe('median_group');
    expect(median.level).toBe('overdue');
    const dflt = latenessRisk({ ...base, dueAt: null, medianHours: new Map() });
    expect(dflt.basis).toBe('default');
    expect(dflt.ratio).toBe(0.5);
  });
  it('uses a sure model guess over the resident choice, else the choice', () => {
    expect(incidentCategory('facility', { category: 'water', confidence: 0.97 })).toBe('water');
    expect(incidentCategory('water', { category: 'electric', confidence: 0.52 })).toBe('water');
    expect(incidentCategory(null, { category: 'water', confidence: 0.6 })).toBe('water');
    expect(incidentCategory(null, undefined)).toBeNull();
  });
  it('joins same shared-service reports above the logit floor, keeps other categories strict', () => {
    const base = { duplicate: false, similarity: 0.02 };
    expect(sameIncident({ ...base, categoryA: 'water', categoryB: 'water', logit: -3.8 })).toBe(
      true,
    );
    expect(sameIncident({ ...base, categoryA: 'water', categoryB: 'water', logit: -6 })).toBe(
      false,
    );
    expect(sameIncident({ ...base, categoryA: 'water', categoryB: 'electric', logit: -1 })).toBe(
      false,
    );
    expect(sameIncident({ ...base, categoryA: 'noise', categoryB: 'noise', logit: -1 })).toBe(
      false,
    );
    expect(
      sameIncident({
        categoryA: 'noise',
        categoryB: 'noise',
        logit: 1,
        duplicate: true,
        similarity: 0.7,
      }),
    ).toBe(true);
    expect(
      sameIncident({
        categoryA: 'noise',
        categoryB: 'other',
        logit: 3,
        duplicate: true,
        similarity: 0.95,
      }),
    ).toBe(true);
    expect(sameIncidentByRules({ categoryA: 'elevator', categoryB: 'elevator', cosine: 0 })).toBe(
      true,
    );
    expect(sameIncidentByRules({ categoryA: 'noise', categoryB: 'noise', cosine: 0.2 })).toBe(
      false,
    );
  });
  it('explains a group with numbers only', () => {
    expect(
      groupingSentence({
        reports: 4,
        households: 4,
        category: 'water',
        hours: 1.9,
        similarities: [0.02],
      }),
    ).toBe('4 phản ánh từ 4 hộ, cùng nhóm Cấp thoát nước, cùng tòa, gửi trong 2 giờ');
    expect(
      groupingSentence({
        reports: 2,
        households: 2,
        category: 'noise',
        hours: 0.2,
        similarities: [0.93],
      }),
    ).toContain('chắc chắn 93%');
  });
});
