# XS Salon

Salon management by Xelorsoft — appointments, billing, clients, team commissions, inventory, reports and public online booking.
Built on the same design system and stack as XS Gym and XS Connect (React + TypeScript + Vite, TanStack Query, Supabase).

- **App:** https://salon.xelorsoft.com
- **Online booking:** `https://salon.xelorsoft.com/book/<salon-slug>`
- **Database:** Supabase project `xs-salon` (org *XS Ecosystem 2*, Mumbai). Schema and business logic in `supabase/migrations/`.
- **Hosting:** Cloudflare Worker `xs-salon` (`worker/index.js`) serves the `deploy` branch, which `.github/workflows/deploy.yml` builds on every push to `main`.

## Develop

```sh
npm ci
cp .env.example .env.local   # or use .env.production values
npm run dev
```

`npm run typecheck`, `npm run lint` and `npm run build` must pass before merging.

## Easy view

The signed-in app opens in Easy view: large letters, one question at a time, English or Malayalam (`src/features/easy`, words in `words.ts`). Full view is one tap away. The choice is kept per device.

## Tests

- `npm test`: bill, GST, UPI and date arithmetic.
- `npm run test:db`: builds a throwaway Postgres database from every migration and checks permissions, billing, booking and leave. Needs `psql` and the usual `PG*` variables.
- `npm run test:e2e`: the built app on phone, tablet and laptop sizes against a stubbed API. No real salon data is touched.

All three run in GitHub Actions before every deploy.

## Security model

All money and booking writes go through permission-checked database functions (`checkout`, `book_appointment`, `void_invoice`, …).
Tables are protected by row level security; staff roles (owner, manager, receptionist, stylist) map to permissions in `role_permissions`.
Visitors can only call `public_salon`, `public_slots`, `public_book`, and `public_booking` / `public_cancel` with the private link from their own booking.

## Plan and payments

Starter, Growth and Pro: prices in `saas_prices`, contents in `plan_features`, public copy in `src/lib/plan.ts` (change them together). `can_write()` decides whether a salon can make changes: free trial, paid period plus 3 days, or complimentary. After that it is read-only and online booking pauses.

Payments use Razorpay payment links through the `salon-billing` Edge Function (deploy with "verify JWT" off). It needs the secrets `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`. The webhook event is `payment_link.paid`.
