# TnP Portal

Multi-college SaaS that runs campus placements end to end: verified student profiles, drives with automatic eligibility, applications, rounds, offers and reports.

## Prerequisites

- Node.js 22 (see `.nvmrc`)
- pnpm 9 (`npm install -g pnpm@9` or `corepack enable`)
- Docker (for local Postgres, Redis, MinIO and Mailpit)

## Setup

_To be completed as the foundation issues land._

## Commands

| Command          | What it does                      |
| ---------------- | --------------------------------- |
| `pnpm dev`       | Run every app in development mode |
| `pnpm build`     | Build every workspace             |
| `pnpm lint`      | Lint every workspace              |
| `pnpm typecheck` | Type-check every workspace        |
| `pnpm test`      | Run every test suite              |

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
