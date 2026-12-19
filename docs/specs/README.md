# Specs

One spec per feature, in the order they are built. Each spec stands alone: requirements, what it does not do, contracts, open questions, and its cut into pull requests.

| Rank | Code | Spec | What it brings | Needs first |
| --- | --- | --- | --- | --- |
| 1 | BASE | [BASE-base.md](BASE-base.md) | The API and the web application start with one command. Sample data, loading commands, a user selector, one error format, automatic checks | — |
| 2 | MEET | [MEET-meetings-and-access.md](MEET-meetings-and-access.md) | A user lists their meetings and reads a transcript. The access rule and its tests | BASE |
| 3 | EXT | [EXT-extraction.md](EXT-extraction.md) | A user starts an extraction. It runs in the background, shows its state, can be retried. The extractor replays recorded results | MEET |
| 4 | ITEM | [ITEM-review-and-correction.md](ITEM-review-and-correction.md) | Actions and decisions are linked to their transcript lines, corrected, validated, rejected, added | EXT |
| 5 | SHARE | [SHARE-sharing.md](SHARE-sharing.md) | An action or a decision is shared with a colleague. "Shared with me" and "my actions" pages | ITEM |
| 6 | LLM | [LLM-real-model.md](LLM-real-model.md) | The extraction can call a real model, with its token measures | EXT |
| 7 | AUTH | [AUTH-authentication.md](AUTH-authentication.md) | Sign-in by email and password replaces the user selector | BASE |

Ranks 1 to 5 are the core: make actions and decisions come out of a transcript, then review, correct and share them. If time runs out, the cut is below rank 5.

## Words used in every spec

| Word | Meaning |
| --- | --- |
| Organization | A company using the application. Every user and every meeting belongs to exactly one |
| Meeting | A recorded meeting, with one transcript |
| Participant | A user who was in the meeting. The meeting's owner is always a participant |
| External participant | A person who was in the meeting and has no account |
| Meeting share | Access to a whole meeting given to a user who was not in it. It comes from the loaded data |
| Turn | One line of a transcript: who spoke, when, what was said. Turns are numbered from 0 |
| Item | One action or one decision extracted from a meeting, or added by hand |
| Item share | Access to one item given to a colleague of the same organization |
| Extraction run | One attempt to extract the items of a meeting |

## Rules shared by every spec

1. A meeting, its transcript and its items are visible only to its participants and to the users it is shared with. An admin has no extra right.
2. A user outside the meeting's organization never sees its items, by any route. If the meeting is shared with them, they see the meeting and its transcript only.
3. A transcript is never modified.
4. When a user may not see something, the API answers `404`, the same as if it did not exist.
5. The specs, the tests and the sample data never cite real people, real companies or data received from a third party.
