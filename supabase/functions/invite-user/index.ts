// Sends a Supabase invite email on behalf of a signed in user.
// Inviting needs the service_role key, which must never reach the browser, so it happens here.
// The key comes from the function's own environment and is never stored in the repo.
// Deploy with JWT verification off: this code checks the caller's session itself.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

// Invite links may only point back to our own sites
const ALLOWED_ORIGINS = [
  /^https:\/\/(www\.)?dopaminediet\.io$/,
  /^https:\/\/([a-z0-9-]+\.)?cease-io-app\.pages\.dev$/,
  /^http:\/\/(localhost|127\.0\.0\.1):8080$/,
];

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? '';
  const allowed = ALLOWED_ORIGINS.some((re) => re.test(origin));
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': allowed ? origin : 'https://dopaminediet.io',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply(405, { error: 'Method not allowed.' });
  if (!allowed) return reply(403, { error: 'Invites cannot be sent from this site.' });

  const admin = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller?.user) return reply(401, { error: 'Please sign in again.' });

  let email = '';
  try { email = String((await req.json()).email ?? '').trim().toLowerCase(); } catch (_) { /* handled below */ }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return reply(400, { error: 'Enter a valid email address.' });
  }

  // A link to someone's own computer would be useless to the person invited
  const site = /localhost|127\.0\.0\.1/.test(origin) ? 'https://cease-io-app.pages.dev' : origin;
  const { error } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${site}/reset-password.html`,
    data: { invited_by: caller.user.id },
  });

  // Every send outcome gets the same reply. An existing account never reaches the mail step,
  // so reporting mail errors would reveal who has an account. Check the function logs for failures.
  if (error && error.code !== 'email_exists') console.error('invite failed', error.code, error.status);
  return reply(200, { ok: true });
});
