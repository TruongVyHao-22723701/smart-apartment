import { randomUUID } from 'node:crypto';

/** Anything with a pg-style `query`: a Pool or a Client. */
interface Queryable {
  query(text: string, values?: unknown[]): Promise<{ rows: { id: string | number }[] }>;
}

/**
 * A synthetic person row (D-022). `user_account.person_id` has a foreign key since S01-2, so a test
 * account needs a real person first. Returns the id as text.
 */
export async function insertPerson(
  db: Queryable,
  label = 'Test',
  createdBy: string | null = null,
): Promise<string> {
  const { rows } = await db.query(
    'INSERT INTO person (full_name, phone, email, created_by) VALUES ($1, $2, $3, $4) RETURNING id',
    [
      `${label} Person ${randomUUID().slice(0, 8)}`,
      `0900${Math.floor(Math.random() * 1e6)
        .toString()
        .padStart(6, '0')}`,
      `${label.toLowerCase()}.${randomUUID().slice(0, 8)}@example.test`,
      createdBy,
    ],
  );
  return String(rows[0]!.id);
}
