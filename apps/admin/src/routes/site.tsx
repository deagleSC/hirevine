import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, ExternalLink, Inbox, UserPlus, UserRound, Users } from "lucide-react";
import type { ReactNode } from "react";

import type { Schemas } from "@hirevine/api-client";
import { DayLine } from "@hirevine/ui/blocks/analytics";
import { Note } from "@hirevine/ui/blocks/note";
import { Section } from "@hirevine/ui/blocks/section";
import { TableCard } from "@hirevine/ui/blocks/table-card";
import { FigureStrip, StatCard } from "@hirevine/ui/blocks/stat-card";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Button } from "@hirevine/ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { fullDate, shortDate } from "@hirevine/ui/lib/format";
import { unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { AdminShell } from "../components/shell";
import { QueryState } from "../components/states";

type Week = Schemas["AdminSiteWeek"];

/** A calendar day, read as midday in India so that no time zone moves it. */
const midday = (day: string) => `${day}T12:00:00+05:30`;
const moved = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const WEEKDAY = new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "Asia/Kolkata" });
const count = (n: number) => n.toLocaleString("en-IN");

function Counts({ title, about, heading, unit, rows, empty }: {
  title: string;
  about: string;
  heading: string;
  unit: string;
  rows: Schemas["AdminSiteCount"][];
  empty: string;
}) {
  return (
    <Section title={title} description={about}>
      {rows.length ? (
        <TableCard className="flex-none"><Table fill>
          <TableHeader>
            <TableRow>
              <TableHead>{heading}</TableHead>
              <TableHead className="text-right">{unit}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.name}>
                <TableCell className="max-w-0 truncate" title={r.name}>{r.name}</TableCell>
                <TableCell className="w-24 text-right tabular-nums">{count(r.n)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table></TableCard>
      ) : <p className="text-sm text-muted-foreground">{empty}</p>}
    </Section>
  );
}

function Days({ week }: { week: Week }) {
  return (
    <Section title="Day by day">
      <TableCard className="flex-none"><Table fill>
        <TableHeader>
          <TableRow>
            <TableHead>Day</TableHead>
            {["Visits", "Enquiries", "Hiring sign-ups", "Candidate sign-ups"].map((h) => (
              <TableHead key={h} className="text-right whitespace-normal">{h}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {week.days.map((d) => (
            <TableRow key={d.day}>
              <TableCell className="whitespace-nowrap">{WEEKDAY.format(new Date(midday(d.day)))} {shortDate(midday(d.day))}</TableCell>
              {[week.missing_setting ? null : d.visits, d.enquiries, d.hiring_sign_ups, d.candidate_sign_ups].map((n, i) => (
                <TableCell key={i} className="text-right tabular-nums">{n === null ? "–" : count(n)}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table></TableCard>
    </Section>
  );
}

function Body({ week }: { week: Week }) {
  const { total, before } = week;
  const was = (n: number) => `${count(n)} in the previous week`;
  const connected = !week.missing_setting;
  const none = connected ? "No visits recorded this week." : "Available once PostHog is connected.";
  return (
    <>
      {week.missing_setting ? (
        <Note tone="info" title="Visit tracking is not connected">
          Visits appear here once the admin service is configured with <code className="font-mono text-xs">{week.missing_setting}</code>.{" "}
          <Link to="/observability/integrations" hash="posthog" className="font-medium text-link hover:opacity-80">View the PostHog integration</Link>
        </Note>
      ) : week.error ? (
        <Note tone="warning" title="Visit data may be out of date">
          {week.error}. {week.read_at ? <>Last updated <TimeAgo at={week.read_at} />.</> : null}
        </Note>
      ) : null}
      <FigureStrip>
        <StatCard icon={Users} label="Visits" value={connected ? count(total.visits) : "–"} hint={connected ? was(before.visits) : "Not connected"} />
        <StatCard icon={Inbox} label="Enquiries" value={count(total.enquiries)} hint={was(before.enquiries)} />
        <StatCard icon={UserPlus} label="Hiring sign-ups" value={count(total.hiring_sign_ups)} hint={was(before.hiring_sign_ups)} />
        <StatCard icon={UserRound} label="Candidate sign-ups" value={count(total.candidate_sign_ups)} hint={was(before.candidate_sign_ups)} />
      </FigureStrip>
      {connected ? (
        <section aria-label="Visits per day" className="flex flex-col gap-4 panel p-5">
          <div>
            <h2 className="type-section">Visits per day</h2>
            <p className="text-sm text-muted-foreground">Days follow India Standard Time (IST).</p>
          </div>
          <DayLine label="Visits" days={week.days.map((d) => ({ day: d.day, value: d.visits }))} dayLabel={(day) => WEEKDAY.format(new Date(midday(day)))} format={count} />
        </section>
      ) : null}
      <Days week={week} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Counts title="Traffic sources" about="Grouped by PostHog channel, highest first." heading="Source" unit="Visits" rows={week.sources} empty={none} />
        <Counts title="Pages" about="The ten most viewed pages." heading="Page" unit="Views" rows={week.pages} empty={none} />
      </div>
      {connected ? (
        <p className="text-sm text-muted-foreground">
          Clicks this week: {count(week.contact_clicks)} on “Contact us” and {count(week.sign_in_clicks)} on “Sign in”.
          {week.read_at && !week.error ? <> Updated from PostHog <TimeAgo at={week.read_at} />.</> : null}
        </p>
      ) : null}
    </>
  );
}

/** The marketing site's visits beside what followed: enquiries, and sign-ups in the two apps. */
export function SitePage({ week, onWeek }: { week?: string; onWeek: (week?: string) => void }) {
  const query = useQuery({
    queryKey: ["site", week ?? "now"],
    queryFn: () => unwrap(api.GET("/v1/admin/site", { params: { query: { week } } })),
  });
  const shown = query.data;
  const go = (days: number, label: string, icon: ReactNode, disabled = false) => (
    <Button variant="outline" size="icon" aria-label={label} disabled={!shown || disabled} onClick={() => shown && onWeek(moved(shown.first, days))}>{icon}</Button>
  );
  return (
    <AdminShell
      title="Site visits"
      head={{
        description: "Weekly activity on the public website. Only visitors who accept cookies are counted, so actual traffic is higher.",
        end: (
          <div className="flex items-center gap-2">
            {go(-7, "Previous week", <ChevronLeft />)}
            <p aria-live="polite" className="min-w-44 text-center text-sm font-medium">
              {shown ? `${shortDate(midday(shown.first))} to ${fullDate(midday(shown.last))}` : "Loading"}
            </p>
            {go(7, "Next week", <ChevronRight />, shown?.current)}
          </div>
        ),
      }}
      actions={
        <Button asChild variant="outline" size="sm">
          <a href="https://eu.posthog.com" target="_blank" rel="noreferrer">
            PostHog <ExternalLink aria-hidden /><span className="sr-only"> (opens in a new tab)</span>
          </a>
        </Button>
      }
    >
      <QueryState {...query} label="site visits" />
      {shown ? <Body week={shown} /> : null}
    </AdminShell>
  );
}
