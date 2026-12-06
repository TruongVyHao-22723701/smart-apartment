-- P0-2 (D-171): comment thread on a ticket, and the resident's rating when they accept the work. Additive only.
CREATE TABLE ticket_comment (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id bigint NOT NULL REFERENCES ticket (id),
  author_user_id bigint NOT NULL REFERENCES user_account (id),
  author_role varchar(20) NOT NULL CHECK (author_role IN ('RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD', 'TECH')),
  body varchar(2000) NOT NULL,
  created_at timestamptz NOT NULL
);
COMMENT ON TABLE ticket_comment IS 'FR-TKT (D-171): trao đổi cư dân và ban quản lý trên một phản ánh. body: có thể chứa PII.';
CREATE INDEX ticket_comment_ticket_idx ON ticket_comment (ticket_id, id);

-- Comments are never edited or deleted.
GRANT SELECT, INSERT ON ticket_comment TO sa_app;

ALTER TABLE ticket
  ADD COLUMN rating smallint CHECK (rating BETWEEN 1 AND 5),
  ADD COLUMN rating_comment varchar(1000);
GRANT UPDATE (rating, rating_comment) ON ticket TO sa_app;
