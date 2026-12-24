-- FinGoal MVP schema for Supabase (Postgres)
-- Run this in the Supabase SQL editor. Auth users come from auth.users;
-- every other table is scoped by user_id + context ('personal' | 'business')
-- so personal and business data never mix.

create type app_context as enum ('personal', 'business');

create table if not exists context_settings (
  user_id uuid references auth.users(id) on delete cascade,
  context app_context not null,
  monthly_income numeric not null default 0,
  needs_budget jsonb not null default '{}'::jsonb, -- {housing, transport, groceries, health}
  has_debts boolean not null default false,
  onboarded boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, context)
);

create table if not exists debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  context app_context not null,
  name text not null,
  balance numeric not null default 0,
  rate numeric not null default 0,          -- annual %
  term_months int not null default 0,
  min_payment numeric not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  context app_context not null,
  name text not null,
  type text not null check (type in ('cash','debit','credit')),
  credit_limit numeric,
  statement_day int,
  due_day int,
  created_at timestamptz not null default now()
);

create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  context app_context not null,
  amount numeric not null,
  date date not null,
  comment text,
  "group" text not null check ("group" in ('needs','wants','savings','income')),
  category_key text not null,
  sub text,
  account_id uuid references accounts(id) on delete set null,
  is_payment boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  context app_context not null,
  name text not null,
  target_amount numeric not null,
  saved_amount numeric not null default 0,
  deadline date not null,
  why text,                                  -- optional "why this goal matters" note
  priority int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  context app_context not null,
  date date not null,
  done boolean not null default true,
  unique (user_id, context, date)
);

-- Next step (insights & lessons) — tables reserved, not yet wired in the UI.
create table if not exists insights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  context app_context not null,
  period text not null, -- e.g. '2026-08' or '2026-W35'
  content jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists lessons (
  id uuid primary key default gen_random_uuid(),
  key text unique not null,
  title text not null,
  body text not null,
  unlock_condition text not null -- e.g. 'no_emergency_fund'
);

create table if not exists user_lessons (
  user_id uuid references auth.users(id) on delete cascade,
  lesson_id uuid references lessons(id) on delete cascade,
  context app_context not null,
  completed_at timestamptz,
  primary key (user_id, lesson_id, context)
);

-- Row Level Security: every table is private to its owning user.
alter table context_settings enable row level security;
alter table debts enable row level security;
alter table accounts enable row level security;
alter table transactions enable row level security;
alter table goals enable row level security;
alter table checkins enable row level security;
alter table insights enable row level security;
alter table user_lessons enable row level security;

create policy "owner rw" on context_settings for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner rw" on debts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner rw" on accounts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner rw" on transactions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner rw" on goals for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner rw" on checkins for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner rw" on insights for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner rw" on user_lessons for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- lessons table is shared reference content, readable by any authenticated user
alter table lessons enable row level security;
create policy "read all" on lessons for select using (auth.role() = 'authenticated');

-- Bank lines the app couldn't name: the bank's raw text, and whether the
-- person still needs to say what it was (Review screen).
alter table transactions add column if not exists bank_name text;
alter table transactions add column if not exists needs_review boolean not null default false;
create index if not exists transactions_review_idx on transactions(user_id) where needs_review;

-- Goals reached (closed) — kept for the achieved list.
alter table goals add column if not exists completed_at timestamptz;

-- Monthly payments with reminder days, money between people, learned places.
create table if not exists recurring_bills (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, context app_context not null default 'personal', name text not null, amount numeric not null default 0, day int not null check (day between 1 and 31), lead_days int[] not null default '{7,1,0}', remind_time text not null default '10:00', paid_for text, created_at timestamptz not null default now());
create table if not exists ious (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, context app_context not null default 'personal', direction text not null check (direction in ('owe','owed')), who text not null, amount numeric not null, note text, date date not null default current_date, due_date date, settled_at timestamptz, created_at timestamptz not null default now());
create table if not exists merchant_rules (user_id uuid not null references auth.users(id) on delete cascade, place_key text not null, comment text, "group" text not null, category_key text not null, sub text, updated_at timestamptz not null default now(), primary key (user_id, place_key));
alter table recurring_bills enable row level security;
alter table ious enable row level security;
alter table merchant_rules enable row level security;
create policy "owner rw" on recurring_bills for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner rw" on ious for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner rw" on merchant_rules for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 2026-12-23: business/personal per place, real bank balances
alter table merchant_rules add column if not exists context text;
alter table accounts add column if not exists bank_balance numeric;
alter table accounts add column if not exists bank_available numeric;
alter table accounts add column if not exists balance_at timestamptz;
