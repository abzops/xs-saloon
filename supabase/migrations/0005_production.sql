-- XS Salon 0005 — production hardening.
-- GST per line (services 5%, products at their own rate), leave and closed days,
-- role-correct access to money, race-free and rate-limited booking, client
-- self-service cancellation, UPI ID, safer sample data.

-- ───────────── Columns ─────────────
alter table public.salons add column if not exists is_demo boolean not null default false;
alter table public.salons add column if not exists upi_id text;
alter table public.salons drop constraint if exists salons_upi_id_check;
alter table public.salons add constraint salons_upi_id_check check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,100}@[A-Za-z][A-Za-z0-9.]{1,63}$');
-- Beauty and physical well-being services: 5% without ITC since 22 Sep 2025 (18% is no longer allowed).
alter table public.salons alter column gst_rate_bp set default 500;
update public.salons set gst_rate_bp = 500 where gst_rate_bp = 1800 and not gst_enabled;
alter table public.products add column if not exists gst_rate_bp integer not null default 1800 check (gst_rate_bp in (0, 500, 1800, 4000));

alter table public.invoice_items add column if not exists sort integer not null default 0;
alter table public.invoice_items add column if not exists gst_rate_bp integer not null default 0;
alter table public.invoice_items add column if not exists taxable_paise bigint not null default 0;
alter table public.invoice_items add column if not exists tax_paise bigint not null default 0;

alter table public.appointments add column if not exists public_token uuid not null default gen_random_uuid();
create unique index if not exists appointments_public_token_uq on public.appointments(public_token);
create index if not exists appointments_online_idx on public.appointments(salon_id, created_at desc) where source = 'online';
create index if not exists appointments_invoice_idx on public.appointments(invoice_id) where invoice_id is not null;
create index if not exists invoices_appointment_idx on public.invoices(appointment_id) where appointment_id is not null;
create index if not exists services_category_idx on public.services(category_id);

-- ───────────── Leave and closed days ─────────────
create table if not exists public.time_off (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  staff_id uuid references public.salon_staff(id) on delete cascade, -- null = whole salon closed
  start_at timestamptz not null,
  end_at timestamptz not null,
  reason text check (length(reason) <= 120),
  created_by uuid,
  created_at timestamptz not null default now(),
  check (end_at > start_at)
);
create index if not exists time_off_salon_idx on public.time_off(salon_id, start_at);
create index if not exists time_off_staff_idx on public.time_off(staff_id);
alter table public.time_off enable row level security;
revoke all on public.time_off from anon, authenticated;
grant select on public.time_off to authenticated;
drop policy if exists time_off_read on public.time_off;
create policy time_off_read on public.time_off for select to authenticated using (is_salon_member(salon_id));

-- Public booking throttle (hashed address only; no client can read it).
create table if not exists public.booking_throttle (
  id bigint generated always as identity primary key,
  salon_id uuid not null references public.salons(id) on delete cascade,
  ip_hash text,
  at timestamptz not null default now()
);
create index if not exists booking_throttle_idx on public.booking_throttle(salon_id, at desc);
alter table public.booking_throttle enable row level security;
revoke all on public.booking_throttle from anon, authenticated;

-- ───────────── Access ─────────────
-- Money is visible to people who bill or read reports. Stylists see the calendar, not the bills.
create or replace function public.can_see_bills(p_salon uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select has_perm(p_salon, 'billing.create') or has_perm(p_salon, 'reports.view');
$$;
revoke execute on function public.can_see_bills(uuid) from public, anon;
grant execute on function public.can_see_bills(uuid) to authenticated;
alter policy inv_read on public.invoices using (can_see_bills(salon_id));
alter policy inv_items_read on public.invoice_items using (can_see_bills(salon_id));
alter policy pay_read on public.payments using (can_see_bills(salon_id));
alter policy staff_read on public.salon_staff using (is_salon_member(salon_id) or user_id = (select auth.uid()));

-- Stock only moves through adjust_stock/checkout, so every change is logged.
revoke insert, update, delete, truncate on public.products from authenticated;
grant insert (salon_id, name, brand, sku, kind, price_paise, cost_paise, reorder_level, unit, status, gst_rate_bp) on public.products to authenticated;
grant update (salon_id, name, brand, sku, kind, price_paise, cost_paise, reorder_level, unit, status, gst_rate_bp) on public.products to authenticated;
grant update (upi_id) on public.salons to authenticated;
-- Money, stock history and logs are written by functions only.
revoke insert, update, delete, truncate on public.invoices, public.invoice_items, public.payments, public.expenses, public.stock_moves,
  public.audit_logs, public.appointments, public.appointment_services, public.salon_staff, public.salon_subscriptions, public.role_permissions from authenticated;
revoke delete, truncate on public.salons, public.clients, public.services from authenticated;

-- A suspended salon can be read but not changed.
create or replace function public.require_perm(p_salon uuid, p_perm text)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in' using errcode = '28000'; end if;
  if not has_perm(p_salon, p_perm) then raise exception 'You do not have permission for this action' using errcode = '42501'; end if;
  if p_perm <> 'reports.view' and (select status from salons where id = p_salon) <> 'active' then
    raise exception 'This salon is suspended. Write to support@xelorsoft.com';
  end if;
end $$;
revoke execute on function public.require_perm(uuid,text) from public, anon, authenticated;

create or replace function public.my_salons()
returns table(salon_id uuid, name text, slug text, role text, city text)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, s.slug, st.role, s.city
  from salon_staff st join salons s on s.id = st.salon_id
  where st.user_id = auth.uid() and st.status = 'active'
  order by s.created_at;
$$;

-- Staff invites are only linked to a confirmed email address.
create or replace function public.claim_invites()
returns integer language plpgsql security definer set search_path = public as $$
declare v_email text; v_n int;
begin
  select lower(email) into v_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if v_email is null then return 0; end if;
  update salon_staff s set user_id = auth.uid()
   where s.user_id is null and lower(s.email) = v_email and s.status = 'active'
     and not exists (select 1 from salon_staff x where x.salon_id = s.salon_id and x.user_id = auth.uid());
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.save_staff(
  p_salon uuid, p_staff uuid, p_display_name text, p_role text, p_title text default null,
  p_phone text default null, p_email text default null, p_color text default '#8b8b93',
  p_commission_bp int default 0, p_product_commission_bp int default 0, p_bookable boolean default true,
  p_work_days smallint[] default '{1,2,3,4,5,6}', p_work_start time default null, p_work_end time default null,
  p_status text default 'active')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_old salon_staff;
begin
  perform require_perm(p_salon, 'staff.manage');
  if p_role not in ('owner','manager','receptionist','stylist') then raise exception 'Invalid role'; end if;
  if p_staff is not null then
    select * into v_old from salon_staff where id = p_staff and salon_id = p_salon for update;
    if not found then raise exception 'Staff not found'; end if;
    if v_old.role = 'owner' and (p_role <> 'owner' or p_status <> 'active')
       and (select count(*) from salon_staff where salon_id = p_salon and role = 'owner' and status = 'active') <= 1 then
      raise exception 'A salon must keep at least one active owner';
    end if;
    if v_old.user_id = auth.uid() and p_status <> 'active' then raise exception 'You cannot deactivate yourself'; end if;
    update salon_staff set display_name = trim(p_display_name), role = p_role, title = nullif(trim(p_title),''),
      phone = nullif(trim(p_phone),''),
      email = case when v_old.user_id is null then nullif(lower(trim(p_email)),'') else email end,
      color = coalesce(p_color,'#8b8b93'), commission_bp = coalesce(p_commission_bp,0),
      product_commission_bp = coalesce(p_product_commission_bp,0), bookable = coalesce(p_bookable,true),
      work_days = coalesce(p_work_days,'{1,2,3,4,5,6}'), work_start = p_work_start, work_end = p_work_end,
      status = p_status
    where id = p_staff;
    v_id := p_staff;
    perform log_audit(p_salon, 'update', 'staff', v_id, to_jsonb(v_old));
  else
    insert into salon_staff(salon_id, display_name, role, title, phone, email, color, commission_bp, product_commission_bp,
      bookable, work_days, work_start, work_end, status,
      sort)
    values (p_salon, trim(p_display_name), p_role, nullif(trim(p_title),''), nullif(trim(p_phone),''),
      nullif(lower(trim(p_email)),''), coalesce(p_color,'#8b8b93'), coalesce(p_commission_bp,0), coalesce(p_product_commission_bp,0),
      coalesce(p_bookable,true), coalesce(p_work_days,'{1,2,3,4,5,6}'), p_work_start, p_work_end, coalesce(p_status,'active'),
      (select coalesce(max(sort),0)+1 from salon_staff where salon_id = p_salon))
    returning id into v_id;
    -- link immediately if that email already has a confirmed account
    update salon_staff set user_id = u.id from auth.users u
     where salon_staff.id = v_id and salon_staff.email is not null and lower(u.email) = salon_staff.email and u.email_confirmed_at is not null
       and not exists (select 1 from salon_staff x where x.salon_id = p_salon and x.user_id = u.id);
    perform log_audit(p_salon, 'create', 'staff', v_id, jsonb_build_object('name', p_display_name, 'role', p_role));
  end if;
  return v_id;
end $$;

create or replace function public.void_invoice(p_salon uuid, p_invoice uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v invoices; it invoice_items;
begin
  perform require_perm(p_salon, 'billing.void');
  if coalesce(trim(p_reason),'') = '' then raise exception 'A reason is required'; end if;
  select * into v from invoices where id = p_invoice and salon_id = p_salon for update;
  if not found then raise exception 'Invoice not found'; end if;
  if v.status = 'void' then return; end if;
  for it in select * from invoice_items where invoice_id = p_invoice and kind = 'product' loop
    update products set stock_qty = stock_qty + it.qty where id = it.ref_id;
    insert into stock_moves(salon_id, product_id, qty, reason, ref_id, created_by) values (p_salon, it.ref_id, it.qty, 'void', p_invoice, auth.uid());
  end loop;
  update payments set status = 'void' where invoice_id = p_invoice;
  update invoices set status = 'void', void_reason = trim(p_reason), voided_at = now() where id = p_invoice;
  if v.appointment_id is not null then update appointments set status = 'arrived', invoice_id = null where id = v.appointment_id; end if;
  if v.client_id is not null then
    update clients set visit_count = greatest(visit_count - 1, 0), total_spent_paise = greatest(total_spent_paise - v.total_paise, 0),
      last_visit_at = (select max(i.created_at) from invoices i where i.client_id = v.client_id and i.status <> 'void')
    where id = v.client_id;
  end if;
  perform log_audit(p_salon, 'void', 'invoice', p_invoice, jsonb_build_object('no', v.invoice_no, 'total', v.total_paise), p_reason);
end $$;

-- ───────────── Scheduling ─────────────
create or replace function public._staff_free(p_staff uuid, p_start timestamptz, p_end timestamptz, p_ignore uuid default null)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare st salon_staff; sa salons; v_local_start timestamp; v_local_end timestamp; v_open time; v_close time;
begin
  select * into st from salon_staff where id = p_staff;
  if not found or st.status <> 'active' or not st.bookable then return false; end if;
  select * into sa from salons where id = st.salon_id;
  v_local_start := p_start at time zone sa.timezone;
  v_local_end := p_end at time zone sa.timezone;
  if v_local_start::date <> (v_local_end - interval '1 second')::date then return false; end if;
  if not (extract(dow from v_local_start)::smallint = any(st.work_days)) then return false; end if;
  v_open := greatest(sa.open_time, coalesce(st.work_start, sa.open_time));
  v_close := least(sa.close_time, coalesce(st.work_end, sa.close_time));
  if v_local_start::time < v_open or (v_local_end - interval '1 second')::time >= v_close then return false; end if;
  if exists (select 1 from time_off o where o.salon_id = st.salon_id and (o.staff_id is null or o.staff_id = p_staff)
             and o.start_at < p_end and o.end_at > p_start) then return false; end if;
  return not exists (
    select 1 from appointments a
    where a.staff_id = p_staff and a.id is distinct from p_ignore
      and a.status not in ('cancelled','no_show')
      and a.start_at < p_end and a.end_at > p_start);
end $$;

create or replace function public.add_time_off(p_salon uuid, p_staff uuid, p_start timestamptz, p_end timestamptz, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_me salon_staff; v_clash int;
begin
  perform require_perm(p_salon, 'calendar.manage');
  select * into v_me from salon_staff where salon_id = p_salon and user_id = auth.uid();
  if p_staff is null and v_me.role not in ('owner','manager') then raise exception 'Only the owner or manager can close the salon'; end if;
  if v_me.role = 'stylist' and p_staff is distinct from v_me.id then raise exception 'You can only add your own leave'; end if;
  if p_staff is not null and not exists (select 1 from salon_staff where id = p_staff and salon_id = p_salon) then raise exception 'Team member not found'; end if;
  if p_end is null or p_start is null or p_end <= p_start then raise exception 'The end must be after the start'; end if;
  if p_end > p_start + interval '120 days' then raise exception 'Leave can be up to 120 days at a time'; end if;
  insert into time_off(salon_id, staff_id, start_at, end_at, reason, created_by)
  values (p_salon, p_staff, p_start, p_end, left(nullif(trim(p_reason),''),120), auth.uid()) returning id into v_id;
  -- bookings that already sit inside the leave still need a human decision
  select count(*) into v_clash from appointments a where a.salon_id = p_salon and (p_staff is null or a.staff_id = p_staff)
    and a.status in ('booked','confirmed') and a.start_at < p_end and a.end_at > p_start;
  perform log_audit(p_salon, 'create', 'time_off', v_id, jsonb_build_object('staff', p_staff, 'from', p_start, 'to', p_end));
  return jsonb_build_object('id', v_id, 'clashes', v_clash);
end $$;

create or replace function public.remove_time_off(p_salon uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v time_off; v_me salon_staff;
begin
  perform require_perm(p_salon, 'calendar.manage');
  select * into v from time_off where id = p_id and salon_id = p_salon;
  if not found then return; end if;
  select * into v_me from salon_staff where salon_id = p_salon and user_id = auth.uid();
  if v.staff_id is null and v_me.role not in ('owner','manager') then raise exception 'Only the owner or manager can reopen the salon'; end if;
  if v_me.role = 'stylist' and v.staff_id is distinct from v_me.id then raise exception 'You can only change your own leave'; end if;
  delete from time_off where id = p_id;
  perform log_audit(p_salon, 'delete', 'time_off', p_id, to_jsonb(v));
end $$;

create or replace function public.book_appointment(
  p_salon uuid, p_client uuid, p_staff uuid, p_start timestamptz, p_service_ids uuid[],
  p_source text default 'walk_in', p_notes text default null, p_appointment uuid default null,
  p_force boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_minutes int; v_end timestamptz; v_old appointments;
begin
  perform require_perm(p_salon, 'calendar.manage');
  if coalesce(array_length(p_service_ids,1),0) = 0 then raise exception 'Pick at least one service'; end if;
  -- one booking at a time per salon: two desks can never take the same slot
  perform 1 from salons where id = p_salon for update;
  if not exists (select 1 from clients where id = p_client and salon_id = p_salon) then raise exception 'Client not found'; end if;
  if not exists (select 1 from salon_staff where id = p_staff and salon_id = p_salon and status = 'active') then raise exception 'Staff not found'; end if;

  select sum(s.duration_min) into v_minutes
  from unnest(p_service_ids) with ordinality u(sid, ord) join services s on s.id = u.sid and s.salon_id = p_salon;
  if v_minutes is null or (select count(*) from unnest(p_service_ids) u join services s on s.id = u and s.salon_id = p_salon) <> array_length(p_service_ids,1) then
    raise exception 'One of the services was not found';
  end if;
  v_end := p_start + make_interval(mins => v_minutes);

  if not p_force then
    if exists (select 1 from appointments a where a.staff_id = p_staff and a.id is distinct from p_appointment
       and a.status not in ('cancelled','no_show') and a.start_at < v_end and a.end_at > p_start) then
      raise exception 'This stylist already has an appointment at that time';
    end if;
    if exists (select 1 from time_off o where o.salon_id = p_salon and o.staff_id is null and o.start_at < v_end and o.end_at > p_start) then
      raise exception 'The salon is marked closed at that time';
    end if;
    if exists (select 1 from time_off o where o.staff_id = p_staff and o.start_at < v_end and o.end_at > p_start) then
      raise exception 'This stylist is on leave at that time';
    end if;
  end if;

  if p_appointment is null then
    insert into appointments(salon_id, client_id, staff_id, start_at, end_at, source, notes, created_by)
    values (p_salon, p_client, p_staff, p_start, v_end, coalesce(p_source,'walk_in'), nullif(trim(p_notes),''), auth.uid())
    returning id into v_id;
  else
    select * into v_old from appointments where id = p_appointment and salon_id = p_salon for update;
    if not found then raise exception 'Appointment not found'; end if;
    if v_old.status in ('completed','cancelled','no_show') then raise exception 'This appointment can no longer be changed'; end if;
    update appointments set client_id = p_client, staff_id = p_staff, start_at = p_start, end_at = v_end,
      notes = nullif(trim(p_notes),'') where id = p_appointment;
    update appointment_services set active = false where appointment_id = p_appointment and active;
    v_id := p_appointment;
    perform log_audit(p_salon, 'reschedule', 'appointment', v_id, jsonb_build_object('from', v_old.start_at, 'to', p_start));
  end if;

  insert into appointment_services(appointment_id, salon_id, service_id, name, duration_min, price_paise, sort)
  select v_id, p_salon, s.id, s.name, s.duration_min, s.price_paise, u.ord
  from unnest(p_service_ids) with ordinality u(sid, ord) join services s on s.id = u.sid;
  return v_id;
end $$;

create or replace function public.set_appointment_status(p_salon uuid, p_appointment uuid, p_status text, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_old appointments;
begin
  perform require_perm(p_salon, 'calendar.manage');
  if p_status not in ('booked','confirmed','arrived','in_service','cancelled','no_show') then raise exception 'Invalid status'; end if;
  perform 1 from salons where id = p_salon for update;
  select * into v_old from appointments where id = p_appointment and salon_id = p_salon for update;
  if not found then raise exception 'Appointment not found'; end if;
  if v_old.status = 'completed' then raise exception 'This appointment is already billed'; end if;
  -- undoing a cancellation must not land on top of another booking
  if v_old.status in ('cancelled','no_show') and p_status not in ('cancelled','no_show') and exists (
      select 1 from appointments a where a.staff_id = v_old.staff_id and a.id <> v_old.id and a.status not in ('cancelled','no_show')
        and a.start_at < v_old.end_at and a.end_at > v_old.start_at) then
    raise exception 'That time is already taken by another booking';
  end if;
  update appointments set status = p_status,
    cancel_reason = case when p_status in ('cancelled','no_show') then nullif(trim(p_reason),'') else null end
  where id = p_appointment;
  perform log_audit(p_salon, 'status', 'appointment', p_appointment, jsonb_build_object('from', v_old.status, 'to', p_status), p_reason);
end $$;

-- ───────────── Billing: GST worked out line by line ─────────────
create or replace function public.checkout(
  p_salon uuid, p_client uuid, p_appointment uuid, p_items jsonb, p_discount_paise bigint default 0,
  p_tip_paise bigint default 0, p_payments jsonb default '[]', p_notes text default null, p_idempotency_key uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  sa salons; v_inv uuid; v_no text; v_seq int; v_sub bigint := 0; v_disc bigint := greatest(coalesce(p_discount_paise,0),0);
  v_tip bigint := greatest(coalesce(p_tip_paise,0),0); v_net bigint; v_tax bigint := 0; v_taxable bigint := 0; v_total bigint;
  v_paid bigint := 0; it jsonb; pay jsonb; v_line bigint; v_qty numeric; v_price bigint; v_ldisc bigint; v_kind text; v_ref uuid; v_staff uuid;
  v_existing invoices; v_status text; v_prod products; v_n int := 0; v_rate int; li record;
  v_cum bigint := 0; v_prev bigint := 0; v_share bigint; v_ltax bigint; v_ltaxable bigint;
begin
  perform require_perm(p_salon, 'billing.create');
  select * into sa from salons where id = p_salon for update;
  if p_idempotency_key is not null then
    select * into v_existing from invoices where salon_id = p_salon and idempotency_key = p_idempotency_key;
    if found then return jsonb_build_object('invoice_id', v_existing.id, 'invoice_no', v_existing.invoice_no, 'total_paise', v_existing.total_paise, 'duplicate', true); end if;
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one item to the bill'; end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'A bill can have up to 100 items'; end if;
  if p_client is not null and not exists (select 1 from clients where id = p_client and salon_id = p_salon) then raise exception 'Client not found'; end if;
  if p_appointment is not null and not exists (select 1 from appointments where id = p_appointment and salon_id = p_salon and status not in ('completed','cancelled')) then
    raise exception 'Appointment is not open for billing';
  end if;

  v_seq := sa.invoice_seq + 1;
  update salons set invoice_seq = v_seq where id = p_salon;
  v_no := sa.invoice_prefix || '-' || to_char(now() at time zone sa.timezone, 'YYMM') || '-' || lpad(v_seq::text, greatest(4, length(v_seq::text)), '0');

  insert into invoices(salon_id, invoice_no, client_id, appointment_id, notes, idempotency_key, created_by)
  values (p_salon, v_no, p_client, p_appointment, nullif(trim(p_notes),''), p_idempotency_key, auth.uid())
  returning id into v_inv;

  for it in select * from jsonb_array_elements(p_items) loop
    v_n := v_n + 1;
    v_kind := coalesce(it->>'kind','custom');
    v_ref := nullif(it->>'ref_id','')::uuid;
    v_staff := nullif(it->>'staff_id','')::uuid;
    v_qty := coalesce((it->>'qty')::numeric, 1);
    v_price := coalesce((it->>'unit_price_paise')::bigint, 0);
    v_ldisc := greatest(coalesce((it->>'discount_paise')::bigint, 0), 0);
    if v_kind not in ('service','product','custom') then raise exception 'Invalid item'; end if;
    if v_qty <= 0 or v_qty > 1000 or v_price < 0 or v_price > 1000000000 then raise exception 'Invalid quantity or price'; end if;
    v_line := round(v_qty * v_price)::bigint - v_ldisc;
    if v_line < 0 then raise exception 'Line discount is larger than the line amount'; end if;
    if v_staff is not null and not exists (select 1 from salon_staff where id = v_staff and salon_id = p_salon) then raise exception 'Team member not found'; end if;
    v_rate := sa.gst_rate_bp;
    if v_kind = 'product' then
      select * into v_prod from products where id = v_ref and salon_id = p_salon for update;
      if not found then raise exception 'Product not found'; end if;
      v_rate := v_prod.gst_rate_bp;
      update products set stock_qty = stock_qty - v_qty where id = v_prod.id;
      insert into stock_moves(salon_id, product_id, qty, reason, ref_id, created_by) values (p_salon, v_prod.id, -v_qty, 'sale', v_inv, auth.uid());
    elsif v_kind = 'service' and v_ref is not null and not exists (select 1 from services where id = v_ref and salon_id = p_salon) then
      raise exception 'One of the services was not found';
    end if;
    insert into invoice_items(invoice_id, salon_id, kind, ref_id, name, staff_id, qty, unit_price_paise, discount_paise, total_paise, sort, gst_rate_bp)
    values (v_inv, p_salon, v_kind, v_ref, left(coalesce(nullif(trim(it->>'name'),''),'Item'),120), v_staff, v_qty, v_price, v_ldisc, v_line, v_n,
            case when sa.gst_enabled then v_rate else 0 end);
    v_sub := v_sub + v_line;
  end loop;

  if v_disc > v_sub then raise exception 'Discount is larger than the bill'; end if;
  v_net := v_sub - v_disc;

  -- The bill discount is shared across lines (running total, so the paise always add up),
  -- then each line's GST is worked out at its own rate. Commission is on the pre-GST amount.
  for li in select ii.id, ii.kind, ii.total_paise, ii.gst_rate_bp, st.commission_bp, st.product_commission_bp
            from invoice_items ii left join salon_staff st on st.id = ii.staff_id where ii.invoice_id = v_inv order by ii.sort loop
    v_cum := v_cum + li.total_paise;
    v_share := case when v_sub = 0 then 0 else round(v_cum::numeric * v_net / v_sub)::bigint end - v_prev;
    v_prev := v_prev + v_share;
    if sa.prices_include_tax then
      v_ltax := round(v_share::numeric * li.gst_rate_bp / (10000 + li.gst_rate_bp))::bigint; v_ltaxable := v_share - v_ltax;
    else
      v_ltax := round(v_share::numeric * li.gst_rate_bp / 10000)::bigint; v_ltaxable := v_share;
    end if;
    update invoice_items set tax_paise = v_ltax, taxable_paise = v_ltaxable,
      commission_paise = round(v_ltaxable::numeric * coalesce(case li.kind when 'product' then li.product_commission_bp else li.commission_bp end, 0) / 10000)::bigint
    where id = li.id;
    v_tax := v_tax + v_ltax; v_taxable := v_taxable + v_ltaxable;
  end loop;
  v_total := v_taxable + v_tax;

  for pay in select * from jsonb_array_elements(coalesce(p_payments,'[]'::jsonb)) loop
    if coalesce((pay->>'amount_paise')::bigint,0) > 0 then
      insert into payments(salon_id, invoice_id, method, amount_paise, reference, created_by)
      values (p_salon, v_inv, coalesce(pay->>'method','cash'), (pay->>'amount_paise')::bigint, nullif(trim(pay->>'reference'),''), auth.uid());
      v_paid := v_paid + (pay->>'amount_paise')::bigint;
    end if;
  end loop;
  if v_paid > v_total + v_tip then raise exception 'Payment is more than the bill amount'; end if;
  v_status := case when v_paid >= v_total + v_tip then 'paid' when v_paid > 0 then 'partial' else 'unpaid' end;
  if v_status <> 'paid' and p_client is null then raise exception 'Choose the client before leaving a balance due'; end if;

  update invoices set subtotal_paise = v_sub, discount_paise = v_disc, taxable_paise = v_taxable, tax_paise = v_tax,
    total_paise = v_total, tip_paise = v_tip, paid_paise = v_paid, gst_rate_bp = case when sa.gst_enabled then sa.gst_rate_bp else 0 end, status = v_status
  where id = v_inv;

  if p_appointment is not null then
    update appointments set status = 'completed', invoice_id = v_inv where id = p_appointment;
  end if;
  if p_client is not null then
    update clients set visit_count = visit_count + 1, total_spent_paise = total_spent_paise + v_total, last_visit_at = now()
    where id = p_client;
  end if;
  perform log_audit(p_salon, 'create', 'invoice', v_inv, jsonb_build_object('no', v_no, 'total', v_total));
  return jsonb_build_object('invoice_id', v_inv, 'invoice_no', v_no, 'total_paise', v_total, 'tax_paise', v_tax, 'paid_paise', v_paid, 'status', v_status);
end $$;

-- ───────────── Dashboard: each role sees what it should ─────────────
create or replace function public.dashboard_summary(p_salon uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare sa salons; v_today date; v_start timestamptz; v_end timestamptz; v_month timestamptz; r jsonb;
begin
  if not is_salon_member(p_salon) then raise exception 'Not allowed'; end if;
  select * into sa from salons where id = p_salon;
  v_today := (now() at time zone sa.timezone)::date;
  v_start := v_today::timestamp at time zone sa.timezone;
  v_end := (v_today + 1)::timestamp at time zone sa.timezone;
  v_month := date_trunc('month', v_today::timestamp) at time zone sa.timezone;
  r := jsonb_build_object(
    'today', v_today,
    'appts_today', (select count(*) from appointments where salon_id = p_salon and start_at >= v_start and start_at < v_end and status <> 'cancelled'),
    'appts_by_status', (select coalesce(jsonb_object_agg(status, n),'{}') from (select status, count(*) n from appointments where salon_id = p_salon and start_at >= v_start and start_at < v_end group by status) x),
    'online_today', (select count(*) from appointments where salon_id = p_salon and source = 'online' and created_at >= v_start and created_at < v_end),
    'new_clients_month', (select count(*) from clients where salon_id = p_salon and created_at >= v_month),
    'clients_total', (select count(*) from clients where salon_id = p_salon and status = 'active'),
    'low_stock', (select count(*) from products where salon_id = p_salon and status = 'active' and stock_qty <= reorder_level),
    'birthdays_week', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',full_name,'phone',phone,'date',date_of_birth)),'[]') from clients
        where salon_id = p_salon and date_of_birth is not null and status = 'active'
          and to_char(date_of_birth,'MMDD') in (select to_char(v_today + g, 'MMDD') from generate_series(0,6) g)));
  if can_see_bills(p_salon) then
    r := r || jsonb_build_object(
      'revenue_today', (select coalesce(sum(total_paise),0) from invoices where salon_id = p_salon and status <> 'void' and created_at >= v_start and created_at < v_end),
      'collected_today', (select coalesce(sum(amount_paise),0) from payments where salon_id = p_salon and status = 'ok' and created_at >= v_start and created_at < v_end),
      'methods_today', (select coalesce(jsonb_object_agg(method, s),'{}') from (select method, sum(amount_paise) s from payments where salon_id = p_salon and status = 'ok' and created_at >= v_start and created_at < v_end group by method) m),
      'bills_today', (select count(*) from invoices where salon_id = p_salon and status <> 'void' and created_at >= v_start and created_at < v_end),
      'dues_paise', (select coalesce(sum(total_paise + tip_paise - paid_paise),0) from invoices where salon_id = p_salon and status in ('partial','unpaid')));
  end if;
  if has_perm(p_salon, 'reports.view') then
    r := r || jsonb_build_object(
      'revenue_month', (select coalesce(sum(total_paise),0) from invoices where salon_id = p_salon and status <> 'void' and created_at >= v_month),
      'expenses_month', (select coalesce(sum(amount_paise),0) from expenses where salon_id = p_salon and status = 'ok' and expense_date >= date_trunc('month', v_today::timestamp)::date),
      'last7', (select coalesce(jsonb_agg(jsonb_build_object('d', d, 'v', v) order by d),'[]') from (
        select g::date d, coalesce((select sum(total_paise) from invoices i where i.salon_id = p_salon and i.status <> 'void'
          and i.created_at >= g::timestamp at time zone sa.timezone and i.created_at < (g + interval '1 day')::timestamp at time zone sa.timezone),0) v
        from generate_series((v_today - 6)::timestamp, v_today::timestamp, interval '1 day') g) x));
  end if;
  return r;
end $$;

-- GST collected by rate, for the accountant.
create or replace function public.gst_report(p_salon uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare sa salons;
begin
  perform require_perm(p_salon, 'reports.view');
  select * into sa from salons where id = p_salon;
  return (select coalesce(jsonb_agg(x order by x.rate),'[]') from (
    select ii.gst_rate_bp rate, sum(ii.taxable_paise) taxable, sum(ii.tax_paise) tax
    from invoice_items ii join invoices i on i.id = ii.invoice_id
    where i.salon_id = p_salon and i.status <> 'void' and ii.tax_paise > 0
      and i.created_at >= p_from::timestamp at time zone sa.timezone and i.created_at < (p_to + 1)::timestamp at time zone sa.timezone
    group by ii.gst_rate_bp) x);
end $$;

-- ───────────── Public booking ─────────────
create or replace function public.public_salon(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare sa salons;
begin
  select * into sa from salons where slug = lower(p_slug) and status = 'active' and booking_enabled;
  if not found then return null; end if;
  return jsonb_build_object(
    'name', sa.name, 'slug', sa.slug, 'phone', sa.phone, 'address', sa.address, 'city', sa.city, 'note', sa.booking_note, 'demo', sa.is_demo,
    'open_time', sa.open_time, 'close_time', sa.close_time, 'timezone', sa.timezone,
    'today', (now() at time zone sa.timezone)::date,
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.sort, c.name),'[]') from service_categories c where c.salon_id = sa.id),
    'services', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'category_id', s.category_id, 'description', s.description,
        'duration_min', s.duration_min, 'price_paise', s.price_paise, 'gender', s.gender) order by s.sort, s.name),'[]')
        from services s where s.salon_id = sa.id and s.status = 'active' and s.online_bookable),
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', st.id, 'name', st.display_name, 'title', st.title, 'color', st.color) order by st.sort, st.display_name),'[]')
        from salon_staff st where st.salon_id = sa.id and st.status = 'active' and st.bookable)
  );
end $$;

create or replace function public.public_book(p_slug text, p_name text, p_phone text, p_date date, p_time text,
  p_service_ids uuid[], p_staff uuid default null, p_notes text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare sa salons; v_minutes int; v_n int; v_total bigint; v_start timestamptz; v_end timestamptz; v_staff uuid; v_client uuid; v_id uuid; v_token uuid;
        v_phone text := normalize_phone(p_phone); v_ip text; v_hash text; v_ids uuid[];
begin
  select * into sa from salons where slug = lower(p_slug) and status = 'active' and booking_enabled for update;
  if not found then raise exception 'Online booking is not available for this salon'; end if;
  if coalesce(length(trim(p_name)),0) < 2 or length(trim(p_name)) > 80 then raise exception 'Please enter your name'; end if;
  if v_phone is null or v_phone !~ '^\+?[0-9]{8,15}$' then raise exception 'Please enter a valid phone number'; end if;
  if p_date is null or p_time is null or p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Please pick a time'; end if;
  select array_agg(distinct u) into v_ids from unnest(p_service_ids) u;
  if coalesce(array_length(v_ids,1),0) = 0 or array_length(v_ids,1) > 6 then raise exception 'Pick between 1 and 6 services'; end if;

  -- abuse guards: per device address, per salon, per phone
  begin v_ip := nullif(current_setting('request.headers', true),'')::json->>'cf-connecting-ip'; exception when others then v_ip := null; end;
  v_hash := case when v_ip is not null then md5(sa.id::text || v_ip) end;
  delete from booking_throttle where salon_id = sa.id and at < now() - interval '1 day';
  if v_hash is not null and (select count(*) from booking_throttle where salon_id = sa.id and ip_hash = v_hash and at > now() - interval '1 hour') >= 10
     or (select count(*) from booking_throttle where salon_id = sa.id and at > now() - interval '1 hour') >= 60 then
    raise exception 'Too many bookings right now. Please call the salon.';
  end if;
  if (select count(*) from appointments a join clients c on c.id = a.client_id
      where a.salon_id = sa.id and c.phone = v_phone and a.source = 'online' and a.start_at > now() and a.status in ('booked','confirmed')) >= 3 then
    raise exception 'You already have upcoming bookings. Please call the salon to book more.';
  end if;
  if exists (select 1 from clients where salon_id = sa.id and phone = v_phone and status = 'blocked') then
    raise exception 'Please call the salon to book.';
  end if;

  select count(*), sum(duration_min), sum(price_paise) into v_n, v_minutes, v_total from services
   where salon_id = sa.id and id = any(v_ids) and status = 'active' and online_bookable;
  if v_n <> array_length(v_ids,1) then raise exception 'One of these services is no longer available. Please refresh and choose again.'; end if;
  v_start := (p_date + p_time::time) at time zone sa.timezone;
  v_end := v_start + make_interval(mins => v_minutes);
  if v_start < now() + interval '25 minutes' then raise exception 'That time is too soon. Please pick a later time.'; end if;
  if p_date > (now() at time zone sa.timezone)::date + 60 then raise exception 'You can book up to 60 days ahead'; end if;

  select st.id into v_staff from salon_staff st
  where st.salon_id = sa.id and st.status = 'active' and st.bookable and (p_staff is null or st.id = p_staff)
    and _staff_free(st.id, v_start, v_end)
  -- "any stylist" shares the day fairly instead of always filling the first column
  order by (select count(*) from appointments a where a.staff_id = st.id and a.status not in ('cancelled','no_show')
            and (a.start_at at time zone sa.timezone)::date = p_date), st.sort limit 1;
  if v_staff is null then raise exception 'Sorry, that slot was just taken. Please pick another time.'; end if;

  v_client := _client_by_phone(sa.id, p_name, v_phone, 'online');
  update clients set status = 'active' where id = v_client and status = 'archived';
  insert into appointments(salon_id, client_id, staff_id, start_at, end_at, source, notes)
  values (sa.id, v_client, v_staff, v_start, v_end, 'online', left(nullif(trim(p_notes),''), 500)) returning id, public_token into v_id, v_token;
  insert into appointment_services(appointment_id, salon_id, service_id, name, duration_min, price_paise, sort)
  select v_id, sa.id, s.id, s.name, s.duration_min, s.price_paise, row_number() over (order by s.sort)
  from services s where s.salon_id = sa.id and s.id = any(v_ids);
  insert into booking_throttle(salon_id, ip_hash) values (sa.id, v_hash);
  return jsonb_build_object('ref', upper(left(replace(v_id::text,'-',''), 6)), 'token', v_token, 'salon', sa.name, 'phone', sa.phone,
    'start', to_char(v_start at time zone sa.timezone, 'YYYY-MM-DD"T"HH24:MI'),
    'staff', (select display_name from salon_staff where id = v_staff), 'total_paise', v_total);
end $$;

-- The client's own booking, by the private link they get after booking.
create or replace function public.public_booking(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ref', upper(left(replace(a.id::text,'-',''), 6)), 'salon', s.name, 'slug', s.slug, 'phone', s.phone, 'address', s.address, 'city', s.city,
    'status', a.status, 'start', to_char(a.start_at at time zone s.timezone, 'YYYY-MM-DD"T"HH24:MI'),
    'staff', st.display_name, 'services', (select coalesce(jsonb_agg(x.name order by x.sort),'[]') from appointment_services x where x.appointment_id = a.id and x.active),
    'total_paise', (select coalesce(sum(x.price_paise),0) from appointment_services x where x.appointment_id = a.id and x.active),
    'can_cancel', a.status in ('booked','confirmed') and a.start_at > now() + interval '2 hours')
  from appointments a join salons s on s.id = a.salon_id join salon_staff st on st.id = a.staff_id
  where a.public_token = p_token and s.status = 'active';
$$;

create or replace function public.public_cancel(p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a appointments;
begin
  select * into a from appointments where public_token = p_token for update;
  if not found then raise exception 'Booking not found'; end if;
  if a.status = 'cancelled' then return; end if;
  if a.status not in ('booked','confirmed') or a.start_at <= now() + interval '2 hours' then
    raise exception 'It is too late to cancel online. Please call the salon.';
  end if;
  update appointments set status = 'cancelled', cancel_reason = 'Cancelled by client online' where id = a.id;
  perform log_audit(a.salon_id, 'status', 'appointment', a.id, jsonb_build_object('from', a.status, 'to', 'cancelled', 'by', 'client'));
end $$;

-- ───────────── Sample data ─────────────
create or replace function public.seed_demo_data(p_salon uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  sa salons; v_staff uuid[] := '{}'; v_cat uuid; v_svc uuid[]; v_prod uuid[]; v_clients uuid[] := '{}'; v_cid uuid;
  first_f text[] := array['Anjali','Lakshmi','Meera','Aparna','Divya','Fathima','Nimisha','Sreya','Gayathri','Ananya','Riya','Sneha','Aishwarya','Neha','Keerthana','Haritha','Shilpa','Nayana','Ameena','Parvathy'];
  first_m text[] := array['Arjun','Rahul','Vishnu','Akhil','Nikhil','Adarsh','Sreejith','Faisal','Jithin','Abhijith','Rohan','Midhun','Anand','Joel','Sanjay'];
  last_n text[] := array['Nair','Menon','Pillai','K','Thomas','Joseph','Varghese','Krishnan','Rajan','Mathew','Kurian','Das','Babu','S','Raj'];
  i int; j int; k int; v_day date; v_start timestamptz; v_inv uuid; v_no int; v_total bigint; v_appt uuid; v_n int; v_pick uuid; v_st uuid;
  v_svcrow services; v_today date; v_status text; v_method text; v_name text; v_gender text;
begin
  perform require_perm(p_salon, 'settings.manage');
  select * into sa from salons where id = p_salon for update;
  if sa.is_demo then raise exception 'Sample data is already loaded'; end if;
  if exists (select 1 from invoices where salon_id = p_salon) or (select count(*) from clients where salon_id = p_salon) > 5 then
    raise exception 'Sample data can only be added to a new salon, before real bills';
  end if;
  v_today := (now() at time zone sa.timezone)::date;

  update salons set is_demo = true where id = p_salon;

  insert into salon_staff(salon_id, display_name, role, title, color, commission_bp, product_commission_bp, work_days, sort) values
    (p_salon, 'Anu Thomas', 'stylist', 'Senior Stylist', '#f9a8d4', 1500, 1000, '{1,2,3,4,5,6}', 1),
    (p_salon, 'Rinu Joseph', 'stylist', 'Hair Colour Expert', '#93c5fd', 1500, 1000, '{0,1,2,3,4,5}', 2),
    (p_salon, 'Sajith Kumar', 'stylist', 'Barber & Grooming', '#86efac', 1200, 1000, '{0,2,3,4,5,6}', 3),
    (p_salon, 'Meghna R', 'stylist', 'Skin & Bridal', '#c4b5fd', 1800, 1000, '{1,2,3,4,5,6}', 4);
  select array_agg(id order by sort) into v_staff from salon_staff where salon_id = p_salon and role = 'stylist' and bookable;

  select id into v_cat from service_categories where salon_id = p_salon and name = 'Hair' limit 1;
  if v_cat is not null then
    insert into services(salon_id, category_id, name, duration_min, price_paise, sort, description) values
      (p_salon, v_cat, 'Keratin Treatment', 150, 450000, 4, 'Smooth, frizz-free hair for months'),
      (p_salon, v_cat, 'Root Touch-up', 60, 120000, 5, null),
      (p_salon, v_cat, 'Hair Spa', 60, 150000, 6, 'Deep conditioning with head massage');
  end if;
  insert into service_categories(salon_id, name, sort) values (p_salon, 'Nails', 4) returning id into v_cat;
  insert into services(salon_id, category_id, name, duration_min, price_paise, sort) values
    (p_salon, v_cat, 'Classic Manicure', 30, 60000, 1), (p_salon, v_cat, 'Spa Pedicure', 45, 90000, 2), (p_salon, v_cat, 'Gel Polish', 45, 110000, 3);
  insert into service_categories(salon_id, name, sort) values (p_salon, 'Bridal', 5) returning id into v_cat;
  insert into services(salon_id, category_id, name, duration_min, price_paise, sort, description) values
    (p_salon, v_cat, 'Bridal Makeup (HD)', 180, 1800000, 1, 'Includes hairstyling and draping'),
    (p_salon, v_cat, 'Party Makeup', 90, 350000, 2, null);
  select array_agg(id) into v_svc from services where salon_id = p_salon and status = 'active' and price_paise < 1000000;

  insert into products(salon_id, name, brand, kind, price_paise, cost_paise, stock_qty, reorder_level, unit) values
    (p_salon, 'Argan Oil Shampoo 250ml', 'L''Oréal Professionnel', 'retail', 95000, 62000, 14, 4, 'bottle'),
    (p_salon, 'Keratin Conditioner 200ml', 'Matrix', 'retail', 78000, 50000, 9, 4, 'bottle'),
    (p_salon, 'Hair Serum 100ml', 'Streax Pro', 'retail', 45000, 26000, 3, 4, 'bottle'),
    (p_salon, 'Beard Oil 30ml', 'Beardo', 'retail', 39900, 22000, 11, 3, 'bottle'),
    (p_salon, 'Sunscreen SPF 50', 'Lotus Herbals', 'retail', 59500, 38000, 7, 3, 'tube'),
    (p_salon, 'Hair Colour Tube', 'Wella Koleston', 'consumable', 0, 32000, 26, 10, 'tube'),
    (p_salon, 'Developer 1L', 'Wella', 'consumable', 0, 54000, 4, 2, 'bottle');
  select array_agg(id) into v_prod from products where salon_id = p_salon and kind = 'retail';

  for i in 1..64 loop
    if random() < 0.68 then v_name := first_f[1 + floor(random()*array_length(first_f,1))::int] || ' ' || last_n[1 + floor(random()*array_length(last_n,1))::int]; v_gender := 'female';
    else v_name := first_m[1 + floor(random()*array_length(first_m,1))::int] || ' ' || last_n[1 + floor(random()*array_length(last_n,1))::int]; v_gender := 'male'; end if;
    update salons set client_seq = client_seq + 1 where id = p_salon returning client_seq into v_n;
    insert into clients(salon_id, client_no, full_name, phone, gender, date_of_birth, source, tags, created_at)
    values (p_salon, v_n, v_name, '+9100000' || lpad(v_n::text, 5, '0'), v_gender,
      case when random() < 0.6 then (v_today - (18 + floor(random()*30))::int * 365 - floor(random()*365)::int) end,
      (array['walk_in','walk_in','phone','instagram','whatsapp','referral','online'])[1 + floor(random()*7)::int],
      case when random() < 0.12 then '{VIP}'::text[] when random() < 0.08 then '{Bridal}'::text[] else '{}' end,
      now() - (floor(random()*120) || ' days')::interval)
    on conflict do nothing returning id into v_cid;
    if v_cid is not null then v_clients := v_clients || v_cid; end if;
  end loop;

  for k in reverse 45..1 loop
    v_day := v_today - k;
    v_n := 4 + floor(random()*7)::int + case when extract(dow from v_day) in (0,6) then 4 else 0 end;
    for i in 1..v_n loop
      v_st := v_staff[1 + floor(random()*array_length(v_staff,1))::int];
      v_start := (v_day + time '10:00' + ((floor(random()*20))*30 || ' minutes')::interval) at time zone sa.timezone;
      v_cid := v_clients[1 + floor(random()*array_length(v_clients,1))::int];
      v_pick := v_svc[1 + floor(random()*array_length(v_svc,1))::int]; select * into v_svcrow from services where id = v_pick;
      v_status := case when random() < 0.05 then 'no_show' when random() < 0.05 then 'cancelled' else 'completed' end;
      insert into appointments(salon_id, client_id, staff_id, start_at, end_at, status, source, created_at)
      values (p_salon, v_cid, v_st, v_start, v_start + make_interval(mins => v_svcrow.duration_min), v_status,
        (array['walk_in','phone','online','whatsapp','instagram'])[1 + floor(random()*5)::int], v_start - interval '1 day') returning id into v_appt;
      insert into appointment_services(appointment_id, salon_id, service_id, name, duration_min, price_paise)
      values (v_appt, p_salon, v_svcrow.id, v_svcrow.name, v_svcrow.duration_min, v_svcrow.price_paise);
      if v_status = 'completed' then
        update salons set invoice_seq = invoice_seq + 1 where id = p_salon returning invoice_seq into v_no;
        v_total := v_svcrow.price_paise;
        v_method := (array['upi','upi','upi','cash','cash','card'])[1 + floor(random()*6)::int];
        insert into invoices(salon_id, invoice_no, client_id, appointment_id, status, subtotal_paise, taxable_paise, total_paise, paid_paise, created_at)
        values (p_salon, sa.invoice_prefix || '-' || to_char(v_start + interval '1 hour', 'YYMM') || '-' || lpad(v_no::text, 4, '0'), v_cid, v_appt, 'paid', v_total, v_total, v_total, v_total, v_start + make_interval(mins => v_svcrow.duration_min))
        returning id into v_inv;
        insert into invoice_items(invoice_id, salon_id, kind, ref_id, name, staff_id, qty, unit_price_paise, total_paise, commission_paise)
        select v_inv, p_salon, 'service', v_svcrow.id, v_svcrow.name, v_st, 1, v_svcrow.price_paise, v_svcrow.price_paise, round(v_svcrow.price_paise * st.commission_bp / 10000.0) from salon_staff st where st.id = v_st;
        if random() < 0.18 then
          v_pick := v_prod[1 + floor(random()*array_length(v_prod,1))::int];
          insert into invoice_items(invoice_id, salon_id, kind, ref_id, name, staff_id, qty, unit_price_paise, total_paise, commission_paise)
          select v_inv, p_salon, 'product', p.id, p.name, v_st, 1, p.price_paise, p.price_paise, round(p.price_paise * 0.1) from products p where p.id = v_pick;
          select v_total + price_paise into v_total from products where id = v_pick;
          update invoices set subtotal_paise = v_total, taxable_paise = v_total, total_paise = v_total, paid_paise = v_total where id = v_inv;
        end if;
        insert into payments(salon_id, invoice_id, method, amount_paise, created_at) values (p_salon, v_inv, v_method, v_total, v_start + make_interval(mins => v_svcrow.duration_min));
        update appointments set invoice_id = v_inv where id = v_appt;
        update clients set visit_count = visit_count + 1, total_spent_paise = total_spent_paise + v_total,
          last_visit_at = greatest(coalesce(last_visit_at, v_start), v_start) where id = v_cid;
      end if;
    end loop;
  end loop;

  update invoices set paid_paise = paid_paise / 2, status = 'partial'
   where id = (select id from invoices where salon_id = p_salon order by created_at desc limit 1);
  update payments set amount_paise = amount_paise / 2
   where invoice_id = (select id from invoices where salon_id = p_salon order by created_at desc limit 1);

  for k in 0..3 loop
    v_day := v_today + k;
    for j in 1..array_length(v_staff,1) loop
      for i in 0..3 loop
        if random() < 0.7 then
          v_start := (v_day + time '10:00' + ((i * 150 + floor(random()*3)*30) || ' minutes')::interval) at time zone sa.timezone;
          v_pick := v_svc[1 + floor(random()*array_length(v_svc,1))::int]; select * into v_svcrow from services where id = v_pick;
          v_cid := v_clients[1 + floor(random()*array_length(v_clients,1))::int];
          v_status := case when v_start < now() - interval '1 hour' then 'arrived' when v_start < now() + interval '30 minutes' then 'in_service' when random() < 0.5 then 'confirmed' else 'booked' end;
          if not exists (select 1 from appointments a where a.staff_id = v_staff[j] and a.start_at < v_start + make_interval(mins => v_svcrow.duration_min) and a.end_at > v_start) then
            insert into appointments(salon_id, client_id, staff_id, start_at, end_at, status, source)
            values (p_salon, v_cid, v_staff[j], v_start, v_start + make_interval(mins => v_svcrow.duration_min), v_status,
              (array['walk_in','phone','online','whatsapp'])[1 + floor(random()*4)::int]) returning id into v_appt;
            insert into appointment_services(appointment_id, salon_id, service_id, name, duration_min, price_paise)
            values (v_appt, p_salon, v_svcrow.id, v_svcrow.name, v_svcrow.duration_min, v_svcrow.price_paise);
          end if;
        end if;
      end loop;
    end loop;
  end loop;

  insert into expenses(salon_id, category, amount_paise, expense_date, method, description) values
    (p_salon, 'Rent', 4500000, date_trunc('month', v_today)::date, 'bank', 'Monthly rent'),
    (p_salon, 'Electricity', 820000, v_today - 6, 'upi', 'Monthly bill'),
    (p_salon, 'Products & supplies', 1240000, v_today - 12, 'upi', 'Wella stock'),
    (p_salon, 'Marketing', 300000, v_today - 3, 'card', 'Instagram ads'),
    (p_salon, 'Internet & phone', 119900, v_today - 9, 'upi', null);

  perform log_audit(p_salon, 'seed', 'salon', p_salon, null);
  return jsonb_build_object('clients', array_length(v_clients,1), 'appointments', (select count(*) from appointments where salon_id = p_salon),
    'invoices', (select count(*) from invoices where salon_id = p_salon));
end $$;
revoke execute on function public.seed_demo_data(uuid) from public, anon;
grant execute on function public.seed_demo_data(uuid) to authenticated;

-- Salons already filled with sample data: mark them, and replace generated phone
-- numbers (which could belong to someone) with numbers that cannot exist.
update public.salons s set is_demo = true where exists (select 1 from public.audit_logs l where l.salon_id = s.id and l.action = 'seed');
update public.clients c set phone = '+9100000' || lpad(c.client_no::text, 5, '0')
 where exists (select 1 from public.audit_logs l where l.salon_id = c.salon_id and l.action = 'seed' and c.created_at <= l.occurred_at);
update public.salons set phone = null where is_demo and phone = '+919847000000';

-- ───────────── Grants ─────────────
revoke execute on function public.add_time_off(uuid,uuid,timestamptz,timestamptz,text), public.remove_time_off(uuid,uuid),
  public.gst_report(uuid,date,date), public.public_booking(uuid), public.public_cancel(uuid) from public, anon, authenticated;
grant execute on function public.add_time_off(uuid,uuid,timestamptz,timestamptz,text), public.remove_time_off(uuid,uuid),
  public.gst_report(uuid,date,date) to authenticated;
grant execute on function public.public_booking(uuid), public.public_cancel(uuid) to anon, authenticated;
