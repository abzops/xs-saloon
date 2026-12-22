// Deploy with "verify JWT" off, like salon-billing: the database checks the owner's sign-in and permission on every request.
import { handle } from './handler.ts';

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void };

Deno.serve((req) => handle(req, {
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SERVICE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY'),
}));
