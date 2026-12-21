# ADR 0013: Analytics as event read models, charts as shadcn charts

Status: accepted (December 2026). Supersedes [ADR 0008](0008-analytics-as-queries-and-svg-charts.md) for v2.

## Decision

The analytics service keeps its own read models (`analytics.listings`, `applications`, `stage_runs`, `ai_usage`),
filled only by consuming events, and computes every number in pure functions over those rows. The two facts that
can change after the events (a listing's pipeline, an outcome decision before release) are read from their owners
at request time. Charts are shadcn charts (Recharts) in `packages/ui/blocks/analytics.tsx`.

## Why

v1 ran SQL as the caller over one database. In v2 every service owns its schema, so a query across services would
either break that ownership or need a call per row. Read models keep analytics independent: a slow report never
touches another service's database, analytics can be down without affecting anything else, and redelivered events
change nothing because each fact keeps its first time. RLS on the read models gives managers their workspace's rows
and nothing else.

ADR 0008 chose hand-drawn SVG because every chart was single-series. The MVP design asks for a funnel, histograms
with a pass-mark line, a daily or weekly area chart and a radial, which the design system already specifies as shadcn
charts with the `chart-1` to `chart-5` tokens. Each chart still has a screen-reader table with the same numbers.

## Cost

Analytics depends on the event catalogue staying complete: a new fact needs an event field (`mode` on
`stage.started` and `recommendation` on decisions were added for this). Rebuilding the read models from scratch
would need an event replay. The analytics route, Recharts included, is about 136 kB gzipped; it is lazy-loaded, so
other pages don't pay for it.
