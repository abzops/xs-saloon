\pset tuples_only on
\o /dev/null
-- Behaviour tests. Every block raises on failure, so the run stops at the first problem.
\set QUIET on
create schema t;
create function t.ok(p_cond boolean, p_name text) returns void language plpgsql as $$
begin if p_cond is not true then raise exception 'FAILED: %', p_name; end if; raise notice 'ok  %', p_name; end $$;
create function t.fails(p_sql text, p_like text, p_name text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm ilike p_like then raise notice 'ok  %', p_name; return; end if;
    raise exception 'FAILED: % (got: %)', p_name, sqlerrm; end;
  raise exception 'FAILED: % (no error)', p_name;
end $$;
create function t.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', coalesce(p::text,''), false) $$;
grant usage on schema t to anon, authenticated; grant execute on all functions in schema t to anon, authenticated;
create table t.v (k text primary key, id uuid); grant select on t.v to anon, authenticated;

insert into auth.users(id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000a1','owner@example.com', now()),
 ('00000000-0000-0000-0000-0000000000a2','stylist@example.com', now()),
 ('00000000-0000-0000-0000-0000000000a3','desk@example.com', null),
 ('00000000-0000-0000-0000-0000000000b1','other@example.com', now());

-- owner sets up a salon
select t.as_user('00000000-0000-0000-0000-0000000000a1');
insert into t.v select 'salon', create_salon('Test Salon', '9847012345', null);
select t.as_user('00000000-0000-0000-0000-0000000000b1');
insert into t.v select 'other', create_salon('Other Salon', null, null);
select t.as_user('00000000-0000-0000-0000-0000000000a1');
create function t.id(p text) returns uuid language sql stable security definer as $$ select id from t.v where k = p $$;
grant execute on function t.id(text) to anon, authenticated;
update salons set open_time='09:00', close_time='21:00', booking_enabled=true where id = t.id('salon');
insert into t.v select 'stylist', save_staff(t.id('salon'), null, 'Asha', 'stylist', p_email => 'stylist@example.com', p_commission_bp => 1000, p_product_commission_bp => 500, p_work_days => '{0,1,2,3,4,5,6}');
insert into t.v select 'desk', save_staff(t.id('salon'), null, 'Desk', 'receptionist', p_email => 'desk@example.com', p_bookable => false);
insert into t.v select 'client', save_client(t.id('salon'), null, 'Client One', '9847000001');
insert into services(id, salon_id, name, duration_min, price_paise) values (gen_random_uuid(), t.id('salon'), 'Cut', 60, 105000);
insert into t.v select 'cut', id from services where salon_id = t.id('salon') and name = 'Cut';
insert into products(salon_id, name, kind, price_paise, cost_paise, gst_rate_bp) values (t.id('salon'), 'Serum', 'retail', 118000, 60000, 1800);
insert into t.v select 'serum', id from products where salon_id = t.id('salon');

-- defaults and roles
select t.ok((select gst_rate_bp from salons where id=t.id('salon'))=500, 'new salons default to 5% GST');
select t.ok((select user_id from salon_staff where id=t.id('stylist')) is not null, 'confirmed staff email can be linked');
select t.as_user('00000000-0000-0000-0000-0000000000a3');
select t.ok(claim_invites()=0, 'an unconfirmed email cannot claim an invite');
select t.ok((select user_id from salon_staff where id=t.id('desk')) is null, 'unconfirmed account is not linked');

-- GST per line
select t.as_user('00000000-0000-0000-0000-0000000000a1');
update salons set gst_enabled=true, prices_include_tax=true where id=t.id('salon');
create table t.bill as select checkout(t.id('salon'), t.id('client'), null, jsonb_build_array(
  jsonb_build_object('kind','service','ref_id',t.id('cut'),'name','Cut','staff_id',t.id('stylist'),'qty',1,'unit_price_paise',105000),
  jsonb_build_object('kind','product','ref_id',t.id('serum'),'name','Serum','staff_id',t.id('stylist'),'qty',1,'unit_price_paise',118000)),
  0,0,'[{"method":"upi","amount_paise":223000}]',null,'11111111-1111-1111-1111-111111111111') b;
select t.ok((select (b->>'tax_paise')::int from t.bill)=5000+18000, 'service taxed at 5%, product at 18%');
select t.ok((select commission_paise from invoice_items where kind='service' and invoice_id=(select (b->>'invoice_id')::uuid from t.bill))=10000, 'commission is on the pre-GST amount');
select t.ok((select taxable_paise+tax_paise=total_paise from invoices where id=(select (b->>'invoice_id')::uuid from t.bill)), 'taxable plus tax equals total');
select t.ok((checkout(t.id('salon'), t.id('client'), null, '[{"kind":"custom","name":"x","qty":1,"unit_price_paise":100}]',0,0,'[]',null,'11111111-1111-1111-1111-111111111111')->>'duplicate')::boolean, 'pressing save twice makes one bill');
select t.ok((select stock_qty from products where id=t.id('serum'))=-1, 'sale moves stock once');
-- awkward discount: paise must still add up
create table t.bill2 as select checkout(t.id('salon'), t.id('client'), null, '[{"kind":"custom","name":"a","qty":1,"unit_price_paise":33333},{"kind":"custom","name":"b","qty":3,"unit_price_paise":11111},{"kind":"custom","name":"c","qty":1,"unit_price_paise":1}]',10001,0,'[]') b;
select t.ok((select total_paise = subtotal_paise-discount_paise and total_paise=(select sum(taxable_paise+tax_paise) from invoice_items x where x.invoice_id=i.id) from invoices i where id=(select (b->>'invoice_id')::uuid from t.bill2)), 'discount split across lines adds up exactly');
select t.ok(jsonb_array_length(gst_report(t.id('salon'), current_date-2, current_date+2))=2, 'GST report splits by rate');
select t.fails($$select checkout(t.id('salon'), null, null, '[{"kind":"custom","name":"a","qty":1,"unit_price_paise":100}]')$$, '%Choose the client%', 'a balance due needs a client');
select t.fails($$select checkout(t.id('salon'), t.id('client'), null, jsonb_build_array(jsonb_build_object('kind','custom','name','a','qty',1,'unit_price_paise',100,'staff_id',(select id from salon_staff where salon_id=t.id('other') limit 1))))$$, '%Team member not found%', 'cannot credit staff of another salon');

-- scheduling
insert into t.v select 'appt', book_appointment(t.id('salon'), t.id('client'), t.id('stylist'), ((current_date+3)+time '11:00') at time zone 'Asia/Kolkata', array[t.id('cut')]);
select t.fails($$select book_appointment(t.id('salon'), t.id('client'), t.id('stylist'), ((current_date+3)+time '11:30') at time zone 'Asia/Kolkata', array[t.id('cut')])$$, '%already has an appointment%', 'overlap is refused');
select set_appointment_status(t.id('salon'), t.id('appt'), 'cancelled', 'test');
insert into t.v select 'appt2', book_appointment(t.id('salon'), t.id('client'), t.id('stylist'), ((current_date+3)+time '11:30') at time zone 'Asia/Kolkata', array[t.id('cut')]);
select t.fails($$select set_appointment_status(t.id('salon'), t.id('appt'), 'booked')$$, '%already taken%', 'undo cancel cannot overlap a newer booking');
select t.ok((add_time_off(t.id('salon'), t.id('stylist'), ((current_date+3)+time '09:00') at time zone 'Asia/Kolkata', ((current_date+3)+time '21:00') at time zone 'Asia/Kolkata', 'Leave')->>'clashes')::int=1, 'leave reports bookings already inside it');
select t.fails($$select book_appointment(t.id('salon'), t.id('client'), t.id('stylist'), ((current_date+3)+time '15:00') at time zone 'Asia/Kolkata', array[t.id('cut')])$$, '%on leave%', 'cannot book a stylist on leave');
select add_time_off(t.id('salon'), null, ((current_date+4)+time '00:00') at time zone 'Asia/Kolkata', ((current_date+5)+time '00:00') at time zone 'Asia/Kolkata', 'Holiday');

-- public booking (anon)
select slug as slug from salons where id=t.id('salon') \gset
select set_config('t.slug', :'slug', false);
select t.as_user(null); set role anon;
select t.ok(public_salon(current_setting('t.slug'))->>'name'='Test Salon', 'booking page loads for a visitor');
select t.ok(jsonb_array_length(public_slots(current_setting('t.slug'), current_date+4, array[t.id('cut')], t.id('stylist')))=0, 'no online slots on a closed day');
select t.ok(jsonb_array_length(public_slots(current_setting('t.slug'), current_date+6, array[t.id('cut')], t.id('stylist')))>5, 'open day has slots');
select set_config('request.headers','{"cf-connecting-ip":"10.0.0.1"}',false);
select public_book(current_setting('t.slug'),'Visitor','9847000002',current_date+6,'10:00',array[t.id('cut')],t.id('stylist'))->>'token' as tok \gset
select t.ok((public_booking(:'tok')->>'can_cancel')::boolean, 'client can open their booking link');
select t.fails($$select public_book(current_setting('t.slug'),'Visitor','9847000003',current_date+6,'10:30',array[t.id('cut')],t.id('stylist'))$$, '%just taken%', 'same slot cannot be booked twice');
select t.fails($$select public_book(current_setting('t.slug'),'Visitor','9847000003',current_date+90,'10:30',array[t.id('cut')])$$, '%60 days%', 'booking is limited to 60 days ahead');
select t.fails($$select public_book(current_setting('t.slug'),'Visitor','9847000003',current_date+6,'15:00',array[gen_random_uuid()])$$, '%no longer available%', 'unknown service is refused');
select public_cancel(:'tok');
select t.ok(public_booking(:'tok')->>'status'='cancelled', 'client can cancel online');
select t.fails($$select count(*) from clients$$, '%permission denied%', 'visitor cannot read clients');
select t.fails($$select count(*) from booking_throttle$$, '%permission denied%', 'visitor cannot read the throttle log');
reset role;
insert into booking_throttle(salon_id, ip_hash) select t.id('salon'), md5(t.id('salon')::text||'10.0.0.1') from generate_series(1,10);
set role anon;
select t.fails($$select public_book(current_setting('t.slug'),'Visitor','9847000004',current_date+6,'16:00',array[t.id('cut')])$$, '%Too many bookings%', 'one device cannot flood the calendar');
reset role;

-- stylist: calendar yes, money no
select t.as_user('00000000-0000-0000-0000-0000000000a2'); set role authenticated;
select t.ok((select count(*) from appointments)>0, 'stylist sees the calendar');
select t.ok((select count(*) from invoices)+(select count(*) from payments)+(select count(*) from invoice_items)=0, 'stylist cannot read bills');
select t.ok(not (dashboard_summary(t.id('salon')) ? 'revenue_today'), 'stylist home has no revenue');
select t.fails($$select checkout(t.id('salon'), null, null, '[{"kind":"custom","name":"a","qty":1,"unit_price_paise":100}]')$$, '%permission%', 'stylist cannot bill');
select t.fails($$select add_time_off(t.id('salon'), null, now(), now()+interval '1 day')$$, '%Only the owner or manager%', 'stylist cannot close the salon');
reset role;

-- direct table writes
select t.as_user('00000000-0000-0000-0000-0000000000a1'); set role authenticated;
select t.ok((dashboard_summary(t.id('salon')) ? 'revenue_month'), 'owner home has revenue');
select t.fails($$update products set stock_qty=999$$, '%permission denied%', 'stock cannot be edited around the log');
select t.fails($$update invoices set total_paise=1$$, '%permission denied%', 'bills cannot be edited directly');
select t.fails($$delete from clients$$, '%permission denied%', 'clients cannot be deleted directly');
select t.fails($$update salons set status='active', is_demo=true$$, '%permission denied%', 'owner cannot change protected salon fields');
reset role;

-- other salon sees nothing
select t.as_user('00000000-0000-0000-0000-0000000000b1'); set role authenticated;
select t.ok((select count(*) from clients)+(select count(*) from appointments)+(select count(*) from invoices)+(select count(*) from time_off)=0, 'another salon sees none of this data');
select t.fails($$select gst_report(t.id('salon'), current_date, current_date)$$, '%permission%', 'another salon cannot run reports here');
reset role;

-- suspended salon
update salons set status='suspended' where id=t.id('other');
select t.ok((select count(*) from my_salons())=1, 'suspended salon still opens');
select t.fails($$select save_client(t.id('other'), null, 'X Y', '9847000009')$$, '%suspended%', 'suspended salon cannot be changed');
update salons set status='active' where id=t.id('other');

-- sample data
select seed_demo_data(t.id('other'));
select t.ok((select bool_and(phone like '+9100000%') from clients where salon_id=t.id('other')), 'sample phone numbers cannot belong to anyone');
select t.fails($$select seed_demo_data(t.id('other'))$$, '%already loaded%', 'sample data loads once');
