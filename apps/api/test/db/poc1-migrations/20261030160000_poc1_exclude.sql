-- Up Migration
-- PoC-1 only (plan §5.3): run through the same node-pg-migrate runner as db/migrations, inside the
-- throwaway schema poc1 (the runner sets search_path to it). Real tables arrive in S01 and S12.
CREATE TABLE slot_booking (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  amenity_id bigint NOT NULL,
  during tstzrange NOT NULL,
  CONSTRAINT slot_no_overlap EXCLUDE USING gist (amenity_id WITH =, during WITH &&)
);

CREATE TABLE residency (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  unit_id bigint NOT NULL,
  person_id bigint NOT NULL,
  relation varchar(20) NOT NULL,
  valid daterange NOT NULL,
  CONSTRAINT one_owner_per_period EXCLUDE USING gist (unit_id WITH =, valid WITH &&)
    WHERE (relation = 'owner')
);

GRANT USAGE ON SCHEMA poc1 TO sa_app;
GRANT SELECT, INSERT ON slot_booking TO sa_app;
