alter table citation_projects add column if not exists brand_aliases jsonb not null default '[]'::jsonb;
alter table citation_projects add column if not exists schedule_enabled boolean not null default false;
alter table citation_projects add column if not exists schedule_hours integer not null default 24;
alter table citation_projects add column if not exists last_scheduled_at timestamptz;

alter table citation_prompts add column if not exists kind text not null default 'organic';

update citation_prompts as p
set kind = 'branded'
from citation_projects as c
where p.project_id = c.id
  and c.brand <> ''
  and position(lower(c.brand) in lower(p.prompt)) > 0;

alter table citation_answers add column if not exists recommended boolean not null default false;
alter table citation_answers add column if not exists negative_mention boolean not null default false;
alter table citation_answers add column if not exists official_cited boolean not null default false;
alter table citation_answers add column if not exists sources_returned boolean not null default false;
alter table citation_answers add column if not exists source_urls jsonb not null default '[]'::jsonb;
alter table citation_answers add column if not exists model text;
alter table citation_answers add column if not exists channel text not null default 'api';
alter table citation_answers add column if not exists prompt_kind text not null default 'organic';
alter table citation_answers add column if not exists simulated boolean not null default false;
alter table citation_answers add column if not exists fact_notes jsonb not null default '[]'::jsonb;

alter table citation_runs add column if not exists trigger text not null default 'manual';
alter table citation_runs add column if not exists simulated boolean not null default false;

alter table diagnoses add column if not exists domain text;
alter table diagnoses add column if not exists site_id text;

create index if not exists diagnoses_user_domain on diagnoses (user_id, domain, created_at desc);

create table if not exists crawl_imports (
  id text primary key,
  site_id text not null references sites(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  summary_json jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists crawl_imports_site on crawl_imports (site_id, created_at desc);

create table if not exists brand_facts (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  domain text not null,
  title text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists brand_facts_user_domain on brand_facts (user_id, domain, created_at desc);
