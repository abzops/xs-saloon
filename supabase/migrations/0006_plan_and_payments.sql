-- XS Salon 0006 — three plans (Starter, Growth, Pro), trial end, and payments through Razorpay payment links.
-- After the trial (or 3 days after a paid period) the salon is read-only: nothing is
-- deleted, everything can be viewed and exported, and online booking is paused.

alter table public.salon_subscriptions add column if not exists complimentary boolean not null default false;
-- Our own sample salon stays open for demos.
update public.salon_subscriptions b set complimentary = true from public.salons s
 where s.id = b.salon_id and s.slug = 'xs-saloon' and s.is_demo;

alter table public.salon_subscriptions add constraint salon_subscriptions_plan_check check (plan in ('trial','starter','growth','pro'));

-- What each plan includes. A missing row means not included; a null limit means no limit.
create table public.plan_features (
  plan text not null check (plan in ('starter','growth','pro')),
  feature text not null check (feature in ('online_booking','inventory','reports_full','staff_logins')),
  limit_value integer,
  primary key (plan, feature)
);
insert into public.plan_features(plan, feature, limit_value) values
  ('starter','staff_logins',2),
  ('growth','staff_logins',5), ('growth','online_booking',null), ('growth','inventory',null), ('growth','reports_full',null),
  ('pro','staff_logins',null), ('pro','online_booking',null), ('pro','inventory',null), ('pro','reports_full',null);
alter table public.plan_features enable row level security;
create policy plan_features_read on public.plan_features for select to authenticated using (true);
revoke all on public.plan_features from anon, authenticated;
grant select on public.plan_features to authenticated;

create table public.saas_prices (
  plan text not null check (plan in ('starter','growth','pro')),
  period text not null check (period in ('month','year')),
  amount_paise bigint not null check (amount_paise >= 100),
  primary key (plan, period)
);
insert into public.saas_prices(plan, period, amount_paise) values
  ('starter','month',49900), ('starter','year',499000), ('growth','month',99900), ('growth','year',999000), ('pro','month',199900), ('pro','year',1999000);
alter table public.saas_prices enable row level security;
create policy saas_prices_read on public.saas_prices for select to authenticated using (true);
revoke all on public.saas_prices from anon, authenticated;
grant select on public.saas_prices to authenticated;

-- What a salon pays Xelorsoft. Kept apart from what clients pay the salon.
create table public.saas_payments (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  plan text not null,
  period text not null,
  amount_paise bigint not null,
  status text not null default 'created' check (status in ('created','paid')),
  link_id text unique,
  link_url text,
  payment_id text unique,
  test_mode boolean not null default false,
  covers_from timestamptz,
  covers_to timestamptz,
  paid_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (plan, period) references public.saas_prices(plan, period)
);
create index saas_payments_salon_idx on public.saas_payments(salon_id, created_at desc);
create index saas_payments_price_idx on public.saas_payments(plan, period);
alter table public.saas_payments enable row level security;
create policy saas_payments_read on public.saas_payments for select to authenticated using (has_perm(salon_id, 'settings.manage'));
revoke all on public.saas_payments from anon, authenticated;
grant select on public.saas_payments to authenticated;

-- ───────────── Who can make changes ─────────────
create or replace function public.can_write(p_salon uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from salons s join salon_subscriptions b on b.salon_id = s.id
    where s.id = p_salon and s.status = 'active'
      and (b.complimentary or now() < b.trial_ends_at or now() < b.paid_until + interval '3 days'));
$$;
revoke execute on function public.can_write(uuid) from public, anon;
grant execute on function public.can_write(uuid) to authenticated;

-- The trial has every feature, so a salon that never paid is on Pro (and read-only once the trial ends).
create or replace function public.plan_of(p_salon uuid)
returns text language sql stable security definer set search_path = public as $$
  select case when b.complimentary or b.paid_until is null or now() < b.trial_ends_at then 'pro' else b.plan end
  from salon_subscriptions b where b.salon_id = p_salon;
$$;
create or replace function public.plan_has(p_salon uuid, p_feature text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from plan_features where plan = plan_of(p_salon) and feature = p_feature);
$$;
revoke execute on function public.plan_of(uuid), public.plan_has(uuid,text) from public, anon;
grant execute on function public.plan_of(uuid), public.plan_has(uuid,text) to authenticated;

create or replace function public.require_perm(p_salon uuid, p_perm text)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in' using errcode = '28000'; end if;
  if not has_perm(p_salon, p_perm) then raise exception 'You do not have permission for this action' using errcode = '42501'; end if;
  if p_perm <> 'reports.view' then
    if (select status from salons where id = p_salon) <> 'active' then
      raise exception 'This salon is suspended. Write to support@xelorsoft.com';
    end if;
    if not can_write(p_salon) then
      raise exception 'Your plan has ended, so changes are paused. The owner can choose a plan in Settings.';
    end if;
    if p_perm = 'inventory.manage' and not plan_has(p_salon, 'inventory') then
      raise exception 'Inventory is on the Growth plan. The owner can change plan in Settings.';
    end if;
  end if;
end $$;
revoke execute on function public.require_perm(uuid,text) from public, anon, authenticated;

-- Direct edits follow the same rule as the functions.
alter policy salons_update on public.salons using (has_perm(id,'settings.manage') and can_write(id)) with check (has_perm(id,'settings.manage') and can_write(id));
alter policy clients_upd on public.clients using (has_perm(salon_id,'clients.manage') and can_write(salon_id)) with check (has_perm(salon_id,'clients.manage') and can_write(salon_id));
alter policy svc_ins on public.services with check (has_perm(salon_id,'services.manage') and can_write(salon_id));
alter policy svc_upd on public.services using (has_perm(salon_id,'services.manage') and can_write(salon_id)) with check (has_perm(salon_id,'services.manage') and can_write(salon_id));
alter policy cat_write on public.service_categories using (has_perm(salon_id,'services.manage') and can_write(salon_id)) with check (has_perm(salon_id,'services.manage') and can_write(salon_id));
alter policy prod_ins on public.products with check (has_perm(salon_id,'inventory.manage') and can_write(salon_id) and plan_has(salon_id,'inventory'));
alter policy prod_upd on public.products using (has_perm(salon_id,'inventory.manage') and can_write(salon_id) and plan_has(salon_id,'inventory')) with check (has_perm(salon_id,'inventory.manage') and can_write(salon_id) and plan_has(salon_id,'inventory'));

-- Online booking pauses with the plan. Clients can still open and cancel existing bookings.
do $patch$
declare f regprocedure; d text; n text;
begin
  foreach f in array array['public.public_salon(text)'::regprocedure, 'public.public_slots(text,date,uuid[],uuid)'::regprocedure,
    'public.public_book(text,text,text,date,text,uuid[],uuid,text)'::regprocedure] loop
    d := pg_get_functiondef(f);
    n := replace(d, $a$status = 'active' and booking_enabled$a$, $b$status = 'active' and booking_enabled and can_write(id) and plan_has(id, 'online_booking')$b$);
    if n = d then raise exception 'booking patch did not match %', f; end if;
    execute n;
  end loop;
end $patch$;

-- Team results and best sellers are on Growth and Pro. Totals, GST, expenses and export are on every plan.
alter function public.sales_report(uuid,date,date) rename to _sales_report;
revoke execute on function public._sales_report(uuid,date,date) from public, anon, authenticated;
create function public.sales_report(p_salon uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb := _sales_report(p_salon, p_from, p_to); -- checks permission
begin
  if plan_has(p_salon, 'reports_full') then return r; end if;
  return r || '{"by_staff": [], "top_services": [], "top_products": []}'::jsonb;
end $$;
revoke execute on function public.sales_report(uuid,date,date) from public, anon;
grant execute on function public.sales_report(uuid,date,date) to authenticated;

-- Staff logins: team members with an email. Stylists without a login are unlimited.
create or replace function public._staff_logins(p_salon uuid)
returns integer language sql stable security definer set search_path = public as $$
  select greatest(count(*) - 1, 0)::int from salon_staff where salon_id = p_salon and status = 'active' and (user_id is not null or email is not null);
$$;
create or replace function public._check_staff_logins()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_limit int;
begin
  if new.status <> 'active' or (new.user_id is null and new.email is null) then return null; end if;
  if tg_op = 'UPDATE' and old.status = 'active' and (old.user_id is not null or old.email is not null) then return null; end if;
  select limit_value into v_limit from plan_features where plan = plan_of(new.salon_id) and feature = 'staff_logins';
  if v_limit is not null and _staff_logins(new.salon_id) > v_limit then
    raise exception 'Your plan includes % staff logins. Save this person without an email, or change plan in Settings.', v_limit;
  end if;
  return null;
end $$;
revoke execute on function public._staff_logins(uuid), public._check_staff_logins() from public, anon, authenticated;
create trigger salon_staff_logins after insert or update on public.salon_staff for each row execute function public._check_staff_logins();

-- ───────────── Payments (called only by the salon-billing Edge Function) ─────────────
create or replace function public.saas_start(p_salon uuid, p_user uuid, p_plan text, p_period text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare sa salons; v_amount bigint; v saas_payments; v_limit int; v_logins int;
begin
  if not exists (select 1 from salon_staff where salon_id = p_salon and user_id = p_user and role = 'owner' and status = 'active') then
    raise exception 'Only the salon owner can pay for the plan';
  end if;
  select * into sa from salons where id = p_salon for update;
  if sa.status <> 'active' then raise exception 'This salon is suspended. Write to support@xelorsoft.com'; end if;
  select amount_paise into v_amount from saas_prices where plan = p_plan and period = p_period;
  if not found then raise exception 'Choose a plan'; end if;
  select limit_value into v_limit from plan_features where plan = p_plan and feature = 'staff_logins';
  v_logins := _staff_logins(p_salon);
  if v_limit is not null and v_logins > v_limit then
    raise exception 'The % plan includes % staff logins and you have %. Remove some logins in Team, or choose a bigger plan.', initcap(p_plan), v_limit, v_logins;
  end if;
  -- pressing Pay again opens the same link (links last 24 hours)
  select * into v from saas_payments where salon_id = p_salon and plan = p_plan and period = p_period and status = 'created' and amount_paise = v_amount
    and link_url is not null and created_at > now() - interval '20 hours' order by created_at desc limit 1;
  if not found then
    insert into saas_payments(salon_id, plan, period, amount_paise, created_by) values (p_salon, p_plan, p_period, v_amount, p_user) returning * into v;
  end if;
  return jsonb_build_object('id', v.id, 'amount_paise', v.amount_paise, 'plan', v.plan, 'period', v.period, 'url', v.link_url, 'salon', sa.name, 'slug', sa.slug);
end $$;

create or replace function public.saas_attach(p_id uuid, p_link text, p_url text, p_test boolean)
returns void language sql security definer set search_path = public as $$
  update saas_payments set link_id = p_link, link_url = p_url, test_mode = p_test where id = p_id and link_id is null;
$$;

create or replace function public.saas_open_links(p_salon uuid, p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.link_id), '[]') from (
    select p.link_id from saas_payments p
    where p.salon_id = p_salon and p.status = 'created' and p.link_id is not null and p.created_at > now() - interval '3 days'
      and exists (select 1 from salon_staff st where st.salon_id = p_salon and st.user_id = p_user and st.role = 'owner' and st.status = 'active')
    order by p.created_at desc limit 5) x;
$$;

-- Safe to call any number of times for the same payment.
create or replace function public.saas_paid(p_link text, p_payment text, p_amount bigint)
returns text language plpgsql security definer set search_path = public as $$
declare v saas_payments; b salon_subscriptions; v_from timestamptz; v_to timestamptz; v_left interval; v_ratio numeric;
begin
  select * into v from saas_payments where link_id = p_link for update;
  if not found then return 'unknown'; end if; -- another Xelorsoft product's payment
  if v.status = 'paid' then return 'already'; end if;
  if p_payment is null or p_amount is distinct from v.amount_paise then raise exception 'Payment does not match the plan price'; end if;
  select * into b from salon_subscriptions where salon_id = v.salon_id for update;
  -- Days left in the trial or the paid period are never lost. When the plan changes, the
  -- paid days left are carried over at the new plan's price (10 Starter days = 5 Growth days).
  v_from := greatest(now(), b.trial_ends_at);
  v_left := greatest(coalesce(b.paid_until, v_from) - v_from, interval '0');
  if v_left > interval '0' and b.plan <> v.plan then
    select o.amount_paise::numeric / n.amount_paise into v_ratio from saas_prices o, saas_prices n
     where o.plan = b.plan and o.period = 'month' and n.plan = v.plan and n.period = 'month';
    v_left := make_interval(secs => extract(epoch from v_left) * coalesce(v_ratio, 1));
  end if;
  v_from := v_from + v_left;
  v_to := v_from + case v.period when 'year' then interval '1 year' else interval '1 month' end;
  update saas_payments set status = 'paid', payment_id = p_payment, paid_at = now(), covers_from = v_from, covers_to = v_to where id = v.id;
  -- a test-mode payment never opens a real salon
  if v.test_mode and not b.complimentary then return 'test'; end if;
  update salon_subscriptions set plan = v.plan, status = 'active', paid_until = v_to, updated_at = now() where salon_id = v.salon_id;
  insert into audit_logs(salon_id, actor_user_id, action, entity, entity_id, data)
  values (v.salon_id, v.created_by, 'paid', 'plan', v.id, jsonb_build_object('plan', v.plan, 'period', v.period, 'amount', v.amount_paise, 'until', v_to));
  return 'paid';
end $$;

revoke execute on function public.saas_start(uuid,uuid,text,text), public.saas_attach(uuid,text,text,boolean), public.saas_open_links(uuid,uuid),
  public.saas_paid(text,text,bigint) from public, anon, authenticated;
grant execute on function public.saas_start(uuid,uuid,text,text), public.saas_attach(uuid,text,text,boolean), public.saas_open_links(uuid,uuid),
  public.saas_paid(text,text,bigint) to service_role;
