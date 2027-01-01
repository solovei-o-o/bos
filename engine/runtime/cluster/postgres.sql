-- One namespace and database per organization. Bootstrap as database owner.
-- The bOS runtime uses two non-owner roles and never receives this login.
\set ON_ERROR_STOP on
BEGIN;
REVOKE ALL ON DATABASE bos FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA bos;
REVOKE ALL ON SCHEMA bos FROM PUBLIC;
GRANT CONNECT ON DATABASE bos TO bos_api, bos_runner;
GRANT USAGE ON SCHEMA bos TO bos_api, bos_runner;

CREATE TABLE bos.installation(once boolean PRIMARY KEY DEFAULT true CHECK(once),tenant uuid UNIQUE NOT NULL);
INSERT INTO bos.installation(tenant) VALUES(:'tenant'::uuid);
GRANT SELECT ON bos.installation TO bos_api,bos_runner;
CREATE TABLE bos.offices(
  tenant uuid PRIMARY KEY, office uuid NOT NULL, version smallint NOT NULL DEFAULT 1,
  head bigint NOT NULL DEFAULT 0, proof bytea NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE bos.commands(
  tenant uuid NOT NULL REFERENCES bos.offices, token text NOT NULL CHECK(length(token)=64),
  intent text NOT NULL CHECK(length(intent)=64), action text NOT NULL CHECK(length(action)<=48),
  status text NOT NULL CHECK(status IN ('reserved','committed')),
  receipt bytea, accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(), committed_at timestamptz,
  PRIMARY KEY(tenant,token),
  CHECK((status='reserved')=(receipt IS NULL))
);
CREATE TABLE bos.changes(
  tenant uuid NOT NULL REFERENCES bos.offices, seq bigint NOT NULL,
  token text NOT NULL, body bytea NOT NULL, stored_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(tenant,seq), UNIQUE(tenant,token),
  FOREIGN KEY(tenant,token) REFERENCES bos.commands(tenant,token)
);
CREATE TABLE bos.records(
  tenant uuid NOT NULL REFERENCES bos.offices, collection text NOT NULL CHECK(length(collection)<=40),
  ref text NOT NULL CHECK(length(ref)=64), generation bigint NOT NULL,
  subject text, ordinal bigint, body bytea NOT NULL,
  PRIMARY KEY(tenant,collection,ref),
  FOREIGN KEY(tenant,generation) REFERENCES bos.changes(tenant,seq)
);
CREATE INDEX record_cursor ON bos.records(tenant,collection,ordinal DESC);
CREATE INDEX record_timeline ON bos.records(tenant,collection,subject,ordinal DESC);
CREATE TABLE bos.jobs(
  tenant uuid NOT NULL REFERENCES bos.offices, token text NOT NULL, engine text NOT NULL,
  body bytea NOT NULL, phase text NOT NULL CHECK(phase IN ('ready','done','failed')),
  result bytea, queued_at timestamptz NOT NULL DEFAULT clock_timestamp(), finished_at timestamptz,
  PRIMARY KEY(tenant,token),
  FOREIGN KEY(tenant,token) REFERENCES bos.commands(tenant,token)
);
CREATE INDEX dispatch ON bos.jobs(tenant,engine,queued_at) WHERE phase='ready';
-- No tenant selected means no data. Credentials are scoped to a single
-- database and the immutable namespace ID is additionally bound at bootstrap.
DO $guard$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['offices','commands','changes','records','jobs'] LOOP
    EXECUTE format('ALTER TABLE bos.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('CREATE POLICY office_only ON bos.%I USING
      (tenant = nullif(current_setting(''bos.tenant'', true),'''')::uuid AND tenant = (SELECT tenant FROM bos.installation))
      WITH CHECK (tenant = nullif(current_setting(''bos.tenant'', true),'''')::uuid AND tenant = (SELECT tenant FROM bos.installation))',tab);
  END LOOP;
END
$guard$;
GRANT SELECT, INSERT ON bos.offices,bos.commands,bos.changes,bos.records,bos.jobs TO bos_api;
GRANT UPDATE(head,updated_at) ON bos.offices TO bos_api;
GRANT UPDATE(status,receipt,committed_at) ON bos.commands TO bos_api;
GRANT UPDATE(generation,subject,ordinal,body) ON bos.records TO bos_api;
GRANT SELECT ON bos.jobs TO bos_runner;
GRANT UPDATE(phase,result,finished_at) ON bos.jobs TO bos_runner;
COMMIT;
