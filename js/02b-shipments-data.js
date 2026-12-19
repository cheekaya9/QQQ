'use strict';

/* ================================================================
   SECTION 02b: SHIPMENTS DATA — ARCHIVE LOGIC (SHARED)
   ================================================================ */

function _isArchived(s) {
  var v = s['ارشيف'];
  if (v === true || v === 'true' || v === '1') return true;
  if (v === false || v === 'false' || v === '0' || v === '' || v == null) return false;
  var t = String(v).trim();
  return t !== '' && t !== 'false' && t !== '0';
}

// Admin: loads ONE daily filtered by the active/archived mode (فقط الصفوف المطلوبة).
// Count first, then the pages are fetched in parallel. NULL "ارشيف" counts as active.
async function _fetchAdminDailyRows(table, daily, scope) {
  function applyScope(q) {
    if (scope === 'all') return q;
    return scope === 'active' ? q.or('ارشيف.is.null,ارشيف.eq.false') : q.eq('ارشيف', true);
  }
  var cr = await applyScope(supabaseClient.from(table).select('id', { count: 'exact', head: true }).eq('اليومية', daily));
  if (cr.error) throw cr.error;
  var total = cr.count || 0;
  if (total === 0) return [];
  var pageSize = 1000, reqs = [];
  for (var p = 0; p * pageSize < total; p++) {
    reqs.push(applyScope(supabaseClient.from(table).select('*').eq('اليومية', daily))
      .order('id', { ascending: false })
      .range(p * pageSize, p * pageSize + pageSize - 1));
  }
  var results = await Promise.all(reqs);
  var out = [];
  results.forEach(function(r) {
    if (r.error) throw r.error;
    if (r.data) out = out.concat(r.data);
  });
  return out.filter(function(x) { return ['قيد التوصيل', 'قيد', 'تم', 'تعديل سعر', 'مؤجل', 'الغاء', 'إلغاء', 'شحن'].indexOf(String(x['الحالة'] || '').trim()) !== -1; });
}