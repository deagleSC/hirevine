# Plan: API pagination and standard responses

Written Dec 26, 2026, from the code at `150ef3a`. **Status:** steps 1 to 4 of the [rollout](#rollout)
are built (Dec 26, 2026); the rest is not.

## Summary

The gateway exposes 131 documented operations across 13 services. Errors already share one format, and six lists already
page. This plan finishes both.

- **Pagination:** ten lists need it. Five hide older rows today without saying so. The candidates board and the outcome
  report send every candidate at once.
- **Format:** a single item is returned as it is, a list is always an object with `items`, and an error is always
  `application/problem+json`. **Decided by Supratik, Dec 26, 2026:** no `data` and `meta` wrapper.
- **Size:** 16 operations return a bare array and change shape. The other 102 JSON operations keep theirs, apart from the
  board and the outcome report, which are split.
- **Order:** apps learn to read both shapes first, then services change, then the old shape goes.

## What we found

| Response today | Operations |
| --- | --- |
| JSON | 118, of which 16 are bare arrays and 6 are cursor pages |
| `204`, no body | 10 |
| Event stream | 3: builder messages, pipeline assistant, notification stream |

Outside those 131 there are 43 `/internal` routes, three job routes shared by the services, and six public routes left out
of the API document: two local upload URLs, three for the voice agent and the signing keys.

### Faults to fix whatever else we do

| Fault | Where | Effect |
| --- | --- | --- |
| Lists stop at a fixed number and don't say so | Admin users, organisations and listings (50), admin invites (200), a person's support requests (100) | Older rows can only be found by search. Invites and support requests have no search |
| Cursor holds a time but no ID | `GET /v1/listing/listings`, `GET /v1/notification/notifications` | Rows with the same time can be skipped at a page edge |
| A very large number as the cursor gives a `500` | All six cursor pages share this parsing. We ran it on its own in a test app; `abc` correctly gives `400` | A bad link looks like an outage |
| Titles come from the first page of listings | Manager plan and analytics pages (25), admin AI usage (50) | Later listings show as "Listing" |
| The API document describes the wrong error | All 111 documented `422` responses show FastAPI's default, not ours. No other error is documented | The generated TypeScript types for errors are wrong |

## The standard

### One item

Return the item, with no wrapper. `200` for a read or a change, `201` when something is created, `202` when work continues
in the background, `204` when there is nothing to say.

```json
{ "id": "6f1c…", "title": "Backend engineer", "status": "published" }
```

### A list

Never a bare array. `items` is always there, and one of two kinds of paging sits beside it.

**Cursor**, for feeds and anything read newest first. `next_cursor` is `null` on the last page.

```json
{ "items": [], "next_cursor": "MTc2NjczMDAwMDAwMDAwMF82ZjFj" }
```

**Numbered**, for tables that show "1 to 25 of 48" and sort by columns that change.

```json
{ "items": [], "page": 2, "page_size": 25, "total": 48 }
```

- A short list that never pages uses the cursor form with `next_cursor: null`, so it can start paging later without
  changing shape.
- Requests use `?cursor=&limit=` or `?page=&page_size=`. The default is 25 and the most is 100. A larger number is
  refused with `422`, never cut quietly.
- Cursors are opaque. They hold the sort value and the ID, and every query orders by both. A malformed one gives `400
  bad_cursor`.
- Changing a filter or the sort starts again from the first page.
- Facts about the whole list, such as `unread` on notifications, may sit beside `items`.

### An error

Keep today's `application/problem+json` ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)) and close the gaps.

```json
{
  "type": "about:blank",
  "status": 409,
  "code": "version_conflict",
  "title": "Someone else changed this listing",
  "detail": "Load the latest version and try again.",
  "instance": "/v1/listing/listings/6f1c…/pipeline",
  "trace_id": "4bf92f35…",
  "current_version": 7
}
```

- Apps branch on `code`, never on the words. `title` is safe to show to a person.
- `trace_id` is new. The apps' `ApiError` already has a field for it, but nothing fills it.
- Extra facts such as `current_version` stay at the top level, as RFC 9457 allows, and are documented per operation.
- `429` also sends a `Retry-After` header. Today the wait is only in the body.

| Inconsistent today | Rule |
| --- | --- |
| `file_too_large` is `413` in three places and `422` in two | `413` |
| `no_workspace` is `409` in six places and `403` in one | `409` |
| An empty message is `400 empty_message` in one service and `422 empty_answer` in another | `422` when the content is wrong; `400` for a malformed cursor or header |
| `unauthorized` for voice agent tokens, `unauthenticated` everywhere else | `unauthenticated` |
| `not_ready` means both "not prepared yet" (`409`) and "database down" (`503`) | The health check uses `database_unavailable` |
| The admin service passes on another service's `code`, `title` and `detail` but drops its extra facts | Pass on all of them |
| The gateway's own `404` is a static file named `.json` | Serve it as `application/problem+json`, after checking Vercel allows it |

### What stays outside

Event streams keep their own formats, because the AI SDK and the notification client define them; an error before the
stream starts is still a problem document. Health checks, the signing keys, `/api/inngest` and file uploads also stay as
they are.

## Pagination, list by list

### Needs paging

| Endpoint | Today | Change | Priority |
| --- | --- | --- | --- |
| `GET /v1/application/listings/{id}/board` | Every candidate | Numbered; [see below](#the-candidates-board) | 1 |
| `GET /v1/outcome/listings/{id}` | Every candidate, inside the report | Numbered candidates in their own endpoint; the report keeps status, weights and counts | 1 |
| `GET /v1/admin/users` | Newest 50 | Cursor, by joined date | 1 |
| `GET /v1/admin/workspaces` | Newest 50 | Cursor, by created date | 1 |
| `GET /v1/admin/listings` | Newest 50 | Cursor, by published or created date | 1 |
| `GET /v1/admin/invites` | Newest 200 | Cursor, by created date | 2 |
| `GET /v1/support/requests` | Latest 100 | Cursor, by last activity | 2 |
| `GET /v1/application/applications/mine` | Everything | Cursor, by applied date, plus a `listing_id` filter | 2 |
| `GET /v1/listing/listings/{id}/versions` | Everything | Cursor, by version number | 3 |
| `GET /v1/admin/jobs` | Up to 200 failures for each service | Counts for each service, and a cursor list of one service's failures | 3 |

The `listing_id` filter matters: a job page reads all of a candidate's applications to find out whether they already
applied, and would miss one on page two.

### Already pages

| Endpoint | Change |
| --- | --- |
| `GET /v1/listing/listings`, `GET /v1/notification/notifications` | Add the ID to the cursor and the sort |
| `GET /v1/listing/public/listings`, `GET /v1/admin/audit`, `/admin/enquiries`, `/admin/support/requests` | Shared parsing and limits only |

The three admin lists allow `limit` up to 200 today. No app asks for more than 50, so lowering it to 100 is safe.

`GET /v1/listing/listings` and `GET /v1/admin/listings` also get an `ids` filter, up to 100, so the plan, analytics and AI
usage pages can ask for the titles they show instead of relying on the first page.

### Doesn't need paging

| Endpoint | Why |
| --- | --- |
| `GET /v1/admin/roadmap` and its four changes, `/admin/observability/services` | Small and shown whole. Return `items` with `next_cursor: null` |
| `GET /v1/application/overview` | One row per listing, limited by the plan. Same shape change |
| `GET /v1/screening/resumes/mine` | The latest five, on purpose. Same shape change |
| `GET /v1/plan/usage`, `/identity/team`, `/admin/workspaces/{id}` | One item holding short lists. Team invites stop at 100 and an organisation's listings at 200, so add a total to show when some are missing |
| Reports, transcripts, builder and support conversations, question pools | One document, read whole |
| `GET /v1/admin/ai-usage` | Up to 90 days of rows that the page adds up by task. Add them up in SQL instead |
| `GET /v1/analytics/*` | The response is small, but the service loads every application to build it. A speed task for roadmap item 7 |

### The candidates board

This is the largest piece. The browser holds every candidate and does the search, filters, seven sorts, counts, "select all"
and the review order itself. The default limit is 200 applicants a listing, but an admin can raise it to 100,000.

| New endpoint | Used for |
| --- | --- |
| `GET /v1/application/listings/{id}/candidates?show=&q=&sort=&page=` | The table. Search, filters and sorts move into SQL. `ids` keeps only the people named, for the pipeline assistant's answers. `waiting` says how many "select all" would pick |
| `GET …/candidates/summary` | Counts for each filter, who is recommended, whether the listing is closed, the reply date |
| `GET …/candidates/queue` | Everyone waiting on the manager, in review order, with only the name, stage, score and recommendation. Cursor paged, and narrowed by the table's `show` and `q`. Feeds "next candidate", "select all" and the closing dialog |

- Numbered pages suit it: the table already shows "1 to 25 of 48", and scores change while people read, which breaks a
  cursor.
- One decision accepts up to 200 names, so the app sends a longer list in batches. If a later batch fails, the page lists
  who wasn't moved.
- The pipeline assistant also reads the board and moves to the summary and `ids`.
- The outcome report splits the same way: `GET /v1/outcome/listings/{id}/summary` for its status, weights and counts, and
  `…/candidates?page=` for the table. A candidate's outcome says who is before and after them (`queue`).
- Failed jobs: `GET /v1/admin/jobs` counts each service's (`failed`), and `…/jobs/{service}/failures` pages through them.
- `/board`, the whole outcome report and the `failures` inside `/v1/admin/jobs` stay until the new screens are live, then go.
- Worth doing at once: the server searches every stage of every candidate again for each row. Grouping them first fixes
  that without changing the response.

### Between services

`/internal` lists follow the same shape. Admin lists only forward to identity and listing, so those internal routes page and
the admin service passes the cursor through. Two need care:

- `/internal/listings/{id}/snapshot` must stay whole, because outcome scores and the assistant need everyone.
- `/internal/decisions` ignored listings after the first 200. It refuses a longer request, and analytics asks in batches.

## Rollout

Every list with a bare array changes shape, and services and apps don't go live at the same instant. So the apps go first.

| Step | What ships | Done when |
| --- | --- | --- |
| 1. Shared code (built) | `hirevine_core/pagination.py` (cursor pages and limits; numbered pages come with step 5, which is the first to use them), a documented `Problem` model, `trace_id`, `Retry-After`. The two cursor faults and the board's grouping are fixed here | Two rows with the same time both appear across a page edge; a huge cursor gives `400`; the API document shows our error |
| 2. Tolerant readers (built) | The three apps, the admin service and `scripts/demo` accept an array or `{ items }`. The three copies of `unwrap` become one in `web-core` | Live in production before step 3 merges |
| 3. Bare arrays (built) | The 16 operations return `items`. Admin users, organisations, listings and invites, support requests, applications and versions page, with the "Show more" button the other lists use. Titles come from the new `ids` filter | No bare array is left in the API document; row 51 can be reached in admin users |
| 4. Error codes (built) | The table above, one service at a time | Each `code` has one status, except the cases listed below |
| 5. Candidates, outcome and failed jobs (built) | The new endpoints, then the screens once those are live: every project deploys at once, so in one release a screen could ask for an endpoint that isn't there yet | A listing with 1,000 candidates opens with 25 rows, and "select all" still reaches everyone waiting |
| 6. Clean up | Remove the array support from step 2, `/board` and the other answers step 5 replaced | A search for it finds nothing |

- **Pull requests:** step 2 is a small one that has to be live first. Steps 1 and 3 to 5 fit the project's rule of one main
  pull request, if it is merged step by step; otherwise each step is its own. Step 6 is small.
- **Open tabs:** one loaded before step 2 fails on the changed lists until it is reloaded. Leaving a few days between steps
  2 and 3 keeps that rare.
- **Going back:** steps 2 to 4 can be reverted alone. Step 5 keeps `/board` until its screens are proven.
- **Built differently in step 3:** a candidate's home page reads every application, 100 a request, because "Your turn" on
  one page would miss a deadline on an older one. The two limits on short lists (100 team invites, 200 listings on an
  organisation's page) still cut without saying so.
- **Database:** admin users and organisations need an index on their created date and ID. The others need the ID added to
  their sort; check each query plan before adding more.

### Keeping it that way

- `scripts/tests/test_api_document.py` reads the API document and fails on a bare array or a list without paging fields.
  It also fails on an operation that doesn't describe its errors.
- `scripts/tests/test_error_codes.py` fails when one `code` is raised with two statuses. `account_disabled` and `invite_cancelled` are allowed: signing
  in and an admin's action are different situations.
- The service template gets a paged list to copy, and the engineering design's API conventions link here.

## Risks

| Risk | What we do |
| --- | --- |
| Moving the board's filters and sorts to SQL changes who shows where | Compared on 600 made-up candidates: 84 combinations of filter, search and sort give the same people in the same order. `test_candidates.py` keeps checking it against `/board` |
| Bulk decisions miss people on other pages | "Select all" uses the queue, never the page on screen |
| Tests and scripts read arrays directly | The application, admin, listing and screening tests and `scripts/demo` change in step 3 |
