// Pings the Doilwell Supabase database so the free project never pauses (it pauses after 7 days of inactivity).
// Needs the keepalive table and function from supabase-setup.sql. Use ONE of these:
//   Netlify  : save this file as netlify/functions/supabase-keepalive.mjs. It then runs itself every 5 days (deploy with Git or the CLI).
//   GitHub   : keep it in the repo root and add keepalive.yml as .github/workflows/keepalive.yml.
//   Any server or computer cron: node supabase-keepalive.mjs   (Node 18+)
import { pathToFileURL } from 'node:url';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://clbxzcxgxxaaowvdkyus.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY || 'sb_publishable_cbWxLMFmFB44fh5YREfXdA_KsO7x_oq'; // publishable key: safe to keep here

export async function ping() {
  const r = await fetch(SUPABASE_URL + '/rest/v1/rpc/keepalive_ping', {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: '{}'
  });
  const text = await r.text();
  if (!r.ok) throw new Error('Supabase ping failed (' + r.status + '): ' + text);
  return text;
}

// Netlify scheduled function: 06:00 UTC on days 1, 6, 11, 16, 21, 26 and 31 (never more than 5 days apart)
export default async () => { console.log('Supabase ping ok', await ping()); };
export const config = { schedule: '0 6 */5 * *' };

// Running it directly: node supabase-keepalive.mjs
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  ping().then((t) => console.log('Supabase ping ok', t)).catch((e) => { console.error(e.message); process.exit(1); });
}
