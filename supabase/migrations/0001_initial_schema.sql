-- =============================================================================
-- Nikaweratiya Cooperative Management System — Supabase PostgreSQL Schema
-- Migration 0001: Core tables, 100k+ indexes, and strict Row Level Security
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. Roles & Permissions
create table if not exists public.roles (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  slug text not null unique,
  description text,
  is_system boolean not null default false,
  permissions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. User Profiles (linked to Supabase Auth auth.users)
create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  email text unique not null,
  display_name text not null,
  role_id text references public.roles(id),
  role_slug text not null default 'read-only',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Helper: Check if current authenticated user is active staff
create or replace function public.is_active_staff()
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.user_profiles
    where id = auth.uid() and is_active = true
  );
$$;

-- Helper: Check if current user has a privileged role
create or replace function public.is_coop_admin()
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.user_profiles
    where id = auth.uid()
      and is_active = true
      and role_slug in ('super-admin', 'executive-officer', 'secretary', 'chairman')
  );
$$;

-- 3. Master Data: Polling Divisions & GN Divisions
create table if not exists public.polling_stations (
  id text primary key,
  code text not null unique,
  name text not null,
  name_si text,
  address text,
  is_active boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.gn_divisions (
  id text primary key,
  code text not null unique,
  name text not null,
  name_si text,
  polling_station_id text references public.polling_stations(id) on delete set null,
  is_active boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gn_divisions_polling_station on public.gn_divisions(polling_station_id);

-- 4. Members (optimized for 100,000+ rows)
create table if not exists public.members (
  id text primary key,
  membership_no text not null unique,
  full_name_en text not null,
  name_with_initials_en text,
  name_with_initials_si text,
  full_name_si text,
  full_name_ta text,
  nic text not null,
  dob text,
  gender text not null default 'Male',
  civil_status text default 'Married',
  address text not null default '',
  province text default 'North Western',
  district text not null default 'Kurunegala',
  divisional_secretariat text default 'Nikaweratiya',
  gn_division text not null default 'Unassigned',
  gn_division_id text references public.gn_divisions(id) on delete set null,
  polling_station_id text references public.polling_stations(id) on delete set null,
  village text,
  mobile text not null default '',
  whatsapp text,
  email text,
  emergency_contact text,
  category text not null default 'Ordinary Member — Class A',
  status text not null default 'ACTIVE',
  registration_date text not null default '',
  approved_at timestamptz,
  photo_path text,
  signature_data_url text,
  thumbprint_path text,
  share_count integer not null default 1,
  total_shares_amount double precision not null default 0,
  remarks text,
  bank_name text,
  bank_branch text,
  bank_account_holder text,
  bank_account_masked text,
  loss_date text,
  loss_reason text,
  loss_remarks text,
  is_updated_profile boolean not null default false,
  last_profile_updated_at timestamptz,
  updated_by_user_id text,
  deleted_at timestamptz,
  deleted_by_user_id text,
  deleted_by_name text,
  delete_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_members_membership_no on public.members(membership_no);
create index if not exists idx_members_nic on public.members(nic);
create index if not exists idx_members_status on public.members(status) where deleted_at is null;
create index if not exists idx_members_polling_station on public.members(polling_station_id) where deleted_at is null;
create index if not exists idx_members_gn_division on public.members(gn_division_id) where deleted_at is null;
create index if not exists idx_members_gn_text on public.members(gn_division) where deleted_at is null;
create index if not exists idx_members_updated on public.members(is_updated_profile) where deleted_at is null;
create index if not exists idx_members_reg_date on public.members(registration_date);
create index if not exists idx_members_created_at on public.members(created_at desc);

-- 5. Member Successors, Documents, Shares, QR Identifiers, Modification Logs
create table if not exists public.member_successors (
  id text primary key,
  member_id text not null references public.members(id) on delete cascade,
  full_name text not null,
  relationship text not null,
  nic text,
  mobile text,
  address text,
  share_percentage integer not null default 100,
  created_at timestamptz not null default now()
);

create table if not exists public.membership_documents (
  id text primary key,
  member_id text not null references public.members(id) on delete cascade,
  doc_type text not null,
  file_name text not null,
  storage_path text not null,
  mime_type text not null,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.share_contributions (
  id text primary key,
  member_id text not null references public.members(id) on delete cascade,
  receipt_no text not null unique,
  contribution_date text not null,
  amount_lkr double precision not null,
  share_units integer not null default 1,
  payment_method text not null default 'Cash',
  remarks text,
  recorded_by_user_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.membership_qr_identifiers (
  id text primary key,
  member_id text not null references public.members(id) on delete cascade,
  qr_token text not null unique,
  status text not null default 'ACTIVE',
  issued_at timestamptz not null default now()
);

create table if not exists public.member_modification_logs (
  id text primary key default gen_random_uuid()::text,
  member_id text not null references public.members(id) on delete cascade,
  changed_by_user_id text,
  changed_by_name text not null,
  field_name text not null,
  previous_value text,
  new_value text,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id text primary key default gen_random_uuid()::text,
  actor_user_id text,
  actor_name text not null,
  actor_role text,
  action text not null,
  module text not null,
  entity_type text,
  entity_id text,
  ip_address text,
  description text,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);

-- =============================================================================
-- ROW LEVEL SECURITY (STRICT — ZERO PUBLIC ACCESS TO MEMBER DATA)
-- =============================================================================
alter table public.roles enable row level security;
alter table public.user_profiles enable row level security;
alter table public.polling_stations enable row level security;
alter table public.gn_divisions enable row level security;
alter table public.members enable row level security;
alter table public.member_successors enable row level security;
alter table public.membership_documents enable row level security;
alter table public.share_contributions enable row level security;
alter table public.membership_qr_identifiers enable row level security;
alter table public.member_modification_logs enable row level security;
alter table public.audit_logs enable row level security;

-- Authenticated active staff policies
create policy "staff_read_roles" on public.roles for select to authenticated using (public.is_active_staff());
create policy "admin_manage_roles" on public.roles for all to authenticated using (public.is_coop_admin()) with check (public.is_coop_admin());

create policy "users_read_own_profile" on public.user_profiles for select to authenticated using (id = auth.uid() or public.is_coop_admin());
create policy "admin_manage_profiles" on public.user_profiles for all to authenticated using (public.is_coop_admin()) with check (public.is_coop_admin());

create policy "staff_read_polling" on public.polling_stations for select to authenticated using (public.is_active_staff());
create policy "admin_manage_polling" on public.polling_stations for all to authenticated using (public.is_coop_admin()) with check (public.is_coop_admin());

create policy "staff_read_gn" on public.gn_divisions for select to authenticated using (public.is_active_staff());
create policy "admin_manage_gn" on public.gn_divisions for all to authenticated using (public.is_coop_admin()) with check (public.is_coop_admin());

create policy "staff_read_members" on public.members for select to authenticated using (public.is_active_staff());
create policy "staff_insert_members" on public.members for insert to authenticated with check (public.is_active_staff());
create policy "staff_update_members" on public.members for update to authenticated using (public.is_active_staff()) with check (public.is_active_staff());
create policy "admin_delete_members" on public.members for delete to authenticated using (public.is_coop_admin());

create policy "staff_rw_successors" on public.member_successors for all to authenticated using (public.is_active_staff()) with check (public.is_active_staff());
create policy "staff_rw_documents" on public.membership_documents for all to authenticated using (public.is_active_staff()) with check (public.is_active_staff());
create policy "staff_rw_shares" on public.share_contributions for all to authenticated using (public.is_active_staff()) with check (public.is_active_staff());
create policy "staff_rw_qr" on public.membership_qr_identifiers for all to authenticated using (public.is_active_staff()) with check (public.is_active_staff());
create policy "staff_read_mod_logs" on public.member_modification_logs for select to authenticated using (public.is_active_staff());
create policy "staff_insert_mod_logs" on public.member_modification_logs for insert to authenticated with check (public.is_active_staff());
create policy "admin_read_audit_logs" on public.audit_logs for select to authenticated using (public.is_coop_admin());
create policy "staff_insert_audit_logs" on public.audit_logs for insert to authenticated with check (public.is_active_staff());

-- Dashboard KPI RPC (fast server-side aggregation, zero browser memory overload)
create or replace function public.get_dashboard_totals()
returns jsonb
language sql
stable
security definer
as $$
  select jsonb_build_object(
    'totalMembers', (select count(*) from public.members where deleted_at is null),
    'activeMembers', (select count(*) from public.members where deleted_at is null and status = 'ACTIVE'),
    'updatedMembers', (select count(*) from public.members where deleted_at is null and is_updated_profile = true),
    'totalGnDivisions', (select count(*) from public.gn_divisions where deleted_at is null),
    'totalPollingStations', (select count(*) from public.polling_stations where deleted_at is null),
    'totalSharesLkr', coalesce((select sum(total_shares_amount) from public.members where deleted_at is null), 0),
    'totalShareUnits', coalesce((select sum(share_count) from public.members where deleted_at is null), 0)
  );
$$;
