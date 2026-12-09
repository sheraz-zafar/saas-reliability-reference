# SaaS Reliability Reference

A small, runnable Next.js/TypeScript and PostgreSQL workspace app. It demonstrates one complete engineering slice: authenticated users create projects in isolated tenants; a test-mode subscription change runs through signed webhook ingestion, durable deduplication, retry and reconciliation.

**Synthetic engineering reference by Sheraz Zafar.** It uses fictional accounts and is not a client product, production deployment, or security certification. No customer code or data is included.

## Run the local demonstration

Requires Docker with Compose. Create a unique demo password of at least 12 characters (do not expose this demo publicly).

```sh
export DEMO_PASSWORD='<choose-a-local-password>'
docker compose up -d --build db web worker
docker compose run --rm seed
```

**Project evidence:** [See Sheraz’s portfolio case studies](https://www.sherazdevsolutions.com/#case-studies) · [Read the separate production POS reporting case](https://www.sherazdevsolutions.com/case-studies/pos-saas-reporting/). The POS case documents frontend delivery; this repository is a synthetic reference, not the software deployed for that client.

Open [localhost:3000](http://localhost:3000). Sign in with `owner@alpha.example`, `viewer@alpha.example`, or `owner@beta.example` and your demo password. As Alpha owner, create a project, then try loading Beta (not found). Sign in as Beta owner and see an empty workspace. Alpha viewer can read the Alpha project but cannot create one. No Stripe credentials are needed for isolation or project writes.

Health: `curl -fsS http://localhost:3000/api/health`. Compose binds its web port only to loopback; PostgreSQL is not published. To keep demo data, stop with `docker compose down`. Deleting the local database volume is a separate destructive action (`docker compose down -v`), not required for ordinary use.

## Optional Stripe test-mode demonstration

Use only a Stripe test-mode account, a dedicated test customer ID, and a recurring test Price ID. Put `STRIPE_SECRET_KEY` (must begin with `sk_test_`), `STRIPE_PRICE_ID`, and `STRIPE_ALPHA_CUSTOMER_ID` in untracked environment settings. Start Stripe CLI's official local forwarding command:

```sh
stripe listen --events customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed --forward-to localhost:3000/api/webhooks/stripe
```

Set `STRIPE_WEBHOOK_SECRET` to the CLI listener's signing secret and recreate web/worker containers so they load the test values; rerun the seed step to bind the designated test customer to Alpha. Use the owner's **Open Stripe test checkout** button, Stripe's documented test payment data, and reload Alpha after the worker finishes. Check the `stripe-webhook` and `billing-worker` structured log events; no raw payloads or payment data are logged. A CLI trigger that creates a different customer will intentionally be ignored.

## Architecture

```mermaid
flowchart LR
  Browser -->|HTTP-only session cookie| Next["Next.js API"]
  Next -->|resolve membership and role| PG[("PostgreSQL")]
  Next -->|transaction-scoped tenant + RLS| PG
  Next -->|owner-only test Checkout| Stripe
  Stripe -->|signed raw-body event| Intake["Webhook intake"]
  Intake -->|single commit: event key + billing job| PG
  Worker -->|"lock next due job + tenant"| PG
  Worker -->|read current test subscription snapshot| Stripe
  Worker -->|atomic status and job completion| PG
```

- **Two tenant boundaries.** The API derives tenant membership from a hashed session, never a caller's role or tenant ID. The PostgreSQL runtime is a non-owner role with no RLS bypass. The project policy requires the transaction’s authorized tenant setting on both reads and inserts. A pool connection must not retain that setting after commit or rollback.
- **Safe webhook boundary.** Validate the HMAC over the raw body and timestamp before parsing; verify customer binding using local data. The event ID and job insert are one transaction. Retries of the same event return success without duplicate jobs.
- **Out-of-order events.** A webhook triggers reconciliation, not entitlement directly. Workers lock the tenant and job, then read the current Stripe subscription state for the configured test price. Different tenants can progress independently. No success URL or historical event payload grants entitlement.
- **Crash recovery.** Job and tenant locks release if a worker connection dies. Billing and job completion commit together; on provider error the job uses bounded retry and a queryable dead state. Operators must investigate a dead job before requeueing; do not silently discard it.
- **Observability.** `/api/health` checks database connectivity. Structured intake/worker events report outcomes without secrets. Row states and due times expose queue health to a database operator. Add alerts on dead jobs and oldest-ready age before real deployment.

## Verification

```sh
npm ci
npm test
npm run typecheck
npm run build
```

Without a PostgreSQL test URL, the test suite skips the database integration group. To run it, point `TEST_ADMIN_DATABASE_URL` at a disposable, empty PostgreSQL database on its own cluster (the migration creates a role) with a login allowed to create roles. Never point it at production. CI starts a fresh PostgreSQL 17 service and exercises RLS, expired sessions, concurrent duplicates, claim recovery after a connection closes, bounded retries, and dead-letter behavior. It also checks Next.js compilation and builds the container.

## Deliberate limits

- Local demo authentication only: seeded passwords, no account recovery/registration, no MFA or SSO, no session sweep, no cross-service role separation. Add upstream request rate limiting and a production identity provider before exposing it to the internet.
- RLS protects project rows; it is not a SQL sandbox for compromised application credentials. Membership and billing tables are accessed by the trusted server, not exposed as a general query API.
- Stripe mode is test only. Sequential status checks reduce repeat Checkout creation but do not enforce a one-open-session invariant under simultaneous requests. Add a durable Checkout intent with reconciliation and configure account-level billing policy before enabling live plans. The snapshot fails safely instead of paginating beyond 100 subscriptions or treating a partial list as complete; it assumes a simple single recurring price.
- Network reconciliation holds one tenant and one job lock for a bounded fetch. This simplifies ordering on a small worker pool. For higher throughput use fenced leases and an explicit versioned reconciliation design, then load-test and extend operational monitoring.
- Compose credentials are deliberately local, not a deployment secret strategy. No public hosted instance, production observability service, live payment processing or formal load/security assurance is claimed.

Portfolio: [Sheraz Zafar](https://www.sherazdevsolutions.com/). Licensed under MIT.
