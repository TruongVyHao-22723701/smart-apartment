-- Up Migration
-- EXCLUDE constraints that mix = and && (overlapping slots, owner periods) need btree_gist. A trusted
-- extension, so sa_owner creates it here and the schema rebuilds from migrations alone.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Second line of defence for append-only tables (data-model §5.4, INV-6/7, NT-E3). The first line is
-- privileges: sa_app gets only SELECT, INSERT on these tables (data-model §7, NT-E1). The trigger also
-- stops roles that bypass privileges, such as the table owner sa_owner.

CREATE FUNCTION sa_forbid_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'bảng % chỉ cho phép thêm (append-only): % bị chặn', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

-- Usage in later migrations: SELECT sa_make_append_only('ledger_entry');
CREATE FUNCTION sa_make_append_only(tbl regclass) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format(
    'CREATE TRIGGER sa_append_only_row BEFORE UPDATE OR DELETE ON %s
       FOR EACH ROW EXECUTE FUNCTION sa_forbid_mutation()', tbl);
  EXECUTE format(
    'CREATE TRIGGER sa_append_only_truncate BEFORE TRUNCATE ON %s
       FOR EACH STATEMENT EXECUTE FUNCTION sa_forbid_mutation()', tbl);
END;
$$;

REVOKE EXECUTE ON FUNCTION sa_forbid_mutation() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION sa_make_append_only(regclass) FROM PUBLIC;
