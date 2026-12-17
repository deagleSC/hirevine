import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Building2, Coins, Sparkles } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { Tabs, TabsList, TabsTrigger } from "@hirevine/ui/components/tabs";
import { ReasonDialog } from "@hirevine/ui/blocks/reason-dialog";
import { StatCard } from "@hirevine/ui/blocks/stat-card";

import { api } from "../api";
import { AdminShell, PageHeading } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { dateTime, inr, tokens } from "../lib/format";
import { done, unwrap } from "../lib/http";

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
      title="Change Hirevine's daily AI budget"
      description="The most all AI work on Hirevine may cost in a day. When it's spent, new AI work waits until midnight IST."
      confirmLabel="Save budget"
      disabled={limit.trim() === "" || !Number.isFinite(n) || n < 0 || n > 1_000_000}
      onConfirm={(r) => save.mutateAsync(r)}
    >
      <Field>
        <FieldLabel htmlFor={id}>Rupees per day</FieldLabel>
        <Input id={id} type="number" min={0} max={1_000_000} step={10} value={limit} onChange={(e) => setLimit(e.target.value)} />
        <FieldDescription>Each workspace also has its own daily budget.</FieldDescription>
      </Field>
    </ReasonDialog>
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
        <PageHeading title="AI usage" description="Tokens and cost by task and model, priced in rupees. Days run midnight to midnight IST.">
          {u ? <PlatformBudget key={u.today.platform_limit_inr} current={u.today.platform_limit_inr} /> : null}
        </PageHeading>
        <QueryState isPending={usage.isPending} error={usage.error} label="AI usage" />
        {u ? (
          <>
            <div className="grid gap-6 md:grid-cols-3">
              <StatCard
                label="Spent today"
                icon={Sparkles}
                value={inr(u.today.platform_spent_inr)}
                meter={{ used: Math.round(u.today.platform_spent_inr), limit: Math.round(u.today.platform_limit_inr), unit: "rupees" }}
              />
              <StatCard label={`Spent in ${days === "1" ? "the last day" : `the last ${days} days`}`} icon={Coins} value={inr(total)} />
              <StatCard label="Per workspace, per day" icon={Building2} value={inr(u.workspace_default_limit_inr)} hint="Default; a workspace's page can change its own." />
            </div>
            <Card>
              <CardHeader>
                <CardTitle>By task</CardTitle>
                <CardDescription>Which AI work costs what.</CardDescription>
                <Tabs value={days} onValueChange={(v) => setDays(v as typeof days)} className="pt-2">
                  <TabsList aria-label="Period">
                    {DAYS.map((d) => (
                      <TabsTrigger key={d} value={d}>{d === "1" ? "Today" : `${d} days`}</TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              </CardHeader>
              <CardContent>
                {byTask.length ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Task</TableHead>
                        <TableHead className="hidden md:table-cell">Model</TableHead>
                        <TableHead className="text-right">Calls</TableHead>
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
                  <Nothing icon={Sparkles} title="No AI work in this period" description="Listing drafts and resume scoring show here as they run." />
                )}
              </CardContent>
            </Card>
            {u.budget_overrides.length ? (
              <Card>
                <CardHeader>
                  <CardTitle>Budget changes</CardTitle>
                </CardHeader>
                <CardContent>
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
                                Workspace
                              </Link>
                            ) : (
                              "All of Hirevine"
                            )}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{inr(b.limit_inr)}</TableCell>
                          <TableCell className="hidden md:table-cell">{b.reason}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            ) : null}
          </>
        ) : null}
      </div>
    </AdminShell>
  );
}
