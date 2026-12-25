# MVP: organisations and invite-only access

Built Dec 25, 2026. Hiring teams join by invitation, as an organisation with its own admins and members. Candidates
still sign up themselves. It replaces the invite links from [Phase 9](phase-9-contact-support.md), which only added
listings.

**Done when: met.** `e2e/tests/invites.spec.ts` and the service tests check that nobody can create a hiring account
without an invite, a member is refused every team action, an enquiry never shows in the support inbox, a removed person
is signed out, and an organisation always keeps an admin.

## What people get

| Where | What |
| --- | --- |
| Marketing site, `/hiring-teams#contact` | **Contact us:** name, work email, company, team size and message. It replaces "Try the preview" everywhere |
| Admin app, **Enquiries** | Those messages, apart from support requests, filtered by new, contacted, invited and closed, with notes and **Invite them** |
| Admin app, **Invites** | Name an organisation, set how many listings it may publish, and make a link for its first admin |
| Admin app, **Organisations** | What was Workspaces. Each one lists its people, with a password reset for when none of its admins can sign in |
| Manager app, `/sign-up` | Opens only from an invite's link. Without one, or with a dead one, it says why and links to Contact us |
| Manager app, **Team** (admins only) | Invite people, change roles, send password links, remove people, rename the organisation |

## Roles

| | Member | Admin |
| --- | --- | --- |
| Listings, candidates, decisions, outcomes, analytics | Yes | Yes |
| Invite and remove people, change roles, make password links | No | Yes |
| Rename the organisation | No | Yes |

The person who had a workspace became its admin. In code and in the database an organisation is still a `workspace`.

## How it works

- **Identity owns invites** (`invites`), because it opens the accounts. An invite either starts an organisation (it has a
  name and a listing allowance) or joins one. Signing up locks the invite's row, so a link works once.
- **The server refuses** a hiring sign-up without a live invite. The email comes from the invite, not from the form.
- **Listings:** `workspace.created` carries the allowance and who granted it, and plan tops the free plan up to it.
- **Team actions check membership in the database**, not in the access token, so a demoted admin loses them at once.
- **Removing someone** ends their sessions. An access token already issued lasts at most 15 minutes. Their listings,
  notes and decisions stay. They can be invited again.
- **The last admin** can't be demoted or removed.
- **Every change is logged:** identity publishes `organisation.changed`, and the admin service adds it to the audit log
  with who did it.
- **One address, one organisation.** An address with a candidate or admin account can't be invited.
- **Links** hold a random code after the `#`, which browsers don't send to servers. Only its hash is stored, so a link is
  shown once. Hirevine's invites last 7, 14 or 30 days; a team's last 14.

## Enquiries

They live in the admin service (`enquiries`, `enquiry_notes`), and only Hirevine admins can read them.
`POST /v1/enquiries` is public: 20 an hour per network address and 5 a day per email address. The marketing site posts to
its own address and `next.config.ts` passes it on.

## When something fails

| Failure | What happens |
| --- | --- |
| A link is used, cancelled, expired or made up | The page says which, and links to Contact us |
| A link is opened while signed in | It names both accounts and offers to sign out |
| Someone whose organisation removed them signs in | "You're no longer part of an organisation on Hirevine" |
| The enquiry can't be sent | What they typed stays, with our email address |

## Deploying it

The migrations run on merge. They turn owners into admins, and drop plan's `invite_links`, which was empty in production.
There are no new variables, services or gateway projects.

## Also in this change

- The landing page fits the window without scrolling from 1024 × 768 and 1280 × 720 up to 1920 × 1080.
- The hiring teams page opens with a job description turning into a five-stage pipeline.
- `pnpm speed` and the [first baseline](performance.md).
- Outcome's AI budget check was refused by plan, so it always went ahead. Plan now answers it.
