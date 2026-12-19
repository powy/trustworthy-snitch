# AUTH: Authentication

Scope: auth
Status: approved

## Goal

A user signs in with their email and a password, and a real session replaces the user selector of the BASE spec. Nothing else changes: the access rules and their tests stay as they are.

## Does not do

- No sign-up, no password reset, no email verification, no change of email or password.
- No single sign-on.
- No rate limiting of sign-in attempts.
- No management of users: they still come from the loaded data.

## Requirements

- AUTH-R1: `seed` and `reset` give every loaded user the password of `SEED_DEMO_PASSWORD`, stored only as an argon2id hash.
- AUTH-R2: `POST /api/auth/sign-in` with a user's email and that password opens a session and answers `204`.
- AUTH-R3: an unknown email and a wrong password get the same answer, `401 invalid_credentials`.
- AUTH-R4: a session is 32 random bytes sent in a cookie; only its SHA-256 is stored. The cookie is `HttpOnly`, `SameSite=Lax`, `Secure` outside development, and lasts 30 days.
- AUTH-R5: `POST /api/auth/sign-out` deletes the session; the same cookie then gets `401`.
- AUTH-R6: an expired session gets `401 no_current_user`.
- AUTH-R7: a request with an unsafe method whose `Origin` header is present and is not the application's own gets `403 invalid_origin`.
- AUTH-R8: `POST /api/session`, `DELETE /api/session` and `GET /api/users` no longer exist and answer `404`. `GET /api/session` still answers the current user.
- AUTH-R9: no log line and no error message contains a password, a session token or a cookie value.
- AUTH-R10: every test of the access rules of the other specs passes unchanged, with a signed-in user in place of a selected one.
- AUTH-R11: in the web application, a visitor with no session sees a sign-in form with email and password; a wrong pair shows one message that does not say which of the two was wrong.
- AUTH-R12: the README gives the demonstration password and the emails of the sample users.

## Contracts

### Tables

| Table | Columns | Constraints |
| --- | --- | --- |
| `users` | adds `password_hash text null` | — |
| `sessions` | `id`, `user_id`, `token_hash bytea`, `expires_at`, `created_at` | `token_hash` unique; `user_id` references `users` |

### Routes

| Route | Request | Response |
| --- | --- | --- |
| `POST /api/auth/sign-in` | `{ email, password }` | `204`, sets the cookie `snitch_session`; `401 invalid_credentials` |
| `POST /api/auth/sign-out` | — | `204`, clears the cookie |
| `GET /api/session` | — | unchanged from BASE |

### Error codes

`invalid_credentials` (401), `invalid_origin` (403).

### Environment variables

| Variable | Meaning | Default |
| --- | --- | --- |
| `SEED_DEMO_PASSWORD` | The password given to every loaded user | `demo-password` |
| `WEB_ORIGIN` | The origin allowed for unsafe methods | `http://localhost:5173` |

### Dependencies

- `@node-rs/argon2`, with its default argon2id parameters.

## Constraints

- Only the one guard that answers "who is the current user" changes: it reads the session instead of the selector's cookie.
- A shared demonstration password is acceptable only because every user is fictional. The README says so.

## Open questions

| ID | Question | Default assumption | If wrong | Answer | Why |
| --- | --- | --- | --- | --- | --- |
| AUTH-Q1 | One demonstration password for every user, or one per user (their name, for example)? | One for all, written in the README | If one per user, `seed` derives it from the user's data and the README explains the rule | Default accepted | Approved with the spec by the owner on 2026-12-20 |
| AUTH-Q2 | Does the sign-in page still list the sample users' emails, to sign in as anyone quickly? | Yes, when the loaded source is the sample data only | If not, the emails are only in the README | Default accepted | Approved with the spec by the owner on 2026-12-20 |

## Decisions

- AUTH-D1 (by: owner): real authentication is the target; the selector was a first step. Why: the project is meant to be kept after this version.
- AUTH-D2 (by: owner): loaded users get a fake password, so that anyone can sign in as anyone on test data. Why: a demonstration must let a reader try every user.

## Rejected alternatives

- A ready-made authentication library: rejected because every line of authentication must be explainable, and an unknown integration is a risk on a short budget.

## PRs

| PR | Behavior | Requirements | Safe on main | Branch | Number | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AUTH-P1 | Password hashes at loading, sessions, sign-in and sign-out in the API, the guard reading the session, the selector routes removed, the sign-in form | AUTH-R1 to R12 | usable alone | | | todo |

### Why this cut

One PR: the selector and the session cannot both be the answer to "who is the current user", so the swap is made at once.

## Test plan

| Requirement | Level(s) | Tests |
| --- | --- | --- |
| AUTH-R1 to R10 | integration | Filled when P1 is planned |
| AUTH-R11 | e2e | The journey signs in with the form |

## Closing
