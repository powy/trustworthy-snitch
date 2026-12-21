# LLM: Extraction by a real model

Scope: llm
Status: approved

## Goal

The extraction can call a real model instead of replaying recorded results, through a provider chosen by configuration, with the token use measured and kept low.

## Does not do

- No model called by default: without configuration, the replay extractor of the EXT spec stays in use.
- No cutting of a long transcript into parts, no choice of the smallest model by a test set.
- No second provider written or tested: only the mechanism to add one.
- No hosted or self-run model. In production, the confidentiality of transcripts would probably require one; it is not treated here.
- No call to a model in any automated test.

## Requirements

- LLM-R1: with `EXTRACTOR=llm`, a run calls the configured provider; with `EXTRACTOR=replay` or no value, it replays.
- LLM-R2: the API refuses to start with `EXTRACTOR=llm` when `LLM_PROVIDER`, `LLM_MODEL` or `LLM_API_KEY` is missing, and names the missing variable.
- LLM-R3: the model receives the prompt of the EXT spec, with the transcript in compact form: one line per turn, no timestamp, no JSON.
- LLM-R4: the model's answer goes through the same validation and owner resolution as a replayed result (EXT-R10 to R14).
- LLM-R5: a transcript in which someone tells the assistant to mark every action as done, and an answer that carries a status on its items, still produce actions in status `open` and state `proposed`.
- LLM-R6: a run records the input and output token counts reported by the provider.
- LLM-R7: the answer is limited to `LLM_MAX_OUTPUT_TOKENS`.
- LLM-R8: a `done` run is reused for the same inputs (EXT-R3): the provider is not called a second time.
- LLM-R9: a timeout, a rate limit or a server error of the provider is retried at most twice, with a growing wait; then the run ends in `failed` with code `provider_unavailable`. Any other provider error ends it at once with code `provider_error`.
- LLM-R10: no log line contains a transcript text, a prompt, an answer of the model or the API key. Logs carry identifiers, durations and token counts.
- LLM-R11: the command `extraction:record <meeting source id>` runs the configured provider on that meeting and writes a recorded result file, in the format of the EXT spec, into `DATA_DIR/extractions/`.
- LLM-R12: in the web application, the meeting page shows the token counts of the latest run when it has them.

## Contracts

### Provider interface

One interface, `complete(prompt, options) → { text, inputTokens, outputTokens }`, with one implementation per provider. Adding a provider is one file and one value of `LLM_PROVIDER`. Only `anthropic` is written.

### Tables and routes

None added. `extraction_runs.model`, `input_tokens` and `output_tokens` of the EXT spec are filled.

### Error codes

Run error codes added: `provider_unavailable`, `provider_error`.

### Environment variables

| Variable | Meaning | Default |
| --- | --- | --- |
| `EXTRACTOR` | `replay` or `llm` | `replay` |
| `LLM_PROVIDER` | `anthropic` | none |
| `LLM_MODEL` | The model's name, taken from the provider's current documentation | none |
| `LLM_API_KEY` | The provider's key. Only in `.env`, never committed | none |
| `LLM_MAX_OUTPUT_TOKENS` | Upper limit of an answer | `4000` |

### Dependencies

- The official client library of the provider, confirmed from its current documentation when installed.

## Constraints

- Tests use a fake provider that returns prepared answers and counts its calls.
- The README states to which provider a transcript is sent when `EXTRACTOR=llm`, and that nothing is sent otherwise.
- The README carries a table of the tokens measured on the sample data.

## Open questions

| ID | Question | Default assumption | If wrong | Answer | Why |
| --- | --- | --- | --- | --- | --- |
| LLM-Q1 | Our own small interface over each provider's official library, or one library that covers several providers? | Our own interface with the official library: one dependency, nothing we do not use | If a multi-provider library is preferred, it replaces the interface and its options are checked against the output format | Default accepted | Approved with the spec by the owner on 2026-12-20 |
| LLM-Q2 | Which model? | Chosen when this spec is built, from the provider's current documentation: the smallest one that extracts the sample data correctly | — | Default accepted | Approved with the spec by the owner on 2026-12-20 |
| LLM-Q3 | How is the output format imposed on the model? | By the provider's structured output feature if its current documentation offers one; otherwise by the prompt, with the validation of EXT-R10 as the safety net | — | Default accepted | Approved with the spec by the owner on 2026-12-20 |

## Decisions

- LLM-D1 (by: owner): the real model path is built after the replay path works from end to end. Why: the delivered application runs on replay.
- LLM-D2 (by: owner): the provider is configurable, not tied to one; it is tested with Anthropic. Why: to avoid depending on a single provider.
- LLM-D3 (by: owner): five token measures: compact input, reuse of a stored result, extraction only on request, token counts recorded, sources as turn numbers. Why: they cost little and give real numbers to explain.
- LLM-D4 (by: owner): in production, confidentiality would probably require a hosted model; not treated for test data. Why: development constraints.
- LLM-D5 (by: owner): `extraction:record` writes the file when an item cites a turn the meeting does not have, and warns about that item. Why: an extraction only drops that item, so the paid answer must not be lost.

## Rejected alternatives

- Calling the model for every meeting when the data is loaded: rejected, extraction is on request.
- Sending the transcript as raw JSON: rejected because the compact form halves the input.

## PRs

| PR | Behavior | Requirements | Safe on main | Branch | Number | Status |
| --- | --- | --- | --- | --- | --- | --- |
| LLM-P1 | The provider interface, the Anthropic implementation, the configuration, validation, retries, token counts | LLM-R1 to R10 | usable alone: off unless `EXTRACTOR=llm` | `feat/llm-p1` | | open |
| LLM-P2 | The `extraction:record` command and the token counts in the page; the README table of the tokens measured on the sample data (not measurable in LLM-P1, which calls no model) | LLM-R11, R12 | usable alone | `feat/llm-p2` | | open |

### Why this cut

P1 changes nothing for anyone who does not set `EXTRACTOR=llm`, so main stays as it was. P2 is convenience on top.

## Test plan

| Requirement | Level(s) | Tests |
| --- | --- | --- |
| LLM-R3 | unit | The compact form of a transcript |
| LLM-R1, R2, R4 to R10 | integration, with the fake provider | Filled when P1 is planned |

## Closing

Delivered in two PRs (LLM-P1, LLM-P2). Every requirement LLM-R1 to R12 is delivered, and each has at least one test whose name starts with its ID, or lists it among the IDs it starts with. No test calls a model: they use a fake provider, or a local HTTP server standing in for the Anthropic API. One constraint is not met yet: the measured tokens (end of this section).

Where the tests are, since the test plan above was written before the PRs:

- LLM-R1, R2: the unit tests of the configuration (`api/src/core/config/config.spec.ts`), `api/test/startup.integration.spec.ts` (the built API refusing to start) and `api/test/llm-extraction.integration.spec.ts`.
- LLM-R3 to R9: the unit tests of the model extractor, of the retries and of the output's JSON schema (`api/src/features/extraction/llm/`, `api/src/platform/extraction-output/`), `api/test/llm-extraction.integration.spec.ts` (runs through the application with the fake provider) and `api/test/anthropic-provider.integration.spec.ts` (the Anthropic provider against the local server).
- LLM-R10: `api/test/llm-logs.integration.spec.ts`, and the unit tests of the configuration error and of the extractor's log lines.
- LLM-R11: the unit tests of `api/src/cli/record-extraction.ts`, and `api/test/extraction-record.integration.spec.ts` (the recording with the fake provider, and the built command's refusals).
- LLM-R12: the web unit tests of the extraction view.

Choices made while building, the spec leaving them open:

- The output format is imposed by the provider's structured output (LLM-Q3): a JSON schema of format version 1, without the size limits the provider does not accept; the zod validation of EXT-R10 stays the check. The model's name is a setting; `.env.example` gives the provider's smallest current model as the example, not measured on the sample data (LLM-Q2).
- The provider's client library neither retries nor logs, and its address, timeout and authentication are set in the code, so that no `ANTHROPIC_*` variable of the environment changes where a transcript goes; the API refuses to start with `EXTRACTOR=llm` when `ANTHROPIC_CUSTOM_HEADERS` is set. The waits before the two retries are 1 and 2 seconds.
- The tokens a model spent are recorded on the run even when its answer is then refused as `invalid_output`.
- `extraction:record` requires `EXTRACTOR=llm`, writes into `DATA_DIR/extractions/` whatever data is loaded, never replaces an existing file, and writes nothing when the answer does not match the output format (for a wrong turn, see LLM-D5). The file holds the validated output only.
- The page shows the token counts of the latest run whatever its state.

Not met yet: the constraint "The README carries a table of the tokens measured on the sample data". The table is there, with the sample meetings and their turns, but without values: no model is called in the environment where the application was built. It is filled by running `extraction:record` on each sample meeting with a provider key.
