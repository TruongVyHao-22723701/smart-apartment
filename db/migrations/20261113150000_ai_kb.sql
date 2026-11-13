-- Up Migration
-- T08-S17-1: FAQ versioning, approval and simple Vietnamese FTS (FR-AI-07/10).
CREATE TYPE kb_status AS ENUM ('draft', 'approved', 'expired');
CREATE TABLE kb_document (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code varchar(40) NOT NULL UNIQUE CHECK (btrim(code) <> ''),
  title varchar(200) NOT NULL CHECK (btrim(title) <> ''),
  owner_user_id bigint NOT NULL REFERENCES user_account(id),
  scope_building_id bigint REFERENCES building(id),
  created_at timestamptz NOT NULL
);
CREATE TABLE kb_document_version (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  document_id bigint NOT NULL REFERENCES kb_document(id),
  version_no integer NOT NULL CHECK (version_no > 0),
  body text NOT NULL CHECK (btrim(body) <> '' AND char_length(body) <= 50000),
  body_tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', body)) STORED,
  status kb_status NOT NULL DEFAULT 'draft',
  effective_from date NOT NULL,
  effective_to date,
  created_by bigint NOT NULL REFERENCES user_account(id),
  approved_by bigint REFERENCES user_account(id),
  approved_at timestamptz,
  UNIQUE (document_id, version_no),
  CHECK (effective_to IS NULL OR effective_to >= effective_from),
  CHECK ((status = 'draft' AND approved_by IS NULL AND approved_at IS NULL)
    OR (status IN ('approved', 'expired') AND approved_by IS NOT NULL AND approved_at IS NOT NULL)),
  CHECK (approved_by IS NULL OR approved_by <> created_by)
);
CREATE INDEX kb_version_fts_idx ON kb_document_version USING gin(body_tsv);
CREATE INDEX kb_version_effective_idx ON kb_document_version(status, effective_from);
CREATE INDEX kb_document_building_idx ON kb_document(scope_building_id);

-- Metadata and source content cannot drift after a citation has been issued.
CREATE FUNCTION kb_immutable_document() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'kb_document is immutable; create a new document' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER kb_document_immutable BEFORE UPDATE OR DELETE ON kb_document
  FOR EACH ROW EXECUTE FUNCTION kb_immutable_document();
CREATE FUNCTION kb_guard_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'kb versions cannot be deleted' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.id, NEW.document_id, NEW.version_no, NEW.body, NEW.effective_from,
         NEW.effective_to, NEW.created_by)
    IS DISTINCT FROM ROW(OLD.id, OLD.document_id, OLD.version_no, OLD.body,
         OLD.effective_from, OLD.effective_to, OLD.created_by)
    OR NOT ((OLD.status = 'draft' AND NEW.status = 'approved')
      OR (OLD.status = 'approved' AND NEW.status = 'expired'
          AND NEW.approved_by = OLD.approved_by AND NEW.approved_at = OLD.approved_at)) THEN
    RAISE EXCEPTION 'kb version is immutable except approval/expiry' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER kb_version_guard BEFORE UPDATE OR DELETE ON kb_document_version
  FOR EACH ROW EXECUTE FUNCTION kb_guard_version();
GRANT SELECT, INSERT ON kb_document TO sa_app;
GRANT SELECT, INSERT, UPDATE ON kb_document_version TO sa_app;
