# Contributing

The rules of this repository, for people and for coding agents: how to write the code, then how to get it merged.

Project rules, structure and check commands are in [AGENTS.md](AGENTS.md). Specs are in `docs/specs/<CODE>-<slug>.md`. Requirements have IDs (`ORG-R3`), and the tests that prove one start with its ID.

## Coding rules

These are defaults, not dogma: you may depart from a rule when it makes the code more readable, as long as you explain why in the pull request. Rule 1 (security) is the exception: it is never skipped. When two rules conflict, the one listed first wins.

A **boundary** is an entry point that receives outside input and drives I/O: route handlers, background jobs, CLI commands. The code a boundary calls to reach the outside world (repositories, API clients) is I/O code, not decision logic.

| Rule | Key principle |
|---|---|
| 1. Security | Validate untrusted input and its size, check permissions where you act, no secrets or transcript content in code or logs |
| 2. Typed boundaries | Parse external data into typed objects once, at the boundary |
| 3. Explicit naming | Names reveal content and meaning, include units, no single-letter names |
| 4. Readable flow | One purpose at one level of abstraction per function |
| 5. Pure decisions | Pure logic at the core, side effects pushed to the boundaries |
| 6. Visible mutation | Don't change received data unless the name says so; no global mutable state |
| 7. Structure for a current need | No inheritance, abstraction, speculative code, dependency or optimization without a present need |
| 8. Error handling | Handle each error explicitly, once; never hide it |

### 1. Security is never traded away

- Validate untrusted input before using it, including its size: enforce limits at the boundary, or process it in a way that doesn't depend on its size (streaming, no recursion whose depth follows the input, no loading everything into memory at once).
- Permissions, quotas and state can change, so check them when the operation runs. Where possible, make the check part of the action (a conditional update, a constraint, a transaction) so nothing can change between the two.
- Secrets, personal data and transcript content never appear in code, logs or error messages.

### 2. Parse external data into types at the boundary

- Parse external data once, at the boundary, into typed objects. External includes requests, third-party API responses, model outputs, files, configuration and environment, and stored data written by earlier code.
- Internal code takes typed objects, not raw records, for any data it reads or makes decisions on. Data it only stores or forwards can stay opaque.
- No `any`, no non-null assertion (`!`), no type assertion (`as`) that bypasses a check. A value of unknown shape is typed `unknown`, then narrowed or parsed.

### 3. Names say what things are

- Name variables after what they hold: `refundAmountCents`, `overdueActions`. Not `data`, `result`, `tmp` or `users2`. Don't encode the type (`userList`, `strName`).
- Include units and exact meaning in the name when they are not obvious.
- Functions that act are verbs. Functions that write, send or delete name the effect so it is obvious at the call site: `sendInvitation`, `deleteShare`.
- Functions that compute are named for what they return (`totalTokens`) or read as questions (`isExpired`, `canEditAction`).
- Name booleans positively: `isEnabled`, not `isNotDisabled`.
- No single-letter names, including loop indexes and callback parameters: every name must be searchable and still clear when the code gets messy. Use `_` for an ignored value.
- Names make sense at the business level and are unambiguous. Use the business's terms when they are precise; when a term means several things, even inside the business, qualify it or pick a precise name.
- One concept, one name: do not use synonyms across the codebase. The one name of each concept is recorded in the project's glossary, if it has one.

### 4. A function reads like the operation it performs

- Each function has one purpose at one level of abstraction. A process reads as its steps, in order.
- When effects must happen in a specific order, keep that order visible in one place.
- Extract a helper when its name lets the reader follow the calling code without opening it. If the reader has to open it anyway, keep the code inline. Readability decides where to split, not line count.
- Avoid splitting so finely that following one operation means jumping across several files.
- Handle edge cases first and return early; keep the main path unnested.
- No boolean parameters that switch behavior: write two functions, or pass a named option.
- Comments say what the code can't: why, constraints, decisions. If a comment explains what the code does, rename or extract instead. Where code would look arbitrary, cite the requirement (`ORG-R3`) or the decision behind it. A module's public interface states what types can't: units, ranges, errors, side effects.
- `if/else` or `switch` over nested ternaries. A simple ternary such as `isActive ? "Active" : "Inactive"` is fine.
- `map`, `filter` or an ordinary loop over a complex `reduce` callback or a long chain of array transformations. `reduce` is for simple aggregation, such as a sum.
- Named intermediate variables over deeply nested expressions.
- `async/await` over `.then()` chains.

### 5. Decisions are pure; effects stay at the boundaries

- Business rules and calculations take the inputs they need and return a value: no database, no network, no hidden state. Anything that can differ between calls is passed in as an argument: the current time, random values, settings that vary by environment. Fixed values can stay as named constants (`MAX_RETRIES`).
- Boundaries do the I/O, directly or through I/O code (repositories, API clients), and call the pure functions. A service that loads, calls the rules and writes does I/O: it belongs with the boundaries.
- When the logic is a state transition (the status of a background job), write it as `(state, event) => newState`.
- React: components render from their props and state. Derived values are computed, not stored in state. Fetching, subscriptions and timers go in the data-fetching library or an effect, not in the rendering code.
- Purity is about boundaries, not programming style: loops, local variables and classes are fine inside a pure function.

### 6. Mutation is local or visible

- Don't change data you received unless that is the function's stated purpose. If it is, the name says so and the function returns nothing. Otherwise return a new value; use immutable types (`readonly`, `as const`) where practical. Resources whose job is to perform effects (database handles, clients) are not data: using them is fine.
- No module-level variable that code changes at runtime. Shared resources (connection pools, caches) are created at startup and passed in.
- Mutating local variables inside a function is fine; what matters is what the caller can observe.

### 7. Add structure only for a current need

- Plain functions for stateless operations. A class when it simplifies managing related state and behavior, or when a library requires it.
- Inherit only from classes designed for it (framework base classes, your own error hierarchy). No subclass created only to reuse code or combine capabilities: use helper functions or explicit dependencies.
- Concrete object types and string literal unions, not TypeScript enums, conditional types or custom generics without a need. Using a library's generics, such as `useState<User[]>`, is fine.
- Add an interface or generic layer only when a second real use case exists, or when it makes possible a test that couldn't be written otherwise.
- Build for the current need: no parameters, options or extension points for hypothetical future use. Remove code that is no longer used instead of keeping it "just in case." Feature-flagged code is temporary on purpose: mark it with a cleanup comment (see Feature flags).
- Merge similar code when the copies change together for the same reason, not because they look alike. A shared function that grows flags to serve its callers is copied back into them.
- Add a dependency only when it saves real work; for small needs, prefer the standard library. No functional-programming or Result libraries, no point-free style.
- HTTP calls, the clock, identifiers, configuration and logging each go through one library or wrapper.
- Write the clearest version first; optimize only for a problem you have measured.

### 8. Handle errors once, explicitly

- Expected failures (not found, conflict, forbidden) are part of the function's contract. Give each one a specific, named error the caller can branch on. Don't use a generic `Error`, a message string the caller has to parse, or a `null` that could be mistaken for a real result.
- Unexpected failures (bugs, broken invariants) are not handled locally. Let them propagate to the boundary.
- Intercept an error only to recover from it, translate it, or add context. Either handle an error or pass it on, not both: don't log an error and then rethrow it.
- Boundaries turn errors into a response, retry or alert, and log them once with context.
- Retry only transient failures (timeouts, unavailable services, rate limits), only for operations that are safe to repeat, and within a bounded total.
- Never hide an error: no empty `catch`, no silent fallback to a default value, no promise left unawaited. A catch-all belongs only at the outermost boundary.

### Example

The decision is pure and the effect happens at the boundary:

```ts
function isTokenExpired(issuedAt: Date, lifetimeMs: number, now: Date): boolean {
  return now.getTime() - issuedAt.getTime() > lifetimeMs;
}

async function revokeExpiredToken(token: Token, database: Database, now: Date): Promise<void> {
  if (isTokenExpired(token.issuedAt, TOKEN_LIFETIME_MS, now)) {
    await markTokenRevoked(database, token.id);
  }
}
```

Avoid: a "check" function that writes, uses cryptic names, reads the clock directly and mutates its argument:

```ts
async function check(t: any, s: any) {
  t.expired = Date.now() - t.issuedAt > LIFETIME;
  await s.commit();
}
```

## Tests

| Code | Tests |
| --- | --- |
| Decision logic and parsers | Unit tests, many, including edge cases |
| Routes, database code and API clients | Integration tests against a real PostgreSQL, not mocks of it |
| Main flows | A few end-to-end journeys |

- Tests check behavior, not implementation details.
- A bug fix starts with a test that reproduces it.
- A test is never weakened, skipped or deleted to make a change pass.

## Feature flags

Unfinished features merge behind a flag. Every line that exists only for the flag (the check, the old path kept alongside the new one, the definition) carries a cleanup comment:

```ts
// FLAG-CLEANUP(share-links): remove this branch once share links are validated
```

Removing a flag is its own task: `git grep "FLAG-CLEANUP(<flag>)"` finds every place.

## Checks

The commands are in the Checks section of [AGENTS.md](AGENTS.md). Before opening a pull request: format, lint, typecheck, unit tests, integration tests and the end-to-end suite pass locally. CI runs the same on every pull request and on `main`.

## Branches and pull requests

- Branch: `<type>/<slug>`, e.g. `feat/organization-members`.
- One pull request does one thing and leaves `main` working. Keep it small enough to review comfortably.
- A pull request may be based on another open one. Its base is then that branch.
- Pull requests are merged with a merge commit. No squash, no rebase. A pushed branch is never rebased or force-pushed: to bring in `main`, merge it.
- Do not restyle code you are not changing.

## Commits

Every commit stays in the history of `main`.

- One coherent change per commit.
- Title in [Conventional Commits](https://www.conventionalcommits.org/) form: `<type>(<scope>): <what this commit changes, imperative>`. Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `build`, `ci`, `chore`, `revert`.
- A body when the title is not enough: what and why.
- Plain text, no Markdown.

## Pull request title and description

- Title: the same form as a commit title, for the whole pull request.
- Description: a few lines on why, then the requirement IDs, how it was validated, and known limits. No paraphrase of the diff.

## Secrets and data

Only `.env.example` is committed. No real keys, no real personal data and no input data anywhere in the repository.
