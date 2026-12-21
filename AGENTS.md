# Agent instructions

The project's own standard for coding agents: commands, structure, rules.

## Project

Trustworthy Snitch reads meeting transcripts and pulls out the actions and the decisions. Users review them, correct them, and share them with colleagues.

Before writing code, read:

- [CONTRIBUTING.md](CONTRIBUTING.md): the coding rules, the test levels, and the rules for branches, commits and pull requests.
- [docs/specs/README.md](docs/specs/README.md): the features in the order they are built, and the rules shared by every spec. Each feature has its spec beside it.

Stack: Node.js, NestJS, PostgreSQL with Drizzle, zod, pg-boss; React with Vite in `web/`. One pnpm workspace with two members, `api/` and `web/`. Versions are the latest stable ones, confirmed from the official documentation when installed, never taken from memory.

## Checks

Run from the repository root, after `pnpm install --frozen-lockfile`. pnpm comes from corepack and the `packageManager` field; set `COREPACK_ENABLE_DOWNLOAD_PROMPT=0` where it may download.

| Level | Command |
| --- | --- |
| Format and lint | `pnpm format:check` and `pnpm lint` (`pnpm format` writes the formatting) |
| Typecheck | `pnpm typecheck` |
| Build | `pnpm build` |
| Unit tests | `pnpm test:unit` (the API's and the web application's) |
| Unit tests of some files | `pnpm --filter api test:unit src/core/config` (paths relative to `api/`; `--filter web` for the web) |
| Integration tests | `DATABASE_URL=postgres://… pnpm test:integration` (a real PostgreSQL; the full check starts its own) |
| Client generation | `pnpm generate:client`, then commit `api/openapi.json` and `web/src/lib/api/` |
| Migrations | after a change of `api/src/db/schema.ts`, run `pnpm db:generate` and commit `api/drizzle/`; the check fails when it writes anything |
| Database commands | `pnpm db:migrate`; `pnpm seed:sample`, `pnpm reset:sample` (the sample data); `pnpm seed:data`, `pnpm reset:data` (the folder named by `DATA_DIR`). They read `DATABASE_URL` and `DATA_DIR` from the environment or `.env`. `pnpm demo:sample` and `pnpm demo:data` start everything in Docker |
| Manual extraction | on a loaded database: `pnpm --silent extraction:prompt <meeting source id> > data/<meeting source id>.prompt.txt` prints the prompt to give to a model by hand (it holds the whole transcript: write it inside the git-ignored `data/` folder, never elsewhere in the repository; the loading ignores it there); save its answer as `DATA_DIR/extractions/<meeting source id>.json`, check it with `pnpm extraction:check <file>` (exit 0 when it matches the output format and the meeting's turns), then `pnpm reset:data` loads it. With the `LLM_*` variables, `EXTRACTOR=llm pnpm --silent extraction:record <meeting source id>` asks the configured model and writes that file itself (never over an existing one); `EXTRACTOR=llm` goes on that command line, never in `.env`, which the development API reads too |
| End-to-end | `pnpm build`, then `E2E_DATABASE_URL=postgres://… pnpm e2e` (a database the journeys may erase: their setup migrates it and resets it to the sample data; Chromium from `pnpm exec playwright install chromium`) |
| Everything, as the loop runs it | `sh scripts/full-check.sh` (needs Docker; exit 0 pass, 75 environment failure, 1 a check failed) |

Unit tests are `api/src/**/*.spec.ts` and `web/src/**/*.spec.ts`, beside the code. Integration tests are `api/test/**/*.integration.spec.ts`; their setup builds the API once, so a test can start the real entry point. Browser journeys are `e2e/*.spec.ts`, outside the two workspace members; they start the built API and the built web application on ports of their own. `.github/workflows/ci.yml` runs the same suites as separate steps, with a PostgreSQL service, on every pull request and on `main`.

## Structure

```
api/src/
  main.ts            start: loads the config and listens
  app.ts             assembly: error filter, security headers, OpenAPI page
  app.module.ts      the root module
  openapi.ts         writes api/openapi.json
  core/              config, database, problem-details, validation, logging, health, openapi. No business table
  platform/          current user (the one guard, which reads the session; the sessions, sign-in and sign-out routes; the origin guard that refuses unsafe requests from another origin), users (the colleagues of the current user, for the owner picker), data loading (recorded extraction results included), meeting access (the one meetingAccess function, and requireMeetingAccess or requireMeetingMemberAccess that every route carrying a meeting identifier calls first; the access facts of several meetings at once, for the lists of shared items), extraction output (the extractor output format, shared by the loading and the extraction, and its JSON schema given to a model)
  features/          one folder per feature: meetings, extraction (runs, the replay extractor, the pg-boss job queue inside the API process; `llm/`: the extractor of a real model behind `EXTRACTOR=llm`, the provider interface with one file per provider, only `anthropic` written, and the retries of an unavailable provider), items (the list, the change of an item: planItemPatch decides what a PATCH writes and which marks it removes, and the item added by hand: planNewItem decides what a POST inserts), sharing (an item shared with a colleague of the organization: isValidShareRecipient decides who may receive it; the items shared with the current user, each built by sharedItemOf, which never sees a source turn; the open actions of the current user: myActionsOf keeps those of the user's meetings and those shared with them, soonest deadline first)
  cli/               commands run from the built API: db-migrate, extraction-prompt, extraction-check, extraction-record, and seed, reset, demo-load followed by `sample` or `data`
  db/schema.ts       all tables
api/drizzle/         generated SQL migrations, never edited by hand
api/drizzle.config.ts  Drizzle Kit configuration (generation only)
api/test/            setup, helpers, integration tests
web/src/
  routes/            pages; they compose features
  features/          one folder per feature: session (the sign-in form, sign-out), data-source, meetings, extraction (start a run, its state, polling), items (a meeting's actions and decisions with their marks and transcript lines, the edit form with an action's deadline and status, validate and reject, the form that adds an item by hand, the "Partager" control of an item), sharing (the items shared with the current user, the open actions of the current user)
  components/ui/     shadcn/ui components
  messages/fr.ts     every text of the interface
  lib/api/           generated client, never edited by hand
sample-data/         invented data, in the same file shape as real data; extractions/ holds the recorded extraction results, one file per meeting source id
Dockerfile           one image for the loader, the API and the web preview
compose.yaml         PostgreSQL, the demo load of the sample, the API and the web preview
compose.data.yaml    added to compose.yaml: the demo load reads data/ instead
e2e/                 browser journeys; sample-data.ts reads the sample files for them
docs/specs/          one spec per feature
```

## Project rules

1. A feature never imports another feature. Shared code goes in `platform/` or `core/`.
2. Request bodies, params, query strings and `process.env` are parsed with zod once, at the boundary. `process.env` is read in `core/config` only.
3. Business rules are pure functions with unit tests. Routes and database code do the I/O.
4. Every table that belongs to an organization has `organization_id NOT NULL` and `UNIQUE (organization_id, id)`. References between such tables are composite foreign keys. The two exceptions are the recipient of a meeting share, who may belong to another organization, and the sessions table, which has no organization column (AUTH).
5. Access to a meeting, and to everything under it, is decided by the one `meetingAccess` function. No route decides access by itself. A refused access answers `404`. A new route that carries a meeting or an item identifier is added to the generic isolation test's list (`MEETING_ROUTES` in `api/test/meeting-isolation.integration.spec.ts`).
6. A user outside a meeting's organization never receives its items. Every route that answers items is in the cross-organization test's list (`ITEM_ROUTES` in `api/test/cross-organization-items.integration.spec.ts`).
7. The current user comes from the one guard. Identity and organization are never read from a request body, a parameter or a header.
8. A transcript turn is never written after the data is loaded.
9. The output of an extractor is untrusted data: it is validated against the output format before anything is stored, and it has no field for a status or a review state.
10. The transaction handle is passed as an argument. No external call inside an open transaction.
11. Errors leave the API as problem details with a stable `code`, written by the one exception filter.
12. Transcript texts, prompts, item texts, meeting titles, names, emails, cookies and keys never appear in logs or error messages.
13. The web application calls the API through the generated client only. After an API change, run the client generation and commit the result.
14. Every text of the interface is in the French messages file, never in a component.
15. Tests never assume generated identifiers. Integration tests use the real database. No test calls a model.
16. The sample data is invented. Real data lives in the git-ignored `data/` folder: it is never committed, and never cited in code, tests, specs, commit messages or pull request text.
17. Only `.env.example` is committed.

## GitHub

Pull requests are merged with a merge commit, never squashed or rebased. A pull request's base is the branch below it. Branches are deleted on merge.
