# Phase 9: contact support, invite links and password resets

Built Dec 24, 2026. Password reset, email verification and notification emails wait for a sending domain, so this phase
gives people another way to reach us (decided Dec 24, 2026). It also adds admin invite links, and a password reset
that an admin starts and the person finishes.

**Exit criterion: met.** `e2e/tests/support.spec.ts`: a manager asks for help, an admin answers from the inbox, and the
manager reads the answer from the notification; a visitor who can't sign in writes from the public site. `e2e/tests/invites.spec.ts`: an invite adds its listings
once, for its own address, and someone who forgot their password gets back in with a link from an admin.

> **Changed Dec 25, 2026:** the invite links described here only added listings. They were replaced by invites that start
> an organisation or join one, and are the only way to a hiring account. See
> [Organisations and invite-only access](mvp-organisations.md).

## What shipped

| Where | What people get |
| --- | --- |
| Manager and candidate apps | **Contact support** at the foot of the sidebar, and in the Account tab on phones. `/support` has the form and every past request; `/support/:id` is the conversation. "Contact us" on the plan limit opens it with the topic chosen |
| Sign-in pages | "Can't sign in? Contact support" opens the public form |
| Marketing site | `/contact`, a form for anyone. It gives a reference such as HV-1001 and says we reply by email |
| Admin app | **Support** with a count of open requests. An inbox filtered by status, sender and search, longest wait first. A request page with the conversation, who wrote and their account, a reply, a note only admins see, Resolve and Open again. The overview says when requests wait |
| Admin app, **Invites** | Make a link for one email address with 1 to 50 listings and 7, 14 or 30 days to use it; see which were used; cancel one |
| Manager app, `/invite` | Sign up with the invited address (or sign in) and the listings are added |
| Admin app, **Reset password** | On the Users page and beside a support request: makes a one-time link to send |
| Manager and candidate apps, `/reset-password` | The person chooses a new password with that link |
| Notifications | "Hirevine support replied", linking to the request |

**Statuses.** Open waits on Hirevine, answered waits on the person, resolved is closed. Writing on an answered or
resolved request opens it again. Writing again on an open one doesn't lose its place in the queue.

## How it works

- **It lives in the admin service**, with its own gateway prefixes: `/v1/support` for the people asking and
  `/v1/admin/support` for the inbox. The message, the status, the audit entry and the event commit in one
  transaction, and production needs no new Vercel project, database role or variables.
- **Two tables in the `admin` schema:** `support_requests` and `support_messages`. Row-level security limits a manager
  or candidate to their own requests and hides notes from them. Messages can't be edited.
- **Two events:** `support.replied` tells the person who asked, and `support.received` tells the admins who are signed in. Both carry IDs, never the words. Notification consumes them, and its stream refreshes an open conversation. The page still polls every 30 seconds in case the stream is down.
- **Audit log:** replies, notes, resolving and opening again, with the reference but not the text, because the log
  outlives the conversation. These actions don't ask for a reason, unlike the other admin actions: the conversation is
  the reason.
- **The public form** posts to the site's own address, and `next.config.ts` passes it to the gateway. `GATEWAY_URL`
  changes where; it isn't needed in production.
- **Erasure:** `user.deleted` deletes the person's requests and messages. A visitor's message has no account, so
  delete it by hand when they ask, until the MVP's retention purge.

## Replying to visitors

A visitor has no inbox and we can't send email yet. The request page opens the reply in the admin's own email app, and
**Record reply** saves what was sent. Nobody has checked a visitor's address: the page shows the account that uses it,
if there is one, and warns against changing an account on the message alone.

## Invite links

- The **plan service owns them** (`invite_links`). Using one adds a grant with source `invite_link` on top of the free
  plan's two listings, in the same transaction that marks it used, with the row locked. So it grants once.
- **It is tied to an address.** The admin service looks up the signed-in account's email in identity and passes it to
  plan; the browser never says whose invite it is. `/v1/invites` is the admin service's third gateway prefix, because
  that service can already call both. Plan needs no new address or key in production.
- An address that belongs to a candidate or an admin is refused when the invite is made, since it can't post listings.
- Someone with a manager account uses the same link: they sign in and press **Add listings**.
- `user.deleted` deletes the invites that person used. The grant stays with the workspace.

## Password resets

1. An admin presses **Reset password** and gives a reason. Identity makes a token that works once for 24 hours
   (`IDENTITY_PASSWORD_RESET_TTL_HOURS`) and replaces any earlier one.
2. The admin emails the link to the address on the account. That is what proves the person owns it, so it must not go
   anywhere else.
3. The person chooses a password. Every session ends, and a lockout from failed attempts is lifted.

The admin never sees or sets a password. Suspended accounts must be reinstated first, and admin accounts can't be
reset here. Emailed resets can use the same table when there is a domain.

**Both kinds of link** hold a random code after the `#`, which browsers don't send to servers. Only its hash is
stored, the audit log records that a link was made but not the code, and error reports drop it. That is why a link is
shown once and can't be looked up later.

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

| An invite is used, cancelled, expired or for someone else | The page says which, and links to support |
| Sign-up works but adding the listings fails | They are signed in, and the page offers **Add listings** again |
| A reset link is used twice or too late | The page says so and links to support |

## Tests

- `services/admin/tests/test_support.py`: replies and opening again, hidden notes, other people's requests, the public
  form and its limits, queue order and paging, the audit log, and erasure.
- `services/plan/tests`, `services/identity/tests` and `services/admin/tests/test_invites.py`: one grant under
  concurrency, dead links, other addresses, sessions ending, and codes kept out of the audit log.
- `services/notification/tests`: the reply reaches the person who asked, not their whole workspace.
- `e2e/tests/support.spec.ts` and `e2e/tests/invites.spec.ts` for the journeys, and the new pages in `e2e/tests/accessibility.spec.ts`.

Screenshots: [docs/screenshots/phase-9](../screenshots/phase-9).
