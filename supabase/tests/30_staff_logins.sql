-- Staff logins with a username and password. Uses the salons made in 10_production.sql.
reset role;
\o /dev/null
select t.as_user('00000000-0000-0000-0000-0000000000a1');
update salon_subscriptions set complimentary = false, plan = 'pro', trial_ends_at = now() - interval '1 day', paid_until = now() + interval '20 days' where salon_id = t.id('salon');
insert into t.v select 'ravi', save_staff(t.id('salon'), null, 'Ravi Kumar', 'stylist', p_phone => '98470 11111');
insert into t.v select 'ravi2', save_staff(t.id('salon'), null, 'Ravi', 'manager');
insert into t.v select 'ml', save_staff(t.id('salon'), null, 'അനു', 'receptionist');
insert into t.v select 'boss2', save_staff(t.id('salon'), null, 'Second Owner', 'owner');
set role authenticated;
select t.ok(prepare_staff_login(t.id('salon'), t.id('ravi'))->>'username' = 'ravi.test', 'username is first name and salon');
select t.ok(prepare_staff_login(t.id('salon'), t.id('ravi'))->>'phone' = '+919847011111', 'the WhatsApp number gets its country code');
select t.ok(prepare_staff_login(t.id('salon'), t.id('ml'))->>'username' = 'anu.test', 'a Malayalam name gives an English username');
reset role;
select t.ok((select string_agg(_name_in_english(n), ' ' order by i) from unnest(array['ലക്ഷ്മി','രാഹുൽ','സുരേഷ്','ഫാത്തിമ','ശ്രീജ','വിഷ്ണു','അമ്മു','അഞ്ജലി','Meera','रवि']) with ordinality x(n, i))
  = 'lakshmi rahul suresh fathima sreeja vishnu ammu anjali Meera रवि', 'Malayalam names read as people write them');
set role authenticated;
select t.fails($$select prepare_staff_login(t.id('salon'), t.id('boss2'))$$, '%own email%', 'owners sign in with their own email');
select t.fails($$select prepare_staff_login(t.id('salon'), t.id('stylist'))$$, '%already has a login%', 'an email login is left alone');
select t.fails($$select prepare_staff_password_reset(t.id('salon'), t.id('stylist'))$$, '%own email%', 'the owner cannot reset an email login');
reset role;

-- the Edge Function makes the accounts
insert into auth.users(id, email, email_confirmed_at, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000d1','ravi.test@staff.xelorsoft.com', now(), jsonb_build_object('xs_staff_salon', t.id('salon'), 'xs_staff_row', t.id('ravi'))),
 ('00000000-0000-0000-0000-0000000000d2','ravi.test2@staff.xelorsoft.com', now(), jsonb_build_object('xs_staff_salon', t.id('other'), 'xs_staff_row', t.id('ravi2')));
set role authenticated;
select t.fails($$select attach_staff_login(t.id('salon'), t.id('ravi2'), '00000000-0000-0000-0000-0000000000d2', 'ravi.test2')$$, '%not made for this salon%', 'an account of another salon cannot be linked');
select t.fails($$select attach_staff_login(t.id('salon'), t.id('ravi'), '00000000-0000-0000-0000-0000000000d1', 'someone')$$, '%not made for this salon%', 'the username must be the account''s own');
select t.fails($$select attach_staff_login(t.id('salon'), t.id('ravi'), '00000000-0000-0000-0000-0000000000b1', 'other')$$, '%not made for this salon%', 'a real person''s account cannot be taken');
select t.ok(attach_staff_login(t.id('salon'), t.id('ravi'), '00000000-0000-0000-0000-0000000000d1', 'ravi.test')->>'username' = 'ravi.test', 'the login is linked');
select t.fails($$select prepare_staff_login(t.id('salon'), t.id('ravi'))$$, '%already has a login%', 'one login per person');
select t.ok(prepare_staff_login(t.id('salon'), t.id('ravi2'))->>'username' = 'ravi.test3', 'the next Ravi gets the next free username');
select t.ok(prepare_staff_password_reset(t.id('salon'), t.id('ravi'))->>'user_id' = '00000000-0000-0000-0000-0000000000d1', 'the owner can reset it');
select t.fails($$select save_staff(t.id('salon'), t.id('ravi'), 'Ravi Kumar', 'owner')$$, '%own email login%', 'a username login cannot become an owner');
select t.fails($$select save_staff(t.id('salon'), null, 'Trick', 'stylist', p_email => 'ravi.test@staff.xelorsoft.com')$$, '%own email address%', 'internal addresses cannot be typed as an email');
reset role;
select t.ok((select count(*) from audit_logs where salon_id = t.id('salon') and entity_id = t.id('ravi') and action in ('login_created','password_reset')) = 2, 'both are in the history');
select t.ok((select count(*) from audit_logs where data::text ilike '%password"%') = 0, 'no password is written anywhere');

-- the person signs in
select t.as_user('00000000-0000-0000-0000-0000000000d1'); set role authenticated;
select claim_invites();
select t.ok((select count(*) from my_salons()) = 1, 'they see their one salon');
select t.ok(has_perm(t.id('salon'), 'calendar.manage') and not has_perm(t.id('salon'), 'reports.view'), 'with a stylist''s permissions');
select t.fails($$select prepare_staff_login(t.id('salon'), t.id('ravi2'))$$, '%permission%', 'staff cannot make logins');
select t.fails($$select prepare_staff_password_reset(t.id('salon'), t.id('ravi'))$$, '%permission%', 'staff cannot reset passwords');
select t.fails($$select staff_login_room(t.id('salon'))$$, '%permission%', 'staff cannot see the login count');
reset role;
select t.as_user('00000000-0000-0000-0000-0000000000b1'); set role authenticated;
select t.fails($$select prepare_staff_password_reset(t.id('salon'), t.id('ravi'))$$, '%permission%', 'another salon''s owner cannot reset it');
select t.fails($$select attach_staff_login(t.id('salon'), t.id('ravi2'), '00000000-0000-0000-0000-0000000000d2', 'ravi.test2')$$, '%permission%', 'nor link into this salon');
reset role;
-- email logins still work
select t.as_user('00000000-0000-0000-0000-0000000000a2'); set role authenticated;
select t.ok(is_salon_member(t.id('salon')), 'the stylist with an email login still gets in');
reset role;

-- turning off, and the plan limit
select t.as_user('00000000-0000-0000-0000-0000000000a1');
select save_staff(t.id('salon'), t.id('ravi'), 'Ravi Kumar', 'stylist', p_status => 'inactive');
select t.ok((select username from salon_staff where id = t.id('ravi')) = 'ravi.test', 'the username is kept while they are off');
select t.fails($$select prepare_staff_password_reset(t.id('salon'), t.id('ravi'))$$, '%Reactivate%', 'no reset while they are off');
select t.as_user('00000000-0000-0000-0000-0000000000d1');
select t.ok(not is_salon_member(t.id('salon')), 'deactivating ends access at once');
select t.as_user('00000000-0000-0000-0000-0000000000a1');
update salon_staff set status = 'inactive' where salon_id = t.id('salon') and email = 'third@example.com';
update salon_subscriptions set plan = 'starter' where salon_id = t.id('salon');
select t.ok(staff_login_room(t.id('salon')) = '{"used": 2, "limit": 2}', 'Starter: both logins in use');
select t.fails($$select prepare_staff_login(t.id('salon'), t.id('ravi2'))$$, '%includes 2 staff logins%', 'Starter stops before an account is made');
select t.fails($$select save_staff(t.id('salon'), t.id('ravi'), 'Ravi Kumar', 'stylist')$$, '%includes 2 staff logins%', 'turning a login back on counts too');
select t.ok(prepare_staff_login(t.id('salon'), t.id('desk')) is not null, 'an unused email invite can become a username login');
update auth.users set raw_app_meta_data = jsonb_build_object('xs_staff_salon', t.id('salon'), 'xs_staff_row', t.id('desk')), email = 'desk.test@staff.xelorsoft.com' where id = '00000000-0000-0000-0000-0000000000d2';
select attach_staff_login(t.id('salon'), t.id('desk'), '00000000-0000-0000-0000-0000000000d2', 'desk.test');
select t.ok((select email is null and username = 'desk.test' from salon_staff where id = t.id('desk')) and (staff_login_room(t.id('salon'))->>'used')::int = 2, 'it replaces the invite and uses the same place');
update salon_subscriptions set paid_until = now() - interval '10 days' where salon_id = t.id('salon');
select t.fails($$select prepare_staff_login(t.id('salon'), t.id('ravi2'))$$, '%plan has ended%', 'no new logins after the plan ends');
select t.as_user(null); set role anon;
select t.fails($$select prepare_staff_login(t.id('salon'), t.id('ravi2'))$$, '%permission denied%', 'visitors can call none of it');
reset role;
