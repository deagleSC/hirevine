import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Building2, Coins, Mic, Sparkles, UserRound } from "lucide-react";
import { useId, useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { DayLine, shortDay, SpreadRadar } from "@hirevine/ui/blocks/analytics";
import { Button } from "@hirevine/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { ReasonDialog } from "@hirevine/ui/blocks/reason-dialog";
import { Section } from "@hirevine/ui/blocks/section";
import { FigureStrip, StatCard } from "@hirevine/ui/blocks/stat-card";
import { TableCard } from "@hirevine/ui/blocks/table-card";
import { TablePager } from "@hirevine/ui/blocks/table-pager";
import { Toggle } from "@hirevine/ui/blocks/toggle";
import { pct } from "@hirevine/ui/lib/format";
import { done, unwrap, unwrapList } from "@hirevine/web-core";
import { usePageParam, useTitles } from "@hirevine/web-core/pages";

import { api } from "../api";
import { AdminShell } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { change, costByDay, costByFeature, lastDays } from "../lib/features";
import { dateTime, inr, tokens } from "../lib/format";

const DAYS = [1, 7, 14, 30];

function PlatformBudget({ current }: { current: number }) {
  const id = useId();
  const queryClient = useQueryClient();
  const [limit, setLimit] = useState(String(current));
  const save = useMutation({
    mutationFn: (reason: string) => done(api.POST("/v1/admin/ai-budget", { body: { limit_inr: Number(limit), reason } })),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["ai-usage"] }),
  });
  const n = Number(limit);
  return (
    <ReasonDialog
      trigger={<Button variant="outline">Change platform budget</Button>}
      title="Change the platform's daily AI budget"
      description="The maximum cost of all AI work on Hirevine in a day. Once it is reached, new AI work resumes at midnight IST."
      confirmLabel="Save budget"
      disabled={limit.trim() === "" || !Number.isFinite(n) || n < 0 || n > 1_000_000}
      onConfirm={(r) => save.mutateAsync(r)}
    >
      <Field>
        <FieldLabel htmlFor={id}>Rupees per day</FieldLabel>
        <Input id={id} type="number" min={0} max={1_000_000} step={10} value={limit} onChange={(e) => setLimit(e.target.value)} />
        <FieldDescription>Each organisation also has its own daily budget.</FieldDescription>
      </Field>
    </ReasonDialog>
  );
}

const SIZE = 10;

/** AI and voice cost per candidate (Phase 8), from the analytics service: what each listing's candidates cost. */
function CostPerCandidate({ days }: { days: number }) {
  const cost = useQuery({
    queryKey: ["ai-cost", days],
    queryFn: () => unwrap(api.GET("/v1/admin/ai-cost", { params: { query: { days } } })),
  });
  const c = cost.data;
  const [at, go] = usePageParam(days, "costs");
  const page = Math.min(at, Math.max(1, Math.ceil((c?.listings.length ?? 0) / SIZE)));
  const titles = useTitles(c?.listings.flatMap((l) => l.listing_id ?? []), (ids) => unwrapList(api.GET("/v1/admin/listings", { params: { query: { ids } } })));
  return (
    <>
      <QueryState isPending={cost.isPending} error={cost.error} label="cost per candidate" />
      {c ? (
        <>
          <FigureStrip>
            <StatCard label="Per candidate" icon={UserRound} value={c.cost_per_candidate_inr == null ? "–" : inr(c.cost_per_candidate_inr)}
              hint={`AI and voice, over ${c.candidates} candidate${c.candidates === 1 ? "" : "s"}`} />
            <StatCard label="AI" icon={Sparkles} value={inr(c.ai_cost_inr)} hint="Based on the model prices used for budgets" />
            <StatCard label="Voice" icon={Mic} value={inr(c.voice_cost_inr)}
              hint={`${c.voice_minutes} minutes at ${inr(c.voice_price_inr_per_minute)} a minute`} />
          </FigureStrip>
          <Section title="Cost per candidate" description="AI work and voice minutes for each listing, divided by everyone who applied.">
            {c.listings.length ? (
              <TableCard className="flex-none" foot={c.listings.length > SIZE ? <TablePager page={page} pageSize={SIZE} total={c.listings.length} onPage={go} label="Pages of costs" /> : null}><Table fill>
                <TableHeader>
                  <TableRow>
                    <TableHead>Listing</TableHead>
                    <TableHead className="text-right">Candidates</TableHead>
                    <TableHead className="text-right">AI</TableHead>
                    <TableHead className="text-right">Voice</TableHead>
                    <TableHead className="text-right">Per candidate</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {c.listings.slice((page - 1) * SIZE, page * SIZE).map((l) => (
                    <TableRow key={l.listing_id ?? "unassigned"}>
                      <TableCell>
                        {l.listing_id ? (titles[l.listing_id] ?? "Listing") : <span className="text-muted-foreground">Not tied to a listing</span>}
                        {l.workspace_id ? (
                          <Link to="/workspaces/$workspaceId" params={{ workspaceId: l.workspace_id }} className="ml-2 text-sm text-link hover:opacity-80">
                            Organisation
                          </Link>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{l.candidates}</TableCell>
                      <TableCell className="text-right tabular-nums">{inr(l.ai_cost_inr)}</TableCell>
                      <TableCell className="text-right tabular-nums">{l.voice_minutes ? `${inr(l.voice_cost_inr)} (${l.voice_minutes} min)` : "–"}</TableCell>
                      <TableCell className="text-right tabular-nums">{l.cost_per_candidate_inr == null ? "–" : inr(l.cost_per_candidate_inr)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table></TableCard>
            ) : (
              <Nothing title="No candidate costs in this period" description="Costs appear here once candidates apply and their stages are scored." />
            )}
          </Section>
        </>
      ) : null}
    </>
  );
}

/** What each feature cost, against the period before it: the shape as a radar, the numbers in a table. */
function CostByFeature({ usage: u, days, onDays }: { usage: Schemas["AdminAiUsage"]; days: number; onDays: (days: number) => void }) {
  const today = u.today.day;
  const rows = costByFeature(u.rows, today, days);
  const total = rows.reduce((n, r) => ({ value: n.value + r.value, previous: n.previous + r.previous }), { value: 0, previous: 0 });
  const [first] = lastDays(today, days);
  const now = days === 1 ? "Today" : `Last ${days} days`;
  const before = days === 1 ? "Yesterday" : `Previous ${days} days`;
  return (
    <section aria-labelledby="by-feature" className="flex flex-col gap-4 panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="by-feature" className="type-section">Cost by feature</h2>
          <p className="text-sm text-muted-foreground">
            {days === 1 ? "Today so far, compared with all of yesterday." : `${shortDay(first!)} to ${shortDay(today)}, compared with the ${days} days before.`}
          </p>
        </div>
        <Toggle label="Period" value={String(days)} onChange={(d) => onDays(Number(d))} options={DAYS.map((d) => ({ value: String(d), label: d === 1 ? "Today" : `${d} days` }))} />
      </div>
      {total.value || total.previous ? (
        <div className="grid items-center gap-6 lg:grid-cols-2">
          <SpreadRadar rows={rows} now={now} before={before} format={inr} />
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Feature</TableHead>
                <TableHead className="text-right">Cost</TableHead>
                <TableHead className="text-right">Share</TableHead>
                <TableHead className="text-right">Change</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.label}>
                  <TableCell>{r.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{inr(r.value)}</TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums">{pct(total.value ? r.value / total.value : 0)}</TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums">{change(r.value, r.previous)}</TableCell>
                </TableRow>
              ))}
              <TableRow className="font-semibold">
                <TableCell>Total</TableCell>
                <TableCell className="text-right tabular-nums">{inr(total.value)}</TableCell>
                <TableCell />
                <TableCell className="text-right tabular-nums">{change(total.value, total.previous)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      ) : (
        <Nothing title="No AI work in this period" description="Listing drafts, resume scoring and other AI tasks appear here as they run." />
      )}
    </section>
  );
}

export function AiUsagePage() {
  const [days, setDays] = useState<number>(14);
  const usage = useQuery({
    queryKey: ["ai-usage", days],
    placeholderData: keepPreviousData,
    // Twice the period, to compare it with the one before.
    queryFn: () => unwrap(api.GET("/v1/admin/ai-usage", { params: { query: { days: days * 2 } } })),
  });
  const u = usage.data;
  const from = u ? lastDays(u.today.day, days)[0]! : "";
  // By task and model across the period, most expensive first.
  const byTask = Object.values(
    (u?.rows ?? []).filter((r) => r.day >= from).reduce<Record<string, { task: string; model: string; service: string; calls: number; input: number; output: number; cost: number }>>((acc, r) => {
      const k = `${r.service}/${r.task}/${r.model}`;
      const a = (acc[k] ??= { task: r.task, model: r.model, service: r.service, calls: 0, input: 0, output: 0, cost: 0 });
      a.calls += r.calls;
      a.input += r.input_tokens;
      a.output += r.output_tokens;
      a.cost += r.cost_inr;
      return acc;
    }, {}),
  ).sort((a, b) => b.cost - a.cost);
  const total = byTask.reduce((s, r) => s + r.cost, 0);
  return (
    <AdminShell
      title="AI usage"
      head={{
        description: "AI spend by feature, task and model, in rupees. Days follow India Standard Time (IST).",
        actions: u ? <PlatformBudget key={u.today.platform_limit_inr} current={u.today.platform_limit_inr} /> : null,
      }}
    >
      <QueryState isPending={usage.isPending} error={u ? null : usage.error} label="AI usage" />
      {u ? (
        <>
          <FigureStrip className="max-xl:md:grid-cols-3">
            <StatCard
              label="Spent today"
              icon={Sparkles}
              value={inr(u.today.platform_spent_inr)}
              meter={{ used: u.today.platform_spent_inr, limit: u.today.platform_limit_inr, unit: "rupees", format: inr }}
            />
            <StatCard label={days === 1 ? "Spent since midnight" : `Spent in the last ${days} days`} icon={Coins} value={inr(total)} hint={days === 1 ? undefined : `${inr(total / days)} a day on average`} />
            <StatCard label="Per organisation, per day" icon={Building2} value={inr(u.workspace_default_limit_inr)} hint="Default. Each organisation can have its own budget." />
          </FigureStrip>
          <CostByFeature usage={u} days={days} onDays={setDays} />
          {days > 1 && total ? (
            <section aria-labelledby="per-day" className="flex flex-col gap-4 panel p-5">
              <div>
                <h2 id="per-day" className="type-section">Cost per day</h2>
                <p className="text-sm text-muted-foreground">All features together. Point at a day to see each one.</p>
              </div>
              <DayLine
                label="Cost"
                days={costByDay(u.rows, u.today.day, days)}
                format={inr}
                limit={{ value: u.today.platform_limit_inr, label: `Daily budget ${inr(u.today.platform_limit_inr)}` }}
              />
            </section>
          ) : null}
          {byTask.length ? (
            <Section title="Usage by task" description="Requests, tokens and cost for each AI task and model.">
              <TableCard className="flex-none"><Table fill>
                <TableHeader>
                  <TableRow>
                    <TableHead>Task</TableHead>
                    <TableHead className="hidden md:table-cell">Model</TableHead>
                    <TableHead className="text-right">Requests</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">Tokens in / out</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {byTask.map((r) => (
                    <TableRow key={`${r.service}/${r.task}/${r.model}`}>
                      <TableCell>
                        <div className="font-medium">{r.task}</div>
                        <div className="text-xs text-muted-foreground">{r.service}</div>
                      </TableCell>
                      <TableCell className="hidden font-mono text-xs md:table-cell">{r.model}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.calls}</TableCell>
                      <TableCell className="hidden text-right tabular-nums sm:table-cell">{tokens(r.input)} / {tokens(r.output)}</TableCell>
                      <TableCell className="text-right tabular-nums">{inr(r.cost)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table></TableCard>
            </Section>
          ) : null}
          <CostPerCandidate days={days} />
            {u.budget_overrides.length ? (
              <Section title="Budget changes">
                <TableCard className="flex-none"><Table fill>
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>Applies to</TableHead>
                      <TableHead className="text-right">Per day</TableHead>
                      <TableHead className="hidden md:table-cell">Reason</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {u.budget_overrides.map((b) => (
                      <TableRow key={`${b.created_at}-${b.workspace_id ?? "platform"}`}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{dateTime(b.created_at)}</TableCell>
                        <TableCell>
                          {b.workspace_id ? (
                            <Link to="/workspaces/$workspaceId" params={{ workspaceId: b.workspace_id }} className="text-link hover:opacity-80">
                              Organisation
                            </Link>
                          ) : (
                            "Entire platform"
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{inr(b.limit_inr)}</TableCell>
                        <TableCell className="hidden md:table-cell">{b.reason}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table></TableCard>
              </Section>
            ) : null}
          </>
        ) : null}
    </AdminShell>
  );
}
