# ITEM: Review and correction of actions and decisions

Scope: items
Status: approved

## Goal

A user reads the actions and decisions of a meeting next to the transcript lines they come from, corrects them, validates or rejects them, and adds the ones the extraction missed.

## Does not do

- No history of the modifications: an item keeps who edited it last and when, nothing more.
- No notification when an item changes.
- No status on a decision (in force, cancelled), no way to hide a decision.
- No "who checks" on an action, no importance.
- No protection against two people editing at once: the last write wins.
- No deletion: an item that is wrong is rejected and kept.
- No editing by a share recipient of another organization, or by the recipient of an item share.

## Requirements

- ITEM-R1: `PATCH /api/items/:itemId` by a user with `member` access to the item's meeting changes the fields sent and answers the item. Any other user gets `404`.
- ITEM-R2: every `PATCH` records who made it and when, and marks the item as touched by a human.
- ITEM-R3: the text of an item is 1 to 2000 characters; otherwise `400 invalid_request`.
- ITEM-R4: the owner of an item is set to a user of the meeting's organization, to an external participant of that meeting, or to a free name of 1 to 200 characters. Anything else answers `422 invalid_owner`.
- ITEM-R5: setting the owner removes the mark "owner chosen by default".
- ITEM-R6: the review state is set to `proposed`, `validated` or `rejected`, from any state.
- ITEM-R7: setting the review state to `validated` removes the marks "owner chosen by default" and "a newer extraction exists".
- ITEM-R8: `dueText`, `dueDate` and `actionStatus` are accepted on an action only; on a decision they answer `422 not_an_action`.
- ITEM-R9: `actionStatus` is `open`, `done` or `dropped`.
- ITEM-R10: `POST /api/meetings/:meetingId/items` by a user with `member` access creates an item with origin `human` and review state `validated`. Its owner is required. Its source turns are optional and must exist in the transcript.
- ITEM-R11: a rejected item is still returned by `GET /api/meetings/:meetingId/items`, with its state.
- ITEM-R12: two `PATCH` on the same item both succeed; the second one's fields win.
- ITEM-R13: `GET /api/colleagues` answers the users of the current user's organization, for the owner picker.
- ITEM-R14: in the web application, each item shows the transcript lines it comes from; choosing one scrolls the transcript to that turn and highlights it.
- ITEM-R15: an item in state `proposed` carries a visible mark "À valider", and its origin (extraction or ajout manuel) is shown.
- ITEM-R16: an item whose owner was chosen by default shows "Responsable attribué par défaut" until it is validated or its owner is set.
- ITEM-R17: an item kept through a newer extraction shows "Une extraction plus récente existe" until it is validated.
- ITEM-R18: a user edits the text, the owner and, for an action, the deadline and the status, and validates or rejects, without leaving the meeting page.
- ITEM-R19: rejected items are hidden by default, and shown by a control "Afficher les rejetés".
- ITEM-R20: a form adds an action or a decision by hand, with its owner.
- ITEM-R21: a user with `outside` access sees none of these controls and no item.

## Contracts

### Tables

No new table. The `items` and `item_sources` tables of the EXT spec are used as they are.

### Routes

| Route | Request | Response |
| --- | --- | --- |
| `PATCH /api/items/:itemId` | Any of `{ text, owner, dueText, dueDate, actionStatus, reviewState }`. `owner` is `{ userId }`, `{ externalParticipantId }` or `{ name }`. `dueText` and `dueDate` accept `null` | `200 Item`; `400 invalid_request`; `404 not_found`; `422 invalid_owner`; `422 not_an_action` |
| `POST /api/meetings/:meetingId/items` | `{ type, text, owner, dueText?, dueDate?, sourceTurns? }` | `201 Item`; same errors, plus `422 invalid_source_turn` |
| `GET /api/colleagues` | — | `200 { users: [{ id, name, title }] }` |

`Item` is the shape defined in the EXT spec.

### Error codes

`invalid_owner` (422), `not_an_action` (422), `invalid_source_turn` (422).

### Environment variables and dependencies

None added.

## Constraints

- The rules "what a PATCH may change on which type" and "which marks a change removes" are one pure function from the current item and the request to the new item or an error.
- An item is reached through its meeting's access rule: the route loads the item, then asks the access function about its meeting.
- The database refuses an item with no owner.

## Open questions

| ID | Question | Default assumption | If wrong | Answer | Why |
| --- | --- | --- | --- | --- | --- |
| ITEM-Q1 | An item added by hand needs an owner, and is created already validated | Yes: the person adding it knows who owns it, and it needs no second look | If the meeting's owner must be the default here too, the owner becomes optional and the item is created `proposed` | Default accepted | Approved with the spec by the owner on 2026-12-20 |
| ITEM-Q2 | Any user with `member` access may edit any item of the meeting, including one owned by someone else | Yes: participants and the people the meeting is shared with supervise it together | If only the item's owner and the meeting's owner may edit, add that check to the pure function and to the controls | Default accepted | Approved with the spec by the owner on 2026-12-20 |
| ITEM-Q3 | `GET /api/colleagues` shows every user of one's organization to every member | Yes: an owner or a share recipient must be picked among colleagues | If the directory must be narrower, restrict it to the meeting's participants and share recipients | Default accepted | Approved with the spec by the owner on 2026-12-20 |

## Decisions

- ITEM-D1 (by: owner): an item is `proposed`, `validated` or `rejected`, and keeps its origin. No confidence level. Why: a human validation is needed because a transcript lacks context and contains errors.
- ITEM-D2 (by: owner): an item points to the transcript lines it comes from; a user with access to the transcript follows the link. Why: nobody trusts an action three weeks later without its source.
- ITEM-D3 (by: owner): no history of modifications, no notification, no status on a decision in this version. Why: left for later versions.
- ITEM-D4 (by: owner): the last write wins. Why: enough for a first version.
- ITEM-D5 (by: owner): participants and the people a meeting is shared with, inside its organization, may all correct, validate, reject and add. Why: a meeting is shared with them because they supervise these things.

## Rejected alternatives

- Deleting a wrong item: rejected because a rejected item tells the next extraction's reader what was already judged wrong.
- An "arbiter" role for items with no owner: rejected in favour of the meeting's owner as default.

## PRs

| PR | Behavior | Requirements | Safe on main | Branch | Number | Status |
| --- | --- | --- | --- | --- | --- | --- |
| ITEM-P1 | Items shown with their transcript lines; edit the text and the owner; validate and reject; the marks | ITEM-R1 to R7, R11 to R19, R21 | usable alone | feat/item-p1 | | open |
| ITEM-P2 | Deadline and status of an action; adding an item by hand | ITEM-R8 to R10, R20 | usable alone | | | todo |

### Why this cut

P1 is the smallest complete answer to "review and correct". P2 adds what only actions have, and the manual addition, and can be dropped without breaking P1.

## Test plan

| Requirement | Level(s) | Tests |
| --- | --- | --- |
| ITEM-R3 to R9 | unit | The pure function of changes, every field and every mark |
| ITEM-R1, R2, R10 to R13 | integration | Filled when each PR is planned. Every route is added to the generic isolation test |
| ITEM-R14 to R21 | e2e | One journey, extended |

## Closing
