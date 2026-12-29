create table if not exists users (
  id text primary key,
  email text not null unique,
  name text not null,
  password_hash text not null,
  role text not null default 'customer',
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists sessions_user_id on sessions (user_id);

create table if not exists sites (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  name text not null,
  domain text not null,
  site_key text not null unique,
  created_at timestamptz not null default now()
);

create index if not exists sites_user_id on sites (user_id);

create table if not exists diagnoses (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  url text not null,
  final_url text,
  status text not null,
  overall_score integer,
  result_json jsonb,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists diagnoses_user_created on diagnoses (user_id, created_at desc);

create table if not exists visits (
  id text primary key,
  site_id text not null references sites(id) on delete cascade,
  occurred_at timestamptz not null default now(),
  landing_url text not null,
  landing_path text not null,
  referrer_host text,
  source_type text not null,
  source_name text not null
);

create index if not exists visits_site_time on visits (site_id, occurred_at desc);

create table if not exists app_kv (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
