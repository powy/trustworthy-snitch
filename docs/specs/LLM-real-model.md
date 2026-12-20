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

## Rejected alternatives

- Calling the model for every meeting when the data is loaded: rejected, extraction is on request.
- Sending the transcript as raw JSON: rejected because the compact form halves the input.

## PRs

| PR | Behavior | Requirements | Safe on main | Branch | Number | Status |
| --- | --- | --- | --- | --- | --- | --- |
| LLM-P1 | The provider interface, the Anthropic implementation, the configuration, validation, retries, token counts | LLM-R1 to R10 | usable alone: off unless `EXTRACTOR=llm` | `feat/llm-p1` | | open |
| LLM-P2 | The `extraction:record` command and the token counts in the page; the README table of the tokens measured on the sample data (not measurable in LLM-P1, which calls no model) | LLM-R11, R12 | usable alone | | | todo |

### Why this cut

P1 changes nothing for anyone who does not set `EXTRACTOR=llm`, so main stays as it was. P2 is convenience on top.

## Test plan

| Requirement | Level(s) | Tests |
| --- | --- | --- |
| LLM-R3 | unit | The compact form of a transcript |
| LLM-R1, R2, R4 to R10 | integration, with the fake provider | Filled when P1 is planned |

## Closing
