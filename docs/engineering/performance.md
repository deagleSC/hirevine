# Performance

How fast Hirevine is, measured the same way each time, so a change can be compared with the last run.

```bash
pnpm speed -- --target production --out result.json   # the live sites, signed out
pnpm speed -- --out result.json                       # a local stack with built apps
pnpm speed -- --only script --check                   # after pnpm build: fails when an app's first script is too big
```

A local run needs the backend, and the apps built and served rather than in dev mode: `pnpm turbo run build --filter=./apps/*`,
then `preview` for the three apps and `start` for marketing. Build marketing with `GATEWAY_URL`, `NEXT_PUBLIC_MANAGER_URL`
and `NEXT_PUBLIC_CANDIDATE_URL` set to your local addresses, because a production build points to the live ones. Set
`SPEED_EMAIL` and `SPEED_PASSWORD` to a manager with listings (`pnpm seed:demo` prints one) to time real queries.

## Limits

`--check` fails when something is over `LIMITS` in `e2e/speed.mjs`.

| Checked | When | Limit |
| --- | --- | --- |
| First script, compressed | Every pull request, in the `web` job | 250 KB for each app, 265 KB for marketing's heaviest page |
| Main content on a mid-range phone | Every night on the live sites (`speed.yml`) | 2,500 ms |
| First request after a quiet spell | Every night on the live services | 4,000 ms. The target is 3,000 ms, and one night's figure varies by about half a second |

The nightly run shows on the admin app's observability page under "Checks and releases", and counts as a problem there
when it fails. Its figures are on the run's own page on GitHub.

## Changes, Dec 26, 2026

**Heavy screens load when they are opened.** In the candidate app: the interview, which carries the voice library, the
assessment, the take-home, applying, and the text renderer on a job's page. In the manager app: the candidate chat inside
its panel. Before and after, from local builds ([results](benchmarks/2026-12-26-local-split.json)):

| | Before | After |
| --- | --- | --- |
| Candidate, first script | 571 KB | 231 KB |
| Manager, first script | 441 KB | 237 KB |
| Candidate sign-in, main content | 1,240 ms | 824 ms |
| Job board, main content | 1,656 ms | 1,244 ms |
| Manager sign-in, main content | 1,116 ms | 832 ms |

**The slowest first requests were too large to precompile.** Assessment, builder and screening each carried 427 MB,
because PyMuPDF 2 installs a page-layout model we don't use. Staying on PyMuPDF 1 brought them to 221 MB, but the first
request still took 7 seconds ([results](benchmarks/2026-12-26-production-after.json)). Vercel compiles a service's Python
at build time only while the package stays under 220 MB. Above that it says nothing, and every cold start compiles
hundreds of files again. Two more changes fix it:

- **40 MB less in those three.** We leave out `zstandard` (23 MB), which only compresses LangSmith traces we don't send,
  and `uvloop` with `httptools` (17 MB), a faster event loop that our database-bound requests don't need. Vercel adds
  those two back unless `VERCEL_PYTHON_DISABLE_ASGI_ACCELERATORS` is set, which each service's `vercel.json` does.
- **LangChain and LangGraph load on the first model call**, in all five AI services. They now start in 0.6 seconds
  locally instead of 1.0, the same as a service without AI. `libs/hirevine_ai/tests/test_startup.py` keeps it that way.

| Built with Vercel's own Python builder | Packages and code | Compiled Python included |
| --- | --- | --- |
| Before | 221 MB | None |
| After | 180 MB | 40 MB |

First request on the live services after 30 minutes without traffic
([before](benchmarks/2026-12-26-production-after.json), [after](benchmarks/2026-12-26-production-precompiled.json)), one
request each:

| Service | Before | After |
| --- | --- | --- |
| Assessment | 6.9 s | 2.9 s |
| Builder | 7.0 s | 3.2 s |
| Screening | 6.7 s | 3.5 s |
| Outcome | 3.8 s | 2.9 s |
| Interview | 3.7 s | 3.1 s |
| The rest | 2.5 to 2.9 s | 2.4 to 2.9 s |

After adding a dependency to one of these services, look for "Compiling Python bytecode" in its Vercel build log. If it is
missing, the service is over the limit again.

## Baseline, Dec 25, 2026

Taken before any of the MVP's animation in the apps. The full results are in [benchmarks](benchmarks).

### Pages

Largest contentful paint on a mid-range phone over 4G: Chromium with the CPU slowed 4 times and the network held to
9 Mbps with 165 ms added. The median of 3 fresh visits, in milliseconds. The target is under 2,500.

| Page | Production | Local, with this phase's changes |
| --- | --- | --- |
| Marketing home | 640 | 472 |
| For hiring teams | 1,024 | 536 |
| For jobseekers | 1,304 | 984 |
| Manager sign-in | 1,328 | 1,124 |
| Candidate sign-in | 1,416 | 1,248 |
| Job board | 2,296 | 1,696 |
| Admin sign-in | 996 | 828 |

Every page meets the target. The job board is closest to it.

### With motion in the apps and on the site

The same local run after the MVP's animation was added, on Dec 25, 2026
([results](benchmarks/2026-12-25-local-motion.json)). No page is slower beyond the difference between runs, and the first
JavaScript grew by 1 KB at most. A first attempt faded in the first page too and cost about 190 ms on sign-in and the job
board, so pages now start to move only after the first click or key press.

| Page | Before | With motion |
| --- | --- | --- |
| Marketing home | 472 | 480 |
| For hiring teams | 536 | 552 |
| For jobseekers | 984 | 1,016 |
| Manager sign-in | 1,124 | 1,116 |
| Candidate sign-in | 1,248 | 1,240 |
| Job board | 1,696 | 1,656 |
| Admin sign-in | 828 | 840 |

### First JavaScript download

Compressed, from the local build. The target is under 250 KB.

| App | First screen | Everything |
| --- | --- | --- |
| Manager | 441 KB | 880 KB |
| Candidate | 571 KB | 723 KB |
| Admin | 232 KB | 382 KB |

### Requests

| | Production, signed out | Local, signed in |
| --- | --- | --- |
| Median, by service | 272 to 308 ms | 3 to 20 ms |
| 95th percentile, by service | 293 to 645 ms | 3 to 24 ms |
| First request after a quiet spell | 0.4 to 8.2 s | not applicable |

- **Cold starts are the main problem.** The first request took about 8 s in assessment and builder, 7 s in screening,
  4 s in interview and about 3 s in most others.
- Production times include the distance from the machine that measured them, so compare them only with runs from the
  same place. They are signed out, so they don't reach the database. Local times do.
- Builder, screening and interview have no page-load request to time, so the run asks for something that isn't there.

## What to fix first

1. The slowest queries, once there is real data to find them with.

Applying to a job and interview replies are measured under load by `pnpm load-test`; the last result is in
[Phase 8](phase-8-analytics-and-demo.md).
