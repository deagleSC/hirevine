import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BriefcaseBusiness, ChevronLeft, Sparkles, Users } from "lucide-react";
import { useId, useState } from "react";

import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { Note } from "@hirevine/ui/blocks/note";
import { ReasonDialog } from "@hirevine/ui/blocks/reason-dialog";
import { StatCard } from "@hirevine/ui/blocks/stat-card";

import { api } from "../api";
import { ListingStatus, ModerateButton } from "../components/moderate";
import { AdminShell, PageHeading } from "../components/shell";
import { QueryState } from "../components/states";
import { dateTime, inr } from "../lib/format";
import { done, unwrap } from "../lib/http";

const SOURCE = { free_plan: "Free plan", admin: "Admin grant", invite_link: "Invite link", purchase: "Purchase" } as const;

function NumberField({ label, hint, value, onChange, min, max, step }: {
  label: string; hint: string; value: string; onChange: (v: string) => void; min: number; max: number; step?: number;
}) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} type="number" inputMode="decimal" min={min} max={max} step={step ?? 1} value={value} onChange={(e) => onChange(e.target.value)} />
      <FieldDescription>{hint}</FieldDescription>
    </Field>
  );
}

const inRange = (v: string, min: number, max: number, whole = true) => {
  const n = Number(v);
  return v.trim() !== "" && Number.isFinite(n) && n >= min && n <= max && (!whole || Number.isInteger(n));
};

function Actions({ workspaceId, cap, budget }: { workspaceId: string; cap: number; budget: number }) {
  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["workspace", workspaceId] });
  const [listings, setListings] = useState("1");
  const [newCap, setNewCap] = useState(String(cap));
  const [limit, setLimit] = useState(String(budget));
  const path = { params: { path: { workspace_id: workspaceId } } };
  const grant = useMutation({
    mutationFn: (reason: string) => unwrap(api.POST("/v1/admin/workspaces/{workspace_id}/grants", { ...path, body: { listings: Number(listings), reason } })),
    onSuccess: refresh,
  });
  const setCap = useMutation({
    mutationFn: (reason: string) =>
      done(api.POST("/v1/admin/workspaces/{workspace_id}/applicant-cap", { ...path, body: { applicant_cap: Number(newCap), reason } })),
    onSuccess: refresh,
  });
  const setBudget = useMutation({
    mutationFn: (reason: string) =>
      done(api.POST("/v1/admin/workspaces/{workspace_id}/ai-budget", { ...path, body: { limit_inr: Number(limit), reason } })),
    onSuccess: refresh,
  });
  const grantOk = inRange(listings, -50, 50) && Number(listings) !== 0;
  return (
    <div className="flex flex-wrap gap-2">
      <ReasonDialog
        trigger={<Button size="sm">Grant listings</Button>}
        title="Grant listings"
        description="Adds to this workspace's listing quota straight away. Use a negative number to correct a mistake."
        confirmLabel={grantOk && Number(listings) < 0 ? `Remove ${-Number(listings)}` : `Grant ${grantOk ? listings : ""}`.trim()}
        disabled={!grantOk}
        onConfirm={(r) => grant.mutateAsync(r)}
      >
        <NumberField label="Listings" hint="Between -50 and 50." value={listings} onChange={setListings} min={-50} max={50} />
      </ReasonDialog>
      <ReasonDialog
        trigger={<Button size="sm" variant="outline">Change applicant cap</Button>}
        title="Change the applicant cap"
        description="The most applicants each of this workspace's listings takes. Listings that were full reopen if the new cap is higher."
        confirmLabel="Save cap"
        disabled={!inRange(newCap, 1, 100000)}
        onConfirm={(r) => setCap.mutateAsync(r)}
      >
        <NumberField label="Applicants per listing" hint="Between 1 and 100,000." value={newCap} onChange={setNewCap} min={1} max={100000} />
      </ReasonDialog>
      <ReasonDialog
        trigger={<Button size="sm" variant="outline">Change AI budget</Button>}
        title="Change the daily AI budget"
        description="What this workspace's AI work may cost each day, in rupees. It resets at midnight IST."
        confirmLabel="Save budget"
        disabled={!inRange(limit, 0, 1_000_000, false)}
        onConfirm={(r) => setBudget.mutateAsync(r)}
      >
        <NumberField label="Rupees per day" hint="0 pauses AI work for this workspace." value={limit} onChange={setLimit} min={0} max={1_000_000} step={0.5} />
      </ReasonDialog>
    </div>
  );
}

export function WorkspacePage({ workspaceId }: { workspaceId: string }) {
  const detail = useQuery({
    queryKey: ["workspace", workspaceId],
    queryFn: () => unwrap(api.GET("/v1/admin/workspaces/{workspace_id}", { params: { path: { workspace_id: workspaceId } } })),
  });
  const d = detail.data;
  const titles = Object.fromEntries((d?.listings ?? []).map((l) => [l.id, l.title || "Untitled listing"]));
  return (
    <AdminShell title="Workspace">
      <div className="flex flex-col gap-8">
        <Button asChild variant="ghost" size="sm" className="w-fit">
          <Link to="/workspaces">
            <ChevronLeft aria-hidden /> Workspaces
          </Link>
        </Button>
        <QueryState isPending={detail.isPending} error={detail.error} label="workspace" />
        {d ? (
          <>
            <PageHeading
              title={d.workspace.name}
              description={
                <>
                  {d.workspace.owner_name} · {d.workspace.owner_email}
                  {d.workspace.owner_status === "disabled" ? <Badge variant="warning" className="ml-2">Owner suspended</Badge> : null}
                </>
              }
            >
              <Actions
                key={`${d.plan.applicant_cap}-${d.plan.budget.workspace_limit_inr}`}
                workspaceId={workspaceId}
                cap={d.plan.applicant_cap}
                budget={d.plan.budget.workspace_limit_inr}
              />
            </PageHeading>
            <div className="grid gap-6 md:grid-cols-3">
              <StatCard
                label="Listings"
                icon={BriefcaseBusiness}
                value={`${d.plan.listings_used} / ${d.plan.listings_quota}`}
                meter={{ used: d.plan.listings_used, limit: d.plan.listings_quota, unit: "listings" }}
                hint={`${d.plan.plan_name} plan`}
              />
              <StatCard
                label="Applicant cap"
                icon={Users}
                value={d.plan.applicant_cap}
                hint={d.plan.applicant_cap === d.plan.plan_applicant_cap ? "The plan's cap" : `Changed from the plan's ${d.plan.plan_applicant_cap}`}
              />
              <StatCard
                label="AI spend today"
                icon={Sparkles}
                value={inr(d.plan.budget.workspace_spent_inr)}
                meter={{ used: Math.round(d.plan.budget.workspace_spent_inr), limit: Math.round(d.plan.budget.workspace_limit_inr), unit: "rupees" }}
              />
            </div>
            {!d.plan.budget.allowed ? (
              <Note tone="warning" title="AI work is paused for today">
                {d.plan.budget.scope === "platform" ? "Hirevine's daily AI budget is spent." : "This workspace's daily AI budget is spent."} It resets at midnight IST.
              </Note>
            ) : null}
            <Card>
              <CardHeader>
                <CardTitle>Quota history</CardTitle>
                <CardDescription>Every grant that makes up the quota, with who gave it and why.</CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>Listings</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead className="hidden md:table-cell">Reason</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.plan.grants.map((g) => (
                      <TableRow key={g.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{dateTime(g.created_at)}</TableCell>
                        <TableCell className="tabular-nums">{g.listings > 0 ? `+${g.listings}` : g.listings}</TableCell>
                        <TableCell>
                          <Badge variant={g.source === "admin" ? "info" : "outline"}>{SOURCE[g.source]}</Badge>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">{g.reason}</TableCell>
                      </TableRow>
                    ))}
                    {d.plan.cap_changes.map((c) => (
                      <TableRow key={c.created_at}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{dateTime(c.created_at)}</TableCell>
                        <TableCell className="tabular-nums">Cap {c.applicant_cap}</TableCell>
                        <TableCell>
                          <Badge variant="info">Cap change</Badge>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">{c.reason}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Listings</CardTitle>
                <CardDescription>Applicants against the cap, and moderation.</CardDescription>
              </CardHeader>
              <CardContent>
                {d.listings.length ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Role</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="hidden w-48 sm:table-cell">Applicants</TableHead>
                        <TableHead>
                          <span className="sr-only">Actions</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {d.listings.map((l) => {
                        const usage = d.plan.listings.find((u) => u.listing_id === l.id);
                        return (
                          <TableRow key={l.id}>
                            <TableCell className="font-medium">
                              {titles[l.id]}
                              {l.hidden_reason ? <div className="text-xs font-normal text-muted-foreground">Hidden: {l.hidden_reason}</div> : null}
                            </TableCell>
                            <TableCell>
                              <ListingStatus listing={l} />
                            </TableCell>
                            <TableCell className="hidden sm:table-cell">
                              {usage ? <span className="tabular-nums">{usage.applicants} of {usage.cap}</span> : <span className="text-muted-foreground">–</span>}
                            </TableCell>
                            <TableCell className="text-right">{l.status !== "draft" ? <ModerateButton listing={l} /> : null}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                ) : (
                  <p className="text-sm text-muted-foreground">No listings yet.</p>
                )}
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>
    </AdminShell>
  );
}
