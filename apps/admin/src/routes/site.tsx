import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, ExternalLink, Inbox, UserPlus, UserRound, Users } from "lucide-react";
import type { ReactNode } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { StatCard } from "@hirevine/ui/blocks/stat-card";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { fullDate, shortDate } from "@hirevine/ui/lib/format";

import { api } from "../api";
import { AdminShell, PageIntro } from "../components/shell";
import { QueryState } from "../components/states";
import { unwrap } from "../lib/http";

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
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{about}</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length ? (
          <Table>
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
          </Table>
        ) : <p className="text-sm text-muted-foreground">{empty}</p>}
      </CardContent>
    </Card>
  );
}

function Days({ week }: { week: Week }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Day by day</CardTitle>
        <CardDescription>Google can take a day or two to settle on a day&apos;s visits.</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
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
        </Table>
      </CardContent>
    </Card>
  );
}

function Body({ week }: { week: Week }) {
  const { total, before } = week;
  const was = (n: number) => `${count(n)} the week before`;
  const connected = !week.missing_setting;
  const none = connected ? "No visits counted this week." : "They show here once Google Analytics is connected.";
  return (
    <>
      {week.missing_setting ? (
        <Note tone="info" title="Visits aren't connected yet">
          They show here once the admin service has <code className="font-mono text-xs">{week.missing_setting}</code>.{" "}
          <Link to="/engineering/docs/read/$" params={{ _splat: "engineering/site-analytics.md" }} className="font-medium text-link hover:opacity-80">How to connect them</Link>
        </Note>
      ) : week.error ? (
        <Note tone="warning" title="Google didn't tell us about newer visits">
          {week.error}. {week.read_at ? <>These are from <TimeAgo at={week.read_at} />.</> : null}
        </Note>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Users} label="Visits" value={connected ? count(total.visits) : "–"} hint={connected ? was(before.visits) : "Not connected"} />
        <StatCard icon={Inbox} label="Enquiries" value={count(total.enquiries)} hint={was(before.enquiries)} />
        <StatCard icon={UserPlus} label="Hiring sign-ups" value={count(total.hiring_sign_ups)} hint={was(before.hiring_sign_ups)} />
        <StatCard icon={UserRound} label="Candidate sign-ups" value={count(total.candidate_sign_ups)} hint={was(before.candidate_sign_ups)} />
      </div>
      <Days week={week} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Counts title="Where visits came from" about="Google's groups, most visits first." heading="Source" unit="Visits" rows={week.sources} empty={none} />
        <Counts title="Pages" about="The ten seen most." heading="Page" unit="Views" rows={week.pages} empty={none} />
      </div>
      {connected ? (
        <p className="text-sm text-muted-foreground">
          Clicks this week: {count(week.contact_clicks)} on “Contact us” and {count(week.sign_in_clicks)} on “Sign in”.
          {week.read_at && !week.error ? <> Read from Google <TimeAgo at={week.read_at} />.</> : null}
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
      actions={
        <Button asChild variant="outline" size="sm">
          <a href="https://analytics.google.com" target="_blank" rel="noreferrer">
            Google Analytics <ExternalLink aria-hidden /><span className="sr-only"> (opens in a new tab)</span>
          </a>
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <PageIntro
          aside={
            <div className="flex items-center gap-2">
              {go(-7, "The week before", <ChevronLeft />)}
              <p aria-live="polite" className="min-w-44 text-center text-sm font-medium">
                {shown ? `${shortDate(midday(shown.first))} to ${fullDate(midday(shown.last))}` : "Loading"}
              </p>
              {go(7, "The week after", <ChevronRight />, shown?.current)}
            </div>
          }
        >
          The public site, a week at a time. Only visitors who accept cookies are counted, so real visits are higher.
        </PageIntro>
        <QueryState {...query} label="site visits" />
        {shown ? <Body week={shown} /> : null}
      </div>
    </AdminShell>
  );
}
