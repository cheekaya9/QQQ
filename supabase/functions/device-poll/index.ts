import { createClient } from 'npm:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  let token = '';
  try { token = String((await req.json()).token || ''); } catch { /* ignore */ }
  if (token.length < 32) return json({ error: 'invalid_token' }, 401);

  const hash = await sha256(token);
  const { data: dev } = await admin.from('device_tokens').select('user_id, snapshot').eq('token_hash', hash).maybeSingle();
  if (!dev) return json({ error: 'invalid_token' }, 401);

  const { data: u } = await admin.from('users').select('username, phone, email, role, approved').eq('auth_id', dev.user_id).maybeSingle();
  if (!u || !u.approved) return json({ error: 'invalid_token' }, 401);

  const col = u.role === 'sender' ? 'الراسل' : (u.role === 'rep' ? 'المندوب' : '');
  if (!col) return json({ notifications: [] });
  const names = [u.username, u.phone, u.email].filter((x) => x && String(x).trim()).map((x) => String(x).trim());
  if (!names.length) return json({ notifications: [] });

  const { data: rows, error } = await admin.from('invoices')
    .select('id,"الحالة","اسم العميل","كود الشحنة",ارشيف')
    .in(col, names)
    .or('ارشيف.is.null,ارشيف.eq.false')
    .order('id', { ascending: false })
    .limit(3000);
  if (error) return json({ error: 'query' }, 500);

  const snap: Record<string, string> = {};
  for (const r of rows || []) snap[String(r.id)] = r['الحالة'] || '';
  if (!Object.keys(snap).length) snap['__none'] = '';

  const old = dev.snapshot as Record<string, string> | null;
  const out: { title: string; body: string }[] = [];
  if (old) {
    let newCount = 0;
    let firstNew = '';
    for (const r of rows || []) {
      const id = String(r.id);
      const cust = r['اسم العميل'] || r['كود الشحنة'] || id;
      if (!(id in old)) {
        newCount++;
        if (!firstNew) firstNew = cust;
      } else if (old[id] !== (r['الحالة'] || '')) {
        out.push({ title: 'تحديث حالة: ' + cust, body: (old[id] || 'بدون حالة') + ' ← ' + (r['الحالة'] || 'بدون حالة') });
      }
    }
    if (newCount === 1) out.unshift({ title: 'شحنة جديدة', body: firstNew });
    else if (newCount > 1) out.unshift({ title: 'تم تسكين ' + newCount + ' شحنات جديدة', body: 'أولها: ' + firstNew });

    // شحنات كانت في القائمة واختفت: نفرّق بين الحذف والتحويل (المؤرشفة لا تُحتسب)
    if (!error && (rows || []).length < 3000) {
      const removedIds = Object.keys(old).filter((id) => id !== '__none' && !(id in snap)).slice(0, 300);
      if (removedIds.length) {
        const { data: still, error: e2 } = await admin.from('invoices')
          .select('id,ارشيف')
          .in('id', removedIds);
        if (e2) {
          out.push({ title: removedIds.length === 1 ? 'تم سحب شحنة من قائمتك' : 'تم سحب ' + removedIds.length + ' شحنات من قائمتك', body: 'حذف أو تحويل لمندوب آخر' });
        } else {
          const found = new Map((still || []).map((r: { id: unknown; ارشيف: unknown }) => [String(r.id), r.ارشيف === true]));
          let deleted = 0;
          let moved = 0;
          for (const id of removedIds) {
            if (!found.has(id)) deleted++;
            else if (found.get(id) === false) moved++;
          }
          if (deleted > 0) out.push({ title: deleted === 1 ? 'تم حذف شحنة من قائمتك' : 'تم حذف ' + deleted + ' شحنات من قائمتك', body: 'حُذفت من النظام' });
          if (moved > 0) out.push({ title: moved === 1 ? 'تم تحويل شحنة لمندوب آخر' : 'تم تحويل ' + moved + ' شحنات لمندوب آخر', body: 'لم تعد في قائمتك' });
        }
      }
    }
  }

  await admin.from('device_tokens').update({ snapshot: snap, last_seen: new Date().toISOString() }).eq('token_hash', hash);
  return json({ notifications: out.slice(0, 10), first: !old });
});
