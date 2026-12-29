import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BriefcaseBusiness, Sparkles, Users } from "lucide-react";
import { useId, useState } from "react";

import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { Note } from "@hirevine/ui/blocks/note";
import { ReasonDialog } from "@hirevine/ui/blocks/reason-dialog";
import { Section } from "@hirevine/ui/blocks/section";
import { TableCard } from "@hirevine/ui/blocks/table-card";
import { FigureStrip, StatCard } from "@hirevine/ui/blocks/stat-card";
import { done, unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { ListingStatus, ModerateButton } from "../components/moderate";
import { ResetPassword } from "../components/reset-password";
import { AdminShell } from "../components/shell";
import { QueryState } from "../components/states";
import { dateTime, inr, shortDate } from "../lib/format";

const SOURCE = { free_plan: "Free plan", admin: "Granted by Hirevine", invite_link: "Invitation", purchase: "Purchase" } as const;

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
    <>
      <ReasonDialog
        trigger={<Button size="sm" variant="outline">Change applicant limit</Button>}
        title="Change the applicant limit"
        description="The maximum number of applicants for each of this organisation's listings. Listings that reached the previous limit reopen if the new one is higher."
        confirmLabel="Save limit"
        disabled={!inRange(newCap, 1, 100000)}
        onConfirm={(r) => setCap.mutateAsync(r)}
      >
        <NumberField label="Applicants per listing" hint="Between 1 and 100,000." value={newCap} onChange={setNewCap} min={1} max={100000} />
      </ReasonDialog>
      <ReasonDialog
        trigger={<Button size="sm" variant="outline">Change AI budget</Button>}
        title="Change the daily AI budget"
        description="The maximum daily cost of AI processing for this organisation, in rupees. Resets at midnight IST."
        confirmLabel="Save budget"
        disabled={!inRange(limit, 0, 1_000_000, false)}
        onConfirm={(r) => setBudget.mutateAsync(r)}
      >
        <NumberField label="Rupees per day" hint="Enter 0 to pause AI processing for this organisation." value={limit} onChange={setLimit} min={0} max={1_000_000} step={0.5} />
      </ReasonDialog>
      <ReasonDialog
        trigger={<Button size="sm">Adjust listing quota</Button>}
        title="Adjust listing quota"
        description="Takes effect immediately. Enter a negative number to reduce the quota."
        confirmLabel={grantOk && Number(listings) < 0 ? `Remove ${-Number(listings)}` : `Grant ${grantOk ? listings : ""}`.trim()}
        disabled={!grantOk}
        onConfirm={(r) => grant.mutateAsync(r)}
      >
        <NumberField label="Listings" hint="Between -50 and 50." value={listings} onChange={setListings} min={-50} max={50} />
      </ReasonDialog>
    </>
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
    <AdminShell
      title={d?.workspace.name ?? "Organisation"}
      crumbs={[{ title: "Organisations", href: "/workspaces" }]}
      head={{
        description: d ? `${d.members.length === 1 ? "1 person" : `${d.members.length} people`}, member since ${shortDate(d.workspace.created_at)}.` : null,
        actions: d ? (
          <Actions
            key={`${d.plan.applicant_cap}-${d.plan.budget.workspace_limit_inr}`}
            workspaceId={workspaceId}
            cap={d.plan.applicant_cap}
            budget={d.plan.budget.workspace_limit_inr}
          />
        ) : null,
      }}
    >
        <QueryState isPending={detail.isPending} error={detail.error} label="organisation" />
        {d ? (
          <>
            {!d.plan.budget.allowed ? (
              <Note tone="warning" title="AI processing is paused for today">
                {d.plan.budget.scope === "platform" ? "Hirevine's daily AI budget has been reached." : "This organisation's daily AI budget has been reached."} It resets at midnight IST.
              </Note>
            ) : null}
            <FigureStrip>
              <StatCard
                label="Listings"
                icon={BriefcaseBusiness}
                value={`${d.plan.listings_used} / ${d.plan.listings_quota}`}
                meter={{ used: d.plan.listings_used, limit: d.plan.listings_quota, unit: "listings" }}
                hint={`${d.plan.plan_name} plan`}
              />
              <StatCard
                label="Applicant limit"
                icon={Users}
                value={d.plan.applicant_cap}
                hint={d.plan.applicant_cap === d.plan.plan_applicant_cap ? "Included in the plan" : `Plan default: ${d.plan.plan_applicant_cap}`}
              />
              <StatCard
                label="AI spend today"
                icon={Sparkles}
                value={inr(d.plan.budget.workspace_spent_inr)}
                meter={{ used: d.plan.budget.workspace_spent_inr, limit: d.plan.budget.workspace_limit_inr, unit: "rupees", format: inr }}
              />
            </FigureStrip>
            <Section title="Members" description="The organisation's administrators manage its members. Reset a password here only when no administrator can sign in.">
              <TableCard className="flex-none"><Table fill>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead className="hidden sm:table-cell">Joined</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.members.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="max-w-40 sm:max-w-80">
                        <div className="truncate font-medium">{m.display_name}</div>
                        <div className="truncate text-xs text-muted-foreground" title={m.email}>{m.email}</div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge variant={m.role === "admin" ? "info" : "outline"}>{m.role === "admin" ? "Admin" : "Member"}</Badge>
                          {m.status === "disabled" ? <Badge variant="warning">Suspended</Badge> : null}
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground sm:table-cell">{shortDate(m.joined_at)}</TableCell>
                      <TableCell className="text-right">
                        <ResetPassword user={{ ...m, role: "manager" }} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table></TableCard>
            </Section>
            <Section title="Quota history" description="All changes to the listing quota and applicant limit, with their source and reason.">
              <TableCard className="flex-none"><Table fill>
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
                      <TableCell className="tabular-nums">Limit {c.applicant_cap}</TableCell>
                      <TableCell>
                        <Badge variant="info">Limit change</Badge>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{c.reason}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table></TableCard>
            </Section>
            <Section title="Listings" description="Applicant usage and moderation.">
              {d.listings.length ? (
                <TableCard className="flex-none"><Table fill>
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
                </Table></TableCard>
              ) : (
                <p className="text-sm text-muted-foreground">No listings yet.</p>
              )}
            </Section>
          </>
        ) : null}
    </AdminShell>
  );
}
