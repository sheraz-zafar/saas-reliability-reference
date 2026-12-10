# Billing queue triage

This runbook is for the local synthetic SaaS Reliability Reference. A healthy HTTP endpoint only establishes database reachability; it does not prove the billing worker is draining the queue.

Run this read-only query in the Compose database:

```sh
docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U localadmin -d saas <<'SQL'
WITH jobs AS (
  SELECT j.state, j.available_at, e.received_at
  FROM billing_job AS j
  JOIN webhook_event AS e ON e.id = j.stripe_event
)
SELECT
  count(*) FILTER (WHERE state = 'ready' AND available_at <= now()) AS due_now,
  count(*) FILTER (WHERE state = 'ready' AND available_at > now()) AS waiting_for_retry,
  count(*) FILTER (WHERE state = 'dead') AS dead_total,
  count(*) FILTER (WHERE state = 'done') AS done_total,
  floor(extract(epoch FROM now() - min(received_at) FILTER (
    WHERE state = 'ready' AND available_at <= now()
  )))::bigint AS oldest_due_event_age_seconds
FROM jobs;
SQL
```

- **Due work is aging:** Compare two snapshots, then inspect `docker compose logs --tail=80 worker`. A worker processing a row holds transaction locks; this read can still show that row as ready until commit. A single snapshot is not proof a worker has stalled.
- **Only retries are waiting:** The worker scheduled another attempt. Check recent `retry` or `snapshot_failed` outcomes and the test-provider configuration before restarting. Due-event age is measured from original intake, not reset by retry backoff.
- **Dead total grows:** Check the worker's error category. Six failed snapshot attempts move a job to dead. Fix the cause first; do not delete or blindly rerun dead-letter jobs. This demo intentionally has no replay command.
- **All counters zero:** No rows exist in this queue; it does not prove the webhook endpoint received an event. Check test-mode routing and the webhook intake logs.

The query emits aggregate counts and ages only. It does not print customer identifiers or event bodies. A missing oldest age is normal when no job is due. Use the demo's local operator role here; use a dedicated read-only role and a measured query plan before adapting this to a production-sized queue.

Background: [AWS transactional outbox guidance](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) and [PostgreSQL's `SKIP LOCKED` semantics](https://www.postgresql.org/docs/current/sql-select.html).
