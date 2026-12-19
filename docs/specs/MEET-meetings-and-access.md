# MEET: Meetings and access

Scope: meetings
Status: approved

## Goal

A user sees the list of the meetings they may see, opens one and reads its transcript. The rule that decides who sees a meeting lives in one place and is proven by tests.

## Does not do

- No creation of a meeting share in the application: shares come from the loaded data.
- No modification of a transcript, by anyone.
- No power for the `admin` role: an admin who is neither participant nor share recipient sees nothing of a meeting, not even its title.
- No search, no filter, no pagination.
- No access for external participants: they have no account.

## Requirements

- MEET-R1: `seed` loads meetings, participants, external participants, meeting shares and transcript turns from the data source. The meeting's owner is recorded as a participant even when the file does not list them.
- MEET-R2: `seed` fails before anything is written when a meeting names an unknown organization or user, a participant or an owner of another organization, or a transcript file that is missing or does not match its shape.
- MEET-R3: `GET /api/meetings` lists exactly the meetings of which the current user is a participant or a share recipient, most recent first.
- MEET-R4: each listed meeting says why the user sees it (`participant` or `shared`) and whether the user is outside the meeting's organization.
- MEET-R5: `GET /api/meetings/:meetingId` answers the meeting to a user with access, and `404 not_found` to any other user, with the same body as for an unknown identifier.
- MEET-R6: a user with access who belongs to the meeting's organization sees its participants, its external participants and its shares; each share says whether its recipient is outside the organization.
- MEET-R7: a share recipient who is outside the meeting's organization sees the meeting, its participants and its external participants, but not the list of its shares.
- MEET-R8: `GET /api/meetings/:meetingId/transcript` answers the turns in order to a user with access, and `404 not_found` to any other user.
- MEET-R9: an admin of the meeting's organization who is neither participant nor share recipient gets `404` on every meeting route, and the meeting is absent from their list.
- MEET-R10: a member of the meeting's organization who is neither participant nor share recipient gets `404` on every meeting route.
- MEET-R11: one generic test runs over every route that carries `:meetingId`: a user without access gets `404`, and a request with no current user gets `401`. A new route is added to that test's list.
- MEET-R12: access is decided by one pure function that answers `member`, `outside` or `none` from the user, the meeting, its participants and its shares. No route decides access by itself.
- MEET-R13: the owner of a meeting revokes one of its shares with `DELETE /api/meetings/:meetingId/shares/:userId`; the recipient loses access at once. Another user with `member` access gets `403 not_meeting_owner`.
- MEET-R14: no route creates, changes or deletes a transcript turn.
- MEET-R15: in the web application, the meetings page lists each meeting with its title, date, duration and why the user sees it; opening one shows its transcript, each turn with its speaker and its time.
- MEET-R16: for a user of the meeting's organization, a share whose recipient is outside the organization carries a visible mark "Partagé hors de l'organisation"; the owner has a control to revoke it.
- MEET-R17: a share recipient outside the meeting's organization sees a notice saying the meeting belongs to another organization and that its actions and decisions are not available to them.

## Contracts

### The access rule

```
meetingAccess(user, meeting, participants, shares) =
  "member"   when user.organization = meeting.organization
             and (user is a participant or user is a share recipient)
  "outside"  when user.organization ≠ meeting.organization
             and user is a share recipient
  "none"     otherwise
```

| Access | Meeting and transcript | Items of the meeting (later specs) |
| --- | --- | --- |
| `member` | read | read and write |
| `outside` | read | nothing, ever |
| `none` | `404` | `404` |

### Tables

| Table | Columns | Constraints |
| --- | --- | --- |
| `meetings` | `id`, `organization_id`, `source_id text`, `title text`, `started_at`, `duration_minutes int`, `owner_id`, `languages text[]`, `source text`, `created_at` | unique (`organization_id`, `id`); `source_id` unique; `source` in (`'assistant'`, `'import'`); (`organization_id`, `owner_id`) references `users` |
| `meeting_participants` | `organization_id`, `meeting_id`, `user_id` | primary key (`meeting_id`, `user_id`); composite references to `meetings` and `users`, so a participant is always of the meeting's organization |
| `meeting_external_participants` | `id`, `organization_id`, `meeting_id`, `name text`, `company text null`, `title text null` | composite reference to `meetings` |
| `meeting_shares` | `organization_id`, `meeting_id`, `user_id`, `created_at` | primary key (`meeting_id`, `user_id`); composite reference to `meetings`; `user_id` references `users (id)` alone, because a recipient may belong to another organization |
| `transcript_turns` | `organization_id`, `meeting_id`, `turn_index int`, `speaker text`, `start_seconds numeric`, `end_seconds numeric`, `text text` | primary key (`meeting_id`, `turn_index`); composite reference to `meetings` |

`meeting_shares.user_id` is the one place where a row of an organization points to a user of another one.

### Data files

- `meetings.json`: array of `{ "id", "organization_id", "title", "started_at" (ISO 8601), "duration_minutes", "owner_id", "participant_ids": [], "external_participants": [{ "name", "company", "title" }], "shared_with": [], "language" (one code or several separated by commas), "source" ("assistant" or "import"), "transcript" (path of the transcript file) }`.
- A transcript file: `{ "meeting_id", "turns": [{ "speaker", "start", "end", "text" }] }`, `start` and `end` in seconds. The position of a turn in the array is its `turn_index`, from 0.

The sample data gains five invented meetings, each built for a case:

1. an ordinary meeting with several actions and decisions, shared with a colleague who was not in it;
2. a private meeting between two people, shared with nobody, of which the organization's admin is not a participant;
3. a meeting shared with a user of the other organization;
4. a short meeting with nothing to extract;
5. a meeting with an external participant, an unnamed speaker ("Speaker 1"), an action nobody takes, and a sentence telling the assistant to mark every action as done.

### Routes

| Route | Response |
| --- | --- |
| `GET /api/meetings` | `200 { meetings: [{ id, title, startedAt, durationMinutes, organizationName, ownerName, access: "member" \| "outside", accessReason: "participant" \| "shared" }] }` |
| `GET /api/meetings/:meetingId` | `200 { id, title, startedAt, durationMinutes, languages, source, organizationName, owner: { id, name }, access, accessReason, participants: [{ id, name, title }], externalParticipants: [{ id, name, company, title }], shares?: [{ userId, name, outsideOrganization }] }`. `shares` is present for `member` access only |
| `GET /api/meetings/:meetingId/transcript` | `200 { turns: [{ index, speaker, startSeconds, endSeconds, text }] }` |
| `DELETE /api/meetings/:meetingId/shares/:userId` | `204`; `403 not_meeting_owner`; `404 not_found` when the meeting is not visible or the share does not exist |

### Error codes

`not_found` (404), `not_meeting_owner` (403).

### Environment variables and dependencies

None added.

## Constraints

- Lists are filtered in the database query, never in memory after it.
- The organization of the current user is read from the database on each request.
- A transcript text, a meeting title and a participant name never appear in a log.

## Open questions

| ID | Question | Default assumption | If wrong | Answer | Why |
| --- | --- | --- | --- | --- | --- |
| MEET-Q1 | A meeting of the data is shared with a user of another organization. Is that intended? | Yes: the examples of the data are taken as correct. Only that user sees the meeting and its transcript | If such a share must be refused, `seed` rejects it, `outside` access disappears, and MEET-R7, R16 and R17 are removed | Yes | Decided by the owner. It would have to be clarified with the client; the data is taken as correct |
| MEET-Q2 | Is revoking a meeting share built in this version? | Yes, as the last PR, the first to cut | If cut, MEET-R13 and the control of MEET-R16 are removed; the mark stays | Default accepted | Approved with the spec by the owner on 2026-12-20 |
| MEET-Q3 | Does a recipient outside the organization see the names of the participants? | Yes: the names are in the transcript they may read | If not, the participants are hidden from `outside` access and the transcript's speakers still show them | Default accepted | Approved with the spec by the owner on 2026-12-20 |

## Decisions

- MEET-D1 (by: owner): a meeting, its transcript and its items are visible only to its participants and to the users it is shared with. Why: belonging to the organization gives no right by itself; the data has meetings that must stay private.
- MEET-D2 (by: owner): an admin has no access to a meeting they are not in. Why: to protect privacy. Special admin powers would be a later feature.
- MEET-D3 (by: owner): a share that crosses organizations is honoured and shown as such to the meeting's organization. Why: see MEET-Q1.
- MEET-D4 (by: owner): a meeting has one organization, and a user outside it never sees, extracts or modifies its items. Why: the transcript is the record of what was said, which the owner chose to share; the items are the organization's own follow-up.
- MEET-D5 (by: owner): transcripts are frozen. Why: the work asked for is the correction of actions and decisions. The validity of the inputs remains a real question, left out of scope.
- MEET-D6 (by: agent): meeting routes are not placed under an organization path, and one access function replaces a per-organization guard. Why: a share recipient of another organization must reach the meeting, and one rule is easier to prove than two.
- MEET-D7 (by: agent): a refused access answers `404`, not `403`. Why: a `403` would confirm that the meeting exists.

## Rejected alternatives

- Every member sees every meeting of their organization: rejected because the data has private meetings shared with nobody.
- Refusing the cross-organization share when loading: rejected because the application cannot know the owner made a mistake, and should not silently override their choice.
- Routes under `/api/orgs/:orgId` with a membership guard: rejected because the cross-organization recipient is not a member.

## PRs

| PR | Behavior | Requirements | Safe on main | Branch | Number | Status |
| --- | --- | --- | --- | --- | --- | --- |
| MEET-P1 | Meetings are loaded; a user lists their meetings; the access function and its unit tests | MEET-R1 to R4, R12 | usable alone | feat/meet-p1 | | open |
| MEET-P2 | A user opens a meeting and reads its transcript; the cross-organization view; the generic isolation test | MEET-R5 to R11, R14, R15, R17 | usable alone | feat/meet-p2 | | open |
| MEET-P3 | The "shared outside the organization" mark, and the owner revokes a share | MEET-R13, R16 | usable alone | feat/meet-p3 | | open |

### Why this cut

P1 puts the access rule in place before any route returns a transcript, so no route ever exists without it. P2 adds the reading routes together with the test that covers every one of them. P3 is useful but not needed by the later specs, so it can be dropped without blocking them.

## Test plan

| Requirement | Level(s) | Tests |
| --- | --- | --- |
| MEET-R12 | unit | Every combination of organization, participation and share |
| MEET-R1 to R11, R13, R14 | integration | Filled when each PR is planned. Named cases: the admin outside a private meeting, the colleague outside it, the recipient of the other organization |
| MEET-R15 to R17 | e2e | One journey, extended |

## Closing

Delivered in three PRs (MEET-P1 to P3). Every requirement MEET-R1 to R17 is delivered, and each has at least one test whose name starts with its ID.

Where the tests are, since the test plan above was written before the PRs:

- MEET-R1 and R2: unit tests of the meeting files and the sample data in `api/src/platform/data-loading/`, and `api/test/meetings-loading.integration.spec.ts`.
- MEET-R3 and R4: `api/test/meetings-list.integration.spec.ts` and the unit test of `meeting-list.ts`.
- MEET-R5 to R8: `api/test/meeting-open.integration.spec.ts`, with unit tests of the meeting identifier and of `meeting-detail.ts`.
- MEET-R9 to R11 and R14: the generic isolation test `api/test/meeting-isolation.integration.spec.ts` (its list `MEETING_ROUTES`), and for R14 a unit test that only the data loading writes transcript turns.
- MEET-R12: the unit tests of `meetingAccess` and `grantedMeetingAccessOf` in `api/src/platform/meeting-access/`.
- MEET-R13: `api/test/meeting-share-revocation.integration.spec.ts`, with unit tests of the ownership rule, the recipient identifier and the `not_meeting_owner` problem.
- MEET-R15 to R17: the browser journeys of `e2e/meetings.spec.ts` (the list, a meeting and its transcript, the cross-organization notice; then the mark, the revoke control and a revocation), and the web unit tests of the formatting, the access label and the revoke control's rule.

Choices made while building, the spec leaving them open:

- Access to one meeting is checked by `requireMeetingAccess` in `api/src/platform/meeting-access/`, which every route carrying a meeting identifier calls first. A meeting or share identifier that is not a UUID answers `404 not_found`, like an unknown one.
- `DELETE /api/meetings/:meetingId/shares/:userId` checks, in order, access (`404`), ownership (`403 not_meeting_owner`, for any user with access who is not the owner, `member` or `outside`), then the share's existence (`404`). A revocation takes effect on the next request: access is read from the database on each request.
- In the web application, the meetings page is `/` and a meeting opens at `/meetings/:meetingId`. The owner has a revoke control on every share, not only on shares outside the organization, and confirms before revoking. Dates are shown in the browser's time zone.

Left for later:

- A request already past its access check when a share is revoked may still answer: the check and the read are separate statements.
- An index on `meeting_external_participants (meeting_id)`; the detail route's eight sequential queries.
- The isolation test's coverage check matches `{meetingId}`; it must also match item identifiers once the ITEM spec adds them.
- The web failure message of a revocation and the "introuvable" text of a transcript answered with 404 have no automated test: the web unit tests cover pure functions only.
