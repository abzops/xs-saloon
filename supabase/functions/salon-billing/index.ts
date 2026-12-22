// Deploy with "verify JWT" off: Razorpay's webhook has no Supabase token.
// handler.ts checks the owner's sign-in or Razorpay's signature on every request.
import { handle } from './handler.ts';

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void };

Deno.serve((req) => handle(req, {
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SERVICE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  RAZORPAY_KEY_ID: Deno.env.get('RAZORPAY_KEY_ID'),
  RAZORPAY_KEY_SECRET: Deno.env.get('RAZORPAY_KEY_SECRET'),
  RAZORPAY_WEBHOOK_SECRET: Deno.env.get('RAZORPAY_WEBHOOK_SECRET'),
}));
