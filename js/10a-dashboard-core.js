'use strict';

/* ================================================================
   SECTION 10a: PAGE — DASHBOARD (CORE / SHARED)
   ================================================================ */

  const STATUS_COLORS = {
    'تم': 'border-green-500', 'تعديل سعر': 'border-green-500', 'شحن': 'border-green-500',
    'قيد التوصيل': 'border-amber-500', 'مؤجل': 'border-orange-500', 'الغاء': 'border-red-500',
  };

  const STATUS_TEXT_COLORS = {
    'تم': 'text-emerald-500', 'قيد التوصيل': 'text-amber-500',
    'مؤجل': 'text-orange-500', 'الغاء': 'text-red-500',
    'تعديل سعر': 'text-blue-500', 'شحن': 'text-blue-500',
  };

  const HIDE_ACTION_STATUSES = ['تم', 'تعديل سعر', 'شحن', 'الغاء'];

  const FOLLOWUP_STATUSES = ['الغاء', 'مؤجل', 'تعديل سعر', 'شحن'];


  function _isEligible(status) {
    if (!status) return false;
    return PAID_STATUSES.indexOf(normalizeStatusName(status)) !== -1;
  }

  function _getFollowupsSent() {
    var u = typeof Auth !== 'undefined' ? Auth.user : null;
    var isF = !!(u && (u.role === 'follower' || u.role === 'sender'));
    var key = isF ? _getFollowerKey('sent') : 'repFollowupsSent';
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : {};
    } catch(e) { return {}; }
  }

  function _getFollowupsDismissed() {
    var u = typeof Auth !== 'undefined' ? Auth.user : null;
    var isF = !!(u && (u.role === 'follower' || u.role === 'sender'));
    var key = isF ? _getFollowerKey('dismissed') : 'repFollowupsDismissed';
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : {};
    } catch(e) { return {}; }
  }

  var D = {
    shipments: [], isLoading: true, isRefreshing: false,
    actionsHidden: localStorage.getItem('rep-actions-hidden') === 'true',
    displayLimit: 20, filterNoRep: false,
    notifications: [], notifOpen: false, isInitialNotif: true,
    menuOpen: false, showEditAccount: false, editPhone: '', editPass: '',
    filters: { status: '', search: '', daily: '', zone: '', sender: '', rep: '' },
    repArchiveFilter: (function() { var v = localStorage.getItem('repArchiveFilter'); return (v === 'نشطة' || v === 'مؤرشفة') ? v : 'نشطة'; })(),
    repSubTab: 'shipments',
    adminTab: (function() { var v = localStorage.getItem('adminActiveTab'); return (v === 'stats' || v === 'users' || v === 'calls' || v === 'gps' || v === 'shipments' || v === 'qr' || v === 'usage') ? v : 'stats'; })(),
    adminShipSubTab: (function() { var v = localStorage.getItem('adminShipSubTab'); return (v === 'shipments' || v === 'calls' || v === 'qr') ? v : 'shipments'; })(),
    selectedDailies: _readAdminDailies(),
    archiveFilter: (function() { var v = localStorage.getItem('adminArchiveFilter'); return (v === 'نشطة' || v === 'مؤرشفة') ? v : 'نشطة'; })(),
    adminRepSearch: '', courierSortBy: 'نسبة-تنازلي',
    courierStatusFilter: null, expandedCouriers: new Set(),
    dailyOptions: [], archivedDailies: new Set(), adminDailyCounts: {},
    userRoleTab: 'الكل', usersList: [], isUsersLoading: false,
    editingUser: null, showUserForm: false,
    formUsername: '', formPhone: '', formEmail: '', formPassword: '',
    formRole: 'rep', formApproved: true, formGpsRequired: true, usersSearchQuery: '',
    archiveStats: null,
    callLogs: [], callLogsLoading: false,
    shipmentLogs: [], shipmentLogsLoading: false,
    gpsLocations: [], gpsLoading: false,
    senderPhonesMap: {}, senderPhonesLoaded: false, registeredSenders: [], senderPhonesRestricted: false,
    exportSearch: '', exportDaily: '', exportStatus: '', exportArchive: 'نشطة',
    pollInterval: null, notifPollInterval: null,
    _archiveEntityRawRows: null, _archiveEntityCacheTs: 0, _archiveEntityLoading: false, _archiveEntityAttempted: false,
    _archiveRepDaySelected: '', _archiveSenderDaySelected: '',
    _skipStatAnim: false,
    _csConfigs: {}, _csHandlers: {}, _csActiveId: null,
  };

  // حفظ حالة التبويب والفلاتر في sessionStorage حتى لا تضيع عند إعادة تحميل الصفحة بعد تحديث
  var _UI_STATE_KEYS = ['repSubTab', 'exportArchive', 'exportDaily', 'exportStatus', 'exportSearch', 'callDaily', 'callArchive', 'callStatus', 'exportStatuses', 'callStatuses', 'repArchiveFilter', 'adminTab'];
  (function _restoreUiState() {
    try {
      var saved = JSON.parse(sessionStorage.getItem('qqq_ui_state') || '{}') || {};
      _UI_STATE_KEYS.forEach(function(k) { if (saved[k] !== undefined && saved[k] !== null) D[k] = saved[k]; });
    } catch (e) {}
  })();
  function _saveUiState() {
    try {
      var st = {};
      _UI_STATE_KEYS.forEach(function(k) { st[k] = D[k]; });
      sessionStorage.setItem('qqq_ui_state', JSON.stringify(st));
    } catch (e) {}
  }

  function _restoreFilters() {
    // إعادة الضبط أولاً حتى لا يبقى فلتر الحساب السابق في الذاكرة
    D.filters = { status: '', search: '', daily: '', zone: '', senders: [], zones: [], reps: [], sender: '', rep: '' };
    D.filterNoRep = false;
    var saved = localStorage.getItem(_repFiltersKey());
    if (saved) { try { var p = JSON.parse(saved); D.filters = { status: p.status === 'الكل' ? '' : (p.status || ''), search: p.search || '', daily: p.daily || '', zone: p.zone || '', senders: Array.isArray(p.senders) ? p.senders : [], zones: Array.isArray(p.zones) ? p.zones : [], reps: Array.isArray(p.reps) ? p.reps : [], sender: p.sender || '', rep: p.rep || '' }; D.filterNoRep = !!p.filterNoRep; } catch(e) {} }
  }

  // فلاتر كل حساب منفصلة: فلتر المتابعة لا ينتقل إلى حساب المدير أو المندوب بعد تسجيل الخروج
  function _repFiltersKey() {
    var u = Auth.user;
    return 'repFilters_' + (u ? (u.role || '') + '_' + (u.id || u.username || '') : 'guest');
  }
  function _saveFilters() { localStorage.setItem(_repFiltersKey(), JSON.stringify(Object.assign({}, D.filters, { filterNoRep: D.filterNoRep }))); }

  function _saveAdminFilters() {
    localStorage.setItem('adminFilters', JSON.stringify({
      courierStatusFilter: D.courierStatusFilter,
      adminRepSearch: D.adminRepSearch,
      adminReps: D.adminReps || []
    }));
  }

  function _restoreAdminFilters() {
    // المدير: اليومية الموحّدة (المحفوظة) هي نفسها يومية تبويب الشحنات
    // يطبَّق على المدير فقط: يومية المدير المحفوظة لا تُكتب فوق يومية المندوب/الراسل/المتابعة
    if (Auth.user && _isAdm(Auth.user)) D.filters.daily = D.selectedDailies.length === 1 ? D.selectedDailies[0] : '';
    var saved = localStorage.getItem('adminFilters');
    if (saved) {
      try {
        var p = JSON.parse(saved);
        D.courierStatusFilter = p.courierStatusFilter || null;
        D.adminRepSearch = p.adminRepSearch || '';
        D.adminReps = Array.isArray(p.adminReps) ? p.adminReps : [];
      } catch(e) {}
    }
  }

  // ---- Follower: no shipment data until a daily is chosen ----
  async function _fetchFollowerSummary() {
    var user = Auth.user;
    if (!user || user.role !== 'follower' || user.id === 'demo-rep') return;
    try {
      var r = await supabaseClient.rpc('follower_daily_summary');
      D._diagSummary = r.error ? ('error: ' + (r.error.message || r.error.code || '')) : (Array.isArray(r.data) ? ('rows ' + r.data.length) : 'not array');
      if (r.error || !Array.isArray(r.data)) return;
      var map = {}, countMap = {}, archived = new Set(), actSet = new Set(), actCnt = {}, archCnt = {};
      r.data.forEach(function(row) {
        var d = String(row['اليومية'] || '').trim();
        if (!d) return;
        var a = Number(row.active_count) || 0, z = Number(row.archived_count) || 0;
        map[d] = { active: a, archived: z };
        countMap[d] = a + z;
        actCnt[d] = a; archCnt[d] = z;
        if (a > 0) actSet.add(d);
        if (z > 0) archived.add(d);
      });
      D.followerSummary = map;
      D.adminDailyCounts = countMap;
      D.adminActiveCounts = actCnt;
      D.adminArchCounts = archCnt;
      D.activeDailies = actSet;
      D.archivedDailies = archived;
      D.dailyOptions = Object.keys(map);
    } catch(e) { D._diagSummary = 'exception: ' + (e && e.message ? e.message : String(e)); }
  }
  function _followerActiveDaily() {
    var list = _followerActiveDailies();
    return list.length ? list[0] : '';
  }
  // اليوميات المختارة للمتابعة (تحديد متعدد). الافتراضي يومية واحدة كما كان.
  function _followerActiveDailies() {
    if (D._followerDailies && D._followerDailies.length) return D._followerDailies.slice();
    var one = D._followerLoadedDaily || (D.filters && D.filters.daily) || D.exportDaily || D.callDaily || '';
    return one ? [one] : [];
  }
  // Loads shipments for ONE daily (active + archived). Empty daily clears the data.
  async function _loadFollowerDaily(daily, hideLoading) {
    var user = Auth.user;
    if (!user || user.role !== 'follower') return;
    var list = (Array.isArray(daily) ? daily : [daily]).map(function(d) { return String(d || '').trim(); }).filter(Boolean);
    D._followerDailies = list.length > 1 ? list : null;
    D._followerLoadedDaily = list.length === 1 ? list[0] : (list.length ? list.join('، ') : '');
    if (!list.length) { D.shipments = []; D.isLoading = false; D.isRefreshing = false; return; }
    await _fetchShipments(hideLoading !== false, list.length === 1 ? list[0] : list);
  }
  // اليومية المحفوظة التي لم تعد موجودة (مُعاد تسميتها أو حُذفت) تُفرغ حتى لا تُخفي كل الشحنات والمكالمات
  function _dropStaleFollowerDaily() {
    var known = Object.keys(D.followerSummary || {});
    if (!known.length) return;
    var stored = _followerActiveDailies();
    var cur = stored.filter(function(d) { return known.indexOf(d) !== -1; });
    if (cur.length === stored.length) return;
    var one = cur.length === 1 ? cur[0] : '';
    D._followerDailies = cur.length > 1 ? cur : null;
    D._followerLoadedDaily = one;
    D.filters.daily = one;
    D.callDaily = one;
    D.exportDaily = one;
    _saveFilters();
  }
  async function _followerRefresh(hideLoading) {
    // الملخص أولاً حتى نتحقق من اليومية المحفوظة، ثم تُحمّل الشحنات
    try { await Promise.resolve(_fetchFollowerSummary()); } catch (e) {}
    _dropStaleFollowerDaily();
    var dailyP = _loadFollowerDaily(_followerActiveDailies(), hideLoading);
    var dailyErr = null;
    await dailyP.catch(function(e) { dailyErr = e; });
    // TEMPORARY DIAGNOSTIC (remove after cause is found)
    try {
      Toast.info('تشخيص: ملخص=' + (D._diagSummary || '-') + ' | أيام=' + Object.keys(D.followerSummary || {}).length + ' | شحنات=' + (D.shipments || []).length + ' | يومية=' + (_followerActiveDaily() || '-') + (dailyErr ? ' | خطأ الشحنات: ' + (dailyErr.message || dailyErr) : ''));
    } catch (e) {}
  }
  function _followerSelectDaily(daily) {
    _renderDashboardMain();
    return _loadFollowerDaily(daily, false).then(function() { _renderDashboardMain(); });
  }

  function _followerCacheKey() {
    var u = Auth.user;
    return 'follCache_' + (u ? (u.id || u.username || '') : '');
  }

  // بصمة خفيفة للشحنات المحمّلة (المعرّف + الحالة + المندوب + الأرشفة) لتفادي إعادة رسم بلا تغيير
  function _shipmentsSig() {
    var l = D.shipments || [], out = [l.length];
    for (var i = 0; i < l.length; i++) { var x = l[i]; out.push((x.id || x.m || '') + ':' + (x['الحالة'] || '') + ':' + (x['المندوب'] || '') + ':' + (x['ارشيف'] ? 1 : 0) + ':' + (x['المبلغ'] || '')); }
    return out.join('|');
  }
  async function _fetchShipments(hideLoading, daily, opts) {
    var user = Auth.user;
    if (!user) return;
    opts = opts || {};
    var isFol = user.role === 'follower';
    // Follower: by default only active (non-archived) rows; archived rows load on demand.
    var scope = opts.archivedOnly ? 'arch' : (isFol && !daily ? 'active' : '');
    if (!hideLoading) D.isLoading = true; else D.isRefreshing = true;

    try {
      if (user.id === 'demo-rep') {
        var stored = localStorage.getItem('demo_shipments');
        D.shipments = stored ? JSON.parse(stored) : [];
        D.isLoading = false; D.isRefreshing = false;
        return;
      }

      // Admin: never load all shipments without a chosen daily.
      var adminReq = 0;
      if (_isAdm(user) || user.role === 'follower') adminReq = D._adminReq = (D._adminReq || 0) + 1;
      if (_isAdm(user) && Array.isArray(daily)) daily = daily.length ? daily : 'الكل';
      if (_isAdm(user) && !daily) { D.shipments = []; D.isLoading = false; D.isRefreshing = false; return; }
      if (_isAdm(user) && daily !== 'الكل') {
        var adminTables = getTableNames();
        var admList = Array.isArray(daily) ? daily : [daily];
        var admParts = await Promise.all(admList.map(function(d) { return _fetchAdminDailyRows(adminTables.invoices, d, D.archiveFilter === 'مؤرشفة' ? 'arch' : 'active'); }));
        var adminRows = [].concat.apply([], admParts);
        if (adminReq !== D._adminReq) return; // a newer selection superseded this one
        D.shipments = adminRows;
        if (window.ShipmentAuditTracker) ShipmentAuditTracker.syncFromShipments(adminRows);
        return;
      }
      // Follower: one daily = active + archived rows (the call-log and export screens read both),
      // fetched in parallel pages; a superseded selection is discarded.
      if (user.role === 'follower' && daily && daily !== 'الكل') {
        var folList = Array.isArray(daily) ? daily : [daily];
        var folParts = await Promise.all(folList.map(function(d) { return _fetchAdminDailyRows(getTableNames().invoices, d, 'all'); }));
        var folRows = [].concat.apply([], folParts);
        if (adminReq !== D._adminReq) return;
        D.shipments = folRows;
        D._followerArchivedLoaded = true;
        if (window.ShipmentAuditTracker) ShipmentAuditTracker.syncFromShipments(folRows);
        return;
      }
      var repCntP = (user.role === 'rep' || user.role === 'sender') ? _fetchRepDailyCounts() : null;
      var tables = getTableNames();
      var query = supabaseClient.from(tables.invoices).select('*');

      if (user.role === 'sender') {
        var sOrs = [];
        if (user.username) sOrs.push('الراسل.eq."' + user.username.trim() + '"');
        if (user.phone) sOrs.push('الراسل.eq."' + user.phone.trim() + '"');
        if (sOrs.length > 0) query = query.or(sOrs.join(','));
        else query = query.eq('الراسل', 'NOT_FOUND_SECURE_FALLBACK');
      } else if (!_isAdm(user) && user.role !== 'follower') {
        var ors = [];
        if (user.username) ors.push('المندوب.eq."' + user.username.trim() + '"');
        if (user.phone) ors.push('المندوب.eq."' + user.phone.trim() + '"');
        if (user.email) ors.push('المندوب.eq."' + user.email.trim() + '"');
        if (ors.length > 0) query = query.or(ors.join(','));
        else query = query.eq('المندوب', 'NOT_FOUND_SECURE_FALLBACK');
      }

      if (daily && daily !== 'الكل') query = query.eq('اليومية', daily);
      if (scope === 'active') query = query.eq('ارشيف', false);
      else if (scope === 'arch') query = query.eq('ارشيف', true);
      if (daily === 'الكل') { D.shipments = []; D.isLoading = false; D.isRefreshing = false; return; }

      query = query.order('id', { ascending: false });
      var allData = [];
      var pageSize = 1000;
      for (var start = 0; ; start += pageSize) {
        var result = await query.range(start, start + pageSize - 1);
        if (result.error && String(result.error.code || '') === '42501') {
          // لا توجد جلسة دخول صالحة على الخادم (انتهت أو لم تُنشأ): نطلب تسجيل الدخول من جديد
          Toast.error('انتهت جلسة الدخول، يرجى تسجيل الدخول مرة أخرى');
          setTimeout(function() { try { if (window.NativePush) NativePush.stop(); Auth.logout(); navigate('/login'); } catch (e) {} }, 2500);
          break;
        }
        if (result.error) { Toast.error('حدث خطأ أثناء جلب الشحنات'); if (window.QQQErrorReport) window.QQQErrorReport.show('فشل جلب الشحنات', result.error, {}); break; }
        if (!result.data || result.data.length === 0) break;
        allData = allData.concat(result.data);
        if (isFol && start === 0 && result.data.length === pageSize && opts.firstPage) {
          // Show the first page immediately; the remaining pages load in the background.
          try { opts.firstPage(result.data); } catch(e) {}
        }
        if (result.data.length < pageSize) break;
      }
      // Follower: only operational statuses are read (blank status is excluded; "قيد" counts as قيد التوصيل).
      if (isFol || _isAdm(user)) allData = allData.filter(function(x) {
        var st = normalizeStatusName(x['الحالة']);
        if (st !== String(x['الحالة'] || '').trim()) x['الحالة'] = st;
        return st === 'قيد التوصيل' || st === 'قيد' || UNIFIED_STATUSES.indexOf(st) !== -1;
      });
      if (scope === 'active') {
        D.shipments = D.shipments.filter(function(x) { return _isArchived(x); }).concat(allData);
        try { localStorage.setItem(_followerCacheKey(), JSON.stringify(allData.slice(0, 1500))); } catch(e) {}
      } else if (scope === 'arch') {
        D.shipments = D.shipments.filter(function(x) { return !_isArchived(x); }).concat(allData);
        D._followerArchivedLoaded = true;
      } else {
        D.shipments = allData;
      }
      if (window.ShipmentAuditTracker) ShipmentAuditTracker.syncFromShipments(allData);
      if (typeof repCntP !== 'undefined' && repCntP) await repCntP;
      if (user.role === 'rep' || user.role === 'sender') {
        _dropStaleDailySelection();
      }
    } catch(err) {
      Toast.error('أخفق الاتصال بالخادم');
    } finally {
      D.isLoading = false; D.isRefreshing = false;
    }
  }

  // An saved daily that no longer exists (renamed/deleted) would hide every shipment: clear it.
  function _dropStaleDailySelection() {
    var known = new Set();
    (D.shipments || []).forEach(function(s) { var d = String(s['اليومية'] || '').trim(); if (d) known.add(d); });
    Object.keys(D.repDailySummary || {}).forEach(function(d) { known.add(d); });
    if (!known.size) return;
    var changed = false;
    if (D.filters.daily && !known.has(D.filters.daily)) { D.filters.daily = ''; D.callDaily = ''; D.exportDaily = ''; changed = true; }
    if (D._repDailies) {
      var kept = D._repDailies.filter(function(d) { return known.has(d); });
      if (kept.length !== D._repDailies.length) { D._repDailies = kept.length > 1 ? kept : null; changed = true; }
    }
    if (changed) _saveFilters();
  }
  function _ensureFollowerArchivedShipments(force) {
    if (!Auth.user || Auth.user.role !== 'follower') return Promise.resolve();
    if (D._followerArchivedLoaded && !force) return Promise.resolve();
    if (D._followerArchivedPromise) return D._followerArchivedPromise;
    D._followerArchivedLoading = true;
    if (!_followerActiveDailies().length) return Promise.resolve();
    D._followerArchivedPromise = _loadFollowerDaily(_followerActiveDailies(), true).then(function() {
      D._followerArchivedLoaded = true;
    }).finally(function() {
      D._followerArchivedLoading = false;
      D._followerArchivedPromise = null;
    });
    return D._followerArchivedPromise;
  }

  // حاوية النوافذ تُنشأ داخل body (خارج الصفحة الرئيسية) حتى لا تمسحها إعادة رسم لوحة التحكم
  function _dialogBox() {
    var box = document.getElementById('dialog-container');
    if (!box) { box = document.createElement('div'); box.id = 'dialog-container'; document.body.appendChild(box); }
    return box;
  }

  function _syncBodyScrollLock() {
    var hasDialog = !!(_dialogBox() && _dialogBox().innerHTML.trim());
    var hasCs = !!D._csActiveId;
    var lock = hasDialog || hasCs;
    document.documentElement.classList.toggle('cs-scroll-lock', lock);
    document.body.classList.toggle('cs-scroll-lock', lock);
  }

  function _renderDialogOverlay(title, content) {
    return '<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-3 sm:p-4 overscroll-contain" data-dialog="overlay"><div class="bg-bg-surface border border-border-strong rounded-2xl p-4 sm:p-5 w-full max-w-sm shadow-2xl cs-pop-enter" data-dialog="content"><div class="flex justify-between items-center mb-3 pb-2.5 border-b border-border-subtle">' + (title ? '<h3 class="text-sm sm:text-base font-bold text-text-main">' + title + '</h3>' : '') + '<button type="button" data-dialog="close" class="w-8 h-8 rounded-xl flex items-center justify-center text-text-muted hover:text-text-main hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer">' + icon('x', 'w-4 h-4') + '</button></div>' + content + '</div></div>';
  }

  function _getCsPortal() {
    var p = document.getElementById('cs-portal');
    if (!p) {
      p = document.createElement('div');
      p.id = 'cs-portal';
      document.body.appendChild(p);
    }
    return p;
  }

  function _closeCustomSelect() {
    if (D._csActiveId) {
      var prevBtn = document.querySelector('[data-cs-trigger="' + D._csActiveId + '"]');
      if (prevBtn) {
        prevBtn.setAttribute('aria-expanded', 'false');
        var ch = prevBtn.querySelector('.cs-chevron');
        if (ch) ch.classList.remove('rotate-180');
      }
      D._csActiveId = null;
    }
    var p = document.getElementById('cs-portal');
    if (p) p.innerHTML = '';
    _syncBodyScrollLock();
  }

  // شريط موحّد للوحات كلها (المدير/المندوب/الراسل/المتابعة): زرّا نشطة/مؤرشفة + قائمة اليومية بنفس الشكل
  // cfg: { archAttr, isArch, nActive, nArch, select: { id, value, options, multi, multiValue, emptyOption } }
  function _renderUnifiedArchiveDailyBar(cfg) {
    var segBase = 'flex-1 min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ';
    var sel = cfg.select;
    var h = '<div class="bg-bg-surface border border-border-subtle rounded-xl shadow-sm p-1.5 mb-2 flex gap-1.5 items-stretch" style="position:sticky;top:0;z-index:20">';
    h += '<div class="flex gap-1 p-0.5 bg-bg-main rounded-lg shrink-0">';
    h += '<button type="button" ' + cfg.archAttr + '="نشطة" class="' + segBase + (!cfg.isArch ? 'bg-primary text-white shadow-sm' : 'text-text-muted') + '">نشطة <span class="tabular-nums opacity-80">(' + enNum(cfg.nActive) + ')</span></button>';
    h += '<button type="button" ' + cfg.archAttr + '="مؤرشفة" class="' + segBase + (cfg.isArch ? 'bg-red-500 text-white shadow-sm' : 'text-text-muted') + '">مؤرشفة <span class="tabular-nums opacity-80">(' + enNum(cfg.nArch) + ')</span></button>';
    h += '</div>';
    h += '<div class="flex-1 min-w-0">' + _renderCustomSelect({
      id: sel.id,
      label: 'اليومية',
      placeholder: 'اختر اليومية',
      iconName: 'calendar',
      value: sel.value,
      variant: 'filter',
      compact: true,
      blinkWhenEmpty: true,
      multi: !!sel.multi,
      multiValue: sel.multi ? (sel.multiValue || []) : [],
      emptyOption: sel.emptyOption || null,
      options: sel.options,
      searchPlaceholder: 'ابحث عن اليومية...'
    }) + '</div>';
    h += '</div>';
    return h;
  }

  function _renderCustomSelect(cfg) {
    D._csConfigs[cfg.id] = cfg;
    var options = cfg.options || [];
    var selectedOpt = options.find(function(o) { return o.value === cfg.value; });
    var hasActiveVal = !!(cfg.value && (!cfg.emptyOption || cfg.value !== cfg.emptyOption.value));
    var isFilter = cfg.variant !== 'field';
    var displayText = selectedOpt ? selectedOpt.label : (cfg.emptyOption && cfg.value === cfg.emptyOption.value && !isFilter ? cfg.emptyOption.label : (cfg.placeholder || cfg.label || 'اختر'));
    if (cfg.multi) {
      var _ms = cfg.multiValue || [];
      selectedOpt = null;
      hasActiveVal = _ms.length > 0;
      displayText = _ms.length === 0 ? (cfg.placeholder || cfg.label || 'اختر') : (_ms.length === 1 ? ((options.find(function(o) { return o.value === _ms[0]; }) || {}).label || _ms[0]) : (_ms.length + ' يوميات مختارة'));
    }
    var baseBtnCls = isFilter
      ? (hasActiveVal
          ? 'bg-primary/10 border-primary text-primary font-bold'
          : 'bg-bg-surface border-border-strong text-text-main hover:border-primary/50 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] font-semibold')
      : 'bg-bg-main border-border-strong text-text-main hover:border-primary/50 font-semibold';
    var padCls = cfg.compact ? 'px-1.5 sm:px-2.5 py-1.5 text-[11px] sm:text-xs' : 'px-3 py-2.5 text-xs sm:text-sm';
    var gapCls = cfg.compact ? 'gap-1' : 'gap-2';
    var icoSz = cfg.compact ? 'w-3.5 h-3.5' : 'w-4 h-4';
    var wCls = cfg.fullWidth !== false ? 'w-full' : '';
    // وميض مستمر عندما لا توجد قيمة مختارة (يُفعَّل بـ cfg.blinkWhenEmpty) إلى أن يختار المستخدم
    var blinkCls = (isFilter && cfg.blinkWhenEmpty && !hasActiveVal && options.length) ? ' qqq-daily-blink' : '';
    var h = '<div class="relative cs-wrapper ' + wCls + '">';
    if (cfg.hiddenInputAttr) {
      h += '<input type="hidden" ' + cfg.hiddenInputAttr + ' value="' + escHtml(cfg.value || '') + '" />';
    }
    h += '<button type="button" data-cs-trigger="' + escHtml(cfg.id) + '" aria-haspopup="listbox" aria-expanded="false" class="' + wCls + ' flex items-center justify-between ' + gapCls + ' rounded-xl border transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ' + padCls + ' ' + baseBtnCls + ' ' + (cfg.triggerClass || '') + blinkCls + '" dir="rtl">';
    h += '<span class="flex items-center ' + (cfg.compact ? 'gap-1' : 'gap-1.5') + ' min-w-0 flex-1 text-right">';
    if (cfg.iconName) {
      h += icon(cfg.iconName, icoSz + ' shrink-0 ' + (hasActiveVal && isFilter ? 'text-primary' : 'text-text-muted'));
    }
    if (isFilter && hasActiveVal && cfg.label) {
      h += '<span class="text-[11px] text-text-muted font-medium shrink-0 hidden sm:inline">' + escHtml(cfg.label) + ':</span>';
    }
    var txtCls = (!selectedOpt && isFilter) ? 'text-text-muted' : (selectedOpt && selectedOpt.isArchived ? 'text-red-500' : '');
    if (cfg.multi) { txtCls = hasActiveVal ? '' : 'text-text-muted'; }
    h += '<span class="truncate ' + txtCls + '">' + escHtml(displayText) + '</span>';
    h += '</span>';
    h += '<span class="cs-chevron text-text-muted shrink-0 transition-transform duration-150">' + icon('chevron-down', cfg.compact ? 'w-3 h-3' : 'w-3.5 h-3.5') + '</span>';
    h += '</button></div>';
    return h;
  }

  function _csMultiFooterHtml(n) {
    return '<div class="flex items-center gap-2 pt-2 mt-1 border-t border-border-subtle">'
      + '<span data-cs-count class="flex-1 text-[11px] text-text-muted">مختار: ' + enNum(n) + '</span>'
      + '<button type="button" data-cs-clear class="text-[11px] font-bold text-primary px-2 py-1 cursor-pointer">مسح</button>'
      + '<button type="button" data-cs-apply class="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-bold cursor-pointer">تطبيق</button>'
      + '</div>';
  }

  function _openCustomSelect(csId, triggerEl) {
    if (D._csActiveId === csId) { _closeCustomSelect(); return; }
    _closeCustomSelect();
    var cfg = D._csConfigs[csId];
    if (!cfg) return;
    D._csActiveId = csId;
    triggerEl.setAttribute('aria-expanded', 'true');
    var chev = triggerEl.querySelector('.cs-chevron');
    if (chev) chev.classList.add('rotate-180');

    var portal = _getCsPortal();
    // كل القوائم المنسدلة تُفتح بنفس النافذة المنبثقة في منتصف الشاشة (كقائمة الراسل والزون والمندوب)
    var isMobile = true;
    var allOpts = [];
    var multi = !!cfg.multi;
    var draft = multi ? (cfg.multiValue || []).slice() : null;
    if (cfg.emptyOption) allOpts.push(Object.assign({}, cfg.emptyOption, { _isEmptyOpt: true }));
    (cfg.options || []).forEach(function(o) { allOpts.push(o); });
    var isSearchable = cfg.searchable !== undefined ? cfg.searchable : allOpts.length > 6;

    function buildRowsHtml(query) {
      var q = (query || '').trim().toLowerCase();
      var list = q ? allOpts.filter(function(o) { return (o.label || '').toLowerCase().includes(q); }) : allOpts;
      if (!list.length) {
        return '<div class="py-6 text-center text-xs text-text-muted">لا توجد نتائج مطابقة</div>';
      }
      if (multi) {
        return list.map(function(o) {
          var on = draft.indexOf(o.value) !== -1;
          return '<button type="button" role="option" aria-selected="' + (on ? 'true' : 'false') + '" data-cs-option="' + escHtml(o.value) + '" class="w-full min-h-[40px] px-3 py-2 rounded-xl flex items-center gap-2 text-xs sm:text-sm cursor-pointer text-right ' + (on ? 'bg-primary/10 text-primary font-bold' : 'text-text-main hover:bg-black/5 dark:hover:bg-white/5 font-semibold') + '">'
            + '<input type="checkbox" tabindex="-1" ' + (on ? 'checked' : '') + ' style="accent-color:#2563eb;width:16px;height:16px;flex-shrink:0;pointer-events:none">'
            + '<span class="truncate flex-1 min-w-0">' + escHtml(o.label) + '</span>'
            + (o.isArchived ? '<span class="text-[10px] font-bold text-red-500/85 shrink-0">مؤرشفة</span>' : '')
            + (o.count != null ? '<span class="text-[11px] font-bold tabular-nums text-text-muted shrink-0">' + enNum(o.count) + '</span>' : '')
            + '</button>';
        }).join('');
      }
      return list.map(function(o) {
        var isSel = o.value === cfg.value;
        var rowCls = isSel
          ? 'bg-primary/15 text-primary font-bold border border-primary/25'
          : 'text-text-main hover:bg-black/5 dark:hover:bg-white/5 border border-transparent font-semibold';
        var labelCls = o.isArchived && !isSel ? 'text-red-500' : '';
        var row = '<button type="button" role="option" aria-selected="' + (isSel ? 'true' : 'false') + '" data-cs-option="' + escHtml(o.value) + '" class="w-full min-h-[40px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs sm:text-sm transition-colors cursor-pointer text-right ' + rowCls + '">';
        row += '<span class="flex items-center gap-2 min-w-0 flex-1">';
        row += '<span class="truncate ' + labelCls + '">' + escHtml(o.label) + '</span>';
        if (o.isArchived) row += '<span class="text-[10px] font-bold text-red-500/85 shrink-0">مؤرشفة</span>';
        row += '</span>';
        row += '<span class="flex items-center gap-2 shrink-0">';
        if (o.count != null) row += '<span class="text-[11px] font-bold tabular-nums ' + (isSel ? 'text-primary' : 'text-text-muted') + '">' + enNum(o.count) + '</span>';
        if (isSel) row += icon('check', 'w-4 h-4 text-primary shrink-0');
        row += '</span></button>';
        return row;
      }).join('');
    }

    var menuHtml = '';
    if (isMobile) {
      menuHtml += '<div data-cs-backdrop class="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm animate-fadeIn" style="z-index:90"></div>';
      // أنماط inline لأن ملف Tailwind المدمج لا يحوي pointer-events-auto ولا max-w-sm، فكانت النقرات تمر إلى الخلفية
      menuHtml += '<div class="fixed inset-0 z-50 flex items-center justify-center p-4" style="pointer-events:none;z-index:95">';
      menuHtml += '<div data-cs-menu class="w-full bg-bg-surface border border-border-strong rounded-2xl p-4 flex flex-col shadow-2xl cs-pop-enter" style="pointer-events:auto;max-width:24rem;max-height:75vh" dir="rtl">';
      menuHtml += '<div class="flex items-center justify-between gap-2 mb-3 shrink-0">';
      menuHtml += '<div class="flex items-center gap-2 text-sm font-bold text-text-main">' + (cfg.iconName ? icon(cfg.iconName, 'w-4 h-4 text-primary') : '') + '<span>' + escHtml(cfg.label || 'اختر') + '</span></div>';
      menuHtml += '<button type="button" data-cs-close class="w-8 h-8 rounded-xl flex items-center justify-center text-text-muted hover:text-text-main hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer">' + icon('x', 'w-4 h-4') + '</button>';
      menuHtml += '</div>';
      if (isSearchable) {
        menuHtml += '<div class="relative mb-2.5 shrink-0"><span class="absolute inset-y-0 right-0 flex items-center pr-3 text-text-muted pointer-events-none">' + icon('search', 'w-4 h-4') + '</span><input type="text" data-cs-search class="w-full bg-bg-main text-text-main border border-border-strong rounded-xl pr-9 pl-3 py-2.5 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary" placeholder="' + escHtml(cfg.searchPlaceholder || 'ابحث في القائمة...') + '" /></div>';
      }
      menuHtml += '<div data-cs-list role="listbox" class="overflow-y-auto space-y-1 flex-1 pr-0.5">' + buildRowsHtml('') + '</div>';
      if (multi) menuHtml += _csMultiFooterHtml(draft.length);
      menuHtml += '</div></div>';
    } else {
      var rect = triggerEl.getBoundingClientRect();
      var menuW = Math.min(Math.max(rect.width, 240), 320, window.innerWidth - 24);
      var leftPos = rect.right - menuW;
      if (leftPos < 12) leftPos = 12;
      if (leftPos + menuW > window.innerWidth - 12) leftPos = window.innerWidth - menuW - 12;
      var spaceBelow = window.innerHeight - rect.bottom - 14;
      var spaceAbove = rect.top - 14;
      var openAbove = spaceBelow < 220 && spaceAbove > spaceBelow;
      var maxH = Math.min(340, Math.max(160, openAbove ? spaceAbove : spaceBelow));
      var posStyle = 'width:' + menuW + 'px;left:' + Math.round(leftPos) + 'px;max-height:' + Math.round(maxH) + 'px;' + (openAbove ? ('bottom:' + Math.round(window.innerHeight - rect.top + 6) + 'px;') : ('top:' + Math.round(rect.bottom + 6) + 'px;'));
      menuHtml += '<div data-cs-backdrop class="fixed inset-0 z-50" style="z-index:90"></div>';
      menuHtml += '<div data-cs-menu class="fixed z-50 bg-bg-surface border border-border-strong rounded-2xl p-2 shadow-2xl flex flex-col cs-pop-enter" style="z-index:95;' + posStyle + '" dir="rtl">';
      if (isSearchable) {
        menuHtml += '<div class="relative mb-1.5 shrink-0"><span class="absolute inset-y-0 right-0 flex items-center pr-2.5 text-text-muted pointer-events-none">' + icon('search', 'w-3.5 h-3.5') + '</span><input type="text" data-cs-search class="w-full bg-bg-main text-text-main border border-border-strong rounded-xl pr-8 pl-2.5 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary" placeholder="' + escHtml(cfg.searchPlaceholder || 'ابحث...') + '" /></div>';
      }
      menuHtml += '<div data-cs-list role="listbox" class="overflow-y-auto space-y-0.5 flex-1 pr-0.5">' + buildRowsHtml('') + '</div>';
      if (multi) menuHtml += _csMultiFooterHtml(draft.length);
      menuHtml += '</div>';
    }

    portal.innerHTML = menuHtml;
    _syncBodyScrollLock();
    var backdrop = portal.querySelector('[data-cs-backdrop]');
    if (backdrop) {
      backdrop.addEventListener('click', _closeCustomSelect);
      backdrop.addEventListener('touchmove', function(e) { e.preventDefault(); }, { passive: false });
    }
    var menuEl = portal.querySelector('[data-cs-menu]');
    if (menuEl) {
      menuEl.addEventListener('touchmove', function(e) {
        if (!e.target.closest('[data-cs-list]')) e.preventDefault();
      }, { passive: false });
    }
    var closeBtn = portal.querySelector('[data-cs-close]');
    if (closeBtn) closeBtn.addEventListener('click', _closeCustomSelect);

    function refreshMultiUi() {
      var listEl = portal.querySelector('[data-cs-list]');
      var searchEl = portal.querySelector('[data-cs-search]');
      if (listEl) listEl.innerHTML = buildRowsHtml(searchEl ? searchEl.value : '');
      var cnt = portal.querySelector('[data-cs-count]');
      if (cnt) cnt.textContent = 'مختار: ' + enNum(draft.length);
      bindOptionClicks();
    }
    function bindOptionClicks() {
      portal.querySelectorAll('[data-cs-option]').forEach(function(optBtn) {
        optBtn.addEventListener('click', function() {
          var val = this.getAttribute('data-cs-option');
          if (multi) {
            var at = draft.indexOf(val);
            if (at === -1) draft.push(val); else draft.splice(at, 1);
            refreshMultiUi();
            return;
          }
          var chosen = allOpts.find(function(o) { return o.value === val; });
          var handler = D._csHandlers[csId];
          _closeCustomSelect();
          if (handler) handler(val, chosen);
        });
      });
    }
    bindOptionClicks();
    if (multi) {
      var clearBtn = portal.querySelector('[data-cs-clear]');
      if (clearBtn) clearBtn.addEventListener('click', function() { draft = []; refreshMultiUi(); });
      var applyBtn = portal.querySelector('[data-cs-apply]');
      if (applyBtn) applyBtn.addEventListener('click', function() {
        var picked = draft.slice();
        _closeCustomSelect();
        var handler = D._csHandlers[csId];
        if (handler) handler(picked, null);
      });
    }

    var searchInp = portal.querySelector('[data-cs-search]');
    if (searchInp) {
      if (!isMobile) setTimeout(function() { searchInp.focus(); }, 20);
      searchInp.addEventListener('input', function() {
        var listEl = portal.querySelector('[data-cs-list]');
        if (listEl) {
          listEl.innerHTML = buildRowsHtml(this.value);
          bindOptionClicks();
        }
      });
    }
  }

  function _bindCustomSelects(handlers) {
    Object.assign(D._csHandlers, handlers || {});
    document.querySelectorAll('[data-cs-trigger]').forEach(function(btn) {
      if (btn._csBound) return; // لا يُربط الزر مرتين
      btn._csBound = true;
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        var csId = this.getAttribute('data-cs-trigger');
        _openCustomSelect(csId, this);
      });
    });
  }

  function _renderDashboardMain() {
    var mainEl = document.getElementById('dash-main');
    if (!mainEl) return;
    // المدير: زر (نشطة/مؤرشفة) في الشريط العلوي هو المصدر الوحيد، فنزامن الحالة المشتركة معه
    if (Auth.user && _isAdm(Auth.user) && D.repArchiveFilter !== D.archiveFilter) D.repArchiveFilter = D.archiveFilter;
    _saveUiState();
    var user = Auth.user;
    var isAdmin = user && _isAdm(user);
    var isFollower = user && user.role === 'follower';

    if (D.isLoading) {
      var sk = '<div class="space-y-4 animate-fadeIn">';
      sk += '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">';
      for (var si = 0; si < 4; si++) {
        sk += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3.5 shadow-sm space-y-2.5"><div class="flex justify-between items-center"><div class="h-3 w-14 rounded bg-black/10 dark:bg-white/10 animate-pulse"></div><div class="w-8 h-8 rounded-xl bg-black/10 dark:bg-white/10 animate-pulse"></div></div><div class="h-6 w-20 rounded bg-black/10 dark:bg-white/10 animate-pulse"></div></div>';
      }
      sk += '</div>';
      sk += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-4 shadow-sm space-y-3"><div class="h-10 w-full rounded-xl bg-black/5 dark:bg-white/5 animate-pulse"></div><div class="grid grid-cols-2 sm:grid-cols-4 gap-2">';
      for (var sj = 0; sj < 4; sj++) sk += '<div class="h-10 rounded-xl bg-black/5 dark:bg-white/5 animate-pulse"></div>';
      sk += '</div></div>';
      sk += '<div class="flex items-center justify-center gap-2 py-4 text-text-muted text-xs font-bold"><div class="animate-spin rounded-full h-4 w-4 border-b-2 border-primary"></div><span>جاري تحميل البيانات...</span></div>';
      sk += '</div>';
      mainEl.innerHTML = sk;
      return;
    }

    if (isAdmin) {
      mainEl.innerHTML = _renderAdminView();
    } else {
      mainEl.innerHTML = _renderRepFollowerView();
    }
    D._skipStatAnim = false;
    _bindMainEvents();
  }

  function renderDashboard() {
    var user = Auth.user;
    if (_isSupervisor(user) && D.adminTab !== 'users' && D.adminTab !== 'shipments' && D.adminTab !== 'qr') { D.adminTab = 'shipments'; try { localStorage.setItem('adminActiveTab', 'shipments'); } catch(e) {} }
    if (user && _isAdm(user) && !_isSupervisor(user) && (D.adminTab === 'calls' || D.adminTab === 'qr')) {
      D.adminShipSubTab = D.adminTab;
      D.adminTab = 'shipments';
      try { localStorage.setItem('adminActiveTab', 'shipments'); localStorage.setItem('adminShipSubTab', D.adminShipSubTab); } catch(e) {}
    }
    if (localStorage.getItem('adminArchiveFilter') === 'الكل') localStorage.removeItem('adminArchiveFilter');

    _restoreNotifHistory();
    D.isInitialNotif = true;

    if (D.pollInterval) clearInterval(D.pollInterval);
    if (D.notifPollInterval) clearInterval(D.notifPollInterval);

    _closeCustomSelect();
    var root_html = '<div class="min-h-screen bg-bg-main flex flex-col pb-20 transition-colors duration-200">';

    root_html += '<header id="app-header" class="bg-bg-surface border-b border-border-subtle sticky top-0 z-40 h-12 sm:h-14 px-2.5 sm:px-4 flex items-center shadow-sm transition-colors duration-200">';
    root_html += '<div class="max-w-5xl mx-auto w-full flex justify-between items-center gap-2">';
    root_html += '<div class="flex items-center gap-2 min-w-0"><div class="bg-primary/15 border border-primary/25 p-1.5 rounded-lg shrink-0">' + icon('truck', 'w-4 h-4 sm:w-5 sm:h-5 text-primary') + '</div><div class="min-w-0"><h1 class="font-extrabold text-text-main text-xs sm:text-base leading-tight truncate">' + escHtml(getPanelTitle(user && user.role)) + '</h1><p class="text-[10px] sm:text-xs text-text-muted truncate leading-tight">مرحباً، ' + escHtml(user.username) + '</p></div></div>';
    root_html += '<div class="flex items-center gap-1.5 sm:gap-2 shrink-0">';
    root_html += '<div class="relative notif-container"><button id="notif-btn" class="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl border border-border-subtle bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 text-text-main flex items-center justify-center transition-colors relative cursor-pointer" title="الإشعارات">' + icon('bell', 'w-4 h-4') + '<span id="notif-badge" class="hidden absolute -top-1 -right-1 bg-red-500 text-white text-[9px] font-extrabold min-w-[15px] h-[15px] rounded-full items-center justify-center px-1 tabular-nums" style="min-width:16px;height:16px;box-shadow:0 0 0 2px var(--bg-surface)">0</span></button><div id="notif-panel" class="hidden qqq-notif-panel fixed left-2 right-2 top-14 sm:absolute sm:left-0 sm:right-auto sm:top-full sm:mt-2 z-50" style="width:auto;max-width:calc(100vw - 16px);"></div></div>';
    root_html += '<button id="dash-refresh" class="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl border border-border-subtle bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 text-text-main flex items-center justify-center transition-colors cursor-pointer" title="تحديث البيانات">' + icon('refresh-cw', 'w-4 h-4') + '</button>';
    if (window.QQQDesk && QQQDesk.canOpen(user)) {
      root_html += '<button id="dash-desk" class="desk-only w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl border border-border-subtle bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 text-text-main items-center justify-center transition-colors cursor-pointer" title="تسكين الشحنات (نسخة الكمبيوتر)">' + icon('monitor', 'w-4 h-4 text-primary') + '</button>';
    }
    root_html += '<button id="dash-theme" class="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl border border-border-subtle bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 text-text-main flex items-center justify-center transition-colors cursor-pointer" title="' + (Theme.isDark ? 'الوضع العادي' : 'الوضع الليلي') + '">' + (Theme.isDark ? icon('sun', 'w-4 h-4 text-amber-400') : icon('moon', 'w-4 h-4 text-slate-700')) + '</button>';
    root_html += '<div class="relative user-menu-container"><button id="menu-btn" class="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl border border-border-subtle bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 text-text-main flex items-center justify-center transition-colors cursor-pointer" title="القائمة">' + icon('menu', 'w-4 h-4') + '</button>';
    root_html += '<div id="user-menu" class="hidden absolute left-0 top-full mt-2 w-56 bg-bg-surface border border-border-strong rounded-2xl shadow-xl z-50 overflow-hidden">';
    root_html += '<div data-menu-edit-account class="flex items-center gap-3 px-4 py-3 text-text-main hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer transition-colors text-sm font-bold">' + icon('user', 'w-5 h-5 text-primary') + ' تعديل الحساب</div>';
    root_html += '<div class="h-px bg-border-subtle mx-3"></div>';
    root_html += '<div data-menu-logout class="flex items-center gap-3 px-4 py-3 text-red-500 hover:bg-red-500/10 cursor-pointer transition-colors text-sm font-bold">' + icon('log-out', 'w-5 h-5') + ' تسجيل الخروج</div>';
    root_html += '</div></div>';
    root_html += '</div></div></header>';

    root_html += '<main class="flex-1 p-2 sm:p-4 max-w-5xl mx-auto w-full" id="dash-main"></main>';
    root_html += '</div>';

    root.innerHTML = root_html;
    _restoreFilters();
    _restoreAdminFilters();
    _renderDashboardMain();

    var _deskBtn = document.getElementById('dash-desk');
    if (_deskBtn) _deskBtn.addEventListener('click', function() { navigate('/desk'); });
    document.getElementById('dash-theme').addEventListener('click', function() {
      Theme.toggle();
      this.title = Theme.isDark ? 'الوضع العادي' : 'الوضع الليلي';
      this.innerHTML = Theme.isDark ? icon('sun', 'w-4 h-4 text-amber-400') : icon('moon', 'w-4 h-4 text-slate-700');
    });
    document.getElementById('dash-refresh').addEventListener('click', function() {
      var btn = document.getElementById('dash-refresh');
      if (btn) btn.classList.add('animate-spin', 'text-primary');
      Toast.info('جاري التحديث...');
      Promise.all([
        Auth.refreshCurrentUser(),
        (Auth.user && Auth.user.role === "follower") ? _followerRefresh(true) : _fetchShipments(true, (Auth.user && _isAdm(Auth.user)) ? _adminDailyForTab() : (D.filters.daily || 'الكل')),
        (Auth.user && _isAdm(Auth.user) && typeof _fetchUsers === 'function') ? _fetchUsers(true) : Promise.resolve()
      ]).then(function() {
        _checkNotifications(D.shipments);
        if (window.GpsTracker && GpsTracker.isMandatory() && !GpsTracker.isVerifiedActive()) {
          GpsTracker.requestMandatoryFix(true);
        }
        if (Auth.user && Auth.user.role === 'rep' && window.ShipmentAuditTracker) {
          return ShipmentAuditTracker.loadForCurrentDay(D.shipments).then(function(logs) { D.shipmentLogs = logs; });
        }
      }).then(function() {
        _renderDashboardMain();
        if (btn) btn.classList.remove('animate-spin', 'text-primary');
      }).catch(function() {
        if (btn) btn.classList.remove('animate-spin', 'text-primary');
      });
    });
    document.getElementById('dash-logout') && document.getElementById('dash-logout').addEventListener('click', function() { if (window.NativePush) NativePush.stop(); Auth.logout(); navigate('/login'); });
    document.getElementById('menu-btn').addEventListener('click', function(e) {
      e.stopPropagation();
      _closeCustomSelect();
      D.menuOpen = !D.menuOpen;
      document.getElementById('user-menu').classList.toggle('hidden', !D.menuOpen);
    });
    var menuNotif = document.querySelector('[data-menu-notif]');
    if (menuNotif) menuNotif.addEventListener('click', function() {
      D.menuOpen = false; document.getElementById('user-menu').classList.add('hidden');
      if (window.PwaPushManager) PwaPushManager.requestNotificationsAndPush();
    });
    var menuPwa = document.querySelector('[data-menu-pwa]');
    if (menuPwa) menuPwa.addEventListener('click', function() {
      D.menuOpen = false; document.getElementById('user-menu').classList.add('hidden');
      if (window.PwaPushManager) PwaPushManager.openPwaModal();
    });
    var menuEdit = document.querySelector('[data-menu-edit-account]');
    if (menuEdit) menuEdit.addEventListener('click', function() {
      D.menuOpen = false; document.getElementById('user-menu').classList.add('hidden');
      D.editPhone = Auth.user.phone || ''; D.editPass = ''; D.showEditAccount = true;
      _showEditAccountDialog();
    });
    var menuLogout = document.querySelector('[data-menu-logout]');
    if (menuLogout) menuLogout.addEventListener('click', function() { if (window.NativePush) NativePush.stop(); Auth.logout(); navigate('/login'); });
    document.getElementById('notif-btn').addEventListener('click', function(e) {
      e.stopPropagation();
      _closeCustomSelect();
      D.notifOpen = !D.notifOpen;
      _renderNotifPanel();
    });

    if (!window._dashGlobalEventsBound) {
      window._dashGlobalEventsBound = true;
      document.addEventListener('click', function(e) {
        if (D.notifOpen && !e.target.closest('.notif-container')) { D.notifOpen = false; _renderNotifPanel(); }
        if (D.menuOpen && !e.target.closest('.user-menu-container')) {
          D.menuOpen = false;
          var um = document.getElementById('user-menu');
          if (um) um.classList.add('hidden');
        }
      });
      document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') {
          if (D._csActiveId) _closeCustomSelect();
          if (D.notifOpen) { D.notifOpen = false; _renderNotifPanel(); }
        }
      });
      window.addEventListener('beforeunload', function() { localStorage.setItem('repScrollPos', String(window.scrollY)); });
    }

    var hasCachedData = _isAdm(user)
      ? (D.dailyOptions.length > 0 || D.usersList.length > 0)
      : (D.shipments.length > 0);
    var folFirstPage = (user.role === 'follower') ? { firstPage: function(rows) {
      if (D.isLoading) { D.shipments = D.shipments.filter(function(x) { return _isArchived(x); }).concat(rows); D.isLoading = false; _renderDashboardMain(); }
    } } : undefined;

    (async function() {
      if (hasCachedData) {
        D.isLoading = false;
        D._skipStatAnim = true;
        _renderDashboardMain();
        var savedScrollNow = localStorage.getItem('repScrollPos');
        if (savedScrollNow) window.scrollTo(0, parseInt(savedScrollNow, 10));
        if (_isAdm(user)) {
          await Promise.all([_fetchDailyOptions(), _fetchUsers(), _fetchShipments(true, _adminDailyForTab())]);
          if (!D.archiveStats) _fetchArchiveStats();
        } else {
          await (user.role === 'follower' ? _followerRefresh(true) : _fetchShipments(true, null));
        }
        _checkNotifications(D.shipments);
        D._skipStatAnim = true;
        _renderDashboardMain();
      } else {
        D.isLoading = true; _renderDashboardMain();
        if (_isAdm(user)) {
          await Promise.all([_fetchDailyOptions(), _fetchUsers(), _fetchShipments(false, _adminDailyForTab())]);
          if (!D.archiveStats) _fetchArchiveStats();
        } else {
          await (user.role === 'follower' ? _followerRefresh(false) : _fetchShipments(false, null));
        }
        _checkNotifications(D.shipments);
        _renderDashboardMain();
        var savedScroll = localStorage.getItem('repScrollPos');
        if (savedScroll) window.scrollTo(0, parseInt(savedScroll, 10));
      }
      if (user.role === 'follower' && D.repArchiveFilter === 'مؤرشفة') {
        _ensureFollowerArchivedShipments().then(function() { D._skipStatAnim = true; _renderDashboardMain(); });
      }
      _startPolling();
      if (window.PwaPushManager) PwaPushManager.syncBackgroundConfig();
      if (window.GpsTracker) GpsTracker.initAutoStartIfConsented();
      if (_isAdm(user) && (D.adminTab === 'calls' || (D.adminTab === 'shipments' && !_isSupervisor(user) && D.adminShipSubTab === 'calls'))) {
        D.callLogsLoading = true;
        CallTracker.fetchLogs().then(function(logs) { D.callLogs = logs; D.callLogsLoading = false; _renderAdminTabPanel(); });
      } else if (_isAdm(user) && D.adminTab === 'gps') {
        D.gpsLoading = true;
        GpsTracker.fetchAllLocations().then(function(locs) { D.gpsLocations = locs; D.gpsLoading = false; _renderAdminTabPanel(); });
      } else if (!_isAdm(user) && (user.role === 'sender' || user.role === 'follower') && D.repSubTab === 'calls' && window.CallTracker && _selectedDailyList().length > 0 && !D.callLogsLoaded) {
        D.callLogsLoading = true;
        _renderDashboardMain();
        var initSender = user.role === 'sender' ? (user.username || '') : '';
        CallTracker.fetchLogs({ senderName: initSender }).then(function(logs) { D.callLogs = logs; D.callLogsLoaded = true; D.callLogsLoading = false; _renderDashboardMain(); }, function() { D.callLogsLoading = false; _renderDashboardMain(); });
      }
    })();
  }

  function _renderAdminTabPanel() {
    var panel = document.getElementById('admin-tab-panel');
    if (!panel) { _renderDashboardMain(); return; }
    panel.classList.remove('animate-fadeIn');
    panel.innerHTML = _renderAdminTabContent();
    void panel.offsetWidth;
    panel.classList.add('animate-fadeIn');
    D._skipStatAnim = false;
    _bindAdminPanelEvents();
  }

  // المدير فقط: تبويب الشحنات له يوميته (D.filters.daily)، وتبويب الإحصائيات له يوميته (D.selectedDaily) — لا يؤثر أحدهما على الآخر.
  function _adminDailyForTab() { return D.selectedDailies.length ? D.selectedDailies.slice() : 'الكل'; }

  // الشريط الموحّد: يوميات متعددة لكل تبويبات المدير (تُحفظ في D.selectedDailies، ويُضبط D.filters.daily إن كانت يومية واحدة)
  function _setAdminDaily(val) {
    var arr = Array.isArray(val) ? val : [val];
    arr = arr.filter(function(d) { return d && d !== 'الكل'; });
    D.selectedDailies = arr;
    D.filters.daily = arr.length === 1 ? arr[0] : '';
    localStorage.setItem('adminDailyFilter', JSON.stringify(arr));
    _saveFilters();
    D._skipStatAnim = true;
    _fetchShipments(true, arr.length ? arr.slice() : 'الكل').then(function() { _renderDashboardMain(); });
  }

  // قراءة اليوميات المختارة للمدير (مصفوفة). القيمة القديمة النصية والفارغة تُقرأ كما يلزم.
  function _readAdminDailies() {
    var raw = null;
    try { raw = localStorage.getItem('adminDailyFilter'); } catch(e) {}
    if (!raw || raw === 'الكل') return [];
    try {
      var v = JSON.parse(raw);
      if (Array.isArray(v)) return v.filter(function(d) { return d && d !== 'الكل'; });
      return v && v !== 'الكل' ? [String(v)] : [];
    } catch(e) { return [raw]; }
  }

  function _setAdminArchive(mode) {
    D.archiveFilter = mode === 'مؤرشفة' ? 'مؤرشفة' : 'نشطة';
    D.repArchiveFilter = D.archiveFilter;
    D.selectedDailies = [];
    D.filters.daily = '';
    localStorage.setItem('adminArchiveFilter', D.archiveFilter);
    localStorage.setItem('adminDailyFilter', '[]');
    // إلغاء أي تحميل قيد التنفيذ حتى لا تتسرب الشحنات المؤرشفة إلى نشطة
    D._adminReq = (D._adminReq || 0) + 1;
    D.shipments = [];
    D._skipStatAnim = true;
    _renderDashboardMain();
  }

  function _bindAdminTabButtons() {
    document.querySelectorAll('[data-admin-tab]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var nextTab = this.getAttribute('data-admin-tab');
        if (D.adminTab === nextTab) return;
        var wasQr = (D.adminTab === 'qr') || (D.adminTab === 'shipments' && !_isSupervisor(Auth.user) && D.adminShipSubTab === 'qr');
        if (wasQr && window.QrScanner) window.QrScanner.stopCamera();
        if (D.adminTab === 'gps' && window.MapsTracker && window.MapsTracker._expanded) window.MapsTracker._setExpanded(false);
        D.adminTab = nextTab;
        localStorage.setItem('adminActiveTab', D.adminTab);
        document.querySelectorAll('[data-admin-tab]').forEach(function(b) {
          var active = b.getAttribute('data-admin-tab') === D.adminTab;
          b.className = 'flex-1 min-h-[38px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ' + (active ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main hover:bg-black/[0.03] dark:hover:bg-white/[0.04]');
        });
        var enteringCalls = (D.adminTab === 'calls') || (D.adminTab === 'shipments' && !_isSupervisor(Auth.user) && D.adminShipSubTab === 'calls');
        if (enteringCalls) {
          D.callLogsLoading = true;
          _renderAdminTabPanel();
          if (window.CallTracker) {
            CallTracker.fetchLogs().then(function(logs) { D.callLogs = logs; D.callLogsLoading = false; _renderAdminTabPanel(); });
          }
        } else if (D.adminTab === 'usage') {
          D.usageLoading = true;
          _renderAdminTabPanel();
          _fetchUsageStats().then(function() { if (D.adminTab === 'usage') _renderAdminTabPanel(); });
        } else if (D.adminTab === 'gps') {
          D.gpsLoading = true;
          _renderAdminTabPanel();
          if (window.GpsTracker) {
            GpsTracker.fetchAllLocations().then(function(locs) { D.gpsLocations = locs; D.gpsLoading = false; _renderAdminTabPanel(); });
          }
        } else {
          _renderAdminTabPanel();
          // تبويب الشحنات والإحصائيات يستخدمان بيانات محمّلة بيوميتهما: نعيد التحميل عند التبديل
          var enteringShipments = (D.adminTab === 'shipments' && (_isSupervisor(Auth.user) || D.adminShipSubTab === 'shipments')) || D.adminTab === 'stats';
          if (Auth.user && _isAdm(Auth.user) && enteringShipments) {
            // إعادة الرسم فقط إذا تغيّرت البيانات فعلاً (وإلا يحدث وميض في بطاقات الإحصائيات)
            var _sigBefore = _shipmentsSig();
            _fetchShipments(true, _adminDailyForTab()).then(function() {
              if (D.adminTab === nextTab && _shipmentsSig() !== _sigBefore) _renderAdminTabPanel();
            });
          }
        }
      });
    });
  }

  function _bindMainEvents() {
    var user = Auth.user;
    var isAdmin = user && _isAdm(user);

    if (isAdmin) {
      _bindAdminTabButtons();
      document.querySelectorAll('[data-admin-bar-archive]').forEach(function(b) {
        b.addEventListener('click', function() { _setAdminArchive(this.getAttribute('data-admin-bar-archive')); });
      });
      _bindAdminPanelEvents();
      _msBind({ id: 'admin-rep-multi', get: function() { return D.adminReps || []; }, set: function(arr) { D.adminReps = arr; _saveAdminFilters(); }, apply: function() { D._skipStatAnim = true; _renderDashboardMain(); } });
    } else {
      _bindRepEvents();
    }
  }

  function _bindAdminPanelEvents() {
      var _isSup = _isSupervisor(Auth.user);
      document.querySelectorAll('[data-admin-ship-subtab]').forEach(function(btn) {
        btn.addEventListener('click', function() {
          var nxt = this.getAttribute('data-admin-ship-subtab');
          if (!nxt || D.adminShipSubTab === nxt) return;
          if (D.adminShipSubTab === 'qr' && window.QrScanner) window.QrScanner.stopCamera();
          D.adminShipSubTab = nxt;
          try { localStorage.setItem('adminShipSubTab', nxt); } catch(e) {}
          if (nxt === 'calls') {
            D.callLogsLoading = true;
            _renderAdminTabPanel();
            if (window.CallTracker) {
              CallTracker.fetchLogs().then(function(logs) {
                D.callLogs = logs;
                D.callLogsLoading = false;
                if (D.adminTab === 'shipments' && D.adminShipSubTab === 'calls') _renderAdminTabPanel();
              });
            }
          } else if (nxt === 'shipments') {
            _renderAdminTabPanel();
            var _sb = _shipmentsSig();
            _fetchShipments(true, _adminDailyForTab()).then(function() {
              if (D.adminTab === 'shipments' && D.adminShipSubTab === 'shipments' && _shipmentsSig() !== _sb) _renderAdminTabPanel();
            });
          } else {
            _renderAdminTabPanel();
          }
        });
      });
      // المدير في تبويب الشحنات يستخدم عناصر لوحة المندوب (الفلاتر والبطاقات): نربطها هنا
      if (D.adminTab === 'shipments' && (_isSup || (D.adminShipSubTab || 'shipments') === 'shipments')) _bindRepEvents();
      if ((D.adminTab === 'qr' || (D.adminTab === 'shipments' && !_isSup && D.adminShipSubTab === 'qr')) && window.QrScanner) window.QrScanner.bindEvents();
      _closeCustomSelect();
      document.querySelectorAll('[data-usage-refresh]').forEach(function(b) {
        b.addEventListener('click', function() {
          D.usageLoading = true; _renderAdminTabPanel();
          _fetchUsageStats().then(function() { if (D.adminTab === 'usage') _renderAdminTabPanel(); });
        });
      });
      if (D.adminTab === 'usage' && typeof _bindAuditCleanEvents === 'function') _bindAuditCleanEvents();

      _bindCustomSelects({
        'admin-bar-daily': function(val) { _setAdminDaily(val); },
        'gps-rep': function(val) {
          MapsTracker.selectedRep = val || 'الكل';
          MapsTracker.selectedDay = '';
          MapsTracker._calMonth = '';
          MapsTracker._calOpen = false;
          _renderAdminTabPanel();
        },
        'courier-sort': function(val) {
          D.courierSortBy = val;
          D._skipStatAnim = true;
          _renderAdminTabPanel();
        },
        'form-role': function(val, opt) {
          D.formRole = val;
          D.formGpsRequired = (val === 'rep');
          var gpsChk = document.querySelector('[data-form-gps-required]');
          if (gpsChk) gpsChk.checked = D.formGpsRequired;
          var gpsWrap = document.querySelector('[data-form-gps-wrap]');
          if (gpsWrap) gpsWrap.style.display = val === 'rep' ? '' : 'none';
          var hidden = document.querySelector('[data-form-role]');
          if (hidden) hidden.value = val;
          var trig = document.querySelector('[data-cs-trigger="form-role"] span.truncate');
          if (trig && opt) trig.textContent = opt.label;
        },
        'archive-rep-day': function(val) {
          D._archiveRepDaySelected = val;
          if (!D._archiveEntityRawRows && !D._archiveEntityLoading) {
            _fetchArchiveEntityRows().then(function() { _renderAdminTabPanel(); });
          } else {
            _renderAdminTabPanel();
          }
        },
        'archive-sender-day': function(val) {
          D._archiveSenderDaySelected = val;
          if (!D._archiveEntityRawRows && !D._archiveEntityLoading) {
            _fetchArchiveEntityRows().then(function() { _renderAdminTabPanel(); });
          } else {
            _renderAdminTabPanel();
          }
        }
      });


      document.querySelectorAll('[data-status-filter]').forEach(function(el) {
        el.addEventListener('click', function() {
          var key = this.getAttribute('data-status-filter');
          D.courierStatusFilter = D.courierStatusFilter === key ? null : key;
          _saveAdminFilters();
          D._skipStatAnim = true;
          _renderAdminTabPanel();
        });
      });

      var clearBtn = document.querySelector('[data-clear-cfilter]');
      if (clearBtn) clearBtn.addEventListener('click', function(e) { e.stopPropagation(); D.courierStatusFilter = null; _saveAdminFilters(); D._skipStatAnim = true; _renderAdminTabPanel(); });

      var repSearch = document.querySelector('[data-admin-rep-search]');
      if (repSearch) { var _rST; repSearch.addEventListener('input', function() { var self = this; D.adminRepSearch = self.value; clearTimeout(_rST); _rST = setTimeout(function() { _saveAdminFilters(); D._skipStatAnim = true; _renderAdminTabPanel(); var el = document.querySelector('[data-admin-rep-search]'); if (el) { el.focus(); el.setSelectionRange(self.value.length, self.value.length); } }, 250); }); }

      document.querySelectorAll('[data-toggle-courier]').forEach(function(el) {
        el.addEventListener('click', function() {
          var name = this.getAttribute('data-toggle-courier');
          if (D.expandedCouriers.has(name)) D.expandedCouriers.delete(name); else D.expandedCouriers.add(name);
          D._skipStatAnim = true;
          _renderAdminTabPanel();
        });
      });
      document.querySelectorAll('[data-stats-breakdown]').forEach(function(el) {
        el.addEventListener('click', function() {
          var tab = this.getAttribute('data-stats-breakdown');
          if (!tab || D.statsBreakdownTab === tab) return;
          D.statsBreakdownTab = tab;
          D.statsBreakdownAll = false;
          D._skipStatAnim = true;
          _renderAdminTabPanel();
        });
      });
      var brMoreBtn = document.querySelector('[data-stats-breakdown-more]');
      if (brMoreBtn) brMoreBtn.addEventListener('click', function() {
        D.statsBreakdownAll = !D.statsBreakdownAll;
        D._skipStatAnim = true;
        _renderAdminTabPanel();
      });
      document.querySelectorAll('[data-stats-focus-courier]').forEach(function(el) {
        el.addEventListener('click', function() {
          var cname = this.getAttribute('data-stats-focus-courier');
          if (!cname) return;
          D.adminRepSearch = '';
          D.expandedCouriers.add(cname);
          D._skipStatAnim = true;
          _renderAdminTabPanel();
          setTimeout(function() {
            var target = Array.prototype.find.call(document.querySelectorAll('[data-courier-card]'), function(n) { return n.getAttribute('data-courier-card') === cname; });
            if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 80);
        });
      });
      document.querySelectorAll('[data-stats-goto-norep]').forEach(function(el) {
        el.addEventListener('click', function() {
          D.adminTab = 'shipments';
          D.adminShipSubTab = 'shipments';
          D.filterNoRep = true;
          D.filters.status = '';
          try { localStorage.setItem('adminActiveTab', 'shipments'); localStorage.setItem('adminShipSubTab', 'shipments'); } catch(e) {}
          document.querySelectorAll('[data-admin-tab]').forEach(function(b) {
            var active = b.getAttribute('data-admin-tab') === 'shipments';
            b.className = 'flex-1 min-h-[38px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ' + (active ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main hover:bg-black/[0.03] dark:hover:bg-white/[0.04]');
          });
          _renderAdminTabPanel();
        });
      });

      var showFormBtn = document.querySelector('[data-show-user-form]');
      if (showFormBtn) showFormBtn.addEventListener('click', function() { _resetUserForm(); _openUserModal(); });

      var usersSearch = document.querySelector('[data-users-search]');
      if (usersSearch) { var _uST; usersSearch.addEventListener('input', function() { var self = this; D.usersSearchQuery = self.value; clearTimeout(_uST); _uST = setTimeout(function() { _renderAdminTabPanel(); var el = document.querySelector('[data-users-search]'); if (el) { el.focus(); el.setSelectionRange(self.value.length, self.value.length); } }, 250); }); }

      document.querySelectorAll('[data-role-tab]').forEach(function(btn) {
        btn.addEventListener('click', function() { D.userRoleTab = this.getAttribute('data-role-tab'); _renderAdminTabPanel(); });
      });

      document.querySelectorAll('[data-toggle-approve]').forEach(function(btn) {
        btn.addEventListener('click', function() {
          var id = this.getAttribute('data-toggle-approve');
          var u = D.usersList.find(function(x) { return x.id === id; });
          if (u) _handleToggleApproved(u);
        });
      });
      document.querySelectorAll('[data-toggle-user-gps]').forEach(function(btn) {
        btn.addEventListener('click', function() {
          var id = this.getAttribute('data-toggle-user-gps');
          var u = D.usersList.find(function(x) { return x.id === id; });
          if (u && typeof _handleToggleUserGps === 'function') _handleToggleUserGps(u);
        });
      });
      document.querySelectorAll('[data-edit-user]').forEach(function(btn) {
        btn.addEventListener('click', function() {
          var id = this.getAttribute('data-edit-user');
          var u = D.usersList.find(function(x) { return x.id === id; });
          if (u) _startEditUser(u);
        });
      });
      document.querySelectorAll('[data-delete-user]').forEach(function(btn) {
        btn.addEventListener('click', function() {
          var id = this.getAttribute('data-delete-user');
          var name = this.getAttribute('data-username');
          _handleDeleteUser(id, name);
        });
      });

      if ((D.adminTab === 'calls' || (D.adminTab === 'shipments' && !_isSup && D.adminShipSubTab === 'calls')) && window.CallTracker) {
        _bindCallLogEvents(function() { _renderAdminTabPanel(); });
      }
      if (D.adminTab === 'gps' && window.MapsTracker && window.GpsTracker) {
        if (!D.gpsLoading) MapsTracker.mountMap(D.gpsLocations);
        var gpsRepSel = document.querySelector('[data-gps-rep-filter]');
        if (gpsRepSel) {
          gpsRepSel.addEventListener('change', function() {
            MapsTracker.selectedRep = this.value;
            MapsTracker.selectedDay = '';
            MapsTracker._calMonth = '';
            MapsTracker._calOpen = false;
            _renderAdminTabPanel();
          });
        }
        var gpsRef = document.querySelector('[data-gps-refresh]');
        if (gpsRef) {
          gpsRef.addEventListener('click', function() {
            D.gpsLoading = true;
            _renderAdminTabPanel();
            GpsTracker.fetchAllLocations().then(function(locs) { D.gpsLocations = locs; D.gpsLoading = false; _renderAdminTabPanel(); });
          });
        }
        document.querySelectorAll('[data-gps-focus-rep]').forEach(function(b) {
          b.addEventListener('click', function() {
            MapsTracker.selectedRep = this.getAttribute('data-gps-focus-rep');
            MapsTracker.selectedDay = '';
            MapsTracker._calMonth = '';
            MapsTracker._calOpen = false;
            _renderAdminTabPanel();
            setTimeout(function() {
              var card = document.getElementById('admin-gps-map-card');
              if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 60);
          });
        });
        if (typeof MapsTracker.bindPanelEvents === 'function') {
          MapsTracker.bindPanelEvents(function() { _renderAdminTabPanel(); });
        }
      }
    }

  function _bindCallLogEvents(rerenderFn) {
    if (!window.CallTracker) return;
    var cs = document.querySelector('[data-calllog-search]');
    if (cs) {
      var _clT;
      cs.addEventListener('input', function() {
        var val = this.value;
        CallTracker.filters.search = val;
        clearTimeout(_clT);
        _clT = setTimeout(function() {
          rerenderFn();
          var el = document.querySelector('[data-calllog-search]');
          if (el) { el.focus(); el.setSelectionRange(val.length, val.length); }
        }, 220);
      });
    }
    Object.assign(D._csHandlers, {
      'calllog-rep': function(val) { CallTracker.filters.rep = (val && val !== 'الكل') ? val : ''; rerenderFn(); },
      'calllog-actor': function(val) { CallTracker.filters.actor = val || 'all'; rerenderFn(); }
    });
    var cf = document.querySelector('[data-calllog-flag]');
    if (cf) cf.addEventListener('change', function() { CallTracker.filters.flag = this.value; rerenderFn(); });
    // عتبة «رد» (للمدير): زرّا + و − وحقل الرقم
    document.querySelectorAll('[data-calllog-thr-step]').forEach(function(b) {
      b.addEventListener('click', function() { CallTracker.setAnswerThreshold(CallTracker.getAnswerThreshold() + Number(this.getAttribute('data-calllog-thr-step'))); rerenderFn(); });
    });
    var cthr = document.querySelector('[data-calllog-thr-input]');
    if (cthr) cthr.addEventListener('change', function() { CallTracker.setAnswerThreshold(this.value); rerenderFn(); });
    // بطاقات الفلاتر: الضغط على البطاقة يفلتر، والضغط عليها مرة أخرى يلغي الفلتر
    document.querySelectorAll('[data-calllog-kpi]').forEach(function(b) {
      b.addEventListener('click', function() { var k = this.getAttribute('data-calllog-kpi'); CallTracker.filters.flag = (k === 'all' || CallTracker.filters.flag === k) ? 'all' : k; rerenderFn(); });
    });
    var cref = document.querySelector('[data-calllog-refresh]');
    if (cref) {
      cref.addEventListener('click', function() {
        D.callLogsLoading = true;
        rerenderFn();
        var sName = (Auth.user && Auth.user.role === 'sender') ? (Auth.user.username || '') : '';
        CallTracker.fetchLogs({ senderName: sName }).then(function(logs) {
          D.callLogs = logs;
          D.callLogsLoading = false;
          rerenderFn();
        });
      });
    }
    if (typeof CallTracker.bindDeleteEvents === 'function') {
      CallTracker.bindDeleteEvents(rerenderFn);
    }
  }

  // المدير: تُسجَّل المعالجات فقط، لأن نقرات القوائم تُربط مرة واحدة في _bindAdminPanelEvents (تفادياً للربط المزدوج)
  function _registerOrBindRepSelects(handlers) {
    if (Auth.user && _isAdm(Auth.user)) Object.assign(D._csHandlers, handlers || {});
    else _bindCustomSelects(handlers);
  }

  function _bindRepEvents() {
    _closeCustomSelect();

    document.querySelectorAll('[data-follower-stat]').forEach(function(el) {
      el.addEventListener('click', function() {
        var key = this.getAttribute('data-follower-stat');
        if (key === 'total') { D.filters = Object.assign({}, D.filters, { status: '', zone: '', sender: '', rep: '' }); D.filterNoRep = false; }
        else if (key === 'followup') { D.filters.status = D.filters.status === 'بحاجة لمتابعة' ? '' : 'بحاجة لمتابعة'; D.filterNoRep = false; }
        _saveFilters(); D._skipStatAnim = true; _renderDashboardMain();
      });
    });

    document.querySelectorAll('[data-grid-status]').forEach(function(el) {
      el.addEventListener('click', function() {
        var key = this.getAttribute('data-grid-status');
        if (key === 'noRep') { D.filterNoRep = !D.filterNoRep; D.filters.status = ''; }
        else { D.filters.status = D.filters.status === key ? '' : key; D.filterNoRep = false; }
        _saveFilters(); D._skipStatAnim = true; _renderDashboardMain();
      });
    });

    var searchEl = document.querySelector('[data-filter-search]');
    if (searchEl) { var _sST; searchEl.addEventListener('input', function() { var self = this; D.filters.search = self.value; _saveFilters(); clearTimeout(_sST); _sST = setTimeout(function() { D._skipStatAnim = true; _renderDashboardMain(); var el = document.querySelector('[data-filter-search]'); if (el) { el.focus(); el.setSelectionRange(self.value.length, self.value.length); } }, 250); }); }

    var toggleActions = document.querySelector('[data-toggle-actions]');
    if (toggleActions) toggleActions.addEventListener('click', function() { D.actionsHidden = !D.actionsHidden; localStorage.setItem('rep-actions-hidden', D.actionsHidden ? 'true' : 'false'); D._skipStatAnim = true; _renderDashboardMain(); });

    document.querySelectorAll('[data-global-archive]').forEach(function(b) {
      b.addEventListener('click', function() { _setGlobalArchive(this.getAttribute('data-global-archive')); });
    });
    var archiveFilter = document.querySelector('[data-filter-archive]');
    if (archiveFilter) archiveFilter.addEventListener('click', function() { D.repArchiveFilter = D.repArchiveFilter === 'نشطة' ? 'مؤرشفة' : 'نشطة'; localStorage.setItem('repArchiveFilter', D.repArchiveFilter); D.filters.daily = ''; _saveFilters(); _renderDashboardMain();
      if (D.repArchiveFilter === 'مؤرشفة' && Auth.user && Auth.user.role === 'follower' && !D._followerArchivedLoaded) {
        _ensureFollowerArchivedShipments().then(function() { D._skipStatAnim = true; _renderDashboardMain(); });
      }
    });

    var _reRender = function() { D._skipStatAnim = true; _renderDashboardMain(); };
    _msBind({ id: 'rep-zone-multi', get: _getSelectedZones, set: function(a) { D.filters.zones = a; D.filters.zone = ''; _saveFilters(); }, apply: _reRender });
    _msBind({ id: 'rep-rep-multi', get: _getSelectedReps, set: function(a) { D.filters.reps = a; D.filters.rep = ''; _saveFilters(); }, apply: _reRender });
    _msBind({ id: 'export-status-multi', get: _getExportStatuses, set: function(a) { D.exportStatuses = a; D.exportStatus = ''; }, apply: _reRender });
    _msBind({ id: 'call-status-multi', get: _getCallStatuses, set: function(a) { D.callStatuses = a; D.callStatus = ''; }, apply: _reRender });
    _msBind({ id: 'rep-sender-multi', get: _getSelectedSenders, set: function(a) { D.filters.senders = a; D.filters.sender = ''; _saveFilters(); }, apply: _reRender });

    var clearFiltersBtn = document.querySelector('[data-clear-rep-filters]');
    if (clearFiltersBtn) clearFiltersBtn.addEventListener('click', function() {
      D.filters.status = '';
      D.filters.zone = '';
      D.filters.zones = [];
      D.filters.sender = '';
      D.filters.senders = [];
      D.filters.rep = '';
      D.filters.reps = [];
      D.filters.search = '';
      D.filterNoRep = false;
      _saveFilters();
      D._skipStatAnim = true;
      _renderDashboardMain();
    });

    _registerOrBindRepSelects({
      'global-daily': function(val) { _setGlobalDaily(val); },
      'rep-daily': function(val) {
        D.filters.daily = val;
        _saveFilters();
        if (Auth.user && Auth.user.role === 'follower') { _followerSelectDaily(val); return; }
        _renderDashboardMain();
      },
      'rep-zone': function(val) {
        D.filters.zone = val;
        _saveFilters();
        D._skipStatAnim = true;
        _renderDashboardMain();
      },
      'rep-sender': function(val) {
        D.filters.sender = val;
        _saveFilters();
        D._skipStatAnim = true;
        _renderDashboardMain();
      },
      'rep-rep': function(val) {
        D.filters.rep = val;
        _saveFilters();
        D._skipStatAnim = true;
        _renderDashboardMain();
      },
      'audit-day': function(val) {
        if (!window.ShipmentAuditTracker) return;
        ShipmentAuditTracker.filters.day = val || 'all';
        ShipmentAuditTracker._delOpen = false;
        D._skipStatAnim = true;
        if (Auth.user && Auth.user.role === 'rep') {
          D.shipmentLogs = [];
          _renderDashboardMain();
          ShipmentAuditTracker.loadForCurrentDay(D.shipments).then(function(logs) {
            D.shipmentLogs = logs;
            D._skipStatAnim = true;
            _renderDashboardMain();
          });
          return;
        }
        _renderDashboardMain();
      },
      'audit-action': function(val) {
        if (!window.ShipmentAuditTracker) return;
        ShipmentAuditTracker.filters.action = val || 'all';
        D._skipStatAnim = true;
        _renderDashboardMain();
      },
      'call-status': function(val) {
        D.callStatus = val || '';
        D._skipStatAnim = true;
        _renderDashboardMain();
      },
      'call-daily': function(val) {
        D.callDaily = val || '';
        if (Auth.user && Auth.user.role === 'follower' && D.callDaily && D._followerLoadedDaily !== D.callDaily) _followerSelectDaily(D.callDaily);
        if (!D.callDaily || D.callLogsLoaded) { D._skipStatAnim = true; _renderDashboardMain(); return; }
        D.callLogsLoading = true;
        _renderDashboardMain();
        var sName = (Auth.user && Auth.user.role === 'sender') ? (Auth.user.username || '') : '';
        CallTracker.fetchLogs({ senderName: sName }).then(function(logs) {
          D.callLogs = logs;
          D.callLogsLoaded = true;
          D.callLogsLoading = false;
          _renderDashboardMain();
        });
      },
      'export-daily': function(val) {
        D.exportDaily = val || '';
        if (Auth.user && Auth.user.role === 'follower' && D.exportDaily && D._followerLoadedDaily !== D.exportDaily) _followerSelectDaily(D.exportDaily);
        D._skipStatAnim = true;
        _renderDashboardMain();
      },
      'export-status': function(val) {
        D.exportStatus = val || '';
        D._skipStatAnim = true;
        _renderDashboardMain();
      }
    });

    var showMore = document.querySelector('[data-show-more]');
    if (showMore) showMore.addEventListener('click', function() { D.displayLimit += 20; D._skipStatAnim = true; _renderDashboardMain(); });

    var callArchBtn = document.querySelector('[data-call-archive]');
    if (callArchBtn) {
      callArchBtn.addEventListener('click', function() {
        D.callArchive = D.callArchive === 'مؤرشفة' ? 'نشطة' : 'مؤرشفة';
        D.callDaily = '';
        D._skipStatAnim = true;
        _renderDashboardMain();
      });
    }

    document.querySelectorAll('[data-rep-subtab]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var nxt = this.getAttribute('data-rep-subtab');
        if (D.repSubTab === nxt) return;
        D.repSubTab = nxt;
        if (nxt === 'calls' && window.CallTracker) {
          var selCallDays = _selectedDailyList();
          if (selCallDays.length > 0 && !D.callLogsLoaded) {
            D.callLogsLoading = true;
            _renderDashboardMain();
            var tabSender = (Auth.user && Auth.user.role === 'sender') ? (Auth.user.username || '') : '';
            CallTracker.fetchLogs({ senderName: tabSender }).then(function(logs) {
              D.callLogs = logs;
              D.callLogsLoaded = true;
              D.callLogsLoading = false;
              if (D.repSubTab === 'calls') _renderDashboardMain();
            }, function() {
              D.callLogsLoading = false;
              if (D.repSubTab === 'calls') _renderDashboardMain();
            });
          } else {
            _renderDashboardMain();
          }
        } else if (nxt === 'updates' && window.ShipmentAuditTracker) {
          if (Auth.user && Auth.user.role === 'rep') {
            // المندوب: لا جلب للسجل قبل اختيار اليومية، فقط عدّادات التحديثات لكل يومية
            ShipmentAuditTracker.filters.day = 'all';
            ShipmentAuditTracker._delOpen = false;
            D.shipmentLogs = [];
            D.shipmentLogsLoading = false;
            _renderDashboardMain();
            ShipmentAuditTracker.loadDayCounts().then(function() { if (D.repSubTab === 'updates') _renderDashboardMain(); });
            return;
          }
          D.shipmentLogsLoading = true;
          _renderDashboardMain();
          ShipmentAuditTracker.fetchLogs(D.shipments).then(function(logs) {
            D.shipmentLogs = logs;
            D.shipmentLogsLoading = false;
            _renderDashboardMain();
          });
        } else if (nxt === 'export') {
          _renderDashboardMain();
          if (typeof _fetchSenderPhones === 'function' && !D.senderPhonesLoaded) {
            _fetchSenderPhones().then(function() {
              if (D.repSubTab === 'export') _renderDashboardMain();
            });
          }
        } else {
          _renderDashboardMain();
        }
      });
    });

    var gpsGateEnable = document.querySelector('[data-gps-gate-enable]');
    if (gpsGateEnable && window.GpsTracker) {
      gpsGateEnable.addEventListener('click', function() {
        GpsTracker.requestMandatoryFix(false);
      });
    }
    var gpsGateLogout = document.querySelector('[data-gps-gate-logout]');
    if (gpsGateLogout) {
      gpsGateLogout.addEventListener('click', function() { if (window.NativePush) NativePush.stop(); Auth.logout(); navigate('/login'); });
    }

    if (D.repSubTab === 'calls' && window.CallTracker) {
      _bindCallLogEvents(function() { D._skipStatAnim = true; _renderDashboardMain(); });
    }
    if (D.repSubTab === 'updates' && window.ShipmentAuditTracker) {
      _bindAuditLogEvents();
    }
    if (D.repSubTab === 'export' && typeof _bindFollowerExportEvents === 'function') {
      _bindFollowerExportEvents();
    }

    _bindCardEvents();
  }

  function _bindAuditLogEvents() {
    if (!window.ShipmentAuditTracker) return;
    document.querySelectorAll('[data-log-copy]').forEach(function(b) {
      b.addEventListener('click', function(e) { e.stopPropagation(); ShipmentAuditTracker.copyLog(this.getAttribute('data-log-copy')); });
    });
    var delOpen = document.querySelector('[data-audit-del-open]');
    if (delOpen) delOpen.addEventListener('click', function() { ShipmentAuditTracker._delOpen = true; D._skipStatAnim = true; _renderDashboardMain(); });
    var delCancel = document.querySelector('[data-audit-del-cancel]');
    if (delCancel) delCancel.addEventListener('click', function() { ShipmentAuditTracker._delOpen = false; D._skipStatAnim = true; _renderDashboardMain(); });
    var delConfirm = document.querySelector('[data-audit-del-confirm]');
    if (delConfirm) delConfirm.addEventListener('click', function() {
      var inp = document.querySelector('[data-audit-del-pass]');
      var pw = inp ? inp.value : '';
      if (!pw) { Toast.error('أدخل كلمة المرور للتأكيد'); return; }
      var day = ShipmentAuditTracker.filters.day;
      this.disabled = true;
      ShipmentAuditTracker.deleteRepDay(day, pw).then(function(n) {
        if (n > 0) Toast.success('تم حذف ' + n + ' سجل');
        else Toast.info('لم يُعثر على سجلات لهذه اليومية في قاعدة البيانات');
        ShipmentAuditTracker._delOpen = false;
        D.shipmentLogs = [];
        D._skipStatAnim = true;
        _renderDashboardMain();
        ShipmentAuditTracker.loadDayCounts().then(function() { if (D.repSubTab === 'updates') _renderDashboardMain(); });
      }).catch(function(e) {
        var msg = (e && e.message === 'bad-pass') ? 'كلمة المرور غير صحيحة'
          : (e && e.message === 'no-verify') ? 'تعذر التحقق من الحساب، سجّل الخروج ثم الدخول مرة أخرى'
          : (e && e.message === 'verify-failed') ? 'تعذر الاتصال للتحقق من كلمة المرور، حاول مرة أخرى'
          : ('تعذر الحذف' + (e && e.message ? ': ' + e.message : ''));
        Toast.error(msg);
        var b = document.querySelector('[data-audit-del-confirm]');
        if (b) b.disabled = false;
      });
    });
    var as = document.querySelector('[data-audit-search]');
    if (as) {
      var _auT;
      as.addEventListener('input', function() {
        var val = this.value;
        ShipmentAuditTracker.filters.search = val;
        clearTimeout(_auT);
        _auT = setTimeout(function() {
          D._skipStatAnim = true;
          _renderDashboardMain();
          var el = document.querySelector('[data-audit-search]');
          if (el) { el.focus(); el.setSelectionRange(val.length, val.length); }
        }, 220);
      });
    }
  }

  function _showDialog(title, content) {
    var container = _dialogBox();
    if (!container) return;
    container.innerHTML = _renderDialogOverlay(title, content);
    _syncBodyScrollLock();
    var overlay = container.querySelector('[data-dialog="overlay"]');
    overlay.addEventListener('click', function(e) { if (e.target === this) _closeDialog(); });
    overlay.addEventListener('touchmove', function(e) {
      if (!e.target.closest('[data-dialog="content"]')) e.preventDefault();
    }, { passive: false });
    container.querySelector('[data-dialog="close"]').addEventListener('click', _closeDialog);
  }

  function _closeDialog() {
    if (typeof _closeCustomSelect === 'function') _closeCustomSelect();
    var container = _dialogBox();
    if (container) container.innerHTML = '';
    _syncBodyScrollLock();
  }

  function _showEditAccountDialog() {
    var content = '<div class="text-right space-y-3">';
    content += '<div><label class="text-xs font-bold text-text-muted mb-1 block">الاسم</label><input type="text" value="' + escHtml(Auth.user.username || '') + '" readonly class="w-full p-2.5 rounded-xl border border-border-strong bg-bg-main text-text-main text-sm font-bold opacity-75 cursor-not-allowed focus:outline-none" /></div>';
    content += '<div><label class="text-xs font-bold text-text-muted mb-1 block">رقم الهاتف</label><input type="tel" dir="ltr" data-edit-phone value="' + escHtml(D.editPhone) + '" readonly class="w-full p-2.5 rounded-xl border border-border-strong bg-bg-main text-text-main text-sm font-bold text-right opacity-75 cursor-not-allowed focus:outline-none" /></div>';
    content += '<div><label class="text-xs font-bold text-text-muted mb-1 block">كلمة المرور القديمة</label><div class="relative"><input type="password" dir="ltr" data-edit-old-pass value="" class="w-full p-2.5 pl-10 rounded-xl border border-border-strong bg-bg-main text-text-main text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary" placeholder="أدخل كلمة المرور القديمة" /><button type="button" data-toggle-edit-pw="data-edit-old-pass" class="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main transition-colors cursor-pointer">' + icon('eye', 'w-4 h-4') + '</button></div></div>';
    content += '<div><label class="text-xs font-bold text-text-muted mb-1 block">كلمة المرور الجديدة</label><div class="relative"><input type="password" dir="ltr" data-edit-pass value="' + escHtml(D.editPass) + '" class="w-full p-2.5 pl-10 rounded-xl border border-border-strong bg-bg-main text-text-main text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary" placeholder="أدخل كلمة المرور الجديدة" /><button type="button" data-toggle-edit-pw="data-edit-pass" class="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main transition-colors cursor-pointer">' + icon('eye', 'w-4 h-4') + '</button></div></div>';
    content += '<div><label class="text-xs font-bold text-text-muted mb-1 block">تأكيد كلمة المرور الجديدة</label><div class="relative"><input type="password" dir="ltr" data-edit-confirm-pass value="" class="w-full p-2.5 pl-10 rounded-xl border border-border-strong bg-bg-main text-text-main text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary" placeholder="أعد إدخال كلمة المرور الجديدة" /><button type="button" data-toggle-edit-pw="data-edit-confirm-pass" class="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main transition-colors cursor-pointer">' + icon('eye', 'w-4 h-4') + '</button></div></div>';
    content += '</div>';
    content += '<div class="flex gap-2 mt-5">';
    content += '<button data-edit-cancel class="flex-1 bg-bg-main border border-border-strong text-text-muted font-bold py-2.5 rounded-xl text-sm cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors">الغاء</button>';
    content += '<button data-edit-save class="flex-1 bg-primary hover:bg-primary/90 text-white font-bold py-2.5 rounded-xl text-sm cursor-pointer transition-colors flex items-center justify-center gap-2">' + icon('save', 'w-4 h-4') + ' حفظ</button>';
    content += '</div>';
    _showDialog('تعديل الحساب', content);
    document.querySelectorAll('[data-toggle-edit-pw]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var targetAttr = this.getAttribute('data-toggle-edit-pw');
        var inp = document.querySelector('[' + targetAttr + ']');
        if (!inp) return;
        var isHidden = inp.type === 'password';
        inp.type = isHidden ? 'text' : 'password';
        this.innerHTML = isHidden ? icon('eye-off', 'w-4 h-4') : icon('eye', 'w-4 h-4');
      });
    });
    document.querySelector('[data-edit-cancel]').addEventListener('click', function() { D.showEditAccount = false; _closeDialog(); });
    document.querySelector('[data-edit-save]').addEventListener('click', async function() {
      var phoneEl = document.querySelector('[data-edit-phone]');
      var oldPassEl = document.querySelector('[data-edit-old-pass]');
      var passEl = document.querySelector('[data-edit-pass]');
      var confirmPassEl = document.querySelector('[data-edit-confirm-pass]');
  
      var oldPass = oldPassEl ? oldPassEl.value.trim() : '';
      var pass = passEl ? passEl.value.trim() : '';
      var confirmPass = confirmPassEl ? confirmPassEl.value.trim() : '';
      // الاسم والهاتف لا يتغيران من هنا: المسموح تغيير كلمة المرور فقط (القديمة ثم الجديدة ثم تأكيدها)
      var wantsPassChange = true;
      if (wantsPassChange) {
        if (!oldPass) { Toast.error('يرجى إدخال كلمة المرور القديمة'); return; }
        if (!pass) { Toast.error('يرجى إدخال كلمة المرور الجديدة'); return; }
        if (!confirmPass) { Toast.error('يرجى إدخال تأكيد كلمة المرور الجديدة'); return; }
        if (pass !== confirmPass) { Toast.error('كلمة المرور الجديدة وتأكيدها غير متطابقين'); return; }
        if (pass === oldPass) { Toast.error('كلمة المرور الجديدة يجب أن تختلف عن القديمة'); return; }
      }
      try {
        var tables = getTableNames();
        if (wantsPassChange) {
          // التحقق من كلمة المرور القديمة عبر Supabase Auth (جلسة منفصلة لا تمس الجلسة الحالية)
          var oldMatches = false;
          if (Auth.user.email && typeof getSupabaseConfig === 'function' && window.supabase) {
            var cfg = getSupabaseConfig();
            var verifier = window.supabase.createClient(cfg.url, cfg.key, {
              auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
            });
            var vRes = await verifier.auth.signInWithPassword({ email: Auth.user.email, password: oldPass });
            oldMatches = !vRes.error && !!(vRes.data && vRes.data.user);
          }
          if (!oldMatches) { Toast.error('كلمة المرور القديمة غير صحيحة'); return; }
          var sessRes = await supabaseClient.auth.getSession();
          if (!(sessRes && sessRes.data && sessRes.data.session)) { Toast.error('انتهت الجلسة، سجّل الدخول من جديد'); return; }
          var updAuthRes = await supabaseClient.auth.updateUser({ password: pass });
          if (updAuthRes.error) throw updAuthRes.error;
        }
        if (localStorage.getItem('courier_user')) localStorage.setItem('courier_user', JSON.stringify(Auth.user));
        if (sessionStorage.getItem('courier_user')) sessionStorage.setItem('courier_user', JSON.stringify(Auth.user));
        if (localStorage.getItem('loginPassword') !== null) localStorage.setItem('loginPassword', pass);
        Toast.success('تم تحديث الحساب بنجاح');
        D.showEditAccount = false;
        _closeDialog();
      } catch(e) { Toast.error('فشل التحديث: ' + (e.message || 'خطأ')); }
    });
  }
