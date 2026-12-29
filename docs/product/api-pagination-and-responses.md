# API pagination and standard responses

How every service answers: one shape for an item, one for a list and one for an error. Built in six steps between
Dec 26 and 28, 2026 (PRs 109, 111, 114 and 117 to 120).

A single item is returned as it is, a list is always an object with `items`, and an error is always
`application/problem+json`. There is no `data` and `meta` wrapper (decided Dec 26, 2026).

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

`application/problem+json` ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)).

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
- `trace_id` finds the request in the logs.
- Extra facts such as `current_version` stay at the top level, as RFC 9457 allows, and are documented per operation.
- `429` also sends a `Retry-After` header.
- Each `code` has one status: `file_too_large` is `413`, `no_workspace` is `409`, wrong content is `422`, and `400` is for a
  malformed cursor or header.

### What stays outside

Event streams keep their own formats, because the AI SDK and the notification client define them; an error before the
stream starts is still a problem document. Health checks, the signing keys, `/api/inngest` and file uploads also stay as
they are.

## Which lists page

| Paging | Lists |
| --- | --- |
| Numbered | A listing's candidates and its outcome candidates |
| Cursor | Listings, the public job board, notifications, the admin app's users, organisations, listings, invites, audit log, enquiries and support requests, a person's support requests, a candidate's applications, a listing's versions, one service's failed jobs |
| Whole, with `next_cursor: null` | Observability services, the application overview, a candidate's latest five resumes |

- `GET /v1/listing/listings` and `GET /v1/admin/listings` take `ids`, up to 100, so a page can ask for the titles it shows.
- Reports, transcripts, conversations and question pools are one document, read whole.
- Two short lists stop without saying so: 100 team invites, and 200 listings on an organisation's page.

### The candidates board

| Endpoint | Used for |
| --- | --- |
| `GET /v1/application/listings/{id}/candidates?show=&q=&sort=&page=` | The table. Search, filters and sorts run in SQL. `ids` keeps only the people named, for the pipeline assistant's answers. `waiting` says how many "select all" would pick |
| `GET …/candidates/summary` | Counts for each filter, who is recommended, whether the listing is closed, the reply date |
| `GET …/candidates/queue` | Everyone waiting on the manager, in review order. Feeds "next candidate", "select all" and the closing dialog |

- Pages are numbered because the table shows "1 to 25 of 48", and scores change while people read, which breaks a cursor.
- One decision accepts up to 200 names, so the app sends a longer list in batches. If a later batch fails, the page lists
  who wasn't moved.
- The outcome report splits the same way: `GET /v1/outcome/listings/{id}/summary` and `…/candidates?page=`.
- Failed jobs: `GET /v1/admin/jobs` counts each service's (`failed`), and `…/jobs/{service}/failures` pages through them.
- A candidate's home page reads every application, 100 a request, so "Your turn" never misses a deadline on an older one.

### Between services

`/internal` lists follow the same shape. Two need care: `/internal/listings/{id}/snapshot` stays whole, because outcome
scores and the assistant need everyone, and `/internal/decisions` refuses more than 200 listings, so analytics asks in
batches.

## Keeping it that way

- `scripts/tests/test_api_document.py` reads the API document and fails on a bare array, a list without paging fields, or
  an operation that doesn't describe its errors.
- `scripts/tests/test_error_codes.py` fails when one `code` is raised with two statuses. `account_disabled` and
  `invite_cancelled` are allowed: signing in and an admin's action are different situations.
- The shared code is `hirevine_core/pagination.py`, and the service template has a paged list to copy.
