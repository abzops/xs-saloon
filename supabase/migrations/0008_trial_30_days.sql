-- The free trial is 30 days for new salons (Abhinand, 26 Dec 2026; it was 14).
-- New sign-ups only: this changes the default, and no salon's own end date.
-- Undo: alter table public.salon_subscriptions alter column trial_ends_at set default now() + interval '14 days';
alter table public.salon_subscriptions alter column trial_ends_at set default now() + interval '30 days';
