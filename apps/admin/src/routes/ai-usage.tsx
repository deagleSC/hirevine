import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Building2, Coins, Mic, Sparkles, UserRound } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@hirevine/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@hirevine/ui/components/tabs";
import { ReasonDialog } from "@hirevine/ui/blocks/reason-dialog";
import { Section } from "@hirevine/ui/blocks/section";
import { FigureStrip, StatCard } from "@hirevine/ui/blocks/stat-card";
import { done, unwrap, unwrapList } from "@hirevine/web-core";
import { useTitles } from "@hirevine/web-core/pages";

import { api } from "../api";
import { AdminShell, PageIntro } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { dateTime, inr, tokens } from "../lib/format";

const DAYS = ["1", "7", "14", "30"] as const;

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
      trigger={<Button size="sm" variant="outline">Change platform budget</Button>}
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

/** AI and voice cost per candidate (Phase 8), from the analytics service: what each listing's candidates cost. */
function CostPerCandidate({ days }: { days: number }) {
  const cost = useQuery({
    queryKey: ["ai-cost", days],
    queryFn: () => unwrap(api.GET("/v1/admin/ai-cost", { params: { query: { days } } })),
  });
  const c = cost.data;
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
              <Table>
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
                  {c.listings.map((l) => (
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
              </Table>
            ) : (
              <Nothing title="No candidate costs in this period" description="Costs appear here once candidates apply and their stages are scored." />
            )}
          </Section>
        </>
      ) : null}
    </>
  );
}

export function AiUsagePage() {
  const [days, setDays] = useState<(typeof DAYS)[number]>("14");
  const usage = useQuery({
    queryKey: ["ai-usage", days],
    queryFn: () => unwrap(api.GET("/v1/admin/ai-usage", { params: { query: { days: Number(days) } } })),
  });
  const u = usage.data;
  // By task and model across the period, most expensive first.
  const byTask = Object.values(
    (u?.rows ?? []).reduce<Record<string, { task: string; model: string; service: string; calls: number; input: number; output: number; cost: number }>>((acc, r) => {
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
    <AdminShell title="AI usage">
      <div className="flex flex-col gap-8">
        <PageIntro
          aside={
            u ? <PlatformBudget key={u.today.platform_limit_inr} current={u.today.platform_limit_inr} /> : null
          }
        >
          AI spend by task and model, in rupees. Days follow India Standard Time (IST).
        </PageIntro>
        <QueryState isPending={usage.isPending} error={usage.error} label="AI usage" />
        {u ? (
          <>
            <FigureStrip>
              <StatCard
                label="Spent today"
                icon={Sparkles}
                value={inr(u.today.platform_spent_inr)}
                meter={{ used: u.today.platform_spent_inr, limit: u.today.platform_limit_inr, unit: "rupees", format: inr }}
              />
              <StatCard label={`Spent in ${days === "1" ? "the last day" : `the last ${days} days`}`} icon={Coins} value={inr(total)} />
              <StatCard label="Per organisation, per day" icon={Building2} value={inr(u.workspace_default_limit_inr)} hint="Default. Each organisation can have its own budget." />
            </FigureStrip>
            <Tabs value={days} onValueChange={(v) => setDays(v as typeof days)}>
              <Section
                title="Usage by task"
                description="Requests, tokens and cost for each AI task and model."
                action={
                  <TabsList aria-label="Period">
                    {DAYS.map((d) => (
                      <TabsTrigger key={d} value={d}>{d === "1" ? "Today" : `${d} days`}</TabsTrigger>
                    ))}
                  </TabsList>
                }
              >
                <TabsContent value={days}>
                    {byTask.length ? (
                      <Table>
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
                      </Table>
                    ) : (
                      <Nothing title="No AI work in this period" description="Listing drafts, resume scoring and other AI tasks appear here as they run." />
                    )}
                </TabsContent>
              </Section>
            </Tabs>
            <CostPerCandidate days={Number(days)} />
            {u.budget_overrides.length ? (
              <Section title="Budget changes">
                <Table>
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
                </Table>
              </Section>
            ) : null}
          </>
        ) : null}
      </div>
    </AdminShell>
  );
}
