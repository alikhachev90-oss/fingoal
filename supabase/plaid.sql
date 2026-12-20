-- Bank linking (Plaid). Run once in the Supabase SQL editor.
-- Access tokens are stored encrypted by the server; row-level security is on
-- with NO policies, so the app on the phone can never read this table — only
-- the server (service role) can.
create table if not exists bank_items (
  item_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  context app_context not null default 'personal',
  access_token_enc text not null,
  cursor text,
  institution_name text,
  accounts jsonb not null default '{}'::jsonb,
  status text not null default 'ok',
  created_at timestamptz not null default now(),
  last_synced_at timestamptz
);
alter table bank_items enable row level security;
create index if not exists bank_items_user_idx on bank_items(user_id);

-- Imported transactions carry the bank's id so nothing is imported twice.
alter table transactions add column if not exists external_id text;
create unique index if not exists transactions_user_external_uq on transactions(user_id, external_id);
