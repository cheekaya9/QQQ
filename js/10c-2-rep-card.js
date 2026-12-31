'use strict';

/* ================================================================
   SECTION 10c-2: REP / FOLLOWER — SHIPMENT CARDS & LISTS
   ================================================================ */

  // ---- Shipment route: مخزن ← دراجة نارية ← الحالة النهائية (داخل البطاقة) ----
  // Inline styles on purpose: vendor/tailwind.css is prebuilt and lacks some utilities.
  // الألوان: أزرق التطبيق للمسار، ولون الحالة النهائية فقط (نفس ألوان بطاقات الإحصائيات).
  var ROUTE_FINAL = {
    'تم': ['تم التسليم', '#059669', 'ok'], 'تعديل سعر': ['تعديل سعر', '#2563eb', 'tag'], 'شحن': ['دفع شحن', '#0891b2', 'send'],
    'الغاء': ['الغاء', '#dc2626', 'x'], 'مؤجل': ['مؤجل', '#ea580c', 'clock']
  };
  function _rtSvg(p, size) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  }
  var ROUTE_ICONS = {
    wh: '<path d="M3 21V9l9-5 9 5v12"/><path d="M9 21v-6h6v6"/>',
    moto: '<circle cx="5" cy="16" r="3"/><circle cx="19" cy="16" r="3"/><path d="M7.5 14h5l4-4H6m1.5 4l4-4"/><path d="M13 6h2l1.5 3 2 4"/>',
    ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>',
    send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>'
  };
  function _routeLineHtml(rec, adminMode) {
    var BLUE = '#0ea5e9';
    var st = normalizeStatusName(rec.status || '');
    var rep = String(rec.rep || '').trim();
    var fin = ROUTE_FINAL[st];
    var cur = fin ? 2 : (rep ? 1 : 0); // 0=warehouse, 1=in-transit, 2=final
    var col = fin ? fin[1] : BLUE;
    var headline = fin ? fin[0] : (cur === 1 ? 'قيد التوصيل' : 'في المخزن');
    var subText = cur === 1 ? (rep ? escHtml(rep) : 'مع المندوب') : (cur === 0 ? 'في انتظار التوزيع' : (rep ? escHtml(rep) : ''));
    var badgeText = fin ? '3/3' : (cur === 1 ? '2/3' : '1/3');
    var wrap = 'background:var(--bg-main);border:1px solid var(--border-subtle);border-radius:10px;padding:8px 10px;';
    var dot = '<span style="width:7px;height:7px;border-radius:50%;background:' + col + ';flex:none;"' + (cur === 1 ? ' class="qqq-route-pulse"' : '') + '></span>';
    var badge = '<span style="font-size:10px;font-weight:800;padding:1px 7px;border-radius:999px;background:' + col + '1a;color:' + col + ';font-variant-numeric:tabular-nums;flex:none;">' + enNum(badgeText) + '</span>';

    var pct = cur === 2 ? 100 : (cur === 1 ? 50 : 0);
    var N = 22, H = N / 2;
    var mkNode = function(posStyle, done, active, iconKey) {
      var bg = done || active ? col : 'var(--bg-surface)';
      var bdr = done || active ? col : 'var(--border-strong)';
      var fg = done || active ? '#fff' : 'var(--text-muted)';
      return '<span style="position:absolute;top:50%;' + posStyle + 'width:' + N + 'px;height:' + N + 'px;border-radius:50%;background:' + bg + ';border:1.5px solid ' + bdr + ';color:' + fg + ';display:flex;align-items:center;justify-content:center;z-index:1;"' + (active ? ' class="qqq-route-pulse"' : '') + '>' + _rtSvg(ROUTE_ICONS[iconKey], 12) + '</span>';
    };
    var html = '<div style="' + wrap + '">';
    // Header line
    html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:7px;">';
    html += '<div style="display:flex;align-items:center;gap:6px;min-width:0;">' + dot;
    html += '<span style="font-size:11px;font-weight:800;color:' + (fin ? col : 'var(--text-main)') + ';white-space:nowrap;">' + escHtml(headline) + '</span>';
    if (subText) html += '<span style="font-size:10px;font-weight:600;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">· ' + subText + '</span>';
    html += '</div>' + badge + '</div>';
    // Progress track + 3 nodes
    html += '<div style="position:relative;height:' + (N + 2) + 'px;">';
    html += '<span style="position:absolute;top:50%;right:' + H + 'px;left:' + H + 'px;height:3px;transform:translateY(-50%);border-radius:999px;background:var(--border-strong);"></span>';
    if (pct > 0) html += '<span style="position:absolute;top:50%;right:' + H + 'px;width:calc((100% - ' + N + 'px) * ' + (pct / 100) + ');height:3px;transform:translateY(-50%);border-radius:999px;background:' + col + ';"></span>';
    html += mkNode('right:0;transform:translateY(-50%);', cur >= 1, cur === 0, cur >= 1 ? 'ok' : 'wh');
    html += mkNode('right:50%;transform:translate(50%,-50%);', cur >= 2, cur === 1, cur >= 2 ? 'ok' : 'moto');
    html += mkNode('left:0;transform:translateY(-50%);', cur >= 2, false, fin ? fin[2] : 'ok');
    html += '</div>';
    // Labels under nodes
    html += '<div style="display:flex;align-items:center;justify-content:space-between;margin-top:4px;font-size:9.5px;font-weight:700;">';
    html += '<span style="color:var(--text-main);">المخزن</span>';
    html += '<span style="color:' + (cur >= 1 ? (cur === 1 ? BLUE : 'var(--text-main)') : 'var(--text-muted)') + ';">في الطريق</span>';
    html += '<span style="color:' + (fin ? col : 'var(--text-muted)') + ';">' + escHtml(fin ? fin[0] : 'التسليم') + '</span>';
    html += '</div></div>';
    if (!adminMode && rec.calls && rec.calls.n > 0) {
      html += '<div style="margin-top:6px;"><span style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;background:rgba(14,165,233,.12);color:#0284c7;font-size:10px;font-weight:700;">' + icon('phone', 'w-3 h-3') + enNum(rec.calls.n) + ' محاولات اتصال</span></div>';
    }
    return html;
  }

  // ذاكرة مؤقتة لخط السير وسجل المكالمات: تُرسم فوراً عند إعادة بناء البطاقات (تنقل/فلتر)
  // ثم تُحدَّث في الخلفية ولا يُعاد الرسم إلا إذا تغيّر المحتوى، فلا يحدث وميض.
  var _routeCache = {}, _callCache = {};
  function _cacheKey(sid) { return ((Auth.user && (Auth.user.id || Auth.user.username)) || '') + '|' + sid; }
  function _setHtmlIfChanged(n, html) { if (n.__h !== html) { n.innerHTML = html; n.__h = html; return true; } return false; }
  async function _loadRouteLines() {
    var nodes = Array.prototype.slice.call(document.querySelectorAll('[data-route-line]'));
    if (!nodes.length) return;
    nodes.forEach(function(n) {
      var c = _routeCache[_cacheKey(n.getAttribute('data-sid')) + '|' + n.getAttribute('data-admin-route')];
      if (c != null) _setHtmlIfChanged(n, c);
    });
    var ids = [];
    nodes.forEach(function(n) { var id = n.getAttribute('data-sid'); if (id && ids.indexOf(id) === -1) ids.push(id); });
    ids = ids.slice(0, 200);
    try {
      var _rRole = Auth.user && Auth.user.role;
      var routeFn = (_rRole === 'admin' || _rRole === 'manager' || _rRole === 'supervisor') ? 'admin_shipment_route' : (_rRole === 'follower' ? 'follower_shipment_route' : 'sender_shipment_route');
      var r = await supabaseClient.rpc(routeFn, { p_ids: ids });
      if (r.error) throw r.error;
      var map = {};
      (Array.isArray(r.data) ? r.data : []).forEach(function(x) { map[String(x.sid)] = x; });
      nodes.forEach(function(n) {
        var rec = map[n.getAttribute('data-sid')];
        var html = rec ? _routeLineHtml(rec, n.getAttribute('data-admin-route') === '1') : '<span style="font-size:10px;color:#94a3b8;">لا يوجد سجل لهذه الشحنة</span>';
        _routeCache[_cacheKey(n.getAttribute('data-sid')) + '|' + n.getAttribute('data-admin-route')] = html;
        _setHtmlIfChanged(n, html);
      });
    } catch (e) {
      nodes.forEach(function(n) { if (n.__h == null) n.innerHTML = '<span style="font-size:10px;color:#ef4444;">تعذر تحميل خط السير</span>'; });
    }
  }
  // ---- Call attempts inside the card (rep / follower / staff) + popup ----
  function _callAt(at) {
    if (!at) return '';
    var d = new Date(at);
    if (isNaN(d.getTime())) return '';
    return enNum(d.toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }));
  }
  function _callLineHtml(rows) {
    var attempts = rows.filter(function(r) { return r.channel === 'call' || r.channel === 'whatsapp'; });
    if (!attempts.length) return '<span style="font-size:10px;color:#94a3b8;">لا توجد محاولات اتصال بعد</span>';
    var last = attempts.reduce(function(a, b) { return String(a.created_at) > String(b.created_at) ? a : b; });
    return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
      '<div style="display:flex;align-items:center;gap:8px;min-width:0;">' +
        '<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;background:rgba(234,88,12,.12);color:#ea580c;font-size:11px;font-weight:700;">' + icon('phone', 'w-3 h-3') + enNum(attempts.length) + ' محاولات</span>' +
        '<span style="font-size:10px;color:#94a3b8;">آخرها ' + escHtml(_callAt(last.created_at)) + '</span>' +
      '</div>' +
      '<button type="button" data-action="call-log" style="font-size:11px;font-weight:700;color:#ea580c;background:none;border:1px solid rgba(234,88,12,.4);border-radius:8px;padding:3px 10px;cursor:pointer;flex-shrink:0;">عرض</button>' +
    '</div>';
  }
  function _paintCallNode(n, rows) {
    var sid = n.getAttribute('data-sid');
    var html = _callLineHtml(rows);
    if (!_setHtmlIfChanged(n, html)) return;
    // الزر يُربط هنا مباشرة بعد كل رسم
    var btn = n.querySelector('[data-action="call-log"]');
    if (btn) btn.addEventListener('click', function(e) {
      e.stopPropagation();
      var sh = D.shipments.find(function(s) { return String(s.id || s.m) === String(sid); });
      _showCallLogDialog(sid, sh);
    });
  }
  async function _loadCallLines() {
    var nodes = Array.prototype.slice.call(document.querySelectorAll('[data-call-line]'));
    if (!nodes.length || typeof supabaseClient === 'undefined') return;
    nodes.forEach(function(n) { var c = _callCache[_cacheKey(n.getAttribute('data-sid'))]; if (c) _paintCallNode(n, c); });
    var ids = [];
    nodes.forEach(function(n) { var id = n.getAttribute('data-sid'); if (id && ids.indexOf(id) === -1) ids.push(id); });
    ids = ids.slice(0, 200);
    try {
      var r = await supabaseClient.from('rep_call_logs').select('shipment_id,channel,created_at').in('shipment_id', ids).limit(5000);
      if (r.error) throw r.error;
      var map = {};
      (r.data || []).forEach(function(x) { var k = String(x.shipment_id); (map[k] = map[k] || []).push(x); });
      nodes.forEach(function(n) {
        var sid = n.getAttribute('data-sid');
        var rows = map[sid] || [];
        _callCache[_cacheKey(sid)] = rows;
        _paintCallNode(n, rows);
      });
    } catch (e) {
      nodes.forEach(function(n) { if (n.__h == null) n.innerHTML = '<span style="font-size:10px;color:#ef4444;">تعذر تحميل المكالمات</span>'; });
    }
  }
  async function _showCallLogDialog(sid, shipment) {
    _showDialog('سجل المكالمات والواتساب', '<div style="font-size:11px;color:#94a3b8;margin-bottom:8px;">' + escHtml(String((shipment && shipment['كود الشحنة']) || sid)) + ' · ' + escHtml(String((shipment && shipment['اسم العميل']) || '')) + '</div><div id="call-log-body" style="font-size:12px;">جاري التحميل...</div>');
    var body = document.getElementById('call-log-body');
    try {
      var r = await supabaseClient.from('rep_call_logs').select('channel,outcome,created_at,actor_username,actor_role').eq('shipment_id', String(sid)).order('created_at', { ascending: true }).limit(500);
      if (r.error) throw r.error;
      var rows = (r.data || []).filter(function(x) { return x.channel === 'call' || x.channel === 'whatsapp'; });
      if (!body) return;
      if (!rows.length) { body.innerHTML = '<div style="color:#94a3b8;">لا توجد محاولات لهذه الشحنة.</div>'; return; }
      var nCalls = rows.filter(function(x) { return x.channel === 'call'; }).length;
      var nWa = rows.length - nCalls;
      var chips = '<div style="display:flex;gap:8px;margin-bottom:6px;">' +
        '<span style="flex:1;text-align:center;padding:8px;border-radius:12px;background:rgba(234,88,12,.12);color:#ea580c;font-weight:800;font-size:13px;">📞 اتصال · ' + enNum(nCalls) + '</span>' +
        '<span style="flex:1;text-align:center;padding:8px;border-radius:12px;background:rgba(34,197,94,.12);color:#22c55e;font-weight:800;font-size:13px;">💬 واتساب · ' + enNum(nWa) + '</span></div>';
      body.innerHTML = chips + rows.map(function(x) {
        var isWa = x.channel === 'whatsapp';
        var who = x.actor_username ? escHtml(x.actor_username) : '';
        return '<div style="display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid rgba(128,128,128,.2);">' +
          '<span style="width:30px;height:30px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;background:' + (isWa ? 'rgba(34,197,94,.15)' : 'rgba(234,88,12,.15)') + ';font-size:14px;">' + (isWa ? '💬' : '📞') + '</span>' +
          '<span style="flex:1;min-width:0;"><span style="font-weight:700;">' + (isWa ? 'واتساب' : 'اتصال') + '</span> ' +
          '<span style="font-size:10px;padding:1px 7px;border-radius:999px;background:rgba(128,128,128,.18);margin-inline-start:4px;">' + escHtml(x.outcome || '-') + '</span>' +
          (who ? '<br><span style="font-size:11px;color:#94a3b8;">' + who + '</span>' : '') + '</span>' +
          '<span style="font-size:10px;color:#94a3b8;direction:ltr;white-space:nowrap;">' + escHtml(_callAt(x.created_at)) + '</span></div>';
      }).join('');
    } catch (e) {
      if (body) body.innerHTML = '<div style="color:#ef4444;">تعذر تحميل سجل المكالمات.</div>';
    }
  }
  function _renderShipmentCard(s, opts) {
    opts = opts || {};
    var _favs = opts.favs || {};
    var _followupsSent = opts.followupsSent || {};
    var _repFilters = opts.repFilters || {};
    var sid = String(s.id || s.m);
    var st = _normalizeStatus(s);
    var bdrColor = STATUS_COLORS[st] || '';
    var txtColor = STATUS_TEXT_COLORS[st] || 'text-text-muted';
    var isArch = _isArchived(s);
    // المندوب: الشحنة المؤرشفة مقفلة نهائياً (لا اتصال ولا واتساب ولا مفضلة)
    var lockedArch = isArch && !!(Auth.user && Auth.user.role === 'rep');
    var isMonitorRole = !!(Auth.user && (Auth.user.role === 'follower' || Auth.user.role === 'sender'));
    var isFollowerUser = !!(Auth.user && Auth.user.role === 'follower');
    var canRoute = !!(Auth.user && (Auth.user.role === 'sender' || isFollowerUser || (_isAdm(Auth.user) && D.adminTab === 'shipments')));
    var isAdminShipTab = !!(Auth.user && _isAdm(Auth.user) && D.adminTab === 'shipments');
    var hideActs = HIDE_ACTION_STATUSES.includes(st) || isArch || isMonitorRole || isAdminShipTab;
    // Favorite toggle: allowed on eligible statuses, and ALWAYS on an already-favorited card so it can be removed after the status changes.
    var canFav = (!isArch && ['قيد التوصيل', 'مؤجل'].includes(st)) || (!!_favs[sid] && !lockedArch);
    var isFollowupFilter = _repFilters.status === 'بحاجة لمتابعة';
    var needsFollowup = !isArch && FOLLOWUP_STATUSES.includes(st);
    // المندوب: لا يظهر زر المتابعة على بطاقة الشحنة (يبقى للمتابعة والراسل كما هو)
    var showFollowupBtn = needsFollowup && !(Auth.user && Auth.user.role === 'rep');
    var followupSent = !!_followupsSent[sid];
    var phones = _extractPhones(s);
    var hasMulti = phones.length > 1;
    var showAmt = PAID_STATUSES.indexOf(normalizeStatusName(st)) !== -1 && s['المدفوع'] != null && s['المدفوع'] !== '';
    var dispAmt = showAmt ? s['المدفوع'] : (s['المبلغ'] || '0');
    var borderStyle = bdrColor ? 'border-t-2 ' + bdrColor : '';
    var statusStyle = '';
    if (st === 'تم') statusStyle = 'color:#22c55e';
    else if (st === 'قيد التوصيل') statusStyle = 'color:#f59e0b';
    else if (st === 'مؤجل') statusStyle = 'color:#f97316';
    else if (st === 'الغاء') statusStyle = 'color:#ef4444';
    else if (st === 'تعديل سعر' || st === 'شحن') statusStyle = 'color:#3b82f6';

    var html = '<div class="bg-bg-surface rounded-xl p-2.5 sm:p-3 border border-border-subtle shadow-sm flex flex-col gap-1.5 relative overflow-hidden transition-all hover:border-border-strong duration-200 ' + borderStyle + '" data-shipment-id="' + sid + '">';

    html += '<div class="flex justify-between items-center gap-2"><div class="flex items-center gap-1 min-w-0">';
    html += '<span class="flex items-center gap-1 shrink-0">';
    // Admin shipments tab: copy lives only in the menu button (avoid duplicate); other roles keep this button.
    if (!isAdminShipTab) html += '<button data-action="copy" class="text-text-muted hover:text-text-main transition-colors p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer" title="نسخ التفاصيل">' + icon('copy', 'w-4 h-4') + '</button>';
    if (Auth.user && _isAdm(Auth.user) && D.adminTab === 'shipments') html += '<button type="button" data-action="admin-menu" class="w-7 h-7 flex items-center justify-center rounded-lg border border-border-strong bg-bg-main text-text-muted hover:text-primary hover:border-primary/40 hover:bg-primary/10 transition-colors cursor-pointer shrink-0" title="خيارات الشحنة">' + icon('more-vertical', 'w-3.5 h-3.5') + '</button>';
    if (canFav) {
      var fav = !!_favs[sid];
      html += '<button data-action="fav" class="transition-colors p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer ' + (fav ? 'text-red-500' : 'text-text-muted hover:text-red-400') + '" title="' + (fav ? 'إزالة من المفضلة' : 'إضافة للمفضلة') + '">' + icon('heart', 'w-4 h-4') + '</button>';
    }
    html += '</span>';
    if (showFollowupBtn && !followupSent) {
      html += '<button type="button" data-action="followup" class="bg-red-500/10 hover:bg-red-500/20 text-red-500 text-[11px] font-bold px-2 py-1 rounded-lg border border-red-500/25 cursor-pointer transition-colors">بحاجة الي متابعة</button>';
    } else if (showFollowupBtn && followupSent) {
      html += '<button type="button" data-action="' + (isFollowupFilter ? 'dismiss-followup' : 'followup') + '" class="bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 text-[11px] font-bold px-2 py-1 rounded-lg border border-emerald-500/25 cursor-pointer transition-colors flex items-center gap-1" title="تم تأكيد إرسال رسالة المتابعة">' + icon('check', 'w-3 h-3') + ' تمت المتابعة</button>';
    }
    html += '</div>';
    html += '<div class="text-left shrink-0 flex items-center gap-1.5"><span class="text-xs font-extrabold ' + txtColor + '" style="' + statusStyle + '">' + enNum(getStatusLabel(s['الحالة']) || '-') + '</span></div></div>';
    if (String(s['سبب الحالة'] || '').trim()) html += '<div class="text-[11px] font-bold text-text-muted text-left -mt-1 mb-1.5 break-words" title="سبب الحالة">' + escHtml(String(s['سبب الحالة']).trim()) + '</div>';

    html += '<div class="space-y-1.5">';
    html += '<div class="flex items-center justify-between gap-2">';
    html += '<div class="flex items-center gap-1.5 min-w-0 flex-1"><div class="bg-black/5 dark:bg-white/5 p-1 rounded-md text-text-muted shrink-0">' + icon('user', 'w-3.5 h-3.5') + '</div><span class="font-bold text-xs sm:text-sm text-text-main truncate adm-c-name">' + enNum(s['اسم العميل'] || '-') + '</span></div>';
    html += '<span class="font-black text-primary text-sm tabular-nums shrink-0 adm-c-amt">' + enNum(dispAmt) + '</span>';
    html += '</div>';

    var parsedMap = _parseEgyptianAddress(s['الزون'], s['العنوان']);
    if (parsedMap.primaryUrl) {
      html += '<div class="flex items-stretch gap-1">';
      html += '<a href="' + escHtml(parsedMap.primaryUrl) + '" target="_blank" rel="noopener noreferrer" data-action="map" class="flex-1 min-w-0 group flex items-center justify-between gap-1.5 p-1.5 rounded-lg border border-border-subtle bg-bg-main/60 hover:border-primary/40 hover:bg-primary/5 active:bg-primary/10 transition-all cursor-pointer" title="فتح العنوان في خرائط جوجل">';
      html += '<div class="flex items-start gap-1.5 min-w-0 flex-1"><div class="bg-primary/10 text-primary p-1 rounded-md shrink-0 mt-0.5">' + icon('map-pin', 'w-3 h-3') + '</div><span class="text-[11px] font-medium text-text-main leading-snug break-words adm-c-addr"><span class="text-primary font-bold adm-c-zone">' + enNum(s['الزون']) + '</span>' + (s['العنوان'] ? ' - ' + enNum(s['العنوان']) : '') + '</span></div>';
      html += '<span class="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-1 rounded-md bg-primary/10 text-primary text-[10px] font-bold group-hover:bg-primary group-hover:text-white transition-colors">' + icon('navigation', 'w-3 h-3') + '<span>خريطة</span></span>';
      html += '</a>';
      html += '<button type="button" data-action="map-options" class="shrink-0 px-2 rounded-lg border border-border-subtle bg-bg-main/60 hover:border-primary/40 hover:bg-primary/5 text-text-muted hover:text-primary flex items-center justify-center gap-0.5 text-[10px] font-bold transition-all cursor-pointer" title="بدائل الخريطة وتحويل العنوان إلى إحداثيات">' + icon('sliders', 'w-3 h-3') + '</button>';
      html += '</div>';
    } else {
      html += '<div class="flex items-center gap-1.5 text-[11px] text-text-muted">' + icon('map-pin', 'w-3 h-3 shrink-0') + '<span>-</span></div>';
    }

    if (canRoute) {
      html += '<div class="pt-1.5 border-t border-border-subtle/70' + (D.actionsHidden ? ' hidden-actions' : '') + '"><div data-route-line data-sid="' + escHtml(sid) + '"' + ((isAdminShipTab || isFollowerUser || (Auth.user && Auth.user.role === 'sender')) ? ' data-admin-route="1"' : '') + '></div></div>';
    }
    if (!canRoute || isAdminShipTab || isFollowerUser) html += '<div class="pt-1' + (D.actionsHidden ? ' hidden-actions' : '') + '" data-call-line data-sid="' + escHtml(sid) + '"></div>';
    if (isMonitorRole) {
      html += '<div class="flex items-center gap-1.5 min-w-0 pt-1"><span class="text-primary shrink-0">' + icon('box', 'w-3.5 h-3.5') + '</span><span class="font-extrabold text-[10px] text-text-main truncate" title="المنتج">' + enNum(s['المنتج'] || '-') + '</span></div>';
      html += '<div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1.5 border-t border-border-subtle text-[11px]">';
      html += '<div class="min-w-0"><span class="text-[9px] text-text-muted flex items-center gap-0.5">' + icon('file-text', 'w-2.5 h-2.5') + ' الراسل</span><span class="font-medium text-text-main line-clamp-1 adm-c-send">' + enNum(s['الراسل'] || 'غير محدد') + '</span></div>';
      html += '<div class="min-w-0"><span class="text-[9px] text-text-muted flex items-center gap-0.5">' + icon('user', 'w-2.5 h-2.5') + ' المندوب</span><span class="font-medium text-text-main line-clamp-1 adm-c-rep">' + enNum((s['المندوب'] || '').trim() || 'غير محدد') + '</span></div>';
      html += '<div class="min-w-0"><span class="text-[9px] text-text-muted flex items-center gap-0.5">' + icon('message-square', 'w-2.5 h-2.5') + ' ملاحظات</span><span class="font-medium line-clamp-1 ' + (s['ملاحظات'] ? 'text-amber-500 dark:text-amber-400' : 'text-text-muted opacity-50') + '">' + (s['ملاحظات'] || '—') + '</span></div>';
      html += '</div></div>';
    } else {
      html += '<div class="flex items-center gap-1.5 min-w-0 pt-1"><span class="text-primary shrink-0">' + icon('box', 'w-3.5 h-3.5') + '</span><span class="font-extrabold text-[10px] text-text-main truncate" title="المنتج">' + enNum(s['المنتج'] || '-') + '</span></div>';
      html += '<div class="grid ' + (isAdminShipTab ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2') + ' gap-1.5 pt-1.5 border-t border-border-subtle text-[11px]">';
      html += '<div class="min-w-0"><span class="text-[9px] text-text-muted flex items-center gap-0.5">' + icon('file-text', 'w-2.5 h-2.5') + ' الراسل</span><span class="font-medium text-text-main line-clamp-1 adm-c-send">' + enNum(s['الراسل'] || 'غير محدد') + '</span></div>';
      if (isAdminShipTab) html += '<div class="min-w-0"><span class="text-[9px] text-text-muted flex items-center gap-0.5">' + icon('user', 'w-2.5 h-2.5') + ' المندوب</span><span class="font-medium text-text-main line-clamp-1 adm-c-rep">' + enNum((s['المندوب'] || '').trim() || 'غير محدد') + '</span></div>';
      html += '<div class="min-w-0"><span class="text-[9px] text-text-muted flex items-center gap-0.5">' + icon('message-square', 'w-2.5 h-2.5') + ' ملاحظات</span><span class="font-medium line-clamp-1 ' + (s['ملاحظات'] ? 'text-amber-500 dark:text-amber-400' : 'text-text-muted opacity-50') + '">' + (s['ملاحظات'] || '—') + '</span></div>';
      html += '</div></div>';
    }

    if (!hideActs) {
      html += '<div class="action-btns grid grid-cols-2 gap-1 pt-0.5' + (D.actionsHidden ? ' hidden-actions' : '') + '">';
      html += '<button data-action="done" class="min-h-[34px] bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-lg py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors active:scale-95 cursor-pointer">' + icon('check', 'w-3.5 h-3.5') + ' ' + getStatusLabel('تم') + '</button>';
      html += '<button data-action="price-edit" class="min-h-[34px] bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 text-purple-600 dark:text-purple-400 rounded-lg py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors active:scale-95 cursor-pointer">' + icon('tag', 'w-3.5 h-3.5') + ' ' + getStatusLabel('تعديل سعر') + '</button>';
      html += '<button data-action="postpone" class="min-h-[34px] bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/20 text-orange-600 dark:text-orange-400 rounded-lg py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors active:scale-95 cursor-pointer">' + icon('clock', 'w-3.5 h-3.5') + ' ' + getStatusLabel('مؤجل') + '</button>';
      html += '<button data-action="reject" class="min-h-[34px] bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-600 dark:text-red-400 rounded-lg py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors active:scale-95 cursor-pointer">' + icon('x-circle', 'w-3.5 h-3.5') + ' ' + getStatusLabel('الغاء') + '</button>';
      html += '</div>';
    }

    if (!lockedArch) {
    html += '<div class="action-btns mt-0.5' + (D.actionsHidden ? ' hidden-actions' : '') + '">';
    html += '<div class="grid grid-cols-2 gap-1">';
    var callCls = 'min-h-[34px] bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 text-blue-600 dark:text-blue-400 rounded-lg py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors active:scale-95 cursor-pointer relative no-underline';
    var waCls = 'min-h-[34px] bg-green-600/10 hover:bg-green-600/20 border border-green-500/20 text-green-600 dark:text-green-400 rounded-lg py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors active:scale-95 cursor-pointer relative no-underline';
    if (phones.length === 1) {
      var callHref = 'tel:' + _formatPhoneCall(phones[0]);
      var waHref = _buildWAUrl(phones[0], s);
      html += '<a href="' + escHtml(callHref) + '" data-action="call-direct" class="' + callCls + '">' + icon('phone', 'w-3.5 h-3.5') + ' اتصال</a>';
      html += '<a href="' + escHtml(waHref) + '" target="_blank" rel="noopener noreferrer" data-action="wa-direct" class="' + waCls + '">' + icon('message-circle', 'w-3.5 h-3.5') + ' واتساب</a>';
    } else {
      var noPhoneCls = phones.length === 0 ? ' opacity-55' : '';
      html += '<button type="button" data-action="call" class="' + callCls + noPhoneCls + '">' + icon('phone', 'w-3.5 h-3.5') + ' اتصال' + (hasMulti ? '<span class="absolute -top-1 -right-1 bg-red-500 text-white text-[9px] font-bold w-3.5 h-3.5 rounded-full flex items-center justify-center">' + phones.length + '</span>' : '') + '</button>';
      html += '<button type="button" data-action="whatsapp" class="' + waCls + noPhoneCls + '">' + icon('message-circle', 'w-3.5 h-3.5') + ' واتساب' + (hasMulti ? '<span class="absolute -top-1 -right-1 bg-red-500 text-white text-[9px] font-bold w-3.5 h-3.5 rounded-full flex items-center justify-center">' + phones.length + '</span>' : '') + '</button>';
    }
    html += '</div></div></div>';
    }
    return html;
  }

  function _renderRepFollowerView() {
    var user = Auth.user;
    var adminShip = !!(user && _isAdm(user) && D.adminTab === 'shipments');
    var isFollower = (user && user.role === 'follower') || adminShip;
    var isFollowerOnly = !!(user && user.role === 'follower');
    var isSender = user && user.role === 'sender';
    var isMonitorRole = isFollower || isSender;

    var h = '';
    if (!isMonitorRole && user && user.role === 'rep') {
      if (window.GpsTracker && GpsTracker.shouldBlockDashboard()) {
        h += '<div class="max-w-md mx-auto my-6 bg-bg-surface border border-amber-500/40 rounded-2xl p-5 shadow-lg text-center space-y-4 animate-fadeIn">';
        h += '<div class="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">' + icon('compass', 'w-8 h-8') + '</div>';
        var gateVerifying = !GpsTracker.lastError && (GpsTracker.checkingGate || (!GpsTracker.gateAttempted && (Date.now() - (GpsTracker.createdAt || 0)) < 20000));
        h += gateVerifying
          ? '<p class="text-sm font-bold text-text-main leading-relaxed">جاري التحقق من الموقع...</p>'
          : '<p class="text-sm font-bold text-text-main leading-relaxed">يرجى تفعيل الخرائط حتى تتمكن من عرض عناوين الشحنات بدقة</p>';
        if (GpsTracker.lastError) {
          h += '<div class="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs font-bold leading-relaxed">' + escHtml(GpsTracker.lastError) + '</div>';
        } else if (gateVerifying) {
          h += '<div class="p-2.5 rounded-xl bg-primary/10 border border-primary/25 text-primary text-xs font-bold flex items-center justify-center gap-2"><span class="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-primary"></span><span>جاري التحقق من إشارة GPS...</span></div>';
        }
        h += '<button type="button" data-gps-gate-enable class="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-colors">' + icon('navigation', 'w-4 h-4') + '<span>تفعيل GPS وفتح الشحنات</span></button>';
        h += '<button type="button" data-gps-gate-logout class="text-xs font-bold text-text-muted hover:text-red-500 cursor-pointer transition-colors">تسجيل الخروج</button>';
        h += '</div>';
        return h;
      }

      var todayAuditCnt = window.ShipmentAuditTracker ? ShipmentAuditTracker.getTodayCount(D.shipments) : 0;
      if (!adminShip) h += _globalBarHtml(); // المدير: الشريط الموحّد أعلى اللوحة
      h += '<div class="flex border border-border-subtle p-1 bg-bg-surface rounded-xl shadow-sm gap-1 mb-2">';
      h += '<button type="button" data-rep-subtab="shipments" class="flex-1 min-h-[34px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ' + (D.repSubTab !== 'updates' ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">' + icon('package', 'w-3.5 h-3.5') + '<span>الشحنات</span></button>';
      h += '<button type="button" data-rep-subtab="updates" class="flex-1 min-h-[34px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ' + (D.repSubTab === 'updates' ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">' + icon('history', 'w-3.5 h-3.5') + '<span>سجل التحديثات</span>' + (todayAuditCnt > 0 ? '<span class="px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ' + (D.repSubTab === 'updates' ? 'bg-white/25 text-white' : 'bg-primary/15 text-primary') + '">' + enNum(todayAuditCnt) + '</span>' : '') + '</button>';
      h += '</div>';

      if (D.repSubTab === 'updates') {
        if (D.shipmentLogsLoading) {
          h += '<div class="text-center py-8"><div class="animate-spin rounded-full h-7 w-7 border-b-2 border-primary mx-auto mb-2"></div><p class="text-xs text-text-muted">جاري تحميل سجل إضافات وتعديلات الشحنات...</p></div>';
          return h;
        }
        var repDailyCounts = {};
        (D.shipments || []).forEach(function(s) { var dn = String(s['اليومية'] || '').trim(); if (dn) repDailyCounts[dn] = (repDailyCounts[dn] || 0) + 1; });
        h += window.ShipmentAuditTracker ? ShipmentAuditTracker.renderLogsHtml(D.shipmentLogs, repDailyCounts) : '';
        return h;
      }
    }

    if (isMonitorRole) {
      if (!adminShip) h += _globalBarHtml(); // المدير: الشريط الموحّد أعلى اللوحة
      if (!adminShip) {
        h += '<div class="flex border border-border-subtle p-1 bg-bg-surface rounded-xl shadow-sm gap-1 mb-2">';
        h += '<button type="button" data-rep-subtab="shipments" class="flex-1 min-h-[34px] flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ' + ((D.repSubTab !== 'calls' && !(isFollower && D.repSubTab === 'export')) ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">' + icon('package', 'w-3.5 h-3.5 shrink-0') + '<span>الشحنات</span></button>';
        h += '<button type="button" data-rep-subtab="calls" class="flex-1 min-h-[34px] flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ' + (D.repSubTab === 'calls' ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">' + icon('phone-call', 'w-3.5 h-3.5 shrink-0') + '<span>سجل المكالمات</span></button>';
        if (isFollower) {
          h += '<button type="button" data-rep-subtab="export" class="flex-1 min-h-[34px] flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ' + (D.repSubTab === 'export' ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">' + icon('file-text', 'w-3.5 h-3.5 shrink-0') + '<span>تصدير للراسل</span></button>';
        }
        h += '</div>';
      }

      if (D.repSubTab === 'calls') {
        var callDailies = {};
        var codeToDaily = {};
        var codeToStatus = {};
        var idToDaily = {};
        var idToStatus = {};
        var callWantArch = D.callArchive === 'مؤرشفة';
        (D.shipments || []).forEach(function(s) {
          var dn = String(s['اليومية'] || '').trim();
          var cc = String(s['كود الشحنة'] || '').trim();
          var sid = String(s.id || s.m || '');
          if (dn && cc) codeToDaily[cc] = dn;
          if (cc) codeToStatus[cc] = String(s['الحالة'] || '').trim();
          if (sid) { idToDaily[sid] = dn; idToStatus[sid] = String(s['الحالة'] || '').trim(); }
          if (dn && !!_isArchived(s) === callWantArch) callDailies[dn] = true;
        });
        if (isFollower) Object.keys(D.followerSummary || {}).forEach(function(dn) { var sm = D.followerSummary[dn]; if (callWantArch ? sm.archived > 0 : sm.active > 0) callDailies[dn] = true; });
        var callDailyList = Object.keys(callDailies).sort(function(a, b) { return _dailyToSortVal(b) - _dailyToSortVal(a); });
        if (D.callDaily && !callDailies[D.callDaily]) D.callDaily = '';
        var callArchLabel = callWantArch ? 'المؤرشفة' : 'النشطة';
        var callArchBtnCls = callWantArch ? 'bg-red-500/10 border-red-500/40 text-red-500' : 'bg-primary/10 border-primary text-primary';
        h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 sm:p-4 shadow-sm mb-2.5">';
        h += '<div class="grid grid-cols-1 gap-1.5">';
        h += _msHtml({ id: 'call-status-multi', icon: 'filter', allLabel: 'كل الحالات', plural: 'حالة', selected: _getCallStatuses(), options: ['قيد التوصيل', 'تم', 'تعديل سعر', 'شحن', 'مؤجل', 'الغاء', 'بحاجة لمتابعة'].map(function(v) { return { value: v, label: getStatusLabel(v) }; }) });
        h += '</div></div>';
        var callSelDailies = _selectedDailyList();
        if (!callSelDailies.length) {
          if (window.CallTracker && typeof CallTracker.renderKpiStripHtml === 'function') {
            h += '<div class="mb-2.5">' + CallTracker.renderKpiStripHtml([]) + '</div>';
          }
          h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-8 text-center text-xs text-text-muted font-bold shadow-sm">اختر اليومية لعرض سجل المكالمات</div>';
          return h;
        }
        if (D.callLogsLoading) {
          if (window.CallTracker && typeof CallTracker.renderKpiStripHtml === 'function') {
            h += '<div class="mb-2.5">' + CallTracker.renderKpiStripHtml([]) + '</div>';
          }
          h += '<div class="text-center py-8"><div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div><p class="text-xs text-text-muted">جاري تحميل سجل المكالمات...</p></div>';
          return h;
        }
        // سجلات الخادم (rep_call_logs) تحمل shipment_id فقط، والمحلية قد تحمل shipment_code
        var callsOfDaily = (D.callLogs || []).filter(function(l) {
          var sid = String(l.shipment_id || '').trim();
          var code = String(l.shipment_code || '').trim();
          var day = String(l.daily || '').trim() || idToDaily[sid] || codeToDaily[code] || '';
          if (callSelDailies.indexOf(day) === -1) return false;
          var st = idToStatus[sid] || codeToStatus[code] || '';
          var _cs = _getCallStatuses();
          if (_cs.length && _cs.indexOf(st) === -1) return false;
          return true;
        });
        h += window.CallTracker ? CallTracker.renderLogsPanelHtml(callsOfDaily) : '';
        return h;
      }

      if (isFollower && D.repSubTab === 'export') {
        h += _renderFollowerExportTab();
        return h;
      }
    }

    // اليومية قد تحوي نشطة ومؤرشفة معاً: تظهر في القائمتين، وكل قائمة تعرض عدد شحناتها فقط
    var dailyActiveSet = new Set(), dailyArchSet = new Set();
    D.shipments.forEach(function(s) { var d = (s['اليومية'] || '').trim(); if (!d) return; if (_isArchived(s)) dailyArchSet.add(d); else dailyActiveSet.add(d); });
    if (isFollower) Object.keys(D.followerSummary || {}).forEach(function(dn) { var sm = D.followerSummary[dn]; if (sm.active > 0) dailyActiveSet.add(dn); if (sm.archived > 0) dailyArchSet.add(dn); });
    var archivedDailiesSet = new Set();
    dailyArchSet.forEach(function(d) { if (!dailyActiveSet.has(d)) archivedDailiesSet.add(d); });
    var allowedStatuses = new Set(['قيد التوصيل'].concat(UNIFIED_STATUSES));
    var allDailySet = new Set();
    D.shipments.forEach(function(s) { var d = (s['اليومية'] || '').trim(); if (d) allDailySet.add(d); });
    if (isFollower) Object.keys(D.followerSummary || {}).forEach(function(dn) { allDailySet.add(dn); });
    var dailyWithAllowed = new Set();
    D.shipments.filter(function(s) { return allowedStatuses.has((s['الحالة'] || '').trim()); }).forEach(function(s) { var d = (s['اليومية'] || '').trim(); if (d) dailyWithAllowed.add(d); });
    var dailies = Array.from(allDailySet).filter(function(d) { return ((D.repArchiveFilter === 'نشطة' && dailyActiveSet.has(d)) || (D.repArchiveFilter === 'مؤرشفة' && dailyArchSet.has(d))); }).sort(function(a, b) { return _dailyToSortVal(b) - _dailyToSortVal(a); });

    var dailyBase = [];
    var selDailies = _selectedDailyList();
    var hasDaily = selDailies.length > 0;
    // عدادات البطاقات تتبع زر (نشطة / مؤرشفة) كما تتبع قائمة الشحنات
    var _wantArchStats = D.repArchiveFilter === 'مؤرشفة';
    if (hasDaily) dailyBase = D.shipments.filter(function(s) { return selDailies.indexOf((s['اليومية'] || '').trim()) !== -1 && _isArchived(s) === _wantArchStats; });
    // المدير: عدادات بطاقات الحالة تتأثر بفلاتر الزون والراسل والمندوب المختارة
    var cardBase = dailyBase;
    if ((adminShip || isFollowerOnly) && hasDaily) {
      var _cZ = _getSelectedZones(), _cS = _getSelectedSenders(), _cR = _getSelectedReps();
      cardBase = dailyBase.filter(function(s) {
        if (_cZ.length && _cZ.indexOf((s['الزون'] || '').trim()) === -1) return false;
        if (_cS.length && _cS.indexOf((s['الراسل'] || '').trim()) === -1) return false;
        if (_cR.length && _cR.indexOf((s['المندوب'] || '').trim()) === -1) return false;
        return true;
      });
    }

    var favs = _readFavs();
    var dismissedKey = isMonitorRole ? _getFollowerKey('dismissed') : 'repFollowupsDismissed';
    var dismissed = JSON.parse(localStorage.getItem(dismissedKey) || '{}');
    var sentKey = isMonitorRole ? _getFollowerKey('sent') : 'repFollowupsSent';
    var followupsSent = JSON.parse(localStorage.getItem(sentKey) || '{}');

    // المدير: أعداد البطاقات تتبع اليومية والفلاتر المختارة (cardBase)
    var countBase = (adminShip || isFollowerOnly) ? cardBase : dailyBase;
    var statusCounts = { 'الكل': countBase.length, 'بدون مندوب': 0 };
    countBase.forEach(function(s) { var st = (s['الحالة'] || '').trim(); if (st) statusCounts[st] = (statusCounts[st] || 0) + 1; if (!(s['المندوب'] || '').trim()) statusCounts['بدون مندوب'] = (statusCounts['بدون مندوب'] || 0) + 1; });
    statusCounts['المفضلة'] = countBase.filter(function(s) { return favs[String(s.id || s.m)]; }).length;
    statusCounts['بحاجة لمتابعة'] = countBase.filter(function(s) { return FOLLOWUP_STATUSES.includes((s['الحالة'] || '').trim()) && !dismissed[String(s.id || s.m)]; }).length;

    var followupCount = (statusCounts['تعديل سعر'] || 0) + (statusCounts['شحن'] || 0) + (statusCounts['مؤجل'] || 0) + (statusCounts['الغاء'] || 0) + (statusCounts['قيد التوصيل'] || 0);
    var repPaid = 0, repComm = 0, repDoneCount = 0;
    dailyBase.forEach(function(s) { var st = (s['الحالة'] || '').trim(); if (_isEligible(st)) { repPaid += Number(s['المدفوع'] || 0); repComm += Number(s['عمولة المندوب'] || 0); repDoneCount++; } });
    var repRemittance = repPaid - repComm;
    // مجموع عمود المدفوع لكل حالة (يظهر داخل بطاقات تم وتعديل سعر وشحن)
    var paidByStatus = {};
    dailyBase.forEach(function(s) { var st = (s['الحالة'] || '').trim(); if (st) paidByStatus[st] = (paidByStatus[st] || 0) + Number(s['المدفوع'] || 0); });

    var totalDone = dailyBase.filter(function(s) { return _isEligible(s['الحالة']); }).length;
    var progressPct = dailyBase.length ? Math.round((totalDone / dailyBase.length) * 100) : 0;

    var followerTotal = (adminShip || isFollowerOnly) ? cardBase.length : dailyBase.length;
    var followerNeedsFollowup = ((adminShip || isFollowerOnly) ? cardBase : dailyBase).filter(function(s) { return FOLLOWUP_STATUSES.includes((s['الحالة'] || '').trim()) && !dismissed[String(s.id || s.m)]; }).length;

    var filterOpts = { daily: dailies, zone: [], sender: [], rep: [] };
    var baseForOpts = hasDaily ? dailyBase : D.shipments.filter(function(s) { return !_isArchived(s); });
    filterOpts.zone = Array.from(new Set(baseForOpts.map(function(s) { return (s['الزون'] || '').trim(); }).filter(Boolean))).sort();
    filterOpts.sender = Array.from(new Set(baseForOpts.map(function(s) { return (s['الراسل'] || '').trim(); }).filter(Boolean))).sort();
    filterOpts.rep = Array.from(new Set(baseForOpts.map(function(s) { return (s['المندوب'] || '').trim(); }).filter(Boolean))).sort();
    // قبل اختيار اليومية لا تُعرض أسماء الراسلين والمندوبين والزون ولا أعدادها
    if (!hasDaily) { filterOpts.zone = []; filterOpts.sender = []; filterOpts.rep = []; }

    var filterCounts = {};
    var dailyC = {};
    D.shipments.forEach(function(s) { var d = (s['اليومية'] || '').trim(); if (!d) return; var isA = _isArchived(s); if (D.repArchiveFilter === 'نشطة' && isA) return; if (D.repArchiveFilter === 'مؤرشفة' && !isA) return; dailyC[d] = (dailyC[d] || 0) + 1; });
    if (isFollower) Object.keys(D.followerSummary || {}).forEach(function(dn) { var sm = D.followerSummary[dn]; var c = D.repArchiveFilter === 'مؤرشفة' ? sm.archived : sm.active; if (c) dailyC[dn] = c; });
    filterCounts.daily = dailyC;
    if (hasDaily) {
      var sc2 = {}, zc = {}, sc3 = {}, rc = {};
      dailyBase.forEach(function(s) { var st = (s['الحالة'] || '').trim(); if (st) sc2[st] = (sc2[st] || 0) + 1; var z = (s['الزون'] || '').trim(); if (z) zc[z] = (zc[z] || 0) + 1; var se = (s['الراسل'] || '').trim(); if (se) sc3[se] = (sc3[se] || 0) + 1; var r = (s['المندوب'] || '').trim(); if (r) rc[r] = (rc[r] || 0) + 1; });
      if (adminShip || isFollowerOnly) { sc2 = {}; cardBase.forEach(function(s) { var st = (s['الحالة'] || '').trim(); if (st) sc2[st] = (sc2[st] || 0) + 1; }); }
      sc2['الكل'] = cardBase.length;
      sc2['بدون مندوب'] = cardBase.filter(function(s) { return !(s['المندوب'] || '').trim(); }).length;
      sc2['المفضلة'] = cardBase.filter(function(s) { return favs[String(s.id || s.m)]; }).length;
      sc2['بحاجة لمتابعة'] = cardBase.filter(function(s) { return FOLLOWUP_STATUSES.includes((s['الحالة'] || '').trim()) && !dismissed[String(s.id || s.m)]; }).length;
      filterCounts.status = sc2; filterCounts.zone = zc; filterCounts.sender = sc3; filterCounts.rep = rc;
      {
        // كل الأدوار (مندوب، متابعة، راسل، مدير): قوائم وأعداد الزون/الراسل/المندوب تتبع الفلاتر الأخرى المختارة (الحالة والبطاقة والمندوب/الراسل/الزون الآخرين)
        // ولا تتأثر بالفلتر نفسه حتى يبقى توسيع الاختيار ممكناً. الاختيارات الحالية تبقى ظاهرة دائماً لإلغائها.
        var _facetSel = { zone: _getSelectedZones(), sender: _getSelectedSenders(), rep: _getSelectedReps() };
        var _facetKey = { zone: 'الزون', sender: 'الراسل', rep: 'المندوب' };
        var _facetStatusOk = function(s) {
          var id = String(s.id || s.m);
          if (D.filters.status !== 'المفضلة' && favs[id]) return false;
          if (D.filters.status) {
            if (D.filters.status === 'المفضلة') { if (!favs[id]) return false; }
            else if (D.filters.status === 'بحاجة لمتابعة') { if (!FOLLOWUP_STATUSES.includes((s['الحالة'] || '').trim()) || dismissed[id]) return false; }
            else if ((s['الحالة'] || '').trim() !== D.filters.status) return false;
          }
          if (D.filterNoRep && (s['المندوب'] || '').trim()) return false;
          return true;
        };
        ['zone', 'sender', 'rep'].forEach(function(dim) {
          var others = ['zone', 'sender', 'rep'].filter(function(d) { return d !== dim; });
          var facetBase = dailyBase.filter(function(s) {
            if (!_facetStatusOk(s)) return false;
            for (var i = 0; i < others.length; i++) {
              var o = others[i];
              if (_facetSel[o].length && _facetSel[o].indexOf((s[_facetKey[o]] || '').trim()) === -1) return false;
            }
            return true;
          });
          var counts = {};
          facetBase.forEach(function(s) { var v = (s[_facetKey[dim]] || '').trim(); if (v) counts[v] = (counts[v] || 0) + 1; });
          var opts = Object.keys(counts);
          _facetSel[dim].forEach(function(v) { if (opts.indexOf(v) === -1) { opts.push(v); counts[v] = 0; } });
          opts.sort();
          filterOpts[dim] = opts;
          filterCounts[dim] = counts;
        });
      }
    } else {
      filterCounts.status = {}; filterCounts.zone = {}; filterCounts.sender = {}; filterCounts.rep = {};
    }

    var archiveActive = 0, archiveArchived = 0;
    allDailySet.forEach(function(d) { if (archivedDailiesSet.has(d)) archiveArchived++; else archiveActive++; });

    var filteredShipments = dailyBase.filter(function(s) {
      // فلتر الوضع (نشطة/مؤرشفة)
      var isArchived = _isArchived(s);
      if (D.repArchiveFilter === 'نشطة' && isArchived) return false;
      if (D.repArchiveFilter === 'مؤرشفة' && !isArchived) return false;

      if (D.filters.status !== 'المفضلة') { if (favs[String(s.id || s.m)]) return false; }
      if (D.filters.status) {
        if (D.filters.status === 'المفضلة') { if (!favs[String(s.id || s.m)]) return false; }
        else if (D.filters.status === 'بحاجة لمتابعة') { if (!FOLLOWUP_STATUSES.includes((s['الحالة'] || '').trim()) || dismissed[String(s.id || s.m)]) return false; }
        else { var ns = (s['الحالة'] || '').trim(); if (ns === 'الغاء') ns = 'الغاء'; if (ns !== D.filters.status) return false; }
      }
      var _zs = _getSelectedZones();
      if (_zs.length && _zs.indexOf((s['الزون'] || '').trim()) === -1) return false;
      var _selSenders = _getSelectedSenders();
      if (_selSenders.length && _selSenders.indexOf((s['الراسل'] || '').trim()) === -1) return false;
      var _rs = _getSelectedReps();
      if (isFollower && _rs.length && _rs.indexOf((s['المندوب'] || '').trim()) === -1) return false;
      if (D.filterNoRep && (s['المندوب'] || '').trim()) return false;
      if (D.filters.search.trim()) {
        var q = D.filters.search.toLowerCase();
        var ok = (s['اسم العميل'] || '').toLowerCase().includes(q) || (s['الهاتف'] || '').includes(q) || (s['هاتف بديل'] || '').includes(q) || (s['كود الشحنة'] || '').toLowerCase().includes(q) || (s['المندوب'] || '').toLowerCase().includes(q);
        if (!ok) return false;
      }
      return true;
    });
    var displayed = filteredShipments.slice(0, D.displayLimit);

    var animCls = D._skipStatAnim ? '' : ' stat-card-enter';
    if (isMonitorRole) {
      h += '<div class="grid grid-cols-2 gap-1 sm:gap-1.5 mb-1.5">';
      var fsActive1 = (!D.filters.status && !D.filterNoRep);
      h += '<div data-follower-stat="total" class="stat-card' + animCls + ' bg-bg-surface border rounded-xl px-2 py-1.5 shadow-sm cursor-pointer transition-all ' + (fsActive1 ? 'border-blue-500/70 bg-blue-500/5' : 'border-border-subtle hover:border-blue-500/40') + '" style="animation-delay:0ms">';
      h += '<div class="flex items-center justify-between gap-1"><span class="text-[10px] font-bold text-text-muted truncate">إجمالي</span><span class="text-sm font-black text-blue-600 dark:text-blue-400 tabular-nums">' + enNum(followerTotal) + '</span></div></div>';

      var fsActive2 = D.filters.status === 'بحاجة لمتابعة';
      h += '<div data-follower-stat="followup" class="stat-card' + (fsActive2 ? ' stat-filter-active' : (animCls + ' border-border-subtle hover:border-amber-500/40')) + ' bg-bg-surface border rounded-xl px-2 py-1.5 shadow-sm cursor-pointer transition-all" style="' + (fsActive2 ? '--pulse-rgb:245,158,11;' : 'animation-delay:30ms;') + '">';
      h += '<div class="flex items-center justify-between gap-1"><span class="text-[10px] font-bold text-text-muted truncate">' + getStatusLabel('بحاجة لمتابعة') + '</span><span class="text-sm font-black text-amber-600 dark:text-amber-400 tabular-nums">' + enNum(followerNeedsFollowup) + '</span></div></div>';
      h += '</div>';

      var gridStatuses = [
        { key: 'قيد التوصيل', iconName: 'truck', tc: 'text-amber-600 dark:text-amber-400', ibg: 'bg-amber-500/10', active: '245,158,11' },
        { key: 'بدون مندوب', iconName: 'alert-triangle', tc: 'text-slate-600 dark:text-slate-400', ibg: 'bg-slate-500/10', active: '148,163,184', noRep: true },
        { key: 'تم', iconName: 'check-circle', tc: 'text-emerald-600 dark:text-emerald-400', ibg: 'bg-emerald-500/10', active: '16,185,129' },
        { key: 'تعديل سعر', iconName: 'tag', tc: 'text-blue-600 dark:text-blue-400', ibg: 'bg-blue-500/10', active: '59,130,246' },
        { key: 'شحن', iconName: 'send', tc: 'text-cyan-600 dark:text-cyan-400', ibg: 'bg-cyan-500/10', active: '6,182,212' },
        { key: 'الغاء', iconName: 'x-circle', tc: 'text-red-600 dark:text-red-400', ibg: 'bg-red-500/10', active: '239,68,68' },
        { key: 'مؤجل', iconName: 'clock', tc: 'text-orange-600 dark:text-orange-400', ibg: 'bg-orange-500/10', active: '249,115,22' },
        { key: 'المفضلة', iconName: 'heart', tc: 'text-rose-600 dark:text-rose-400', ibg: 'bg-rose-500/10', active: '244,63,94' },
      ];
      h += '<div class="grid grid-cols-4 sm:grid-cols-8 gap-1 mb-2">';
      gridStatuses.forEach(function(gs, gsIdx) {
        var isAct = gs.noRep ? D.filterNoRep : (D.filters.status === gs.key);
        var activeInline = isAct ? ('--pulse-rgb:' + gs.active + ';') : ('animation-delay:' + Math.min(75 + gsIdx * 15, 160) + 'ms;');
        var gsCls = 'stat-card' + (isAct ? ' stat-filter-active' : (animCls + ' hover:border-border-strong'));
        h += '<div data-grid-status="' + (gs.noRep ? 'noRep' : gs.key) + '" class="' + gsCls + ' bg-bg-surface border border-border-subtle rounded-lg px-1.5 py-1 text-center shadow-sm cursor-pointer transition-all" style="' + activeInline + '">';
        h += '<div class="flex items-center justify-center gap-1"><span class="stat-icon ' + gs.tc + '">' + icon(gs.iconName, 'w-3 h-3') + '</span><span class="text-xs font-black tabular-nums ' + gs.tc + '">' + (statusCounts[gs.key] || 0) + '</span></div>';
        h += '<div class="text-[9px] font-bold text-text-muted truncate">' + (gs.noRep ? gs.key : getStatusLabel(gs.key)) + '</div></div>';
      });
      h += '</div>';
    } else {
      h += '<div class="grid grid-cols-4 gap-1 sm:gap-1.5 mb-1.5">';
      var statsItems = [
        { label: 'المدفوع', iconName: 'banknote', value: enNum(repPaid), tc: 'text-emerald-600 dark:text-emerald-400', ibg: 'bg-emerald-500/15' },
        { label: 'العمولة', iconName: 'coins', value: enNum(repComm), sub: enNum((statusCounts['تم'] || 0) + (statusCounts['تعديل سعر'] || 0) + (statusCounts['شحن'] || 0)), tc: 'text-amber-600 dark:text-amber-400', ibg: 'bg-amber-500/15' },
        { label: 'التوريد', iconName: 'landmark', value: enNum(repRemittance), sub: enNum((statusCounts['قيد التوصيل'] || 0) + (statusCounts['الغاء'] || 0) + (statusCounts['مؤجل'] || 0) + (statusCounts['تعديل سعر'] || 0) + (statusCounts['شحن'] || 0)), subTitle: getStatusLabel('قيد التوصيل') + ' + ' + getStatusLabel('الغاء') + ' + ' + getStatusLabel('مؤجل') + ' + ' + getStatusLabel('تعديل سعر') + ' + ' + getStatusLabel('شحن'), tc: 'text-sky-600 dark:text-sky-400', ibg: 'bg-sky-500/15' },
        { label: 'الشحنات', iconName: 'package', value: enNum(dailyBase.length), tc: 'text-primary', ibg: 'bg-primary/15' },
      ];
      statsItems.forEach(function(item, stIdx) {
        h += '<div class="stat-card' + animCls + ' bg-bg-surface border border-border-subtle rounded-xl px-1.5 sm:px-2 py-1.5 shadow-sm hover:border-border-strong flex flex-col justify-between gap-0.5" style="animation-delay:' + (stIdx * 20) + 'ms">';
        h += '<div class="flex items-center justify-between gap-1"><span class="text-[10px] font-bold text-text-muted truncate">' + item.label + '</span><span class="w-5 h-5 rounded-md ' + item.ibg + ' flex items-center justify-center shrink-0"><span class="stat-icon ' + item.tc + '">' + icon(item.iconName, 'w-3 h-3') + '</span></span></div>';
        h += '<div class="text-xs sm:text-sm font-black tracking-tight tabular-nums leading-tight ' + item.tc + '">' + item.value + '</div>';
        if (item.sub) h += '<div class="text-[10px] font-extrabold tabular-nums leading-tight ' + (item.subCls || 'text-emerald-600 dark:text-emerald-400') + '" title="' + (item.subTitle || (getStatusLabel('تم') + ' + ' + getStatusLabel('تعديل سعر') + ' + ' + getStatusLabel('شحن'))) + '">' + item.sub + '</div>';
        h += '</div>';
      });
      h += '</div>';

      var allStatusCards = [
        { key: 'قيد التوصيل', iconName: 'truck', tc: 'text-amber-600 dark:text-amber-400', ibg: 'bg-amber-500/15', active: '245,158,11' },
          { key: 'المفضلة', iconName: 'heart', tc: 'text-rose-600 dark:text-rose-400', ibg: 'bg-rose-500/15', active: '244,63,94' },
        { key: 'مؤجل', iconName: 'clock', tc: 'text-yellow-600 dark:text-yellow-400', ibg: 'bg-yellow-500/15', active: '234,179,8' },
        { key: 'تم', iconName: 'check-circle', tc: 'text-emerald-600 dark:text-emerald-400', ibg: 'bg-emerald-500/15', active: '16,185,129' },
        { key: 'تعديل سعر', iconName: 'tag', tc: 'text-blue-600 dark:text-blue-400', ibg: 'bg-blue-500/15', active: '59,130,246' },
        { key: 'شحن', iconName: 'send', tc: 'text-sky-600 dark:text-sky-400', ibg: 'bg-sky-500/15', active: '14,165,233' },
        { key: 'الغاء', iconName: 'x-circle', tc: 'text-red-600 dark:text-red-400', ibg: 'bg-red-500/15', active: '239,68,68' },
      ];
      // الصف الأول: قيد التوصيل والمفضلة ومؤجل — الصف الثاني: تم وتعديل سعر وشحن والغاء
      h += '<div class="grid grid-cols-3 gap-1 sm:gap-1.5 mb-1.5">';
      allStatusCards.forEach(function(sc, scIdx) {
        if (scIdx === 3) h += '</div><div class="grid grid-cols-4 gap-1 sm:gap-1.5 mb-1.5">';
        var isAct = D.filters.status === sc.key;
        var actStyle = isAct ? ('--pulse-rgb:' + sc.active + ';') : ('animation-delay:' + (60 + scIdx * 15) + 'ms;');
        var scCls = 'stat-card' + (isAct ? ' stat-filter-active' : (animCls + ' hover:border-border-strong'));
        h += '<div data-grid-status="' + sc.key + '" class="' + scCls + ' bg-bg-surface border border-border-subtle rounded-xl px-1.5 sm:px-2 py-1.5 shadow-sm cursor-pointer flex flex-col justify-between gap-0.5 transition-all" style="' + actStyle + '">';
        h += '<div class="flex items-center justify-between gap-1"><span class="text-[10px] font-bold text-text-muted truncate">' + getStatusLabel(sc.key) + '</span><span class="w-5 h-5 rounded-md ' + sc.ibg + ' flex items-center justify-center shrink-0"><span class="stat-icon ' + sc.tc + '">' + icon(sc.iconName, 'w-3 h-3') + '</span></span></div>';
        h += '<div class="text-xs sm:text-sm font-black tracking-tight tabular-nums leading-tight ' + sc.tc + '">' + (statusCounts[sc.key] || 0) + '</div>';
        if (['تم', 'تعديل سعر', 'شحن'].indexOf(sc.key) >= 0) h += '<div class="text-[10px] font-extrabold tabular-nums leading-tight ' + sc.tc + '">' + enNum(paidByStatus[sc.key] || 0) + '</div>';
        h += '</div>';
      });
      h += '</div>';

      h += '<div class="stat-card' + animCls + ' bg-bg-surface border border-border-subtle rounded-xl px-2.5 py-1.5 mb-1.5 shadow-sm flex items-center gap-2" style="animation-delay:140ms">';
      h += '<span class="text-[10px] font-bold text-text-main flex items-center gap-1 shrink-0"><span class="stat-icon text-primary">' + icon('target', 'w-3 h-3') + '</span> الإنجاز</span>';
      h += '<div class="flex-1 bg-black/10 dark:bg-white/10 rounded-full h-1.5 overflow-hidden"><div class="bg-primary h-1.5 rounded-full transition-all duration-500" style="width:' + progressPct + '%"></div></div>';
      h += '<span class="text-[11px] font-black text-primary tabular-nums shrink-0">' + progressPct + '% <span class="text-[9px] text-text-muted font-semibold">(' + totalDone + '/' + dailyBase.length + ')</span></span>';
      h += '</div>';

      if (window.GpsTracker) {
        var gpsOn = GpsTracker.isActive;
        var gpsMand = GpsTracker.isMandatory();
        var gpsText = GpsTracker.lastLat != null ? (GpsTracker.lastLat.toFixed(5) + ', ' + GpsTracker.lastLng.toFixed(5)) : (GpsTracker.lastError || (gpsOn ? 'جاري تحديد الموقع...' : 'متوقف — اضغط لتفعيل التتبع'));
        h += '<div class="hidden" aria-hidden="true">';
        h += '<div class="bg-bg-surface border ' + (gpsOn ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-border-subtle') + ' rounded-xl px-2.5 py-1.5 mb-2 shadow-sm flex items-center justify-between gap-2">';
        h += '<div class="flex items-center gap-1.5 min-w-0">';
        h += '<span class="w-6 h-6 rounded-md ' + (gpsOn ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-500/10 text-text-muted') + ' flex items-center justify-center shrink-0">' + icon('compass', 'w-3.5 h-3.5') + '</span>';
        h += '<div class="min-w-0"><div class="text-[10px] font-bold text-text-main flex items-center gap-1">' + (gpsOn ? '<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span><span>GPS نشط</span>' : '<span>مشاركة GPS</span>') + (gpsMand ? '<span class="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-500 text-[9px] font-bold">إلزامي من الإدارة</span>' : '') + '</div>';
        h += '<div id="rep-gps-coords" class="text-[9px] text-text-muted truncate tabular-nums" dir="ltr">' + escHtml(gpsText) + '</div></div></div>';
        h += '<div class="flex items-center gap-1 shrink-0">';
        h += '</div></div></div>';
      }
    }

    h += '<div id="rep-sticky-toolbar" class="sticky top-12 sm:top-14 z-30 bg-bg-main/95 backdrop-blur-md py-1.5 -mx-2 px-2 sm:mx-0 sm:px-0 mb-2 border-b border-border-subtle/70 shadow-sm">';
    h += '<div class="bg-bg-surface border border-border-subtle rounded-xl p-1.5 sm:p-2 space-y-1.5">';
    h += '<div class="flex gap-1.5 items-center">';
    h += '<div class="relative flex-1"><div class="absolute inset-y-0 right-0 flex items-center pr-2.5 pointer-events-none">' + icon('search', 'w-3.5 h-3.5 text-text-muted') + '</div>';
    h += '<input type="text" data-filter-search value="' + escHtml(D.filters.search) + '" class="w-full bg-bg-main text-text-main border border-border-strong rounded-lg pr-8 pl-2.5 py-1.5 text-xs focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors text-right" placeholder="بحث بالاسم، الهاتف، الكود..." />';
    h += '</div>';
    h += (D.actionsHidden ? '<style>@keyframes qqqEyeBlink{0%,100%{background:transparent;color:inherit;transform:scale(1)}50%{background:#f59e0b;color:#fff;transform:scale(1.18)}}.qqq-eye-blink{animation:qqqEyeBlink .7s ease-in-out infinite;border-color:#f59e0b !important}</style>' : '');
h += '<button type="button" data-toggle-actions class="w-8 h-8 shrink-0 bg-bg-main border border-border-strong rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-text-main flex items-center justify-center transition-colors cursor-pointer' + (D.actionsHidden ? ' qqq-eye-blink' : '') + '" title="' + (D.actionsHidden ? 'إظهار خط السير والأزرار وسجل المكالمات' : 'إخفاء خط السير والأزرار وسجل المكالمات') + '">' + (D.actionsHidden ? icon('eye', 'w-4 h-4') : icon('eye-off', 'w-4 h-4')) + '</button>';
    h += '</div>';

    h += '<div class="grid ' + (isFollower ? 'grid-cols-3' : 'grid-cols-2') + ' gap-1 sm:gap-1.5">';
    var archActive = D.repArchiveFilter === 'نشطة';
    var archLabel = archActive ? 'نشطة' : 'مؤرشفة';
    var archCount = archActive ? archiveActive : archiveArchived;
    var archColor = archActive ? 'bg-primary/10 border-primary text-primary' : 'bg-red-500/10 border-red-500/40 text-red-500';

    var dailyOptsList = filterOpts.daily.map(function(opt) {
      return {
        value: opt,
        label: opt,
        count: (filterCounts.daily || {})[opt],
        isArchived: archivedDailiesSet.has(opt)
      };
    });

    var zoneOptsList = filterOpts.zone.map(function(opt) {
      return { value: opt, label: opt, count: (filterCounts.zone || {})[opt] };
    });
    h += _msHtml({ id: 'rep-zone-multi', icon: 'map-pin', allLabel: 'كل الزون', plural: 'زون', selected: _getSelectedZones(), options: zoneOptsList });

    var senderOptsList = filterOpts.sender.map(function(opt) {
      return { value: opt, label: opt, count: (filterCounts.sender || {})[opt] };
    });
    var selSenders = _getSelectedSenders().filter(function(x) { return senderOptsList.some(function(o) { return o.value === x; }); });
    var sLabel = !selSenders.length ? 'كل الراسلين' : (selSenders.length === 1 ? selSenders[0] : (enNum(selSenders.length) + ' راسلين'));
    h += _msHtml({ id: 'rep-sender-multi', icon: 'building', allLabel: 'كل الراسلين', plural: 'راسلين', selected: selSenders, options: senderOptsList });
    if (isFollower) {
      var repOptsList = filterOpts.rep.map(function(opt) {
        return { value: opt, label: opt, count: (filterCounts.rep || {})[opt] };
      });
      h += _msHtml({ id: 'rep-rep-multi', icon: 'user', allLabel: 'كل المناديب', plural: 'مندوب', selected: _getSelectedReps(), options: repOptsList });
    }
    h += '</div></div></div>';

    var hasAnySubFilter = !!(D.filters.status || _getSelectedZones().length || _getSelectedSenders().length || (isFollower && _getSelectedReps().length) || D.filters.search.trim() || D.filterNoRep);
    h += '<div class="flex flex-wrap items-center justify-between gap-2 mb-2">';
    h += '<div class="flex items-center gap-1.5 text-xs text-text-muted font-medium"><span>النتائج: <span class="text-text-main font-extrabold tabular-nums">' + filteredShipments.length + '</span> شحنة</span>';
    if (D.filters.status || D.filterNoRep) {
      h += '<span aria-hidden="true">·</span><span class="text-[11px] font-bold text-primary">' + escHtml(D.filterNoRep ? 'بدون مندوب' : D.filters.status) + '</span>';
    }
    h += '</div>';
    if (hasAnySubFilter) {
      h += '<button type="button" data-clear-rep-filters class="text-[11px] font-bold text-red-500 hover:text-red-400 flex items-center gap-1 px-2 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/15 transition-colors cursor-pointer">' + icon('x', 'w-3 h-3') + ' مسح الفلاتر</button>';
    }
    h += '</div>';

    h += '<div class="flex flex-col gap-2" id="cards-container">';
    if (displayed.length > 0) {
      displayed.forEach(function(s) { h += _renderShipmentCard(s, { favs: favs, followupsSent: followupsSent, repFilters: D.filters }); });
    } else if (isFollowerOnly && D.repArchiveFilter === 'مؤرشفة' && D.filters.daily && (D._followerArchivedLoading || !D._followerArchivedLoaded)) {
      // الشحنات المؤرشفة لم تُحمَّل بعد: نعرض حالة تحميل بدل "لا توجد شحنات"
      h += '<div class="bg-bg-surface rounded-xl p-8 border border-border-subtle text-center shadow-sm"><div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div><p class="text-xs text-text-muted font-bold">جاري تحميل الشحنات المؤرشفة...</p></div>';
    } else {
      h += '<div class="bg-bg-surface rounded-xl p-6 sm:p-8 border border-border-subtle text-center flex flex-col items-center shadow-sm"><div class="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-2.5">' + icon('box', 'w-6 h-6 text-primary') + '</div><p class="text-text-main font-bold text-sm">' + (!D.filters.daily ? 'اختر اليومية لعرض الشحنات' : 'لا توجد شحنات مطابقة') + '</p><p class="text-text-muted text-xs mt-1">' + (!D.filters.daily ? 'يمكنك اختيار اليومية من القائمة أعلاه للبدء' : 'حاول تغيير معايير البحث أو مسح الفلاتر') + '</p></div>';
    }
    h += '</div>';
    if (filteredShipments.length > D.displayLimit) {
      h += '<div class="mt-4 flex justify-center"><button type="button" data-show-more class="bg-bg-surface hover:bg-black/5 dark:hover:bg-white/5 border border-border-strong text-text-main px-5 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-sm">عرض المزيد...</button></div>';
    }
    return h;
  }

  // سجل الإشعارات لكل مستخدم (المندوب والراسل والمتابعة): المقروء يبقى ظاهراً بعد إعادة الرسم أو التحديث
  function _notifHistoryKey() {
    var u = Auth.user;
    return (u && !_isAdm(u)) ? 'notifHist_' + (u.id || u.username || '') : '';
  }
  function _restoreNotifHistory() {
    D.notifications = [];
    D.notifSeen = {};
    var k = _notifHistoryKey();
    if (!k) return;
    try {
      var p = JSON.parse(localStorage.getItem(k) || 'null');
      if (p && Array.isArray(p.items)) {
        D.notifications = p.items.slice(0, 50);
        D.notifSeen = p.seen || {};
      }
    } catch (e) {}
  }
  function _saveNotifHistory() {
    var k = _notifHistoryKey();
    if (!k) return;
    try {
      var seen = {};
      D.notifications.slice(0, 50).forEach(function(n) {
        var id = n ? String(n.id || ((n.title || '') + '|' + (n.desc || ''))) : '';
        if (id && D.notifSeen && D.notifSeen[id]) seen[id] = true;
      });
      localStorage.setItem(k, JSON.stringify({ items: D.notifications.slice(0, 50), seen: seen }));
    } catch (e) {}
  }

  function _notifMeta(n) {
    var id = n && n.id ? String(n.id) : '';
    var title = n && n.title ? String(n.title) : '';
    if (id.indexOf('pending-user-') === 0 || (n && n.adminTab === 'users')) {
      return { icon: 'user-plus', label: 'طلب حساب', color: '#f59e0b', bg: 'rgba(245,158,11,0.14)', border: 'rgba(245,158,11,0.28)', actionLabel: 'مراجعة الطلب' };
    }
    if (title.indexOf('شحنة جديدة') !== -1) {
      return { icon: 'package', label: 'شحنة جديدة', color: '#10b981', bg: 'rgba(16,185,129,0.14)', border: 'rgba(16,185,129,0.28)', actionLabel: '' };
    }
    if (title.indexOf('تم سحب') !== -1) {
      return { icon: 'trash', label: 'سحب شحنة', color: '#ef4444', bg: 'rgba(239,68,68,0.14)', border: 'rgba(239,68,68,0.28)', actionLabel: '' };
    }
    if (title.indexOf('تحديث حالة') !== -1) {
      return { icon: 'arrow-left-right', label: 'تحديث حالة', color: '#0ea5e9', bg: 'rgba(14,165,233,0.14)', border: 'rgba(14,165,233,0.28)', actionLabel: '' };
    }
    return { icon: 'bell', label: 'إشعار', color: '#64748b', bg: 'rgba(100,116,139,0.14)', border: 'rgba(100,116,139,0.28)', actionLabel: (n && n.adminTab) ? 'فتح القسم' : '' };
  }

  function _splitNotifDesc(desc) {
    var s = desc ? String(desc) : '';
    var idx = s.lastIndexOf(' • ');
    if (idx !== -1) {
      var tail = s.slice(idx + 3).trim();
      if (/[0-9\u0660-\u0669]{1,2}:[0-9\u0660-\u0669]{2}/.test(tail)) {
        return { text: enNum(s.slice(0, idx).trim()), time: enNum(tail) };
      }
    }
    return { text: enNum(s), time: '' };
  }

  function _renderNotifPanel() {
    var panel = document.getElementById('notif-panel');
    var badge = document.getElementById('notif-badge');
    var bellBtn = document.getElementById('notif-btn');
    if (!panel) return;
    if (!D.notifSeen) D.notifSeen = {};
    var _nKey = function(n) { return n ? String(n.id || ((n.title || '') + '|' + (n.desc || ''))) : ''; };

    // Calculate unread count before marking as seen
    var unreadBefore = D.notifications.filter(function(n) { return !D.notifSeen[_nKey(n)]; }).length;
    var permOk = ('Notification' in window) && Notification.permission === 'granted';
    var isAdmin = !!(Auth.user && _isAdm(Auth.user));
    var desktopWidth = (typeof window !== 'undefined' && window.innerWidth >= 640);
    if (desktopWidth) {
      panel.style.width = '380px';
      panel.style.maxWidth = 'calc(100vw - 24px)';
    } else {
      panel.style.width = 'auto';
      panel.style.maxWidth = 'calc(100vw - 20px)';
    }

    var headerHtml = '<div class="px-3 py-2 border-b border-border-subtle flex items-center justify-between gap-2 shrink-0" style="background:var(--bg-surface);padding:10px 14px;">'
      + '<div class="flex items-center gap-2 min-w-0">'
      + '<span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style="background:rgba(14,165,233,0.12);color:#0ea5e9;border:1px solid rgba(14,165,233,0.22);">' + icon('bell', 'w-3.5 h-3.5') + '</span>'
      + '<span class="text-sm font-extrabold text-text-main truncate">الإشعارات</span>'
      + (unreadBefore > 0
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums shrink-0" style="background:rgba(14,165,233,0.15);color:#0ea5e9;">' + enNum(unreadBefore) + ' جديد</span>'
        : '')
      + '</div>'
      + '<button type="button" id="notif-close-btn" class="w-7 h-7 rounded-lg flex items-center justify-center text-text-muted hover:text-text-main hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0" title="إغلاق">' + icon('x', 'w-4 h-4') + '</button>'
      + '</div>';

    var osBanner = !permOk
      ? '<div class="mx-3 mt-2 mb-1 p-2.5 rounded-xl flex items-center justify-between gap-2 shrink-0" style="background:rgba(14,165,233,0.09);border:1px solid rgba(14,165,233,0.22);">'
        + '<div class="flex items-center gap-2 min-w-0">'
        + '<span class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style="background:rgba(14,165,233,0.16);color:#0ea5e9;">' + icon('bell-ring', 'w-4 h-4') + '</span>'
        + '<div class="min-w-0"><div class="text-[11px] font-extrabold text-text-main leading-tight">تفعيل تنبيهات الجهاز</div><div class="text-[10px] text-text-muted leading-tight mt-0.5">استلم التحديثات فور وصولها</div></div>'
        + '</div>'
        + '<button type="button" id="notif-enable-os" class="px-3 py-1.5 rounded-lg bg-primary text-white text-[11px] font-bold cursor-pointer shrink-0 shadow-sm hover:opacity-90 transition-opacity">تفعيل</button>'
        + '</div>'
      : '';

    var bodyHtml = '';
    if (D.notifications.length === 0) {
      bodyHtml = '<div class="px-6 py-8 text-center flex flex-col items-center justify-center gap-2">'
        + '<div class="w-12 h-12 rounded-2xl flex items-center justify-center mb-1" style="background:rgba(148,163,184,0.12);color:var(--text-muted);border:1px solid var(--border-subtle);">' + icon('bell', 'w-5 h-5') + '</div>'
        + '<div class="text-sm font-extrabold text-text-main">لا توجد إشعارات جديدة</div>'
        + '<div class="text-[11px] text-text-muted leading-relaxed" style="max-width:230px;">ستظهر هنا تحديثات الشحنات والتنبيهات المهمة فور حدوثها.</div>'
        + '</div>';
    } else {
      bodyHtml = '<div class="qqq-notif-list">';
      D.notifications.forEach(function(n) {
        if (!n) return;
        var clickable = !!n.adminTab;
        var isUnread = !D.notifSeen[_nKey(n)];
        var meta = _notifMeta(n);
        var parts = _splitNotifDesc(n.desc);
        var itemCls = 'qqq-notif-item' + (isUnread ? ' qqq-notif-item--unread' : '') + (clickable ? ' qqq-notif-item--clickable' : '');
        var titleCls = isUnread ? 'text-xs font-extrabold text-text-main' : 'text-xs font-bold text-text-main opacity-85';
        bodyHtml += '<div' + (clickable ? ' data-notif-admin-tab="' + escHtml(n.adminTab) + '"' : '') + ' class="' + itemCls + '">';
        bodyHtml += '<span class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5" style="background:' + meta.bg + ';color:' + meta.color + ';border:1px solid ' + meta.border + ';">' + icon(meta.icon, 'w-4 h-4') + '</span>';
        bodyHtml += '<div class="flex-1 min-w-0">';
        bodyHtml += '<div class="flex items-center justify-between gap-2 mb-0.5">';
        bodyHtml += '<span class="text-[10px] font-extrabold" style="color:' + meta.color + ';">' + escHtml(meta.label) + (isUnread ? '<span class="inline-block w-1.5 h-1.5 rounded-full ms-1.5 align-middle" style="background:#0ea5e9;"></span>' : '') + '</span>';
        if (parts.time) {
          bodyHtml += '<span class="inline-flex items-center gap-1 text-[10px] text-text-muted tabular-nums shrink-0">' + icon('clock', 'w-2.5 h-2.5') + escHtml(parts.time) + '</span>';
        }
        bodyHtml += '</div>';
        bodyHtml += '<div class="' + titleCls + ' leading-snug break-words" style="font-size:12.5px;">' + escHtml(enNum(n.title || '')) + '</div>';
        if (parts.text) {
          bodyHtml += '<div class="text-[11px] text-text-muted leading-relaxed mt-0.5 break-words">' + escHtml(parts.text) + '</div>';
        }
        if (clickable && meta.actionLabel) {
          bodyHtml += '<div class="inline-flex items-center gap-1 text-[10px] font-bold mt-1.5" style="color:#0ea5e9;"><span>' + escHtml(meta.actionLabel) + '</span>' + icon('chevron-left', 'w-3 h-3') + '</div>';
        }
        bodyHtml += '</div>';
        bodyHtml += '</div>';
      });
      bodyHtml += '</div>';
    }

    var footerHtml = '';
    if (D.notifications.length > 0) {
      footerHtml = '<div class="px-3 py-2 border-t border-border-subtle flex items-center justify-between gap-2 shrink-0" style="background:var(--bg-main);padding:8px 14px;">'
        + '<span class="text-[10px] font-bold text-text-muted tabular-nums">الإجمالي: ' + enNum(D.notifications.length) + '</span>'
        + (!isAdmin
          ? '<button type="button" id="notif-clear-all" class="inline-flex items-center gap-1 text-[10px] font-bold text-red-500 hover:bg-red-500/10 px-2 py-1 rounded-lg transition-colors cursor-pointer">' + icon('trash', 'w-3 h-3') + '<span>مسح السجل</span></button>'
          : '<span class="text-[10px] text-text-muted">آخر التنبيهات</span>')
        + '</div>';
    }

    panel.innerHTML = headerHtml + osBanner + bodyHtml + footerHtml;

    var closeBtn = document.getElementById('notif-close-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        D.notifOpen = false;
        _renderNotifPanel();
      });
    }
    var clearBtn = document.getElementById('notif-clear-all');
    if (clearBtn) {
      clearBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        D.notifications = [];
        D.notifSeen = {};
        _saveNotifHistory();
        _renderNotifPanel();
      });
    }
    panel.querySelectorAll('[data-notif-admin-tab]').forEach(function(el) {
      el.addEventListener('click', function(e) {
        e.stopPropagation();
        var tab = this.getAttribute('data-notif-admin-tab');
        if (!tab) return;
        D.adminTab = tab;
        localStorage.setItem('adminActiveTab', tab);
        D.notifOpen = false;
        _renderNotifPanel();
        _renderDashboardMain();
      });
    });
    var osBtn = document.getElementById('notif-enable-os');
    if (osBtn && window.PwaPushManager) {
      osBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        PwaPushManager.requestNotificationsAndPush().then(function() { _renderNotifPanel(); });
      });
    }
    panel.classList.toggle('hidden', !D.notifOpen);
    if (D.notifOpen) D.notifications.forEach(function(n) { D.notifSeen[_nKey(n)] = true; });
    _saveNotifHistory();
    var unread = D.notifications.filter(function(n) { return !D.notifSeen[_nKey(n)]; }).length;
    if (badge) {
      if (unread > 0) {
        badge.textContent = unread > 99 ? '99+' : enNum(unread);
        badge.classList.remove('hidden');
        badge.classList.add('flex');
      } else {
        badge.classList.add('hidden');
        badge.classList.remove('flex');
      }
    }
    if (bellBtn) {
      var bellSvg = bellBtn.querySelector('svg');
      if (bellSvg) bellSvg.classList.toggle('qqq-bell-swing', unread > 0);
    }
  }

  function _bindCardEvents() {
    var _routeOn = !!(Auth.user && (Auth.user.role === 'sender' || Auth.user.role === 'follower' || (_isAdm(Auth.user) && D.adminTab === 'shipments')));
    if (_routeOn) _loadRouteLines();
    if (Auth.user && Auth.user.role !== 'sender') _loadCallLines();
    document.querySelectorAll('[data-shipment-id]').forEach(function(card) {
      var sid = card.getAttribute('data-shipment-id');
      var shipment = D.shipments.find(function(s) { return String(s.id || s.m) === sid; });
      if (!shipment) return;
      var cardPhones = _extractPhones(shipment);

      card.querySelectorAll('[data-action]').forEach(function(btn) {
        btn.addEventListener('click', function(e) {
          var action = this.getAttribute('data-action');
          if (action === 'call-direct') {
            if (window.CallTracker) CallTracker.logAttempt(shipment, cardPhones[0] || shipment['الهاتف'] || '', 'call');
            return;
          }
          if (action === 'wa-direct') {
            if (window.CallTracker) CallTracker.logAttempt(shipment, cardPhones[0] || shipment['الهاتف'] || '', 'whatsapp');
            return;
          }
          e.stopPropagation();
          if (action === 'copy') _copyDetails(shipment);
          else if (action === 'fav') { _toggleFav(sid); _rerenderDashboard(); }
          else if (action === 'done') _updateStatus(shipment, 'تم');
          else if (action === 'followup') _doFollowup(shipment);
          else if (action === 'dismiss-followup') _dismissFollowup(shipment);
          else if (action === 'postpone') _showPostponeDialog(shipment);
          else if (action === 'reject') _showRejectDialog(shipment);
          else if (action === 'price-edit') _showPriceEditDialog(shipment);
          else if (action === 'call') _handleCall(shipment);
          else if (action === 'whatsapp') _handleWA(shipment);
          else if (action === 'map-options') _showMapOptionsDialog(shipment);
          else if (action === 'call-log') _showCallLogDialog(sid, shipment);
          else if (action === 'admin-menu') _showAdminShipmentMenu(shipment);
        });
      });
    });
  }
