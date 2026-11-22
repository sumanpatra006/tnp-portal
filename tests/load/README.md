# Load tests

## drive-open.js

A popular drive opens: 2,000 verified students apply, ramping from 0 to 50 applies/s over
30 s and holding 50/s for 2 minutes. Each iteration is a new (student, role) pair; 5% of
applies are sent twice with the same `Idempotency-Key`, like a double tap, and must get the
same application back.

Thresholds: p95 of apply < 800 ms, apply error rate < 0.1%, checks > 99.9%. After the run,
`check.sql` confirms there are no duplicate applications.

### Run it

Needs [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) (`winget install GrafanaLabs.k6`,
`brew install k6`) and the local stack (`docker compose up -d --wait`).

1. Load data. This adds a separate college, `load-college`, with 2,000 verified students and a
   drive with four open roles. Running it again removes the previous run's applications and
   reopens the drive.

   ```sh
   pnpm db:seed:load
   ```

2. Build and start the API and worker in production mode (`pnpm build`, then start each with
   `NODE_ENV=production`). Production mode needs the variables that `env.ts` requires there;
   local placeholder values are fine for this test. Give Prisma a larger pool than its
   default (CPU count × 2 + 1) by adding `?connection_limit=20` to `DATABASE_URL`.

3. Clear old rate-limit counters (each student signs in once per run, and sign-in is limited
   to 5 per 15 minutes per account):

   ```sh
   docker exec tnp-redis-1 sh -c "redis-cli --scan --pattern 'rl:*' | xargs -r redis-cli DEL"
   ```

4. Run:

   ```sh
   k6 run tests/load/drive-open.js
   ```

   Setup signs all 2,000 students in through `POST /auth/login` first (about a minute).
   Options: `API_URLS=http://localhost:4000,http://localhost:4001` spreads students over
   several API instances; `RATE=20` and `HOLD_S=30` make a shorter or gentler run.

5. Check for duplicates (`applications` should equal k6's `applications_created`, and the other
   columns should be 0):

   ```sh
   docker exec -i tnp-postgres-1 sh -c 'psql -U "$POSTGRES_USER" -d tnp' < tests/load/check.sql
   ```

Run k6 on a different machine from the API and database when you can. On one laptop they
compete for the same CPU, and the latency then measures the laptop.
