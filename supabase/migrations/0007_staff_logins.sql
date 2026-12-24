-- XS Salon 0007 — staff logins made by the owner: a username and password, no email or sign-up (from XS Arena 0025).
--
-- Flow (Edge Function `staff-login`):
--   1. prepare_staff_login  — as the signed-in owner: checks permission, plan limit and the team row, picks a free username.
--   2. the Edge Function makes the auth account with the service key:
--        email = <username>@staff.xelorsoft.com (internal, never mailed), already confirmed
--        app_metadata.xs_staff_salon / xs_staff_row (only the server can set these)
--   3. attach_staff_login   — as the signed-in owner: links that account to the team row. Audited.
-- Passwords are made in the Edge Function, shown once to the owner, and never stored or logged by XS Salon.
-- Deactivating a team member removes their access at once: is_salon_member checks status.
-- People who sign in with their own email keep working; nothing about their rows changes.

alter table public.salon_staff add column username text;
alter table public.salon_staff add constraint salon_staff_username_format
  check (username is null or (username ~ '^[a-z0-9]+(\.[a-z0-9]+)*$' and length(username) between 3 and 40));
create unique index salon_staff_username_uq on public.salon_staff(username) where username is not null;

create or replace function public._staff_login_domain()
returns text language sql immutable set search_path = public as $$ select 'staff.xelorsoft.com' $$;

-- Same limit rule as 0006, plus two guards for username logins.
create or replace function public._check_staff_logins()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_limit int;
begin
  if new.email like '%@' || _staff_login_domain() then raise exception 'Use the person''s own email address'; end if;
  if new.role = 'owner' and new.username is not null then
    raise exception 'An owner needs their own email login, so they can recover the password. Add them again as an owner with their email.';
  end if;
  if new.status <> 'active' or (new.user_id is null and new.email is null) then return null; end if;
  if tg_op = 'UPDATE' and old.status = 'active' and (old.user_id is not null or old.email is not null) then return null; end if;
  select limit_value into v_limit from plan_features where plan = plan_of(new.salon_id) and feature = 'staff_logins';
  if v_limit is not null and _staff_logins(new.salon_id) > v_limit then
    raise exception 'Your plan includes % staff logins and all are in use. Save this person without a login, or change plan in Settings.', v_limit;
  end if;
  return null;
end $$;

-- Logins in use and allowed, so the app can say so before the owner fills anything in. A null limit means no limit.
create or replace function public.staff_login_room(p_salon uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not has_perm(p_salon, 'staff.manage') then raise exception 'You do not have permission for this action' using errcode = '42501'; end if;
  return jsonb_build_object('used', _staff_logins(p_salon),
    'limit', (select limit_value from plan_features where plan = plan_of(p_salon) and feature = 'staff_logins'));
end $$;

-- A Malayalam name in English letters, for the username only: അനു → anu, ലക്ഷ്മി → lakshmi.
create or replace function public._name_in_english(p text)
returns text language plpgsql immutable set search_path = public as $$
declare
  cons constant jsonb := '{"ക":"k","ഖ":"kh","ഗ":"g","ഘ":"gh","ങ":"ng","ച":"ch","ഛ":"ch","ജ":"j","ഝ":"jh","ഞ":"nj","ട":"t","ഠ":"t","ഡ":"d","ഢ":"d","ണ":"n","ത":"th","ഥ":"th","ദ":"d","ധ":"dh","ന":"n","പ":"p","ഫ":"f","ബ":"b","ഭ":"bh","മ":"m","യ":"y","ര":"r","റ":"r","ല":"l","ള":"l","ഴ":"zh","വ":"v","ശ":"s","ഷ":"sh","സ":"s","ഹ":"h"}';
  other constant jsonb := '{"അ":"a","ആ":"a","ഇ":"i","ഈ":"ee","ഉ":"u","ഊ":"oo","ഋ":"ri","എ":"e","ഏ":"e","ഐ":"ai","ഒ":"o","ഓ":"o","ഔ":"au","ാ":"a","ി":"i","ീ":"ee","ു":"u","ൂ":"oo","ൃ":"ri","െ":"e","േ":"e","ൈ":"ai","ൊ":"o","ോ":"o","ൌ":"au","ൗ":"au","ം":"m","ൺ":"n","ൻ":"n","ർ":"r","ൽ":"l","ൾ":"l","ൿ":"k"}';
  signs constant text := 'ാിീുൂൃെേൈൊോൌൗ';
  s text := normalize(coalesce(p, ''), NFC);
  o text := ''; c text; nxt text; prev text := ''; -- prev: a letter joined to the next one
begin
  for i in 1..length(s) loop
    c := substr(s, i, 1); nxt := substr(s, i + 1, 1);
    if cons ? c then
      if c in ('ഞ','ങ') and nxt = '്' and substr(s, i + 2, 1) <> c then o := o || 'n'; -- Anjali
      elsif prev <> c or length(cons ->> c) = 1 then o := o || (cons ->> c); end if; -- Ammu, but Fathima
      if nxt = '്' then prev := c;
      else prev := ''; if nxt = '' or position(nxt in signs) = 0 then o := o || 'a'; end if; end if;
    elsif c <> '്' then
      prev := '';
      o := o || coalesce(other ->> c, c);
    end if;
  end loop;
  return o;
end $$;

-- Step 1: checks, and a free username like "anu.glow".
create or replace function public.prepare_staff_login(p_salon uuid, p_staff uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s salon_staff; v_first text; v_tag text; v_base text; v_user text; v_n int := 1; v_limit int;
begin
  perform require_perm(p_salon, 'staff.manage');
  select * into s from salon_staff where id = p_staff and salon_id = p_salon;
  if not found then raise exception 'Team member not found'; end if;
  if s.status <> 'active' then raise exception 'Reactivate this team member first'; end if;
  if s.user_id is not null then raise exception 'This team member already has a login. Use Reset password instead.'; end if;
  if s.role = 'owner' then raise exception 'Owners sign in with their own email'; end if;
  -- checked here too, so no account is made that cannot be linked
  select limit_value into v_limit from plan_features where plan = plan_of(p_salon) and feature = 'staff_logins';
  if v_limit is not null and _staff_logins(p_salon) + (case when s.email is null then 1 else 0 end) > v_limit then
    raise exception 'Your plan includes % staff logins and all are in use. Change plan in Settings to add more.', v_limit;
  end if;

  v_first := left(regexp_replace(lower(_name_in_english(split_part(trim(s.display_name), ' ', 1))), '[^a-z0-9]', '', 'g'), 16);
  if length(v_first) < 2 then v_first := 'staff'; end if; -- e.g. a name in another script
  select left(regexp_replace(split_part(slug, '-', 1), '[^a-z0-9]', '', 'g'), 12) into v_tag from salons where id = p_salon;
  v_base := v_first || '.' || coalesce(nullif(v_tag, ''), 'salon');
  v_user := v_base;
  while exists (select 1 from salon_staff where username = v_user)
     or exists (select 1 from auth.users where lower(email) = v_user || '@' || _staff_login_domain()) loop
    v_n := v_n + 1;
    v_user := v_base || v_n;
  end loop;
  return jsonb_build_object('username', v_user, 'email', v_user || '@' || _staff_login_domain(),
                            'name', s.display_name, 'phone', normalize_phone(s.phone), 'role', s.role);
end $$;

-- Step 3: link the server-made account to the team row. The account must carry the server-only marker
-- for this salon and row, so an owner cannot attach someone else's account.
create or replace function public.attach_staff_login(p_salon uuid, p_staff uuid, p_user uuid, p_username text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s salon_staff; u auth.users; v_username text := lower(trim(coalesce(p_username, '')));
begin
  perform require_perm(p_salon, 'staff.manage');
  select * into s from salon_staff where id = p_staff and salon_id = p_salon for update;
  if not found then raise exception 'Team member not found'; end if;
  if s.user_id is not null then raise exception 'This team member already has a login'; end if;
  if s.role = 'owner' then raise exception 'Owners sign in with their own email'; end if;
  select * into u from auth.users where id = p_user;
  if u.id is null
     or coalesce(u.raw_app_meta_data ->> 'xs_staff_salon', '') <> p_salon::text
     or coalesce(u.raw_app_meta_data ->> 'xs_staff_row', '') <> p_staff::text
     or lower(u.email) <> v_username || '@' || _staff_login_domain() then
    raise exception 'This login was not made for this salon';
  end if;
  -- the username replaces an email invite that was never used
  update salon_staff set user_id = p_user, username = v_username, email = null where id = p_staff returning * into s;
  perform log_audit(p_salon, 'login_created', 'staff', s.id, jsonb_build_object('username', s.username, 'name', s.display_name, 'role', s.role));
  return jsonb_build_object('id', s.id, 'username', s.username);
end $$;

-- Password reset for a login made here. Returns the account; the Edge Function sets the new password.
create or replace function public.prepare_staff_password_reset(p_salon uuid, p_staff uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s salon_staff;
begin
  perform require_perm(p_salon, 'staff.manage');
  select * into s from salon_staff where id = p_staff and salon_id = p_salon;
  if not found then raise exception 'Team member not found'; end if;
  if s.role = 'owner' then raise exception 'The owner''s password cannot be reset here'; end if;
  if s.username is null or s.user_id is null then
    raise exception 'This person signs in with their own email. They can use "Forgot password" on the sign-in page.';
  end if;
  if s.status <> 'active' then raise exception 'Reactivate this team member first'; end if;
  perform log_audit(p_salon, 'password_reset', 'staff', s.id, jsonb_build_object('username', s.username));
  return jsonb_build_object('user_id', s.user_id, 'username', s.username, 'name', s.display_name, 'phone', normalize_phone(s.phone), 'role', s.role);
end $$;

revoke execute on function public._staff_login_domain(), public._name_in_english(text), public._check_staff_logins() from public, anon, authenticated;
revoke execute on function public.staff_login_room(uuid), public.prepare_staff_login(uuid,uuid), public.attach_staff_login(uuid,uuid,uuid,text),
  public.prepare_staff_password_reset(uuid,uuid) from public, anon;
grant execute on function public.staff_login_room(uuid), public.prepare_staff_login(uuid,uuid), public.attach_staff_login(uuid,uuid,uuid,text),
  public.prepare_staff_password_reset(uuid,uuid) to authenticated;
