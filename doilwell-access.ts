// Supabase Edge Function "doilwell-access".
// Setup: Edge Functions > Deploy a new function > name it doilwell-access > paste this file > turn OFF "Verify JWT" > Deploy.
// Secret: Edge Functions > Secrets > add PAYSTACK_SECRET_KEY (your Paystack SECRET key; never put it in the website).
import { createClient } from 'jsr:@supabase/supabase-js@2';

const PRICES: Record<string, number> = {"ct-workover": 200, "ct-software": 200, "slickline": 250, "wellhead-xmas": 200, "wellhead-pressure": 220, "well-eng-design": 150, "well-test": 210, "well-performance": 150, "well-surveillance": 210, "petroleum-diploma": 350, "machinery-balancing": 230, "rotating-diploma": 210, "rotating-diagnosis": 240, "turbomachinery": 410, "flange-bolted": 200}; // USD, must match the course prices on the site

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');

async function owned(customerId: string) {
  const { data } = await db.from('enrollments').select('course_id').eq('customer_id', customerId);
  return { courses: [...new Set((data ?? []).map((r) => r.course_id as string))] };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  let b: any;
  try { b = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  try {
    if (b.action === 'check') {
      const { data: c } = await db.from('customers').select('id').eq('access_token', String(b.token || '')).maybeSingle();
      return json(c ? await owned(c.id) : { courses: [] });
    }

    if (b.action === 'restore') {
      const email = String(b.email || '').trim().toLowerCase();
      const { data: e } = await db.from('enrollments').select('customer_id').eq('paystack_reference', String(b.reference || '').trim()).maybeSingle();
      const { data: c } = e ? await db.from('customers').select('id,email,access_token').eq('id', e.customer_id).maybeSingle() : { data: null };
      if (!c || c.email !== email) return json({ error: 'We could not find a payment with those details.' }, 404);
      return json({ token: c.access_token, ...(await owned(c.id)) });
    }

    if (b.action === 'verify') {
      const reference = String(b.reference || ''), course = String(b.course_id || '');
      const name = String(b.name || '').trim(), phone = String(b.phone || '').trim(), email = String(b.email || '').trim().toLowerCase();
      const price = PRICES[course];
      if (!price || !reference || !name || !/^\S+@\S+\.\S+$/.test(email)) return json({ error: 'Missing details.' }, 400);

      // Ask Paystack (server to server) whether this exact payment really succeeded
      const r = await fetch('https://api.paystack.co/transaction/verify/' + encodeURIComponent(reference), { headers: { Authorization: 'Bearer ' + Deno.env.get('PAYSTACK_SECRET_KEY') } });
      const t = (await r.json())?.data;
      if (!t || t.status !== 'success' || t.currency !== 'USD' || t.amount !== price * 100 || t.metadata?.course_id !== course ||
          String(t.customer?.email || '').toLowerCase() !== email) return json({ error: 'Payment could not be verified.' }, 402);

      let { data: c } = await db.from('customers').select('id,access_token').eq('email', email).maybeSingle();
      if (!c) {
        const ins = await db.from('customers').insert({ email, name, phone, access_token: newToken() }).select('id,access_token').single();
        if (ins.error) throw ins.error;
        c = ins.data;
      } else {
        await db.from('customers').update({ name, phone }).eq('id', c.id);
      }
      const en = await db.from('enrollments').upsert({ customer_id: c.id, course_id: course, paystack_reference: reference, amount: price, currency: 'USD' }, { onConflict: 'paystack_reference', ignoreDuplicates: true });
      if (en.error) throw en.error;
      return json({ token: c.access_token, ...(await owned(c.id)) });
    }
    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: 'Server error' }, 500);
  }
});
