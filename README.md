# TnP Portal

Multi-college SaaS that runs campus placements end to end: verified student profiles, drives with automatic eligibility, applications, rounds, offers and reports.

## Prerequisites

- Node.js 22 (see `.nvmrc`)
- pnpm 9 (`npm install -g pnpm@9` or `corepack enable`)
- Docker (for local Postgres, Redis, MinIO and Mailpit)

## Setup

### Local services

```sh
docker compose up -d     # Postgres 16, Redis 7, SeaweedFS (S3), Mailpit
docker compose ps        # all services should be "healthy"
docker compose down      # stop (keeps data)
docker compose down -v   # stop and delete all local data
```

| Service           | Address                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------- |
| Postgres          | `localhost:5433` (databases `tnp` and `tnp_test`, user/password `tnp`)                  |
| Redis             | `localhost:6379`                                                                        |
| S3 (SeaweedFS)    | http://localhost:8333 (bucket `tnp-local`, key `tnp-local` / secret `tnp-local-secret`) |
| Mailpit SMTP / UI | `localhost:1025` / http://localhost:8025                                                |

Defaults live in `.env.example`; copy it to `.env` to override ports or credentials. The `tnp_test` database is created only on the first start of an empty volume (`docker compose down -v` to recreate).

### First run

```sh
pnpm install
cp packages/db/.env.example packages/db/.env
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
pnpm --filter @tnp/api keys:generate   # paste its three lines into apps/api/.env,
                                       # and JWT_PUBLIC_KEY into apps/web/.env.local too
docker compose up -d --wait
pnpm db:migrate   # apply migrations
pnpm db:seed      # demo data (idempotent)
pnpm dev
```

### Seeded accounts (local only)

The seed creates `demo-college` and `second-college`, each with one user per role, plus a platform super admin. Emails follow `<role>@<college>.test` (for example `tnp-officer@demo-college.test`; the super admin is `super-admin@platform.test`). Every seeded account has the password `Password@123456`. The super admin, college admin and T&P officer must turn on two-factor sign-in (any authenticator app) the first time they sign in. It also adds a `CSE` department and three unclaimed allow-list students per college (`student1@demo-college.test` with reg no `DEMO-CSE-2027-001`, and so on; `SECOND-…` for `second-college`) that you can register with. These accounts and the password exist only for local development; never seed a shared or production database.

## Commands

| Command           | What it does                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| `pnpm dev`        | Run every app in development mode                                                                     |
| `pnpm build`      | Build every workspace                                                                                 |
| `pnpm lint`       | Lint every workspace                                                                                  |
| `pnpm typecheck`  | Type-check every workspace                                                                            |
| `pnpm test`       | Run every test suite                                                                                  |
| `pnpm test:e2e`   | Playwright end-to-end tests (needs `pnpm dev` and a seeded database; uses the installed Edge locally) |
| `pnpm db:migrate` | Create/apply Prisma migrations (dev)                                                                  |
| `pnpm db:seed`    | Seed demo data                                                                                        |

## Repository layout

| Path              | Package       | Purpose                                |
| ----------------- | ------------- | -------------------------------------- |
| `apps/web`        | `@tnp/web`    | Next.js web app                        |
| `apps/api`        | `@tnp/api`    | Express 5 REST API                     |
| `apps/worker`     | `@tnp/worker` | Background jobs                        |
| `packages/db`     | `@tnp/db`     | Prisma schema and client               |
| `packages/shared` | `@tnp/shared` | Shared schemas, types and domain logic |
| `packages/ui`     | `@tnp/ui`     | Design tokens and components           |
| `packages/config` | `@tnp/config` | Shared tooling config                  |

## Quality gates

- **Pre-commit:** lint-staged runs ESLint and Prettier on staged files.
- **Commit messages:** Conventional Commits, enforced by commitlint.
- **CI** (`.github/workflows/ci.yml`): on every push and pull request it runs install, migrations against a Postgres service, `format:check`, `lint`, `typecheck`, `test` and `build`.
- **Dependabot:** weekly npm updates, monthly GitHub Actions updates.

Recommended: protect `main` in the GitHub settings (require pull requests and a green CI run before merging).
