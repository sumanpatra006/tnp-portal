# @tnp/web

Next.js 15 (App Router) web app: the marketing site, auth, and the student, T&P, recruiter and platform portals in one app.

## Route groups

| Group           | URL             | For                                   |
| --------------- | --------------- | ------------------------------------- |
| `(marketing)`   | `/`             | Public website                        |
| `(auth)`        | `/login`, ...   | Sign in, register, reset              |
| `(onboarding)`  | `/onboarding`   | New institution setup                 |
| `(student)`     | `/student`      | Student portal                        |
| `(tnp)`         | `/tnp`          | T&P officers, staff and college admin |
| `(recruiter)`   | `/recruiter`    | Company recruiters                    |
| `(platform)`    | `/platform`     | Super admin                           |
| `share/[token]` | `/share/:token` | Public read-only drive stats          |

## Folder conventions

- `src/app/` holds routes only: layouts, pages, loading and error files.
- `src/features/<feature>/` holds everything for one feature: `components/`, `api.ts` (TanStack Query hooks), `hooks.ts`, `schemas.ts`.
- `src/lib/` holds app-wide helpers: `env.ts` (validated public env) and `api.ts` (typed fetch wrapper that throws `ApiError`).
- Generic, reusable UI lives in `@tnp/ui`, not here.

## Environment

Copy `.env.example` to `.env.local`. `NEXT_PUBLIC_API_URL` points at the API's `/api/v1` base.
