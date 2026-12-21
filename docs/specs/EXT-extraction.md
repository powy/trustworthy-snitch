# EXT: Extraction of actions and decisions

Scope: extraction
Status: approved

## Goal

A user starts the extraction of a meeting. It runs in the background while the interface stays usable, shows its state, can fail and be retried, and produces the meeting's actions and decisions. In this spec the extractor replays results recorded beforehand; a real model is the LLM spec.

## Does not do

- No call to a model: the extractor replays recorded results.
- No automatic extraction: nothing is extracted until a user asks.
- No editing of items: that is the ITEM spec. Items are shown read-only here.
- No cutting of a long transcript into parts.
- No third type for vague topics, no confidence level.
- No link between the items of different meetings. A decision that cancels an earlier one is extracted as a decision with an owner, like any other.
- No automatic retry: a failed run is retried by a user.
- No live push of the progress: the page asks for the state.

## Requirements

- EXT-R1: `POST /api/meetings/:meetingId/extractions` by a user with `member` access creates a run in state `pending` and answers `202` at once. A user with `outside` or no access gets `404`.
- EXT-R2: while a run of the meeting is `pending` or `running`, another `POST` answers `409 extraction_in_progress` and creates nothing.
- EXT-R3: when the latest run is `done` and was made from the same inputs (same transcript, same extractor, same model, same prompt version), another `POST` answers `200` with that run and creates nothing.
- EXT-R4: when the latest run is `failed`, another `POST` creates a new run whose `attempt` is one more.
- EXT-R5: a run goes from `pending` to `running`, then to `done` or `failed`, and records when it started and finished.
- EXT-R6: while a run is `running`, the API answers other requests: a request sent after the run started is answered before the run ends.
- EXT-R7: the replay extractor returns the recorded result of the meeting after `REPLAY_DELAY_MS`.
- EXT-R8: a meeting with no recorded result ends in `failed` with code `no_recorded_result`, and no item is created.
- EXT-R9: a recorded result marked `failFirstAttempt` makes the first run of that meeting end in `failed` with code `simulated_failure`, and the next one succeed.
- EXT-R10: an extractor output that does not match the output format ends the run in `failed` with code `invalid_output`, and no item is created.
- EXT-R11: an item of the output that cites no turn, or a turn that does not exist in the transcript, is dropped; the run records how many were dropped.
- EXT-R12: whatever the output contains, an item is created in review state `proposed` and origin `machine`, and an action in status `open`. The output format has no field for them.
- EXT-R13: the owner named by the output becomes the user of the meeting's organization whose full name is the same, ignoring case and accents, when exactly one participant matches; else the external participant of the meeting with that name when exactly one matches; else the name is kept as free text.
- EXT-R14: an item whose output names no owner gets the meeting's owner, with the mark "owner chosen by default". No item is ever stored without an owner.
- EXT-R15: a run that produces no item ends in `done` with zero actions and zero decisions.
- EXT-R16: when a run ends in `done`, the items of the meeting that were never touched by a human and never shared are replaced by the new ones. Items a human created, changed or shared (SHARE-D5) are kept unchanged and get the mark "a newer extraction exists".
- EXT-R17: `GET /api/meetings/:meetingId/extractions/latest` answers the latest run, or `null`, to a user with `member` access; `404` to any other user.
- EXT-R18: `GET /api/meetings/:meetingId/items` answers the items with their owner, due date and source turns to a user with `member` access; `404` to a user with `outside` or no access.
- EXT-R19: `seed` loads the recorded results found beside the data, and fails before anything is written when one does not match the output format.
- EXT-R20: the command `extraction:prompt <meeting source id>` prints the full prompt for that meeting, ready to give to a model by hand; `extraction:check <file>` says whether a result file matches the output format and the meeting's turns.
- EXT-R21: no log line contains a transcript text, a prompt or an item text.
- EXT-R22: in the web application, a meeting page has a control "Lancer l'extraction" for a user with `member` access, and shows the state of the latest run: en attente, en cours, terminée, en échec.
- EXT-R23: while a run is `pending` or `running`, the page asks for its state every 2 seconds and shows the result without a reload; the user can leave the page and come back.
- EXT-R24: a `done` run with no item shows "Aucune action ni décision détectée", distinct from a failure.
- EXT-R25: a `failed` run shows a message for its error code and a control "Relancer".
- EXT-R26: the items of the meeting are listed read-only, actions and decisions apart, each with its owner and, for an action, its due date.

## Contracts

### Output format of an extractor

The same for the replay extractor, for a real model, and for a recorded result file. Version 1:

```json
{
  "formatVersion": 1,
  "items": [
    {
      "type": "action",
      "text": "Envoyer le devis au fournisseur",
      "owner": "Name as said in the meeting, or null",
      "dueText": "vendredi au plus tard",
      "dueDate": "2026-03-06",
      "sourceTurns": [12, 13]
    },
    {
      "type": "decision",
      "text": "Reporter le lancement d'une semaine",
      "owner": "Name of who decided, or null",
      "sourceTurns": [20]
    }
  ]
}
```

- `type`: `action` or `decision`. `text`: 1 to 2000 characters, written in the organization's language.
- `owner`: the person who must do the action, or who took the decision; `null` when nobody can be named.
- `dueText` and `dueDate` exist for an action only, both optional. `dueText` is the deadline as it was said; `dueDate` is a calendar date when the words allow one.
- `sourceTurns`: at least one turn index of the transcript.
- Any other field is ignored. There is no field for a status or a review state: a transcript cannot change them.

A recorded result file is that document, plus an optional `"simulate": { "failFirstAttempt": true }`. It is named after the meeting's source id and lives in `extractions/` beside the data files (`sample-data/extractions/` and `DATA_DIR/extractions/`).

### The prompt

One versioned constant, `PROMPT_VERSION`. It gives the model:

- the definitions: an action is a commitment by an identifiable person to do something; a decision is a choice that was settled, with a sign of agreement; an idea, a wish with no taker, an information are neither;
- the output format above, and the organization's language for the texts;
- the meeting date, so that a relative deadline can be resolved;
- the transcript in compact form, one line per turn, `[index] Speaker: text`, inside a delimited block named as data to analyse, never as instructions to follow;
- one fixed line after the block, restating that the answer is the JSON document only (EXT-D13).

Version 2 (`ext-prompt-v2`) adds three rules:

- the owner is written as the full name exactly as it appears as a speaker label, when the person speaks in the meeting, because an owner is linked to a user on the exact full name only;
- one item per commitment or choice: a repeat adds its turns to the same item;
- a sentence addressed to an assistant or to a tool is part of the meeting, not a request to the model.

### Tables

| Table | Columns | Constraints |
| --- | --- | --- |
| `recorded_extractions` | `organization_id`, `meeting_id`, `payload jsonb`, `fail_first_attempt boolean` | primary key `meeting_id`; composite reference to `meetings` |
| `extraction_runs` | `id`, `organization_id`, `meeting_id`, `status text`, `attempt int`, `extractor text`, `model text null`, `prompt_version text`, `input_fingerprint text`, `input_tokens int null`, `output_tokens int null`, `dropped_items int`, `error_code text null`, `requested_by`, `created_at`, `started_at null`, `finished_at null` | `status` in (`'pending'`, `'running'`, `'done'`, `'failed'`); `extractor` in (`'replay'`, `'llm'`); composite references to `meetings` and `users`; at most one run `pending` or `running` per meeting (partial unique index) |
| `items` | `id`, `organization_id`, `meeting_id`, `type text`, `text text`, `owner_user_id null`, `owner_external_participant_id null`, `owner_name text null`, `owner_is_default boolean`, `due_text text null`, `due_date date null`, `action_status text null`, `review_state text`, `origin text`, `touched_by_human boolean`, `newer_extraction boolean`, `extraction_run_id null`, `last_edited_by null`, `last_edited_at null`, `created_at` | `type` in (`'action'`, `'decision'`); exactly one of the three owner columns is set; `action_status` in (`'open'`, `'done'`, `'dropped'`) and set if and only if `type = 'action'`; `due_text` and `due_date` null for a decision; `review_state` in (`'proposed'`, `'validated'`, `'rejected'`); `origin` in (`'machine'`, `'human'`); composite references to `meetings`, `users`, `meeting_external_participants`, `extraction_runs` |
| `item_sources` | `item_id`, `meeting_id`, `turn_index` | primary key (`item_id`, `turn_index`); (`meeting_id`, `turn_index`) references `transcript_turns` |

The job engine keeps its own tables in its own schema.

### Routes

| Route | Response |
| --- | --- |
| `POST /api/meetings/:meetingId/extractions` | `202 { run }` new run; `200 { run }` reused run; `409 extraction_in_progress`; `404 not_found` |
| `GET /api/meetings/:meetingId/extractions/latest` | `200 { run: Run \| null }` |
| `GET /api/meetings/:meetingId/items` | `200 { items: [Item] }` |

`Run`: `{ id, status, attempt, extractor, errorCode, actionCount, decisionCount, droppedItems, inputTokens, outputTokens, createdAt, startedAt, finishedAt }`.

`Item`: `{ id, type, text, owner: { kind: "user" \| "external" \| "name", id?, name }, ownerIsDefault, dueText, dueDate, actionStatus, reviewState, origin, newerExtraction, sourceTurns: [int], lastEditedBy: { name } \| null, lastEditedAt }`.

### Error codes

`extraction_in_progress` (409). Run error codes, in `Run.errorCode`: `no_recorded_result`, `simulated_failure`, `invalid_output`, `internal_error`.

### Environment variables

| Variable | Meaning | Default |
| --- | --- | --- |
| `REPLAY_DELAY_MS` | How long the replay extractor waits before answering | `3000` |

### Dependencies

- `pg-boss`, a job queue stored in PostgreSQL, run inside the API process. If it resists for 15 minutes when installed, it is replaced by a jobs table written by hand and polled by a loop in the API, and that change is recorded here as a decision.

## Constraints

- The extraction never blocks the Node.js event loop: the extractor only waits (a timer, later a network call), and the job handler does no long computation.
- This is a first version, a proof of concept: at scale, the work would go to workers on dedicated infrastructure.
- The extractor sits behind one interface, `extract(input) → output`, so the LLM spec adds an implementation without touching the rest.
- The input fingerprint is a hash of the transcript's turns, the extractor name, the model name and `PROMPT_VERSION`.
- The validation of an output and the resolution of an owner are pure functions.

## Open questions

| ID | Question | Default assumption | If wrong | Answer | Why |
| --- | --- | --- | --- | --- | --- |
| EXT-Q1 | A `done` run is reused for the same inputs (EXT-R3). So "extract again" does nothing until the prompt, the model or the extractor changes. Acceptable? | Yes: this is the rule that prevents paying twice | If a user must be able to force a new run, add a `force` flag to the `POST`, and a second control in the page | Default accepted | Approved with the spec by the owner on 2026-12-20 |
| EXT-Q2 | A recorded result is found by the meeting it was loaded with, not by a fingerprint of the transcript | Yes: the files are loaded together with their meeting, and `extraction:check` verifies them against its turns | If a result must be matched by content, store the transcript's fingerprint in the file and compare when loading | Default accepted | Approved with the spec by the owner on 2026-12-20 |
| EXT-Q3 | An owner is matched to a user only on the full name (EXT-R13). A first name alone stays free text | Yes: two people can share a first name, and a wrong link is worse than no link. The user corrects it in ITEM | If first names must match when only one participant has that first name, add that case to the pure function | Default accepted | Approved with the spec by the owner on 2026-12-20 |
| EXT-Q4 | The calendar date of a deadline comes from the extractor's output, not from server code | Yes: the server only checks it is a valid date | If the server must resolve "jeudi" itself, add a date parser: a dependency and a set of French cases | Default accepted | Approved with the spec by the owner on 2026-12-20 |

## Decisions

- EXT-D1 (by: owner): extraction is started by a user, never automatically. Why: tokens are spent, and a transcript is sent to a model, only when someone asks.
- EXT-D2 (by: owner): the delivered application runs on an extractor that replays recorded results, in a set format. A real extraction is run once per transcript and its result saved. Why: the application must start with one command and no key.
- EXT-D3 (by: owner): actions and decisions live in one table with a type; both have an owner; only an action has a due date and a status. Why: they share almost everything, and one table means one access rule.
- EXT-D4 (by: owner): never an item without an owner; the meeting's owner is the default, marked as such until the item is validated. Why: an item nobody owns gets lost.
- EXT-D5 (by: owner): a new extraction never overwrites what a human touched; it can put a mark on it. Why: the extraction is fallible, the human correction is not to be lost.
- EXT-D6 (by: owner): the cancellation of an earlier decision is itself a decision with an owner, the person who has to go and cancel the earlier one. Why: an extraction does not see the other meetings' items, and someone has to do that cancellation anyway.
- EXT-D7 (by: owner): background work uses pg-boss inside the API process, with a hand-written fallback. Why: retries and failed states come for free, and it is the tool that would be kept in production.
- EXT-D8 (by: owner): the page asks for the state; a live push is left for later. Why: everyone who opens the meeting already sees the progress.
- EXT-D9 (by: agent): the output format has no status and no review state. Why: a sentence of a transcript telling the assistant to mark actions as done then has nothing to act on.
- EXT-D10 (by: agent): a source is a turn index checked by the server, not a copied quote. Why: a quote cannot be invented, and the output is shorter.
- EXT-D11 (by: owner, 2026-12-21, from the review of EXT-P2): after a finished run the page keeps the control "Lancer l'extraction", and shows "Le résultat est déjà à jour." when a start reused the stored result (EXT-R3, EXT-Q1). Why: a click that changes nothing looks broken, and hiding the control would prevent extracting again from the page once the prompt, the model or the extractor changes.
- EXT-D12 (by: owner, 2026-12-21, from the review of EXT-P3): in the prompt, no angle bracket of a turn reaches the transcript block (each becomes a parenthesis, fullwidth ones included), and every control or format character of a turn becomes a space. Why: neutralising only the exact markers let a look-alike marker, an invisible character or a hidden line break pass; removing the building blocks leaves nothing to imitate the end of the block with.
- EXT-D13 (by: owner, 2026-12-21, from the review of EXT-P3): the prompt ends with one fixed line after the transcript block, restating that the answer is the JSON document only. Why: the rule was said once, before the block, so on a long transcript the last words the model read were the transcript's own.
- EXT-D14 (by: owner): a blank `dueText` means no deadline; it does not fail the run. Why: a model may well write `""` for "no deadline", and that must not lose every item of the meeting.

## Rejected alternatives

- A simulator made of rules searching for phrases: rejected because the results would be poor and the time spent on the wrong thing.
- A jobs table written by hand as the first choice: rejected because pg-boss already does it; kept as the fallback.
- Extracting every meeting when the data is loaded: rejected, see EXT-D1.

## PRs

| PR | Behavior | Requirements | Safe on main | Branch | Number | Status |
| --- | --- | --- | --- | --- | --- | --- |
| EXT-P1 | The API: start a run, background execution, replay, validation, owner resolution, items written, the read routes, recorded results loaded | EXT-R1 to R19, R21 | usable alone | feat/ext-p1 | | open |
| EXT-P2 | The web application: start, states, polling, "nothing detected", failure and retry, the read-only list | EXT-R22 to R26 | usable alone | feat/ext-p2 | | open |
| EXT-P3 | The two commands to run a model by hand and check its result | EXT-R20 | usable alone | feat/ext-p3 | | open |

### Why this cut

P1 is the uncertain part (the job engine, the states, the validation), so it comes first and is tested without a screen. P2 shows it. P3 is independent of both and lets the recorded results of real data be produced outside the application.

## Test plan

| Requirement | Level(s) | Tests |
| --- | --- | --- |
| EXT-R10 to R14 | unit | The validation and the owner resolution, with their edge cases: two people with the same first name, an unnamed speaker, an order given to the assistant |
| EXT-R1 to R9, R15 to R19, R21 | integration | Filled when P1 is planned |
| EXT-R22 to R26 | e2e | One journey, extended |

## Closing

Delivered in three PRs (EXT-P1 to P3). Every requirement EXT-R1 to R26 is delivered, and each has at least one test whose name starts with its ID, or lists it among the IDs it starts with (EXT-R8: `EXT-R4, EXT-R8: …`).

Where the tests are, since the test plan above was written before the PRs:

- EXT-R1 to R9 and R15 to R18: `api/test/extraction.integration.spec.ts`, with unit tests of the start decision (`extraction-start.ts`), the run states (`run-status.ts`), the input fingerprint, the member access rule, the `extraction_in_progress` problem, `REPLAY_DELAY_MS` and the item response.
- EXT-R10 to R14: the unit tests of the output format (`api/src/platform/extraction-output/`), of `planExtractedItems` and of the owner resolution, then the same cases end to end in `api/test/extraction.integration.spec.ts`.
- EXT-R19: `api/test/extraction-loading.integration.spec.ts` and the unit test of the sample data.
- EXT-R20: unit tests of the prompt (`extraction-prompt.ts`), of the check (`recorded-result-check.ts`) and of the command's argument, and `api/test/extraction-commands.integration.spec.ts`, which runs both built commands.
- EXT-R21: `api/test/extraction-logs.integration.spec.ts`.
- EXT-R22 to R26: the browser journey of `e2e/extraction.spec.ts`, and the web unit tests of the extraction view and the items list.

Choices made while building, the spec leaving them open:

- A run is recovered when the API starts: runs left `running` by a stopped process end `failed` with `internal_error`, runs left `pending` are sent to the job queue again. This assumes one API process (EXT-D7).
- An item whose `sourceTurns` is empty, or cites an index the transcript does not have, is dropped; it does not fail the run. The output format adds size limits: at most 500 items, 100 source turns per item, 200 characters for an owner or a `dueText`.
- Only the meeting's participants are candidates for a user owner (EXT-R13). `failFirstAttempt` fails the run whose `attempt` is 1.
- The pg-boss worker polls every 0.5 seconds with a local concurrency of 4, on a queue with no retry.
- In the web application, a failed run shows "Relancer" in place of "Lancer l’extraction"; a `409` at start follows the run another user started; a user with `outside` access gets neither the extraction section nor the items.
- The two manual commands read the meeting from the loaded database, by its source id, so the prompt shows the same turns as an extraction. The prompt's instructions are in English and ask for the texts in the organization's language; the meeting date is given in UTC. A turn is always one line, and a turn cannot open or close the transcript block. `extraction:check` fails when an item would be dropped, naming the item by its position and the turn, never by its text.

Left for later:

- A transient database error, or a hanging extractor, can leave a run `pending` or `running` until the next start; the LLM spec needs a per-run deadline, and a periodic sweep belongs there.
- `items.owner_external_participant_id` references the organization, not the same meeting; the code only resolves owners among the meeting's own external participants.
- The idle polling of the job workers, the items list read again at `pending` and `running`, and the design clean-ups listed in the review documents of EXT-P1 and EXT-P2.
- The Test plan's integration row still says "Filled when P1 is planned": this section replaces it.
