create table if not exists citation_projects (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  name text not null,
  brand text not null,
  domain text not null,
  topic text not null default '',
  competitors jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists citation_projects_user on citation_projects (user_id, created_at desc);

create table if not exists citation_prompts (
  id text primary key,
  project_id text not null references citation_projects(id) on delete cascade,
  prompt text not null,
  created_at timestamptz not null default now()
);

create index if not exists citation_prompts_project on citation_prompts (project_id, created_at);

create table if not exists citation_runs (
  id text primary key,
  project_id text not null references citation_projects(id) on delete cascade,
  status text not null,
  summary_json jsonb,
  error_message text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists citation_runs_project on citation_runs (project_id, started_at desc);

create table if not exists citation_answers (
  id text primary key,
  run_id text not null references citation_runs(id) on delete cascade,
  prompt_id text not null,
  prompt_text text not null,
  engine_id text not null,
  engine_name text not null,
  status text not null,
  answer_text text,
  cited boolean not null default false,
  brand_mentioned boolean not null default false,
  cite_position integer,
  cited_domains jsonb not null default '[]'::jsonb,
  competitor_hits jsonb not null default '[]'::jsonb,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists citation_answers_run on citation_answers (run_id);
