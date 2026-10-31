// Fixture: RES naming its own table in every accepted spelling; a message that mentions a PAY
// table name in prose is not a table reference.
export const ownSql = `SELECT * FROM "public"."building" JOIN "unit" USING (building_id)`;
export const ownTable = 'public.building';
export const message = 'ledger_entry is read through the PAY index only';
