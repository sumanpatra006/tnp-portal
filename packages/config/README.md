# @tnp/config

Shared tooling configuration.

- `tsconfig/base.json`, `tsconfig/node.json` (api, worker, db, shared), `tsconfig/nextjs.json` (web, ui)
- `eslint` exports `config({ tsconfigRootDir, env, app?, forbid? })`, a flat config with type-checked rules and the monorepo import boundaries.
