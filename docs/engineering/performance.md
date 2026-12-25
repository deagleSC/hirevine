# Performance

How fast Hirevine is, measured the same way each time, so a change can be compared with the last run.

```bash
pnpm speed -- --target production --out result.json   # the live sites, signed out
pnpm speed -- --out result.json                       # a local stack with built apps
```

A local run needs the backend, and the apps built and served rather than in dev mode: `pnpm turbo run build --filter=./apps/*`,
then `preview` for the three apps and `start` for marketing. Build marketing with `GATEWAY_URL`, `NEXT_PUBLIC_MANAGER_URL`
and `NEXT_PUBLIC_CANDIDATE_URL` set to your local addresses, because a production build points to the live ones. Set
`SPEED_EMAIL` and `SPEED_PASSWORD` to a manager with listings (`pnpm seed:demo` prints one) to time real queries.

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

1. Cold starts, beginning with assessment, builder and screening.
2. The candidate and manager apps' first download, by loading heavy screens only when they are opened.
3. The job board on a phone, which starts closest to its limit.

Applying to a job and interview replies are measured under load by `pnpm load-test`; the last result is in
[Phase 8](phase-8-analytics-and-demo.md).
