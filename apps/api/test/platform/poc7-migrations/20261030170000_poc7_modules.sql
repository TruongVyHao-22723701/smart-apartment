-- Up Migration
-- PoC-7 only (plan §5.3): tables of two fake modules and one event subscriber, in schema poc7.
CREATE TABLE alpha_item (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  marker varchar(40) NOT NULL
);
CREATE TABLE beta_item (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  marker varchar(40) NOT NULL
);
CREATE TABLE gamma_revoked (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  marker varchar(40) NOT NULL
);
GRANT USAGE ON SCHEMA poc7 TO sa_app;
GRANT SELECT, INSERT ON alpha_item, beta_item, gamma_revoked TO sa_app;
