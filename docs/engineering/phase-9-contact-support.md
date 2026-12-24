# Phase 9: contact support

Built Dec 24, 2026. Password reset, email verification and notification emails wait for a sending domain, so this phase
gives people another way to reach us (decided Dec 24, 2026). Admin invite links, the other half of Phase 9, are
not built yet.

**Exit criterion: met.** `e2e/tests/support.spec.ts`: a manager asks for help, an admin answers from the inbox, and the
manager reads the answer from the notification; a visitor who can't sign in writes from the public site.

## What shipped

| Where | What people get |
| --- | --- |
| Manager and candidate apps | **Contact support** at the foot of the sidebar, and in the Account tab on phones. `/support` has the form and every past request; `/support/:id` is the conversation. "Contact us" on the plan limit opens it with the topic chosen |
| Sign-in pages | "Can't sign in? Contact support" opens the public form |
| Marketing site | `/contact`, a form for anyone. It gives a reference such as HV-1001 and says we reply by email |
| Admin app | **Support** with a count of open requests. An inbox filtered by status, sender and search, longest wait first. A request page with the conversation, who wrote and their account, a reply, a note only admins see, Resolve and Open again. The overview says when requests wait |
| Notifications | "Hirevine support replied", linking to the request |

**Statuses.** Open waits on Hirevine, answered waits on the person, resolved is closed. Writing on an answered or
resolved request opens it again. Writing again on an open one doesn't lose its place in the queue.

## How it works

- **It lives in the admin service**, which now owns two gateway prefixes: `/v1/support` for the people asking and
  `/v1/admin/support` for the inbox. The message, the status, the audit entry and the event commit in one
  transaction, and production needs no new Vercel project, database role or variables.
- **Two tables in the `admin` schema:** `support_requests` and `support_messages`. Row-level security limits a manager
  or candidate to their own requests and hides notes from them. Messages can't be edited.
- **One event:** `support.replied` carries the request and user IDs, never the words. Notification consumes it.
- **Audit log:** replies, notes, resolving and opening again, with the reference but not the text, because the log
  outlives the conversation. These actions don't ask for a reason, unlike the other admin actions: the conversation is
  the reason.
- **The public form** posts to the site's own address, and `next.config.ts` passes it to the gateway. `GATEWAY_URL`
  changes where; it isn't needed in production.
- **Erasure:** `user.deleted` deletes the person's requests and messages. A visitor's message has no account, so
  delete it by hand when they ask, until the retention purge in Phase 10.

## Replying to visitors

A visitor has no inbox and we can't send email yet. The request page opens the reply in the admin's own email app, and
**Record reply** saves what was sent. Nobody has checked a visitor's address: the page shows the account that uses it,
if there is one, and warns against changing an account on the message alone.

**Forgotten passwords** still need a reset by hand. This phase brings the request to us; it adds no reset button.

## Limits

| Limit | Value |
| --- | --- |
| New requests, signed in | 10 an hour per person |
| Messages on requests | 30 an hour per person |
| Public form | 20 an hour per network address, 5 a day per email address |
| Message length | 4,000 characters |

## What happens when something fails

| Failure | What happens |
| --- | --- |
| Sending fails | The text stays in the form with the reason. The public form also gives our email address |
| The identity service is down | The request is saved without a name; the inbox looks the account up when it's opened |
| The event can't be sent | The outbox retries it; the reply is on the request page meanwhile |

## Tests

- `services/admin/tests/test_support.py`: replies and opening again, hidden notes, other people's requests, the public
  form and its limits, queue order and paging, the audit log, and erasure.
- `services/notification/tests`: the reply reaches the person who asked, not their whole workspace.
- `e2e/tests/support.spec.ts` for the journeys, and the new pages in `e2e/tests/accessibility.spec.ts`.

Screenshots: [docs/screenshots/phase-9](../screenshots/phase-9).
