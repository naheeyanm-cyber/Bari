-- =====================================================================
-- Bari: rent management for homeowners and tenants in Bangladesh
-- Supabase / Postgres schema, row level security, triggers, RPCs
-- Run once in Supabase SQL editor, or via `supabase db push`.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type user_role         as enum ('owner', 'tenant');
create type lease_status      as enum ('active', 'notice', 'ended');
create type invoice_status    as enum ('unpaid', 'partial', 'paid');
create type pay_method        as enum ('cash', 'bkash', 'nagad', 'rocket', 'bank', 'card');
create type advance_type      as enum ('deposit', 'deduction', 'refund');
create type utility_type      as enum ('electricity', 'gas', 'water', 'internet', 'service_charge', 'other');
create type bill_status       as enum ('unpaid', 'paid');
create type amenity_kind      as enum ('garage', 'bike_parking', 'generator', 'rooftop', 'storage', 'other');
create type booking_status    as enum ('requested', 'approved', 'declined', 'cancelled', 'ended');
create type issue_status      as enum ('open', 'in_progress', 'resolved', 'closed');
create type issue_priority    as enum ('low', 'normal', 'urgent');
create type complaint_kind    as enum ('tenant_vs_tenant', 'against_guard', 'owner_vs_tenant');
create type complaint_status  as enum ('open', 'reviewing', 'resolved', 'dismissed');
create type notice_status     as enum ('submitted', 'acknowledged', 'withdrawn');
create type inquiry_status    as enum ('sent', 'discussing', 'declined', 'accepted');

-- ---------------------------------------------------------------------
-- Core tables
-- ---------------------------------------------------------------------
create table profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  phone       text,
  email       text,
  role        user_role not null default 'tenant',
  created_at  timestamptz not null default now()
);

create table buildings (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references profiles(id) on delete cascade,
  name        text not null,
  address     text not null,
  area        text,
  city        text not null default 'Dhaka',
  created_at  timestamptz not null default now()
);

create table units (
  id             uuid primary key default gen_random_uuid(),
  building_id    uuid not null references buildings(id) on delete cascade,
  label          text not null,              -- e.g. "4B"
  floor          int,
  bedrooms       int,
  size_sqft      int,
  base_rent      numeric(12,2) not null default 0,
  service_charge numeric(12,2) not null default 0,
  is_for_sale    boolean not null default false,
  asking_price   numeric(14,2),
  created_at     timestamptz not null default now(),
  unique (building_id, label)
);

create table leases (
  id             uuid primary key default gen_random_uuid(),
  unit_id        uuid not null references units(id) on delete cascade,
  tenant_id      uuid references profiles(id) on delete set null,
  tenant_name    text not null,
  tenant_email   text not null,
  tenant_phone   text,
  start_date     date not null default current_date,
  end_date       date,
  monthly_rent   numeric(12,2) not null,
  service_charge numeric(12,2) not null default 0,
  due_day        int not null default 5 check (due_day between 1 and 28),
  status         lease_status not null default 'active',
  notice_date    date,
  move_out_date  date,
  created_at     timestamptz not null default now()
);
create unique index one_live_lease_per_unit on leases(unit_id) where status in ('active','notice');
create index leases_tenant_idx on leases(tenant_id);

create sequence bill_no_seq;
create sequence slip_no_seq;

-- Rent bill (one per lease per month)
create table invoices (
  id             uuid primary key default gen_random_uuid(),
  lease_id       uuid not null references leases(id) on delete cascade,
  bill_no        text unique,
  period         date not null,               -- first day of the billed month
  rent           numeric(12,2) not null default 0,
  service_charge numeric(12,2) not null default 0,
  utilities      numeric(12,2) not null default 0,
  extras         numeric(12,2) not null default 0,
  adjustments    numeric(12,2) not null default 0,
  total          numeric(12,2) generated always as (rent + service_charge + utilities + extras + adjustments) stored,
  amount_paid    numeric(12,2) not null default 0,
  status         invoice_status not null default 'unpaid',
  due_date       date not null,
  notes          text,
  last_reminded  date,
  created_at     timestamptz not null default now(),
  unique (lease_id, period)
);

-- Rent slip = one payment receipt
create table payments (
  id           uuid primary key default gen_random_uuid(),
  lease_id     uuid not null references leases(id) on delete cascade,
  invoice_id   uuid references invoices(id) on delete set null,
  slip_no      text unique,
  amount       numeric(12,2) not null check (amount > 0),
  method       pay_method not null default 'cash',
  reference    text,                          -- bKash TrxID, cheque no, etc.
  paid_on      date not null default current_date,
  note         text,
  recorded_by  uuid references profiles(id),
  created_at   timestamptz not null default now()
);

-- Advance / security deposit ledger
create table advance_ledger (
  id          uuid primary key default gen_random_uuid(),
  lease_id    uuid not null references leases(id) on delete cascade,
  entry_type  advance_type not null,
  amount      numeric(12,2) not null check (amount > 0),
  note        text,
  entry_date  date not null default current_date,
  created_at  timestamptz not null default now()
);

create table utility_bills (
  id          uuid primary key default gen_random_uuid(),
  lease_id    uuid not null references leases(id) on delete cascade,
  kind        utility_type not null,
  period      date not null,
  amount      numeric(12,2) not null check (amount >= 0),
  due_date    date,
  status      bill_status not null default 'unpaid',
  paid_on     date,
  reference   text,                           -- DESCO / Titas account or token
  invoice_id  uuid references invoices(id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Optional extras: garage, bike parking, generator line, rooftop, storage
create table amenities (
  id           uuid primary key default gen_random_uuid(),
  building_id  uuid not null references buildings(id) on delete cascade,
  name         text not null,
  kind         amenity_kind not null default 'garage',
  monthly_fee  numeric(12,2) not null default 0,
  capacity     int not null default 1 check (capacity > 0),
  description  text,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);

create table amenity_bookings (
  id          uuid primary key default gen_random_uuid(),
  amenity_id  uuid not null references amenities(id) on delete cascade,
  lease_id    uuid not null references leases(id) on delete cascade,
  tenant_id   uuid not null references profiles(id) on delete cascade,
  start_date  date not null default current_date,
  end_date    date,
  status      booking_status not null default 'requested',
  note        text,
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);

create table guards (
  id           uuid primary key default gen_random_uuid(),
  building_id  uuid not null references buildings(id) on delete cascade,
  full_name    text not null,
  phone        text,
  shift        text not null default 'day',
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);

-- Problems in the rented apartment
create table maintenance_requests (
  id           uuid primary key default gen_random_uuid(),
  lease_id     uuid not null references leases(id) on delete cascade,
  raised_by    uuid not null references profiles(id) on delete cascade,
  category     text not null default 'other',  -- plumbing, electrical, gas, lift, water, other
  title        text not null,
  details      text,
  priority     issue_priority not null default 'normal',
  status       issue_status not null default 'open',
  owner_note   text,
  resolved_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- All three complaint types live in one table, discriminated by `kind`
create table complaints (
  id                uuid primary key default gen_random_uuid(),
  building_id       uuid not null references buildings(id) on delete cascade,
  kind              complaint_kind not null,
  filed_by          uuid not null references profiles(id) on delete cascade,
  filer_lease_id    uuid references leases(id) on delete set null,
  against_lease_id  uuid references leases(id) on delete set null,
  against_guard_id  uuid references guards(id) on delete set null,
  subject           text not null,
  details           text,
  status            complaint_status not null default 'open',
  resolution        text,
  filer_label       text,                     -- snapshot, e.g. "Nusrat Jahan, 4B"
  against_label     text,                     -- snapshot, e.g. "Flat 2A" or "Abdul Karim (night guard)"
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint complaint_target check (
    (kind = 'against_guard'    and against_guard_id is not null) or
    (kind = 'tenant_vs_tenant' and against_lease_id is not null and filer_lease_id is not null) or
    (kind = 'owner_vs_tenant'  and against_lease_id is not null)
  )
);

create table move_out_notices (
  id            uuid primary key default gen_random_uuid(),
  lease_id      uuid not null references leases(id) on delete cascade,
  tenant_id     uuid not null references profiles(id) on delete cascade,
  planned_date  date not null,
  reason        text,
  status        notice_status not null default 'submitted',
  owner_note    text,
  created_at    timestamptz not null default now()
);

-- Tenant asks the owner to buy the apartment
create table purchase_inquiries (
  id            uuid primary key default gen_random_uuid(),
  unit_id       uuid not null references units(id) on delete cascade,
  lease_id      uuid references leases(id) on delete set null,
  tenant_id     uuid not null references profiles(id) on delete cascade,
  offer_amount  numeric(14,2),
  payment_plan  text not null default 'full',   -- full, installment, bank_loan
  message       text,
  status        inquiry_status not null default 'sent',
  owner_reply   text,
  created_at    timestamptz not null default now()
);

create table notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id) on delete cascade,
  kind        text not null,
  title       text not null,
  body        text,
  link        text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on notifications(user_id, created_at desc);

-- ---------------------------------------------------------------------
-- Helper functions (security definer so RLS policies stay cheap)
-- ---------------------------------------------------------------------
create or replace function is_building_owner(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from buildings where id = b and owner_id = auth.uid());
$$;

create or replace function lease_owner(l uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select b.owner_id from leases le
  join units u on u.id = le.unit_id
  join buildings b on b.id = u.building_id
  where le.id = l;
$$;

create or replace function lease_building(l uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select u.building_id from leases le join units u on u.id = le.unit_id where le.id = l;
$$;

create or replace function is_lease_owner(l uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select lease_owner(l) = auth.uid();
$$;

create or replace function is_lease_tenant(l uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from leases where id = l and tenant_id = auth.uid());
$$;

create or replace function is_unit_owner(u_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from units u join buildings b on b.id = u.building_id where u.id = u_id and b.owner_id = auth.uid());
$$;

create or replace function is_unit_tenant(u_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from leases where unit_id = u_id and tenant_id = auth.uid());
$$;

create or replace function tenant_building_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct u.building_id from leases le join units u on u.id = le.unit_id
  where le.tenant_id = auth.uid() and le.status in ('active','notice');
$$;

create or replace function notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is not null then
    insert into notifications(user_id, kind, title, body, link) values (p_user, p_kind, p_title, p_body, p_link);
  end if;
end $$;

create or replace function bdt(n numeric) returns text
language sql immutable as $$ select 'Tk ' || to_char(n, 'FM99,99,99,990') $$;

-- ---------------------------------------------------------------------
-- New user: create profile and link any lease created with their email
-- ---------------------------------------------------------------------
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, phone, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    new.raw_user_meta_data->>'phone',
    new.email,
    coalesce((new.raw_user_meta_data->>'role')::user_role, 'tenant')
  );
  update leases set tenant_id = new.id
   where tenant_id is null and lower(tenant_email) = lower(new.email);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function handle_new_user();

-- When an owner creates a lease for an email that already has an account
create or replace function link_lease_tenant() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tenant_id is null then
    select id into new.tenant_id from profiles where lower(email) = lower(new.tenant_email) limit 1;
  end if;
  return new;
end $$;
create trigger leases_link_tenant before insert on leases
for each row execute function link_lease_tenant();

-- ---------------------------------------------------------------------
-- Numbering, totals, timestamps
-- ---------------------------------------------------------------------
create or replace function set_bill_no() returns trigger language plpgsql as $$
begin
  new.bill_no := coalesce(new.bill_no, 'BIL-' || to_char(new.period, 'YYMM') || '-' || lpad(nextval('bill_no_seq')::text, 5, '0'));
  return new;
end $$;
create trigger invoices_bill_no before insert on invoices for each row execute function set_bill_no();

create or replace function set_slip_no() returns trigger language plpgsql as $$
begin
  new.slip_no := coalesce(new.slip_no, 'SLP-' || to_char(new.paid_on, 'YYMM') || '-' || lpad(nextval('slip_no_seq')::text, 5, '0'));
  new.recorded_by := coalesce(new.recorded_by, auth.uid());
  return new;
end $$;
create trigger payments_slip_no before insert on payments for each row execute function set_slip_no();

create or replace function refresh_invoice_paid(p_invoice uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_paid numeric; v_total numeric;
begin
  if p_invoice is null then return; end if;
  select coalesce(sum(amount),0) into v_paid from payments where invoice_id = p_invoice;
  select total into v_total from invoices where id = p_invoice;
  update invoices set amount_paid = v_paid,
    status = case when v_paid >= v_total then 'paid'::invoice_status
                  when v_paid > 0 then 'partial'::invoice_status
                  else 'unpaid'::invoice_status end
  where id = p_invoice;
end $$;

create or replace function payments_after_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_period text;
begin
  if tg_op in ('UPDATE','DELETE') then perform refresh_invoice_paid(old.invoice_id); end if;
  if tg_op in ('INSERT','UPDATE') then perform refresh_invoice_paid(new.invoice_id); end if;
  if tg_op = 'INSERT' then
    select tenant_id into v_tenant from leases where id = new.lease_id;
    select to_char(period, 'FMMonth YYYY') into v_period from invoices where id = new.invoice_id;
    perform notify(v_tenant, 'rent_paid', 'Payment received',
      bdt(new.amount) || coalesce(' for ' || v_period, '') || '. Slip ' || new.slip_no || ' is ready.',
      '/slips/' || new.id);
  end if;
  return null;
end $$;
create trigger payments_changed after insert or update or delete on payments
for each row execute function payments_after_change();

create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create or replace function maint_before_update() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'resolved' and old.status <> 'resolved' then new.resolved_at := now(); end if;
  return new;
end $$;
create trigger maint_touch before update on maintenance_requests for each row execute function maint_before_update();
create trigger compl_touch before update on complaints for each row execute function touch_updated_at();

create or replace function complaint_labels() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'owner_vs_tenant' then
    new.filer_label := 'Owner';
  else
    select coalesce(le.tenant_name || ', ' || u.label, p.full_name) into new.filer_label
      from profiles p left join leases le on le.id = new.filer_lease_id left join units u on u.id = le.unit_id
     where p.id = new.filed_by;
  end if;
  if new.against_guard_id is not null then
    select full_name || ' (' || shift || ' guard)' into new.against_label from guards where id = new.against_guard_id;
  elsif new.kind = 'tenant_vs_tenant' then
    select 'Flat ' || u.label into new.against_label from leases le join units u on u.id = le.unit_id where le.id = new.against_lease_id;
  else
    select le.tenant_name || ', ' || u.label into new.against_label from leases le join units u on u.id = le.unit_id where le.id = new.against_lease_id;
  end if;
  return new;
end $$;
create trigger complaints_labels before insert on complaints for each row execute function complaint_labels();

-- ---------------------------------------------------------------------
-- Notification triggers
-- ---------------------------------------------------------------------
create or replace function invoices_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_tenant uuid;
begin
  select tenant_id into v_tenant from leases where id = new.lease_id;
  perform notify(v_tenant, 'rent_bill', 'New rent bill',
    to_char(new.period, 'FMMonth YYYY') || ': ' || bdt(new.total) || ', due ' || to_char(new.due_date, 'DD Mon'),
    '/bills/' || new.id);
  return null;
end $$;
create trigger invoices_notify after insert on invoices for each row execute function invoices_after_insert();

create or replace function utility_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_tenant uuid;
begin
  select tenant_id into v_tenant from leases where id = new.lease_id;
  perform notify(v_tenant, 'utility', 'Utility bill added',
    initcap(replace(new.kind::text, '_', ' ')) || ' ' || to_char(new.period, 'FMMonth') || ': ' || bdt(new.amount), '/bills');
  return null;
end $$;
create trigger utility_notify after insert on utility_bills for each row execute function utility_after_insert();

create or replace function move_out_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_unit text; v_name text;
begin
  update leases set status = 'notice', notice_date = current_date, move_out_date = new.planned_date
   where id = new.lease_id;
  select u.label, le.tenant_name into v_unit, v_name
    from leases le join units u on u.id = le.unit_id where le.id = new.lease_id;
  perform notify(lease_owner(new.lease_id), 'move_out', 'Tenant wants to leave',
    v_name || ' (' || v_unit || ') plans to move out on ' || to_char(new.planned_date, 'DD Mon YYYY'), '/requests?tab=moveouts');
  return null;
end $$;
create trigger move_out_notify after insert on move_out_notices for each row execute function move_out_after_insert();

create or replace function move_out_after_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'withdrawn' and old.status <> 'withdrawn' then
    update leases set status = 'active', notice_date = null, move_out_date = null where id = new.lease_id and status = 'notice';
    perform notify(lease_owner(new.lease_id), 'move_out', 'Move-out notice withdrawn', 'The tenant is staying.', '/requests?tab=moveouts');
  elsif new.status = 'acknowledged' and old.status <> 'acknowledged' then
    perform notify(new.tenant_id, 'move_out', 'Move-out notice acknowledged', coalesce(new.owner_note, 'Your owner has seen your notice.'), '/lease');
  end if;
  return null;
end $$;
create trigger move_out_update after update on move_out_notices for each row execute function move_out_after_update();

create or replace function maintenance_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform notify(lease_owner(new.lease_id), 'maintenance',
      case when new.priority = 'urgent' then 'Urgent problem reported' else 'Problem reported' end,
      new.title, '/requests?tab=problems');
  elsif new.status <> old.status then
    perform notify(new.raised_by, 'maintenance', 'Problem ' || replace(new.status::text, '_', ' '),
      new.title || coalesce(': ' || new.owner_note, ''), '/requests?tab=problems');
  end if;
  return null;
end $$;
create trigger maintenance_notify after insert or update on maintenance_requests
for each row execute function maintenance_notify();

create or replace function complaint_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_target uuid;
begin
  select owner_id into v_owner from buildings where id = new.building_id;
  if tg_op = 'INSERT' then
    if new.kind = 'owner_vs_tenant' then
      select tenant_id into v_target from leases where id = new.against_lease_id;
      perform notify(v_target, 'complaint', 'Notice from your owner', new.subject, '/requests?tab=complaints');
    else
      perform notify(v_owner, 'complaint',
        case when new.kind = 'against_guard' then 'Complaint against a guard' else 'Complaint between tenants' end,
        new.subject, '/requests?tab=complaints');
    end if;
  elsif new.status <> old.status and new.filed_by <> auth.uid() then
    perform notify(new.filed_by, 'complaint', 'Complaint ' || new.status::text,
      new.subject || coalesce(': ' || new.resolution, ''), '/requests?tab=complaints');
  end if;
  return null;
end $$;
create trigger complaint_notify after insert or update on complaints
for each row execute function complaint_notify();

create or replace function booking_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_name text;
begin
  select b.owner_id, a.name into v_owner, v_name from amenities a join buildings b on b.id = a.building_id where a.id = new.amenity_id;
  if tg_op = 'INSERT' then
    perform notify(v_owner, 'booking', 'Extra requested', v_name, '/requests?tab=bookings');
  elsif new.status <> old.status and new.status in ('approved','declined') then
    perform notify(new.tenant_id, 'booking', v_name || ' ' || new.status::text, coalesce(new.note, ''), '/extras');
  end if;
  return null;
end $$;
create trigger booking_notify after insert or update on amenity_bookings
for each row execute function booking_notify();

create or replace function inquiry_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_unit text;
begin
  select b.owner_id, u.label into v_owner, v_unit from units u join buildings b on b.id = u.building_id where u.id = new.unit_id;
  if tg_op = 'INSERT' then
    perform notify(v_owner, 'purchase', 'Offer to buy ' || v_unit,
      coalesce('Offer ' || bdt(new.offer_amount), 'Your tenant wants to discuss buying this apartment'), '/requests?tab=offers');
  elsif new.status <> old.status then
    perform notify(new.tenant_id, 'purchase', 'Purchase request ' || new.status::text, coalesce(new.owner_reply, ''), '/lease');
  end if;
  return null;
end $$;
create trigger inquiry_notify after insert or update on purchase_inquiries
for each row execute function inquiry_notify();

-- ---------------------------------------------------------------------
-- Summary view (security_invoker so RLS of the caller applies)
-- ---------------------------------------------------------------------
create or replace view lease_summary with (security_invoker = true) as
select
  le.*,
  u.label            as unit_label,
  u.building_id,
  b.name             as building_name,
  b.owner_id,
  coalesce((select sum(total) from invoices i where i.lease_id = le.id), 0)                  as total_billed,
  coalesce((select sum(amount) from payments p where p.lease_id = le.id), 0)                 as total_paid,
  coalesce((select sum(total) from invoices i where i.lease_id = le.id), 0)
    - coalesce((select sum(amount) from payments p where p.lease_id = le.id), 0)
    + coalesce((select sum(amount) from utility_bills ub where ub.lease_id = le.id and ub.status = 'unpaid' and ub.invoice_id is null), 0)
                                                                                              as due_balance,
  coalesce((select sum(case when entry_type = 'deposit' then amount else -amount end)
            from advance_ledger a where a.lease_id = le.id), 0)                              as advance_balance,
  (select min(due_date) from invoices i where i.lease_id = le.id and i.status <> 'paid')     as next_due_date
from leases le
join units u on u.id = le.unit_id
join buildings b on b.id = u.building_id;

-- ---------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------

-- Owner: generate rent bills for every live lease for a month.
-- Pulls in unpaid utility bills for that month and approved extras.
create or replace function generate_monthly_invoices(p_period date) returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_util numeric; v_extra numeric; v_inv uuid; v_count int := 0; v_month date := date_trunc('month', p_period)::date;
begin
  for r in
    select le.* from leases le join units u on u.id = le.unit_id join buildings b on b.id = u.building_id
    where b.owner_id = auth.uid() and le.status in ('active','notice')
  loop
    if exists (select 1 from invoices where lease_id = r.id and period = v_month) then continue; end if;

    select coalesce(sum(amount),0) into v_util from utility_bills
     where lease_id = r.id and status = 'unpaid' and invoice_id is null and period <= v_month;

    select coalesce(sum(a.monthly_fee),0) into v_extra from amenity_bookings ab join amenities a on a.id = ab.amenity_id
     where ab.lease_id = r.id and ab.status = 'approved' and ab.start_date <= (v_month + interval '1 month - 1 day')
       and (ab.end_date is null or ab.end_date >= v_month);

    insert into invoices (lease_id, period, rent, service_charge, utilities, extras, due_date)
    values (r.id, v_month, r.monthly_rent, r.service_charge, v_util, v_extra, v_month + (r.due_day - 1))
    returning id into v_inv;

    update utility_bills set invoice_id = v_inv
     where lease_id = r.id and status = 'unpaid' and invoice_id is null and period <= v_month;

    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- Paying a rent bill also clears the utility bills rolled into it
create or replace function settle_rolled_utilities() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'paid' and old.status <> 'paid' then
    update utility_bills set status = 'paid', paid_on = current_date where invoice_id = new.id and status = 'unpaid';
  end if;
  return null;
end $$;
create trigger invoices_settle_utils after update of status on invoices
for each row execute function settle_rolled_utilities();

-- Tenant: other households in my building (for tenant-vs-tenant complaints).
-- Only exposes unit label and name, never phone or email.
create or replace function building_neighbors() returns table (lease_id uuid, unit_label text, tenant_name text, building_id uuid)
language sql stable security definer set search_path = public as $$
  select le.id, u.label, le.tenant_name, u.building_id
  from leases le join units u on u.id = le.unit_id
  where le.status in ('active','notice')
    and u.building_id in (select tenant_building_ids())
    and le.tenant_id is distinct from auth.uid()
  order by u.label;
$$;

-- Daily job: rent due reminders (3 days before, on the day, then every 3 days while overdue)
create or replace function notify_due_rent() returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_count int := 0; v_tenant uuid;
begin
  for r in
    select * from invoices
    where status <> 'paid'
      and (last_reminded is null or last_reminded <= current_date - 3)
      and due_date <= current_date + 3
  loop
    select tenant_id into v_tenant from leases where id = r.lease_id;
    perform notify(v_tenant, 'rent_due',
      case when r.due_date < current_date then 'Rent overdue'
           when r.due_date = current_date then 'Rent due today'
           else 'Rent due soon' end,
      bdt(r.total - r.amount_paid) || ' for ' || to_char(r.period, 'FMMonth YYYY') || ', due ' || to_char(r.due_date, 'DD Mon'),
      '/bills/' || r.id);
    if r.due_date < current_date then
      perform notify(lease_owner(r.lease_id), 'rent_due', 'Overdue rent',
        bdt(r.total - r.amount_paid) || ' outstanding on ' || r.bill_no, '/billing');
    end if;
    update invoices set last_reminded = current_date where id = r.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- Schedule it daily at 09:00 Asia/Dhaka (03:00 UTC). Requires pg_cron (Database > Extensions).
create extension if not exists pg_cron;
select cron.schedule('bari-rent-reminders', '0 3 * * *', $$select public.notify_due_rent()$$);

-- ---------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------
alter table profiles             enable row level security;
alter table buildings            enable row level security;
alter table units                enable row level security;
alter table leases               enable row level security;
alter table invoices             enable row level security;
alter table payments             enable row level security;
alter table advance_ledger       enable row level security;
alter table utility_bills        enable row level security;
alter table amenities            enable row level security;
alter table amenity_bookings     enable row level security;
alter table guards               enable row level security;
alter table maintenance_requests enable row level security;
alter table complaints           enable row level security;
alter table move_out_notices     enable row level security;
alter table purchase_inquiries   enable row level security;
alter table notifications        enable row level security;

-- profiles
create policy "own profile" on profiles for select using (id = auth.uid());
create or replace function is_my_tenant(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from leases le where le.tenant_id = p and lease_owner(le.id) = auth.uid());
$$;
create policy "owner sees tenants" on profiles for select using (is_my_tenant(id));
create policy "update own profile" on profiles for update using (id = auth.uid()) with check (id = auth.uid());
-- role changes are blocked by trigger below
create or replace function lock_role() returns trigger language plpgsql as $$
begin
  if new.role <> old.role and auth.uid() is not null then raise exception 'role cannot be changed'; end if;
  return new;
end $$;
create trigger profiles_lock_role before update on profiles for each row execute function lock_role();

-- buildings
create policy "owner manages buildings" on buildings for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "tenant reads building" on buildings for select using (id in (select tenant_building_ids()));

-- units
create policy "owner manages units" on units for all using (is_building_owner(building_id)) with check (is_building_owner(building_id));
create policy "tenant reads own unit" on units for select using (is_unit_tenant(id));

-- leases
create policy "owner manages leases" on leases for all using (is_unit_owner(unit_id)) with check (is_unit_owner(unit_id));
create policy "tenant reads lease" on leases for select using (tenant_id = auth.uid());

-- money tables: owner full, tenant read-only
create policy "owner invoices"  on invoices       for all using (is_lease_owner(lease_id)) with check (is_lease_owner(lease_id));
create policy "tenant invoices" on invoices       for select using (is_lease_tenant(lease_id));
create policy "owner payments"  on payments       for all using (is_lease_owner(lease_id)) with check (is_lease_owner(lease_id));
create policy "tenant payments" on payments       for select using (is_lease_tenant(lease_id));
create policy "owner advance"   on advance_ledger for all using (is_lease_owner(lease_id)) with check (is_lease_owner(lease_id));
create policy "tenant advance"  on advance_ledger for select using (is_lease_tenant(lease_id));
create policy "owner utility"   on utility_bills  for all using (is_lease_owner(lease_id)) with check (is_lease_owner(lease_id));
create policy "tenant utility"  on utility_bills  for select using (is_lease_tenant(lease_id));

-- amenities and bookings
create policy "owner amenities" on amenities for all using (is_building_owner(building_id)) with check (is_building_owner(building_id));
create policy "tenant amenities" on amenities for select using (is_active and building_id in (select tenant_building_ids()));
create policy "owner bookings" on amenity_bookings for all
  using (exists (select 1 from amenities a where a.id = amenity_id and is_building_owner(a.building_id)));
create policy "tenant reads bookings" on amenity_bookings for select using (tenant_id = auth.uid());
create policy "tenant requests booking" on amenity_bookings for insert
  with check (tenant_id = auth.uid() and is_lease_tenant(lease_id) and status = 'requested');
create policy "tenant cancels booking" on amenity_bookings for update
  using (tenant_id = auth.uid()) with check (tenant_id = auth.uid() and status = 'cancelled');

-- guards
create policy "owner guards" on guards for all using (is_building_owner(building_id)) with check (is_building_owner(building_id));
create policy "tenant reads guards" on guards for select using (is_active and building_id in (select tenant_building_ids()));

-- maintenance
create policy "owner maintenance" on maintenance_requests for all using (is_lease_owner(lease_id));
create policy "tenant reads maintenance" on maintenance_requests for select using (is_lease_tenant(lease_id));
create policy "tenant raises maintenance" on maintenance_requests for insert
  with check (raised_by = auth.uid() and is_lease_tenant(lease_id) and status = 'open');

-- complaints
create policy "owner complaints" on complaints for all using (is_building_owner(building_id))
  with check (is_building_owner(building_id) and (kind = 'owner_vs_tenant' or filed_by <> auth.uid()));
create policy "tenant reads complaints" on complaints for select using (
  filed_by = auth.uid() or (kind = 'owner_vs_tenant' and is_lease_tenant(against_lease_id)));
create policy "tenant files complaint" on complaints for insert with check (
  filed_by = auth.uid()
  and kind in ('tenant_vs_tenant','against_guard')
  and building_id in (select tenant_building_ids())
  and (filer_lease_id is null or is_lease_tenant(filer_lease_id))
  and status = 'open');

-- move-out notices
create policy "owner moveouts" on move_out_notices for all using (is_lease_owner(lease_id));
create policy "tenant reads moveouts" on move_out_notices for select using (tenant_id = auth.uid());
create policy "tenant gives notice" on move_out_notices for insert
  with check (tenant_id = auth.uid() and is_lease_tenant(lease_id) and planned_date >= current_date and status = 'submitted');
create policy "tenant withdraws notice" on move_out_notices for update
  using (tenant_id = auth.uid()) with check (tenant_id = auth.uid() and status = 'withdrawn');

-- purchase inquiries
create policy "owner offers" on purchase_inquiries for all using (is_unit_owner(unit_id));
create policy "tenant reads offers" on purchase_inquiries for select using (tenant_id = auth.uid());
create policy "tenant makes offer" on purchase_inquiries for insert with check (
  tenant_id = auth.uid() and status = 'sent'
  and is_unit_tenant(unit_id));

-- notifications
create policy "own notifications" on notifications for select using (user_id = auth.uid());
create policy "mark own read" on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- Grants and realtime
-- ---------------------------------------------------------------------
grant select on lease_summary to authenticated;
grant execute on function generate_monthly_invoices(date) to authenticated;
grant execute on function building_neighbors() to authenticated;
revoke execute on function notify_due_rent() from public, anon, authenticated;
revoke execute on function notify(uuid, text, text, text, text) from public, anon, authenticated;

alter publication supabase_realtime add table notifications;
