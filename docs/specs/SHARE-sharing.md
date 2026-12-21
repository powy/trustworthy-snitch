# SHARE: Sharing actions and decisions

Scope: sharing
Status: approved

## Goal

A user shares an action or a decision with a colleague who was not in the meeting. The colleague sees that item and nothing of the transcript. Each user has a page of what was shared with them and a page of their own open actions.

## Does not do

- No sharing with a user of another organization, by any route.
- No revocation of an item share in this version.
- No sharing of a whole meeting from the application.
- No editing by the recipient: they read the item.
- No transcript, no source line and no list of the meeting's people for the recipient.
- No notification to the recipient.

## Requirements

- SHARE-R1: `POST /api/items/:itemId/shares` by a user with `member` access to the item's meeting shares the item with the named user and answers `204`. Sharing again with the same user answers `204` and changes nothing.
- SHARE-R2: a recipient who is unknown, who belongs to another organization than the meeting's, or who is the sharer, answers `422 invalid_recipient`, and nothing is stored.
- SHARE-R3: the database itself refuses an item share whose recipient is not of the item's organization.
- SHARE-R4: a user with `outside` or no access to the meeting gets `404` on `POST` and `GET /api/items/:itemId/shares`.
- SHARE-R5: `GET /api/items/:itemId/shares` answers the recipients of the item to a user with `member` access.
- SHARE-R6: `GET /api/shared-items` answers the items shared with the current user, each with the meeting's title and date, who shared it and when.
- SHARE-R7: an item answered by `GET /api/shared-items` never carries a source turn, a transcript text or a participant. It carries the meeting's identifier only when the user has access to that meeting.
- SHARE-R8: the recipient of an item share who has no access to the meeting gets `404` on the meeting, its transcript, its items list and `PATCH /api/items/:itemId`.
- SHARE-R9: a user never receives, by any route that answers items, an item whose meeting belongs to another organization than theirs. One test runs over every such route with a user who holds a cross-organization meeting share.
- SHARE-R10: `GET /api/my-actions` answers the actions owned by the current user that are `open` and not rejected, from meetings they have `member` access to and from items shared with them, soonest deadline first, those without a date last.
- SHARE-R11: an action owned by a user in a meeting they cannot see, and not shared with them, is absent from `GET /api/my-actions`.
- SHARE-R12: in the web application, each item of a meeting has a control "Partager" that picks a colleague, and shows with whom it is already shared.
- SHARE-R13: a page "Partagé avec moi" lists the items shared with the user: the item, the meeting's title and date, who shared it; in place of the sources it shows "Vous n'avez pas accès à cette transcription", or a link to the meeting when the user has access.
- SHARE-R14: a page "Mes actions" lists the user's open actions with their deadline and their meeting's title and date.

## Contracts

### Tables

| Table | Columns | Constraints |
| --- | --- | --- |
| `item_shares` | `organization_id`, `item_id`, `user_id`, `shared_by`, `created_at` | primary key (`item_id`, `user_id`); composite references (`organization_id`, `item_id`) to `items`, (`organization_id`, `user_id`) and (`organization_id`, `shared_by`) to `users`. The composite keys make a cross-organization item share impossible to store |

### Routes

| Route | Request | Response |
| --- | --- | --- |
| `POST /api/items/:itemId/shares` | `{ userId }` | `204`; `404 not_found`; `422 invalid_recipient` |
| `GET /api/items/:itemId/shares` | — | `200 { shares: [{ userId, name, sharedBy: { name }, sharedAt }] }` |
| `GET /api/shared-items` | — | `200 { items: [SharedItem] }` |
| `GET /api/my-actions` | — | `200 { actions: [SharedItem] }` |

`SharedItem`: `{ id, type, text, owner: { kind, name }, dueText, dueDate, actionStatus, reviewState, meeting: { id: uuid \| null, title, startedAt }, sharedBy: { name } \| null, sharedAt: string \| null }`. `meeting.id` is `null` when the user has no access to the meeting. `sharedBy` and `sharedAt` are `null` in `my-actions` for an action that comes from one of the user's meetings.

### Error codes

`invalid_recipient` (422).

### Environment variables and dependencies

None added.

## Constraints

- The colleagues to pick from come from `GET /api/colleagues` of the ITEM spec.
- `SharedItem` is built by its own function, which has no access to source turns: the absence of sources does not depend on a field being removed afterwards.
- Every route that answers items is added to the test of SHARE-R9.

## Open questions

| ID | Question | Default assumption | If wrong | Answer | Why |
| --- | --- | --- | --- | --- | --- |
| SHARE-Q1 | The recipient of a shared action who is also its owner cannot mark it done | Yes: a recipient reads. They ask a participant | If they must be able to, allow `actionStatus` alone in `PATCH` for the owner of an action shared with them | Default accepted | Approved with the spec by the owner on 2026-12-20 |
| SHARE-Q2 | A user shares one item at a time | Yes | If a whole meeting's items must be shared in one gesture, add a control that repeats the call for each item | Default accepted | Approved with the spec by the owner on 2026-12-20 |
| SHARE-Q3 | The meeting's title and date are shown to the recipient; its participants are not | Yes | If the participants must be shown, add their names to `SharedItem.meeting` | Yes | Decided by the owner: title and date are acceptable context; the people of the meeting are an option for later |

## Decisions

- SHARE-D1 (by: owner): what a user shares is an action or a decision, not a meeting. Why: "actions and decisions" is what the statement of work says a user shares with colleagues. It is also a gap in that statement, to clarify with the client.
- SHARE-D2 (by: owner): an item is never shared with another organization. Why: what someone is responsible for is the organization's own follow-up.
- SHARE-D3 (by: owner): the recipient of a shared item cannot see the transcript; in place of the sources they read that they have no access to it. Why: the transcript stays with the participants and the people the meeting was shared with.
- SHARE-D4 (by: owner): revoking an item share is left for later. Why: not important for a first version.
- SHARE-D5 (by: owner): a new extraction keeps an item that has an item share, marked "a newer extraction exists"; the new extraction's own copy of it appears beside it, and a member rejects the one that is no longer wanted. Why: sharing is a person's act, and an extraction never removes what a person acted on; the recipient must not lose the item silently.

## Rejected alternatives

- Sharing the meeting as the only unit: rejected because the statement of work names actions and decisions as what is shared.
- Showing the cited transcript lines to the recipient: rejected because it would open the transcript line by line to people who have no access to it.

## PRs

| PR | Behavior | Requirements | Safe on main | Branch | Number | Status |
| --- | --- | --- | --- | --- | --- | --- |
| SHARE-P1 | Share an item with a colleague; the "Partagé avec moi" page; the cross-organization test | SHARE-R1 to R9, R12, R13 | usable alone | feat/share-p1 | | open |
| SHARE-P2 | The "Mes actions" page | SHARE-R10, R11, R14 | usable alone | feat/share-p2 | | open |

### Why this cut

P1 is the complete sharing path with its protection tests. P2 is a second view on the same data and can be dropped alone.

## Test plan

| Requirement | Level(s) | Tests |
| --- | --- | --- |
| SHARE-R1 to R11 | integration | Filled when each PR is planned. Named cases: the colleague outside the meeting, the user of the other organization holding a meeting share, the recipient trying the transcript |
| SHARE-R12 to R14 | e2e | One journey, extended |

## Closing

Delivered in two PRs (SHARE-P1 and P2). Every requirement SHARE-R1 to R14 is delivered, and each has at least one test whose name starts with its ID, or lists it among the IDs it starts with.

Where the tests are, since the test plan above was written before the PRs:

- SHARE-R1 to R8: `api/test/sharing.integration.spec.ts`, with the unit tests of `isValidShareRecipient` (`api/src/features/sharing/item-share.spec.ts`) and `sharedItemOf` (`api/src/features/sharing/shared-item.spec.ts`).
- SHARE-R9: `ITEM_ROUTES` in `api/test/cross-organization-items.integration.spec.ts`, which holds `GET /api/shared-items` and `GET /api/my-actions`; its coverage test detects a documented response with an `items`, `actions` or `reviewState` property. Both item share routes are in `MEETING_ROUTES` (`api/test/meeting-isolation.integration.spec.ts`).
- SHARE-R10 and R11: `api/test/my-actions.integration.spec.ts`, with the unit tests of `myActionsOf` (`api/src/features/sharing/my-actions.spec.ts`).
- SHARE-R12 to R14: the browser journey of `e2e/sharing.spec.ts`, and the web unit tests of `shareCandidatesOf` and `sharedItemSourceOf`.

Choices made while building, the spec leaving them open:

- A new extraction keeps an item that has an item share, with the mark "a newer extraction exists", as if a human had touched it (EXT-D5).
- In `POST /api/items/:itemId/shares`, a missing or malformed `userId` answers `400 invalid_request`; a well-formed identifier of nobody answers `422 invalid_recipient`. Sharing again keeps the first sharer and date.
- The recipients of an item are listed by name; the shared items newest share first, rejected ones included with their state.
- `GET /api/my-actions` includes proposed actions (only rejected ones are left out), orders equal deadlines by meeting start, then item id, and gives `sharedBy` and `sharedAt` null for an action of one of the user's meetings even when it was also shared with them.
- The "Mes actions" page shows each action's deadline, its meeting's title and date, who shared it when it was shared, and a link to the meeting or the notice "Vous n'avez pas accès à cette transcription".

Left for later:

- The review findings kept for later in the review documents of SHARE-P1 and SHARE-P2 (among them: no paging of the two lists, the item identifier pipe and the owner resolution written in both the items and the sharing features).
- The journey relies on `e2e/extraction.spec.ts` having extracted its meeting first, and compares dates formatted in the test process and in the browser, so both run in the same time zone.
- The Test plan's integration row still says "Filled when each PR is planned": this section replaces it.
