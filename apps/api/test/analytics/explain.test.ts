import { describe, expect, it } from 'vitest';
import { explain } from '../../src/modules/analytics/explain';

const base = {
  utility: 'water' as const,
  periodCode: '2026-11',
  value: 25.6,
  prev: { periodCode: '2026-10', value: 14.2 },
  u2: 80.3,
  u3: 82.9,
  u5: 1.71,
  rank: 'high' as const,
  unitType: '2PN',
  bedrooms: 2,
  household: '3-4',
  rules: ['zscore'],
};

describe('resident explanation (spec §4.3 template)', () => {
  it('fills the template of the §4.1 example', () => {
    expect(explain(base)).toBe(
      'Nước tháng 11/2026 của căn bạn là 25,6 m³, cao hơn 80% so với tháng 10 (14,2 m³), và cao hơn 83% so với tháng 11/2025, gấp 1,7 lần căn 2 phòng ngủ 3–4 người cùng dự án. ' +
        'Nếu không có thêm người ở, hãy kiểm tra rò rỉ (bồn cầu, vòi, đường ống).',
    );
  });
  it('a stuck meter says the BQL will check, not "leak"', () => {
    const t = explain({ ...base, value: 0, u2: -100, u3: null, u5: null, rules: ['zero_streak'] });
    expect(t).toContain('Đồng hồ có thể kẹt, BQL sẽ kiểm tra.');
    expect(t).not.toContain('rò rỉ');
  });
  it('a low tercile without flags is praised; parts without a metric are left out', () => {
    const t = explain({
      ...base,
      u2: null,
      u3: null,
      prev: null,
      u5: 0.6,
      rank: 'low',
      rules: [],
      utility: 'elec',
      value: 120,
    });
    expect(t).toBe(
      'Điện tháng 11/2026 của căn bạn là 120,0 kWh, bằng 0,6 lần căn 2 phòng ngủ 3–4 người cùng dự án. Nhà bạn dùng tiết kiệm hơn nhóm tương tự.',
    );
  });
});
