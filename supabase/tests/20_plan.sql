-- Plan, trial end and payments. Uses the salons made in 10_production.sql.
reset role;
\o /dev/null
select set_config('t.slug', (select slug from salons where id = t.id('salon')), false);
select t.as_user('00000000-0000-0000-0000-0000000000a1');
select t.ok(can_write(t.id('salon')), 'a salon in trial can work');
select t.ok((select trial_ends_at between now()+interval '29 days 23 hours' and now()+interval '30 days' from salon_subscriptions where salon_id=t.id('salon')), 'a new salon gets a 30-day trial');
update salon_subscriptions set trial_ends_at = now() - interval '1 minute' where salon_id = t.id('salon');
select t.ok(not can_write(t.id('salon')), 'trial end pauses changes');
select t.fails($$select save_client(t.id('salon'), null, 'Late Client', '9847000055')$$, '%plan has ended%', 'no new clients after the trial');
select t.fails($$select checkout(t.id('salon'), t.id('client'), null, '[{"kind":"custom","name":"a","qty":1,"unit_price_paise":100}]')$$, '%plan has ended%', 'no new bills after the trial');
set role authenticated;
select t.ok((select count(*) from clients)>0 and (select count(*) from invoices)>0, 'old records can still be read');
select t.ok(gst_report(t.id('salon'), current_date-2, current_date+2) is not null, 'reports still open');
with u as (update services set price_paise = 1 returning 1) select t.ok((select count(*) from u)=0, 'direct edits are paused too');
with u as (update salons set name = 'x' returning 1) select t.ok((select count(*) from u)=0, 'settings are paused too');
select t.fails($$update salon_subscriptions set paid_until = now() + interval '1 year'$$, '%permission denied%', 'an owner cannot extend the plan');
select t.fails($$insert into saas_payments(salon_id, plan, period, amount_paise, status) values (t.id('salon'),'pro','year',1,'paid')$$, '%permission denied%', 'an owner cannot invent a payment');
select t.fails($$select saas_paid('x','y',1)$$, '%permission denied%', 'an owner cannot call the payment function');
reset role; set role anon;
select t.ok(public_salon(current_setting('t.slug')) is null, 'online booking is paused');
select t.fails($$select public_book(current_setting('t.slug'),'Visitor','9847000077',current_date+6,'12:00',array[t.id('cut')])$$, '%not available%', 'no online bookings after the trial');
reset role;

-- paying
select t.fails($$select saas_start(t.id('salon'), '00000000-0000-0000-0000-0000000000a2', 'starter', 'month')$$, '%Only the salon owner%', 'staff cannot start a payment');
select t.fails($$select saas_start(t.id('salon'), '00000000-0000-0000-0000-0000000000b1', 'starter', 'month')$$, '%Only the salon owner%', 'another owner cannot start a payment');
select saas_start(t.id('salon'), '00000000-0000-0000-0000-0000000000a1', 'starter', 'month')->>'id' as pid \gset
select saas_attach(:'pid', 'plink_1', 'https://rzp.io/1', false);
select t.ok(saas_start(t.id('salon'), '00000000-0000-0000-0000-0000000000a1', 'starter', 'month')->>'url'='https://rzp.io/1', 'pressing pay again opens the same link');
select t.fails($$select saas_paid('plink_1','pay_1',100)$$, '%does not match%', 'a wrong amount is refused');
select t.ok(saas_paid('plink_other','pay_x',49900)='unknown', 'payments of other products are ignored');
select t.ok(saas_paid('plink_1','pay_1',49900)='paid', 'payment opens the salon');
select t.ok(saas_paid('plink_1','pay_1',49900)='already', 'the same payment counts once');
select t.ok((select paid_until between now()+interval '27 days' and now()+interval '32 days' from salon_subscriptions where salon_id=t.id('salon')), 'one month is added');
select t.ok(can_write(t.id('salon')), 'the salon works again');
select saas_start(t.id('salon'), '00000000-0000-0000-0000-0000000000a1', 'starter', 'year')->>'id' as pid \gset
select saas_attach(:'pid', 'plink_2', 'https://rzp.io/2', false);
select saas_paid('plink_2','pay_2',499000);
select t.ok((select paid_until > now()+interval '1 year 27 days' from salon_subscriptions where salon_id=t.id('salon')), 'paying early keeps the days left');
update salon_subscriptions set paid_until = now() - interval '2 days' where salon_id = t.id('salon');
select t.ok(can_write(t.id('salon')), 'three days of grace after a paid period');
update salon_subscriptions set paid_until = now() - interval '4 days' where salon_id = t.id('salon');
select t.ok(not can_write(t.id('salon')), 'then changes pause');
select saas_start(t.id('salon'), '00000000-0000-0000-0000-0000000000a1', 'starter', 'month')->>'id' as pid \gset
select saas_attach(:'pid', 'plink_3', 'https://rzp.io/3', true);
select t.ok(saas_paid('plink_3','pay_3',49900)='test' and not can_write(t.id('salon')), 'a test payment never opens a real salon');
update salon_subscriptions set complimentary = true where salon_id = t.id('salon');
select t.ok(can_write(t.id('salon')), 'our own salon stays open');

-- plans
update salon_subscriptions set complimentary = false, plan = 'starter', paid_until = now() + interval '10 days', trial_ends_at = now() + interval '1 day' where salon_id = t.id('salon');
select t.ok(plan_of(t.id('salon'))='pro', 'every feature stays on until the trial ends');
update salon_subscriptions set trial_ends_at = now() - interval '1 day' where salon_id = t.id('salon');
select t.ok(plan_of(t.id('salon'))='starter', 'then the paid plan applies');
select t.as_user('00000000-0000-0000-0000-0000000000a1'); set role authenticated;
with u as (update products set price_paise = 1 returning 1) select t.ok((select count(*) from u)=0, 'Starter cannot edit products');
select t.fails($$select adjust_stock(t.id('salon'), t.id('serum'), 1, 'purchase')$$, '%Growth plan%', 'Starter cannot move stock');
select t.ok(jsonb_array_length(sales_report(t.id('salon'), current_date-2, current_date+2)->'by_staff')=0 and (sales_report(t.id('salon'), current_date-2, current_date+2)->'totals'->>'bills')::int>0, 'Starter report has totals, no team results');
select t.fails($$select _sales_report(t.id('salon'), current_date, current_date)$$, '%permission denied%', 'the full report cannot be called around the plan');
select t.ok(save_client(t.id('salon'), null, 'Starter Client', '9847000066') is not null, 'Starter can still work');
reset role; set role anon;
select t.ok(public_salon(current_setting('t.slug')) is null, 'online booking is not on Starter');
reset role;
select t.ok(_staff_logins(t.id('salon'))=2, 'two staff logins in use');
select t.fails($$select save_staff(t.id('salon'), null, 'Third', 'stylist', p_email => 'third@example.com')$$, '%includes 2 staff logins%', 'Starter stops at two staff logins');
select t.fails($$select save_staff(t.id('salon'), null, 'Third', 'owner', p_email => 'third@example.com')$$, '%includes 2 staff logins%', 'a second owner counts as a login');
select t.ok(save_staff(t.id('salon'), null, 'No Login', 'stylist') is not null, 'stylists without a login are unlimited');
-- upgrade: 10 Starter days become about 5 Growth days, plus a month
select saas_start(t.id('salon'), '00000000-0000-0000-0000-0000000000a1', 'growth', 'month')->>'id' as pid \gset
select saas_attach(:'pid', 'plink_g', 'https://rzp.io/g', false);
select t.fails($$select saas_paid('plink_g','pay_g',49900)$$, '%does not match%', 'the Starter price does not buy Growth');
select saas_paid('plink_g','pay_g',99900);
select t.ok((select paid_until - (now() + interval '1 month') between interval '3 days' and interval '7 days' from salon_subscriptions where salon_id=t.id('salon')), 'days left carry over at the new price');
select t.ok(plan_has(t.id('salon'),'online_booking') and plan_has(t.id('salon'),'inventory'), 'Growth opens online booking and inventory');
set role anon; select t.ok(public_salon(current_setting('t.slug')) is not null, 'the booking page is back'); reset role;
set role authenticated; select t.ok(jsonb_array_length(sales_report(t.id('salon'), current_date-2, current_date+2)->'by_staff')>0, 'Growth shows team results'); reset role;
select save_staff(t.id('salon'), null, 'Third', 'stylist', p_email => 'third@example.com');
select t.fails($$select saas_start(t.id('salon'), '00000000-0000-0000-0000-0000000000a1', 'starter', 'month')$$, '%you have 3%', 'cannot move to a plan that is too small');
