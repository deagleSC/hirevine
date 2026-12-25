-- Our own copy of the marketing site's Google Analytics figures, one row per day and thing counted. The Site visits
-- page reads this, so it stays fast and keeps the days that Google later drops.
create table site_counts (
  day   date not null,
  kind  text not null check (kind in ('visits', 'source', 'page', 'click')),
  -- The source, page or click. Empty for visits.
  name  text not null default '' check (length(name) <= 300),
  n     int not null check (n >= 0),
  primary key (day, kind, name)
);

alter table site_counts enable row level security;
create policy site_counts_admin on site_counts for all
  using (hirevine.is_admin()) with check (hirevine.is_admin());
