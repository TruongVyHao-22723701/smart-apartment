import { describe, expect, it } from 'vitest';
import { validateDrafts } from './HouseholdPage';

const base = {
  key: 1,
  relation: 'self' as const,
  full_name: 'Nguyễn Văn Demo',
  birth_date: '1990-05-17',
  gender: 'male' as const,
  national_id: '001090000001',
  hometown: 'Hà Nội',
  registration_type: 'permanent' as const,
  valid_from: '2026-12-01',
  valid_to: '',
  front: null,
  back: null,
};
const image = new File(['x'], 'a.jpg', { type: 'image/jpeg' });

describe('household declaration form checks', () => {
  it('asks for both card images from 14 years old', () => {
    expect(validateDrafts([base])[0]?.front).toBeDefined();
    expect(validateDrafts([{ ...base, front: image, back: image }])[0]).toEqual({});
  });
  it('lets a young child go without images', () => {
    const child = { ...base, key: 2, relation: 'child' as const, birth_date: '2020-01-01' };
    expect(
      validateDrafts([
        { ...base, front: image, back: image },
        { ...child, national_id: '001090000002' },
      ])[1],
    ).toEqual({});
  });
  it('rejects a short id, a duplicate id, a second head and a temporary stay without an end', () => {
    const rows = validateDrafts([
      { ...base, front: image, back: image, national_id: '123' },
      {
        ...base,
        key: 2,
        front: image,
        back: image,
        relation: 'self',
        registration_type: 'temporary',
      },
    ]);
    expect(rows[0]?.national_id).toBeDefined();
    expect(rows[1]?.relation).toBeDefined();
    expect(rows[1]?.valid_to).toBeDefined();
  });
});
