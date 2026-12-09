-- Fresh local database migration, run once as database owner, NOT application role.
BEGIN;
CREATE ROLE saas_app LOGIN PASSWORD 'local-app-only' NOSUPERUSER NOBYPASSRLS;
CREATE TABLE tenant (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text UNIQUE NOT NULL,
  stripe_customer_id text UNIQUE,
  subscription_status text NOT NULL DEFAULT 'none',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE account (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL,
  password_hash text NOT NULL
);
CREATE TABLE member (
  account_id uuid NOT NULL REFERENCES account(id), tenant_id uuid NOT NULL REFERENCES tenant(id),
  role text NOT NULL CHECK (role IN ('owner','editor','viewer')), PRIMARY KEY(account_id,tenant_id)
);
CREATE TABLE session (
  token_hash text PRIMARY KEY, account_id uuid NOT NULL REFERENCES account(id),
  expires_at timestamptz NOT NULL
);
CREATE INDEX session_expiry ON session(expires_at);
CREATE TABLE project (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenant(id),
  name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_tenant ON project(tenant_id, created_at DESC);
ALTER TABLE project ENABLE ROW LEVEL SECURITY;
ALTER TABLE project FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_project ON project TO saas_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE TABLE webhook_event (
  id text PRIMARY KEY, received_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE billing_job (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  stripe_event text NOT NULL UNIQUE REFERENCES webhook_event(id),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  state text NOT NULL DEFAULT 'ready' CHECK(state IN ('ready','done','dead')),
  attempts int NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz, error_class text
);
CREATE INDEX billing_job_due ON billing_job(available_at,id) WHERE state='ready';
GRANT USAGE ON SCHEMA public TO saas_app;
GRANT SELECT ON tenant,account,member TO saas_app;
GRANT UPDATE(subscription_status,updated_at) ON tenant TO saas_app;
GRANT SELECT,INSERT,DELETE ON session TO saas_app;
GRANT SELECT,INSERT ON project TO saas_app;
GRANT SELECT,INSERT ON webhook_event TO saas_app;
GRANT SELECT,INSERT,UPDATE ON billing_job TO saas_app;
GRANT USAGE ON SEQUENCE billing_job_id_seq TO saas_app;
COMMIT;
