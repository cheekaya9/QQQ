'use strict';

/* ================================================================
   SECTION 10b: PAGE — DASHBOARD (ADMIN)
   ================================================================ */

  var _dailySummaryCache = { data: null, timestamp: 0 };
  var _DAILY_SUMMARY_CACHE_TTL = 60000;

  function _isDelivered(status) {
    if (!status) return false;
    return PAID_STATUSES.indexOf(normalizeStatusName(status)) !== -1;
  }

  function _resetUserForm() {
    D.formUsername = ''; D.formPhone = ''; D.formEmail = ''; D.formPassword = '';
    D.formRole = 'rep'; D.formApproved = true; D.formGpsRequired = true; D.editingUser = null; D.showUserForm = false;
  }

  // يومية قد تحوي شحنات نشطة ومؤرشفة معاً: تظهر في القائمتين، وكل قائمة تعرض عدد شحناتها فقط
  function _applyAdminDailySummary(activeCnt, archCnt) {
    var activeSet = new Set(), archSet = new Set(), all = new Set();
    Object.keys(activeCnt).forEach(function(d) { all.add(d); if (activeCnt[d] > 0) activeSet.add(d); });
    Object.keys(archCnt).forEach(function(d) { all.add(d); if (archCnt[d] > 0) archSet.add(d); });
    D.adminActiveCounts = activeCnt;
    D.adminArchCounts = archCnt;
    D.activeDailies = activeSet;
    D.archivedDailies = archSet;
    D.adminDailyCounts = {};
    all.forEach(function(d) { D.adminDailyCounts[d] = (activeCnt[d] || 0) + (archCnt[d] || 0); });
    var sorted = Array.from(all).sort(function(a, b) {
      var aA = archSet.has(a) && !activeSet.has(a) ? 1 : 0, bA = archSet.has(b) && !activeSet.has(b) ? 1 : 0;
      if (aA !== bA) return aA - bA;
      var dA = a.match(/(\d+)-(\d+)/), dB = b.match(/(\d+)-(\d+)/);
      if (dA && dB) return (parseInt(dB[2]) * 100 + parseInt(dB[1])) - (parseInt(dA[2]) * 100 + parseInt(dA[1]));
      return _dailyToSortVal(b) - _dailyToSortVal(a);
    });
    D.dailyOptions = sorted;
    return sorted;
  }

  async function _fetchDailyOptions() {
    var user = Auth.user;
    if (!user || !_isAdm(user)) return;
    var now = Date.now();
    if (_dailySummaryCache.data && (now - _dailySummaryCache.timestamp) < _DAILY_SUMMARY_CACHE_TTL) {
      _applyAdminDailySummary(_dailySummaryCache.data.activeCnt, _dailySummaryCache.data.archCnt);
      return;
    }
    try {
      var result = await supabaseClient.rpc('get_daily_summary');
      if (result.error || !result.data) {
        await _fetchDailyOptionsLegacy();
        return;
      }
      var activeCnt = {}, archCnt = {};
      result.data.forEach(function(row) {
        var d = (row['اليومية'] || '').trim();
        if (!d) return;
        var total = Number(row.total) || 0;
        var a = (row.active_count !== undefined && row.active_count !== null) ? Number(row.active_count) || 0 : (row.is_archived ? 0 : total);
        var z = (row.archived_count !== undefined && row.archived_count !== null) ? Number(row.archived_count) || 0 : (row.is_archived ? total : 0);
        activeCnt[d] = (activeCnt[d] || 0) + a;
        archCnt[d] = (archCnt[d] || 0) + z;
      });
      _applyAdminDailySummary(activeCnt, archCnt);
      _dailySummaryCache = { data: { activeCnt: activeCnt, archCnt: archCnt }, timestamp: now };
    } catch(e) {
      console.error('RPC get_daily_summary failed, falling back to legacy', e);
      await _fetchDailyOptionsLegacy();
    }
  }

  async function _fetchDailyOptionsLegacy() {
    try {
      var tables = getTableNames();
      var pageSize = 1000;
      var activeCnt = {}, archCnt = {};
      for (var start = 0; ; start += pageSize) {
        var result = await supabaseClient.from(tables.invoices).select('اليومية, ارشيف').not('اليومية', 'is', null).range(start, start + pageSize - 1);
        if (!result.data || result.data.length === 0) break;
        result.data.forEach(function(r) {
          var d = (r['اليومية'] || '').trim();
          if (!d) return;
          var v = r['ارشيف'];
          var isArch = v === true || v === 'true' || v === '1' || (String(v).trim() !== '' && String(v).trim() !== 'false' && String(v).trim() !== '0');
          if (isArch) archCnt[d] = (archCnt[d] || 0) + 1;
          else activeCnt[d] = (activeCnt[d] || 0) + 1;
        });
        if (result.data.length < pageSize) break;
      }
      _applyAdminDailySummary(activeCnt, archCnt);
    } catch(e) { console.error('Failed to fetch daily options', e); }
  }

  function _syncAdminPendingUserNotifications(users, isPoll) {
    var user = Auth.user;
    if (!user || !_isAdm(user)) return;
    var pending = (users || []).filter(function(u) { return u && u.approved === false; });
    var snapKey = 'adminPendingUsers_' + (user.id || user.username || 'admin');
    var saved = localStorage.getItem(snapKey);
    var prevIds = [];
    if (saved) {
      try { prevIds = JSON.parse(saved) || []; } catch(e) { prevIds = []; }
    }
    var havePrev = saved !== null;
    var prevMap = {};
    prevIds.forEach(function(id) { prevMap[String(id)] = true; });
    var pendingIds = [];
    var now = new Date();
    var timeStr = enNum(now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }));
    var pendingNotifs = [];
    var newArrivals = [];
    pending.forEach(function(u) {
      var uid = String(u.id);
      pendingIds.push(uid);
      var uname = u.username || u.phone || 'مستخدم جديد';
      var desc = (u.phone ? ('هاتف: ' + u.phone + ' • ') : '') + 'بانتظار موافقة الإدارة';
      var notifObj = {
        id: 'pending-user-' + uid,
        title: 'طلب تفعيل حساب: ' + uname,
        desc: desc,
        adminTab: 'users'
      };
      pendingNotifs.push(notifObj);
      if (havePrev && !prevMap[uid]) newArrivals.push(notifObj);
    });
    var others = (D.notifications || []).filter(function(n) {
      return !n || String(n.id || '').indexOf('pending-user-') !== 0;
    });
    D.notifications = pendingNotifs.concat(others).slice(0, 50);
    localStorage.setItem(snapKey, JSON.stringify(pendingIds));
    if ((isPoll || havePrev) && newArrivals.length > 0 && window.PwaPushManager) {
      PwaPushManager.notifyOS(newArrivals[0].title, newArrivals[0].desc + ' • ' + timeStr, 'admin-pending-' + Date.now());
    }
    if (typeof _renderNotifPanel === 'function') _renderNotifPanel();
  }

  async function _fetchUsers(silent) {
    var user = Auth.user;
    if (!user || !_isAdm(user)) return;
    if (!silent) D.isUsersLoading = true;
    try {
      var tables = getTableNames();
      var result = await supabaseClient.from(tables.users).select('id,auth_id,username,phone,email,role,approved,tracking_enabled,parent_id,created_at,last_seen').order('created_at', { ascending: false });
      if (result.error) { if (!silent) Toast.error('حدث خطأ أثناء جلب حسابات المناديب'); }
      else {
        D.usersList = result.data || [];
        _syncAdminPendingUserNotifications(D.usersList, !!silent);
      }
    } catch(e) { if (!silent) Toast.error('أخفق الاتصال بالخادم لجلب المناديب'); }
    finally { if (!silent) D.isUsersLoading = false; }
  }

  async function _handleSaveUser(e) {
    e.preventDefault();
    if (!D.formUsername.trim() || !D.formPhone.trim()) { Toast.error('يرجى إدخال الاسم ورقم الموبايل'); return; }
    if (D.formEmail.trim() && !D.formEmail.includes('@')) { Toast.error('يرجى إدخال بريد إلكتروني صحيح'); return; }
    if (!D.editingUser && !D.formPassword) { Toast.error('يرجى تعيين كلمة مرور للحساب الجديد'); return; }
    try {
      D.isUsersLoading = true; _renderDashboardMain();
      var gpsReq = D.formRole === 'rep' ? !!D.formGpsRequired : false;
      if (D.editingUser) {
        var upd = { action: 'update', id: D.editingUser.id, username: D.formUsername.trim(), phone: D.formPhone.trim(), role: D.formRole, approved: D.formApproved };
        if (D.formPassword.trim()) upd.password = D.formPassword.trim();
        await callAdminUsers(upd);
        if (D.formRole === 'rep' && !_isSupervisor(Auth.user)) await callAdminUsers({ action: 'gps', id: D.editingUser.id, enabled: gpsReq });
        Toast.success('تم تعديل حساب المندوب بنجاح');
      } else {
        var created = await callAdminUsers({ action: 'create', username: D.formUsername.trim(), phone: D.formPhone.trim(), password: D.formPassword.trim(), role: D.formRole, approved: D.formApproved });
        if (D.formRole === 'rep' && !gpsReq && !_isSupervisor(Auth.user) && created && created.id) await callAdminUsers({ action: 'gps', id: created.id, enabled: false });
        Toast.success('تم إنشاء حساب المندوب الجديد بنجاح');
      }
      _resetUserForm();
      _closeDialog();
      await _fetchUsers();
      _renderDashboardMain();
    } catch(e) { Toast.error('فشلت العملية: ' + (e.message || 'خطأ غير معروف')); }
    finally { D.isUsersLoading = false; }
  }

  async function _handleDeleteUser(userId, username) {
    if (!confirm('هل أنت متأكد من حذف حساب المندوب "' + username + '" نهائياً؟')) return;
    try {
      D.isUsersLoading = true; _renderDashboardMain();
      await callAdminUsers({ action: 'delete', id: userId });
      Toast.success('تم حذف حساب المندوب بنجاح');
      await _fetchUsers();
      _renderDashboardMain();
    } catch(e) { Toast.error('حدث خطأ أثناء الحذف: ' + (e.message || '')); }
    finally { D.isUsersLoading = false; }
  }

  async function _handleToggleApproved(u) {
    var newVal = !u.approved;
    D.usersList = D.usersList.map(function(x) { return x.id === u.id ? Object.assign({}, x, { approved: newVal }) : x; });
    _syncAdminPendingUserNotifications(D.usersList, false);
    _renderDashboardMain();
    try {
      await callAdminUsers({ action: 'approve', id: u.id, approved: newVal });
      Toast.success(newVal ? 'تم تفعيل الحساب بنجاح' : 'تم إيقاف الحساب بنجاح');
    } catch(e) {
      Toast.error('فشل تغيير حالة الحساب: ' + (e.message || ''));
      D.usersList = D.usersList.map(function(x) { return x.id === u.id ? Object.assign({}, x, { approved: !newVal }) : x; });
      _syncAdminPendingUserNotifications(D.usersList, false);
      _renderDashboardMain();
    }
  }

  async function _handleToggleUserGps(u) {
    var newVal = !(u.tracking_enabled === true);
    D.usersList = D.usersList.map(function(x) { return x.id === u.id ? Object.assign({}, x, { tracking_enabled: newVal }) : x; });
    _renderDashboardMain();
    try {
      await callAdminUsers({ action: 'gps', id: u.id, enabled: newVal });
      Toast.success(newVal ? ('تم إجبار تفعيل GPS لحساب ' + (u.username || '')) : ('تم تجاهل إلزام GPS لحساب ' + (u.username || '')));
    } catch(e) {
      Toast.error('فشل تغيير إعداد GPS: ' + (e.message || ''));
      D.usersList = D.usersList.map(function(x) { return x.id === u.id ? Object.assign({}, x, { tracking_enabled: !newVal }) : x; });
      _renderDashboardMain();
    }
  }

  function _userModalHtml() {
    var h = '';
      h += '<form data-user-form class="space-y-4">';
      h += '<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">';
      h += '<div><label class="block text-xs font-bold text-text-muted mb-1">اسم المندوب (الكامل)</label><div class="relative"><span class="absolute inset-y-0 right-0 flex items-center pr-3 text-text-muted pointer-events-none">' + icon('users', 'w-4 h-4') + '</span><input type="text" data-form-username value="' + escHtml(D.formUsername) + '"' + (D.editingUser ? ' readonly title="لا يمكن تغيير اسم الحساب"' : '') + ' class="w-full bg-bg-main text-sm text-text-main border border-border-strong rounded-xl pr-10 pl-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all' + (D.editingUser ? ' opacity-60 cursor-not-allowed' : '') + '" placeholder="أحمد علي محمد" required /></div></div>';
      h += '<div><label class="block text-xs font-bold text-text-muted mb-1">رقم الموبايل</label><div class="relative"><span class="absolute inset-y-0 right-0 flex items-center pr-3 text-text-muted pointer-events-none">' + icon('phone', 'w-4 h-4') + '</span><input type="tel" dir="ltr" data-form-phone value="' + escHtml(D.formPhone) + '" class="w-full bg-bg-main text-sm text-text-main border border-border-strong rounded-xl pr-10 pl-3 py-2.5 text-right focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all" placeholder="01xxxxxxxxx" required /></div></div>';
      h += '<div><label class="block text-xs font-bold text-text-muted mb-1">' + (D.editingUser ? 'كلمة المرور الجديدة (اتركه فارغاً بعدم التعديل)' : 'كلمة المرور') + '</label><div class="relative"><span class="absolute inset-y-0 right-0 flex items-center pr-3 text-text-muted pointer-events-none">' + icon('lock', 'w-4 h-4') + '</span><input type="password" dir="ltr" data-form-password value="' + escHtml(D.formPassword) + '" class="w-full bg-bg-main text-sm text-text-main border border-border-strong rounded-xl pr-10 pl-10 py-2.5 text-right focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all" placeholder="' + (D.editingUser ? 'بلا تغيير' : '••••••••') + '"' + (!D.editingUser ? ' required' : '') + ' /><button type="button" data-toggle-user-form-pw class="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main transition-colors cursor-pointer">' + icon('eye', 'w-4 h-4') + '</button></div></div>';
      h += '<div><label class="block text-xs font-bold text-text-muted mb-1">صلاحية الحساب</label>' + _renderCustomSelect({
        id: 'form-role',
        label: 'صلاحية الحساب',
        iconName: 'shield',
        value: D.formRole,
        variant: 'field',
        searchable: false,
        hiddenInputAttr: 'data-form-role',
        options: [
          { value: 'rep', label: 'مندوب توصيل (rep)' },
          { value: 'follower', label: 'متابعة (follower)' },
          { value: 'sender', label: 'راسل / عميل (sender)' },
          { value: 'manager', label: 'مدير المشروع (manager)' },
          { value: 'admin', label: 'المدير العام (admin)' }
        ].filter(function(o) { return (!_isSupervisor(Auth.user) || o.value === 'rep') && (o.value !== 'admin' || Auth.user.role === 'admin'); })
      }) + '</div>';
      h += '<div class="flex flex-col justify-center gap-2 pt-2 sm:pt-5"><label class="flex items-center gap-2 cursor-pointer select-none"><input type="checkbox" data-form-approved' + (D.formApproved ? ' checked' : '') + ' class="w-4 h-4 rounded border-border-strong text-primary bg-bg-main focus:ring-primary" /><span class="text-xs font-bold text-text-main">تفعيل الحساب مباشرة</span></label><label data-form-gps-wrap class="flex items-center gap-2 cursor-pointer select-none" style="' + (D.formRole === 'rep' && !_isSupervisor(Auth.user) ? '' : 'display:none') + '"><input type="checkbox" data-form-gps-required' + (D.formGpsRequired ? ' checked' : '') + ' class="w-4 h-4 rounded border-border-strong text-emerald-500 bg-bg-main focus:ring-emerald-500" /><span class="text-xs font-bold text-text-main">إجبار المندوب على تفعيل GPS لفتح الشحنات</span></label></div>';
      h += '</div>';
      if (D.editingUser) {
        var _isAp = D.editingUser.approved !== false;
        h += '<div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border-subtle">';
        h += '<button type="button" data-modal-toggle-approve="' + escHtml(D.editingUser.id) + '" class="bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-bold py-2 px-3 rounded-xl text-xs transition-all cursor-pointer">' + (_isAp ? 'إيقاف الحساب' : 'تفعيل الحساب') + '</button>';
        h += '<button type="button" data-modal-delete-user="' + escHtml(D.editingUser.id) + '" data-username="' + escHtml(D.editingUser.username || '') + '" class="bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/30 font-bold py-2 px-3 rounded-xl text-xs transition-all cursor-pointer">حذف الحساب</button>';
        h += '</div>';
      }
      h += '<div class="flex justify-end gap-2 pt-2"><button type="button" data-cancel-user-form class="bg-bg-main border border-border-strong hover:bg-black/5 dark:hover:bg-white/5 text-text-main font-bold py-2 px-4 rounded-xl text-xs transition-all cursor-pointer">الغاء</button><button type="submit" class="bg-primary hover:bg-primary-hover text-white font-bold py-2 px-5 rounded-xl text-xs transition-all shadow-sm cursor-pointer">' + (D.editingUser ? 'تحديث البيانات' : 'إنشاء الحساب') + '</button></div>';
      h += '</form>';
    return h;
  }

  function _openUserModal() {
    _showDialog(D.editingUser ? (_isSupervisor(Auth.user) ? 'تعديل مندوب: ' : 'تعديل حساب: ') + (D.editingUser.username || '') : (_isSupervisor(Auth.user) ? 'إضافة مندوب جديد' : 'إنشاء حساب جديد'), _userModalHtml());
    _bindUserModalEvents();
  }

  function _closeUserModal() {
    _resetUserForm();
    _closeDialog();
  }

  function _bindUserModalEvents() {
    var box = _dialogBox();
    if (!box) return;
    box.querySelectorAll('[data-cs-trigger]').forEach(function(btn) {
      btn.addEventListener('click', function(e) { e.stopPropagation(); _openCustomSelect(this.getAttribute('data-cs-trigger'), this); });
    });
      document.querySelectorAll('[data-cancel-user-form]').forEach(function(b) { b.addEventListener('click', function() { _closeUserModal(); }); });

      var toggleUserFormPw = document.querySelector('[data-toggle-user-form-pw]');
      if (toggleUserFormPw) {
        toggleUserFormPw.addEventListener('click', function() {
          var pwInp = document.querySelector('[data-form-password]');
          if (!pwInp) return;
          var isHidden = pwInp.type === 'password';
          pwInp.type = isHidden ? 'text' : 'password';
          this.innerHTML = isHidden ? icon('eye-off', 'w-4 h-4') : icon('eye', 'w-4 h-4');
        });
      }

      var userForm = document.querySelector('[data-user-form]');
      if (userForm) {
        userForm.addEventListener('submit', function(e) {
          e.preventDefault();
          var uEl = document.querySelector('[data-form-username]');
          var pEl = document.querySelector('[data-form-phone]');
          var eEl = document.querySelector('[data-form-email]');
          var pwEl = document.querySelector('[data-form-password]');
          var rEl = document.querySelector('[data-form-role]');
          var aEl = document.querySelector('[data-form-approved]');
          var gEl = document.querySelector('[data-form-gps-required]');
          D.formUsername = uEl ? uEl.value : '';
          D.formPhone = pEl ? pEl.value : '';
          D.formEmail = eEl ? eEl.value : '';
          D.formPassword = pwEl ? pwEl.value : '';
          D.formRole = rEl ? rEl.value : D.formRole;
          D.formApproved = aEl ? aEl.checked : true;
          D.formGpsRequired = gEl ? gEl.checked : (D.formRole === 'rep');
          _handleSaveUser(e);
        });
      }

    var mTog = box.querySelector('[data-modal-toggle-approve]');
    if (mTog) mTog.addEventListener('click', function() {
      var u = D.editingUser; if (!u) return;
      var cur = D.usersList.find(function(x) { return x.id === u.id; }) || u;
      _closeUserModal(); _handleToggleApproved(cur);
    });
    var mDel = box.querySelector('[data-modal-delete-user]');
    if (mDel) mDel.addEventListener('click', function() {
      var u = D.editingUser; if (!u) return;
      var id = u.id, nm = u.username || '';
      _closeUserModal(); _handleDeleteUser(id, nm);
    });
  }

  function _startEditUser(u) {
    D.editingUser = u;
    D.formUsername = u.username || '';
    D.formPhone = u.phone || '';
    D.formEmail = u.email || '';
    D.formPassword = '';
    D.formRole = u.role || 'rep';
    D.formApproved = u.approved !== false;
    D.formGpsRequired = u.tracking_enabled === true;
    D.showUserForm = true;
    _openUserModal();
  }

  function _renderAdminCallLogs() {
    if (D.callLogsLoading) {
      return '<div class="text-center py-8"><div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div><p class="text-xs text-text-muted">جاري تحميل سجل المكالمات...</p></div>';
    }
    // لا تُعرض أي سجلات قبل اختيار اليومية من الشريط العلوي
    var days = D.selectedDailies || [];
    if (!days.length) {
      return '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-8 text-center text-xs text-text-muted font-bold shadow-sm">اختر اليومية لعرض سجل المكالمات</div>';
    }
    // سجلات اليومية المختارة فقط: بالتاريخ المسجل في السجل، أو بشحنات اليومية المحمّلة
    var ids = {}, codes = {};
    (D.shipments || []).forEach(function(s) {
      if (days.indexOf(String(s['اليومية'] || '').trim()) === -1) return;
      ids[String(s.id || s.m || '')] = 1;
      var cc = String(s['كود الشحنة'] || '').trim();
      if (cc) codes[cc] = 1;
    });
    var list = (D.callLogs || []).filter(function(l) {
      if (days.indexOf(String(l.daily || '').trim()) !== -1) return true;
      return !!ids[String(l.shipment_id || '').trim()] || !!codes[String(l.shipment_code || '').trim()];
    });
    return window.CallTracker ? CallTracker.renderLogsPanelHtml(list) : '';
  }

  function _renderAdminGps() {
    if (D.gpsLoading) {
      return '<div class="text-center py-8"><div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div><p class="text-xs text-text-muted">جاري جلب مواقع المناديب...</p></div>';
    }
    return window.MapsTracker ? MapsTracker.renderAdminGpsSectionHtml(D.gpsLocations) : '';
  }

  async function _fetchUsageStats() {
    D.usageLoading = true;
    try {
      var r = await supabaseClient.rpc('admin_usage_stats');
      if (r.error) { D.usageStats = null; D.usageError = r.error.message || 'خطأ'; }
      else { D.usageStats = r.data; D.usageError = ''; }
      if (!r.error) { try { await _fetchAuditDailies(); } catch (e2) {} }
    } catch(e) { D.usageStats = null; D.usageError = 'تعذر الاتصال'; }
    D.usageLoading = false;
  }

  function _fmtBytes(b) {
    b = Number(b) || 0;
    if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB';
    return Math.round(b / 1024) + ' KB';
  }

  // ---------- تنظيف سجل التحديثات (للمدير فقط) ----------
  function _acState() {
    if (!D.auditClean) D.auditClean = { mode: 'daily', daily: '', days: 30, count: null, dailies: null, busy: false, pass: '' };
    return D.auditClean;
  }

  async function _fetchAuditDailies() {
    var st = _acState();
    try {
      var r = await supabaseClient.rpc('admin_audit_dailies');
      st.dailies = (r && !r.error && Array.isArray(r.data)) ? r.data : [];
      var has = st.dailies.some(function(x) { return x.daily === st.daily; });
      if (!has) st.daily = st.dailies.length ? st.dailies[0].daily : '';
    } catch (e) { st.dailies = []; }
  }

  function _renderAuditCleanCard() {
    var st = _acState();
    var fld = 'w-full px-2.5 py-2 rounded-xl bg-bg-main border border-border-strong text-xs text-text-main';
    var h = '<div class="bg-bg-surface border border-red-500/30 rounded-2xl p-3 shadow-sm space-y-2">';
    h += '<div class="text-xs font-bold text-text-main">تنظيف سجل التحديثات</div>';
    h += '<p class="text-[10px] text-text-muted leading-relaxed">الحذف نهائي ولا يمكن التراجع عنه. يظهر لك العدد أولاً، ثم يُطلب تأكيد كلمة المرور.</p>';
    h += '<select data-ac-mode class="' + fld + '">';
    [['daily', 'سجل يومية محددة'], ['older', 'كل ما هو أقدم من عدد أيام'], ['all', 'كل السجلات']].forEach(function(o) {
      h += '<option value="' + o[0] + '"' + (st.mode === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
    });
    h += '</select>';
    var canCount = true;
    if (st.mode === 'daily') {
      if (st.dailies === null) { h += '<p class="text-[11px] text-text-muted">جاري تحميل اليوميات...</p>'; canCount = false; }
      else if (!st.dailies.length) { h += '<p class="text-[11px] text-text-muted">لا توجد سجلات مرتبطة بيوميات.</p>'; canCount = false; }
      else {
        h += '<select data-ac-daily class="' + fld + '">';
        st.dailies.forEach(function(d) {
          h += '<option value="' + escHtml(d.daily) + '"' + (st.daily === d.daily ? ' selected' : '') + '>' + escHtml(d.daily) + ' (' + enNum(d.cnt) + ' سجل)</option>';
        });
        h += '</select>';
      }
    } else if (st.mode === 'older') {
      h += '<div class="flex items-center gap-2"><input type="number" inputmode="numeric" min="1" max="3650" data-ac-days value="' + escHtml(String(st.days)) + '" class="' + fld + '"><span class="text-xs text-text-muted shrink-0">يوم</span></div>';
    }
    h += '<button type="button" data-ac-count' + (canCount && !st.busy ? '' : ' disabled') + ' class="w-full px-3 py-2 rounded-xl border border-border-strong text-xs font-bold text-text-main cursor-pointer disabled:opacity-50">عرض عدد السجلات التي ستُحذف</button>';
    if (st.count !== null) {
      h += '<div class="text-xs font-bold ' + (st.count > 0 ? 'text-red-500' : 'text-text-muted') + '">' + (st.count > 0 ? ('سيُحذف ' + enNum(st.count) + ' سجل') : 'لا توجد سجلات مطابقة') + '</div>';
      if (st.count > 0) {
        h += '<input type="password" autocomplete="current-password" data-ac-pass placeholder="كلمة مرور المدير للتأكيد" value="' + escHtml(st.pass) + '" class="' + fld + '">';
        h += '<button type="button" data-ac-confirm' + (st.busy ? ' disabled' : '') + ' class="w-full px-3 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50">حذف نهائي</button>';
      }
    }
    h += '</div>';
    return h;
  }

  function _acArgs() {
    var st = _acState();
    return { p_mode: st.mode, p_daily: st.mode === 'daily' ? st.daily : null, p_days: st.mode === 'older' ? Number(st.days) : null };
  }

  async function _acVerifyPassword(password) {
    var user = Auth.user;
    var loginEmail = String((user && user.email) || '').trim();
    if (!loginEmail && user && user.phone) loginEmail = String(user.phone).replace(/\s+/g, '') + '@qqq.app';
    if (!loginEmail || !window.supabase || typeof getSupabaseConfig !== 'function') throw new Error('no-verify');
    var cfg = getSupabaseConfig();
    var verifier = window.supabase.createClient(cfg.url, cfg.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    var v = await verifier.auth.signInWithPassword({ email: loginEmail, password: password });
    if (v.error || !v.data || !v.data.user) {
      var em = String((v.error && v.error.message) || '').toLowerCase();
      throw new Error(em.indexOf('invalid') !== -1 ? 'bad-pass' : 'verify-failed');
    }
  }

  function _bindAuditCleanEvents() {
    var st = _acState();
    var q = function(sel) { return document.querySelector(sel); };
    var mode = q('[data-ac-mode]');
    if (mode) mode.addEventListener('change', function() { st.mode = this.value; st.count = null; st.pass = ''; _renderAdminTabPanel(); });
    var daily = q('[data-ac-daily]');
    if (daily) daily.addEventListener('change', function() { st.daily = this.value; st.count = null; st.pass = ''; _renderAdminTabPanel(); });
    var days = q('[data-ac-days]');
    if (days) days.addEventListener('change', function() {
      var n = parseInt(this.value, 10);
      st.days = (isFinite(n) && n >= 1) ? Math.min(n, 3650) : 30;
      st.count = null; st.pass = ''; _renderAdminTabPanel();
    });
    var pass = q('[data-ac-pass]');
    if (pass) pass.addEventListener('input', function() { st.pass = this.value; });
    var cnt = q('[data-ac-count]');
    if (cnt) cnt.addEventListener('click', async function() {
      st.busy = true; _renderAdminTabPanel();
      try {
        var a = _acArgs(); a.p_dry_run = true;
        var r = await supabaseClient.rpc('admin_audit_cleanup', a);
        if (r.error) throw r.error;
        st.count = Number(r.data) || 0;
      } catch (e) { st.count = null; Toast.error('تعذر حساب العدد' + (e && e.message ? ': ' + e.message : '')); }
      st.busy = false; _renderAdminTabPanel();
    });
    var conf = q('[data-ac-confirm]');
    if (conf) conf.addEventListener('click', async function() {
      if (!st.pass) { Toast.error('أدخل كلمة المرور للتأكيد'); return; }
      st.busy = true; var pw = st.pass; _renderAdminTabPanel();
      try {
        await _acVerifyPassword(pw);
        var a = _acArgs(); a.p_dry_run = false;
        var r = await supabaseClient.rpc('admin_audit_cleanup', a);
        if (r.error) throw r.error;
        Toast.success('تم حذف ' + enNum(Number(r.data) || 0) + ' سجل');
        st.count = null; st.pass = '';
        await _fetchAuditDailies();
        await _fetchUsageStats();
      } catch (e) {
        var m = e && e.message;
        Toast.error(m === 'bad-pass' ? 'كلمة المرور غير صحيحة'
          : m === 'no-verify' ? 'تعذر التحقق من الحساب، سجّل الخروج ثم الدخول مرة أخرى'
          : m === 'verify-failed' ? 'تعذر الاتصال للتحقق من كلمة المرور، حاول مرة أخرى'
          : ('تعذر الحذف' + (m ? ': ' + m : '')));
        st.pass = '';
      }
      st.busy = false; _renderAdminTabPanel();
    });
  }

  function _renderAdminUsage() {
    if (D.usageLoading) {
      return '<div class="text-center py-8"><div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div><p class="text-xs text-text-muted">جاري جلب بيانات الاستهلاك...</p></div>';
    }
    var u = D.usageStats;
    if (!u) {
      return '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-6 text-center text-xs text-text-muted">' + escHtml(D.usageError || 'لا توجد بيانات') + '<div class="mt-3"><button type="button" data-usage-refresh class="px-3 py-1.5 rounded-xl bg-primary text-white text-xs font-bold cursor-pointer">إعادة المحاولة</button></div></div>';
    }
    var LIMIT = 500 * 1048576;
    var pct = Math.min(100, Math.round((u.db_bytes / LIMIT) * 1000) / 10);
    var barCls = pct >= 80 ? 'bg-red-500' : (pct >= 50 ? 'bg-amber-500' : 'bg-emerald-500');
    var roleNames = { admin: 'أدمن', manager: 'مدير', supervisor: 'مشرف', user: 'إدخال بيانات', rep: 'مندوب', follower: 'متابعة', sender: 'راسل' };
    var h = '<div class="space-y-3">';
    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 shadow-sm">';
    h += '<div class="flex items-center justify-between text-xs font-bold mb-1.5"><span class="text-text-main">حجم قاعدة البيانات</span><span class="tabular-nums text-text-muted">' + _fmtBytes(u.db_bytes) + ' / 500 MB (' + enNum(pct) + '%)</span></div>';
    h += '<div class="h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden"><div class="h-full ' + barCls + '" style="width:' + pct + '%"></div></div>';
    h += '<p class="text-[10px] text-text-muted mt-1.5">حد الباقة المجانية في Supabase</p></div>';

    var cards = [
      ['الشحنات', u.invoices], ['المؤرشفة', u.invoices_archived], ['الحسابات', u.users_total], ['بانتظار التفعيل', u.users_pending],
      ['نقاط المسارات', u.rep_locations], ['سجل المكالمات', u.rep_call_logs], ['سجل التحديثات', u.audit_logs], ['اشتراكات الإشعارات', u.push_subscriptions]
    ];
    h += '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2">';
    cards.forEach(function(c) {
      h += '<div class="bg-bg-surface border border-border-subtle rounded-xl px-2.5 py-2 shadow-sm"><div class="text-[10px] font-bold text-text-muted truncate">' + c[0] + '</div><div class="text-sm font-black text-text-main tabular-nums">' + enNum(c[1] || 0) + '</div></div>';
    });
    h += '</div>';

    var roles = u.users_by_role || {};
    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 shadow-sm"><div class="text-xs font-bold text-text-main mb-1.5">الحسابات حسب الدور</div><div class="flex flex-wrap gap-1.5">';
    Object.keys(roles).forEach(function(r) {
      h += '<span class="px-2 py-1 rounded-lg bg-black/5 dark:bg-white/5 text-[11px] font-bold text-text-main">' + escHtml(roleNames[r] || r) + ': <span class="tabular-nums">' + enNum(roles[r]) + '</span></span>';
    });
    h += '</div></div>';

    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 shadow-sm"><div class="text-xs font-bold text-text-main mb-1.5">حجم الجداول</div>';
    (u.tables || []).forEach(function(t) {
      h += '<div class="flex items-center justify-between text-[11px] py-0.5"><span class="text-text-muted truncate">' + escHtml(t.name) + '</span><span class="font-bold tabular-nums text-text-main">' + _fmtBytes(t.bytes) + '</span></div>';
    });
    h += '</div>';

    h += _renderAuditCleanCard();
    h += '<div class="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3 text-[11px] text-text-main">نقل البيانات (Egress، الحد 5 جيجابايت شهريًا) لا يمكن قراءته من التطبيق. اطّلع عليه من لوحة Supabase: <b>Settings ← Usage</b>.</div>';
    h += '<div class="text-center"><button type="button" data-usage-refresh class="px-3 py-1.5 rounded-xl border border-border-strong text-xs font-bold text-text-main cursor-pointer">تحديث</button></div>';
    h += '</div>';
    return h;
  }

  function _renderAdminShipSubTabs() {
    var cur = D.adminShipSubTab || 'shipments';
    var items = [
      { id: 'shipments', label: 'الشحنات', ico: 'package' },
      { id: 'calls', label: 'سجل المكالمات', ico: 'phone-call' },
      { id: 'qr', label: 'مسح QR', ico: 'qr-code' }
    ];
    var h = '<div class="flex border border-border-subtle p-1 bg-bg-surface rounded-xl shadow-sm gap-1 mb-2.5">';
    items.forEach(function(it) {
      var act = cur === it.id;
      h += '<button type="button" data-admin-ship-subtab="' + it.id + '" class="flex-1 min-h-[34px] flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ' + (act ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main hover:bg-black/[0.03] dark:hover:bg-white/[0.04]') + '">' + icon(it.ico, 'w-3.5 h-3.5 shrink-0') + '<span>' + it.label + '</span></button>';
    });
    h += '</div>';
    return h;
  }

  function _renderAdminTabContent() {
    if (D.adminTab === 'stats') return _renderAdminStats() + _renderArchiveSummaryBlock();
    if (D.adminTab === 'calls') return _renderAdminCallLogs();
    if (D.adminTab === 'gps') return _renderAdminGps();
    if (D.adminTab === 'usage') return _renderAdminUsage();
    if (D.adminTab === 'shipments') {
      if (!_isSupervisor(Auth.user)) {
        var sub = D.adminShipSubTab || 'shipments';
        var subBar = _renderAdminShipSubTabs();
        if (sub === 'calls') return subBar + _renderAdminCallLogs();
        if (sub === 'qr') return subBar + (typeof _renderQrScannerView === 'function' ? _renderQrScannerView() : '');
        D.repSubTab = 'shipments';
        return subBar + _renderRepFollowerView();
      }
      D.repSubTab = 'shipments';
      return _renderRepFollowerView();
    }
    if (D.adminTab === 'qr') return typeof _renderQrScannerView === 'function' ? _renderQrScannerView() : '';
    return _renderAdminUsers();
  }

  // شريط موحّد ثابت أعلى لوحة المدير: نشطة/مؤرشفة + اختيار اليومية (يظهر في كل التبويبات)
  function _renderAdminUnifiedBar() {
    var archSet = D.archivedDailies || new Set();
    var actSet = D.activeDailies || new Set();
    var isActive = D.archiveFilter !== 'مؤرشفة';
    var cntMap = isActive ? (D.adminActiveCounts || {}) : (D.adminArchCounts || {});
    var opts = (D.dailyOptions || []).filter(function(d) { return isActive ? actSet.has(d) : archSet.has(d); })
      .map(function(d) { return { value: d, label: d, count: cntMap[d] || 0, isArchived: !isActive }; });
    var nArchB = archSet.size;
    var nActB = actSet.size;
    return _renderUnifiedArchiveDailyBar({
      archAttr: 'data-admin-bar-archive', isArch: !isActive, nActive: nActB, nArch: nArchB,
      select: { id: 'admin-bar-daily', value: '', options: opts, multi: true, multiValue: (D.selectedDailies || []).slice(), emptyOption: null }
    });
  }

  function _renderAdminView() {
    var h = '<div class="space-y-4">';
    h += _renderAdminUnifiedBar();
    h += '<div class="grid grid-cols-2 sm:flex border border-border-subtle p-1 bg-bg-surface rounded-2xl shadow-sm gap-1">';
    var tabs = [
      { id: 'stats', label: 'الإحصائيات', ico: 'trending' },
      { id: 'gps', label: 'خريطة GPS', ico: 'compass' },
      { id: 'users', label: _isSupervisor(Auth.user) ? 'إدارة الحسابات' : 'الحسابات', ico: 'users' },
      { id: 'shipments', label: 'الشحنات', ico: 'box' },
      { id: 'usage', label: 'الاستهلاك', ico: 'trending' }
    ];
    if (Auth.user.role !== 'admin') tabs = tabs.filter(function(t) { return t.id !== 'usage'; });
    if (_isSupervisor(Auth.user)) tabs = [
      { id: 'shipments', label: 'الشحنات', ico: 'box' },
      { id: 'qr', label: 'مسح QR', ico: 'qr-code' },
      { id: 'users', label: 'إدارة الحسابات', ico: 'users' }
    ];
    tabs.forEach(function(t, idx) {
      var active = D.adminTab === t.id;
      var spanCls = '';
      h += '<button type="button" data-admin-tab="' + t.id + '" class="flex-1 min-h-[38px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ' + (active ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main hover:bg-black/[0.03] dark:hover:bg-white/[0.04]') + spanCls + '">' + icon(t.ico, 'w-3.5 h-3.5 shrink-0') + '<span>' + t.label + '</span></button>';
    });
    h += '</div>';

    h += '<div id="admin-tab-panel" class="animate-fadeIn">' + _renderAdminTabContent() + '</div>';
    h += '</div>';
    return h;
  }

  function _statsRateColor(rate) {
    if (rate >= 75) return '#10b981';
    if (rate >= 50) return '#0ea5e9';
    if (rate >= 25) return '#f59e0b';
    return '#ef4444';
  }

  function _statsRingSvg(pct, size, stroke) {
    size = size || 92;
    stroke = stroke || 8;
    var r = (size - stroke) / 2;
    var c = 2 * Math.PI * r;
    var clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    var offset = c * (1 - clamped / 100);
    var color = _statsRateColor(clamped);
    return '<div style="position:relative;width:' + size + 'px;height:' + size + 'px;flex-shrink:0;">'
      + '<svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" style="transform:rotate(-90deg);display:block;">'
      + '<circle cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + r + '" fill="none" stroke="rgba(148,163,184,0.2)" stroke-width="' + stroke + '"></circle>'
      + '<circle cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="' + stroke + '" stroke-linecap="round" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) + '"></circle>'
      + '</svg>'
      + '<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.1;">'
      + '<span class="font-black tabular-nums text-text-main" style="font-size:' + (size >= 88 ? '20px' : '12px') + ';">' + enNum(clamped) + '%</span>'
      + (size >= 88 ? '<span class="text-text-muted font-bold" style="font-size:10px;margin-top:2px;">معدل التسليم</span>' : '')
      + '</div></div>';
  }

  function _renderAdminStats() {
    var _wantArchA = D.repArchiveFilter === 'مؤرشفة';
    var selDailies = D.selectedDailies || [];
    var _archBase = (D.shipments || []).filter(function(s) { return _isArchived(s) === _wantArchA; });
    var filtered = !selDailies.length ? _archBase : _archBase.filter(function(s) { return selDailies.indexOf((s['اليومية'] || '').trim()) !== -1; });
    // فلاتر الزون والراسل والمندوب المختارة تُطبَّق على بطاقات الإحصائيات أيضاً
    var _fZ = _getSelectedZones(), _fS = _getSelectedSenders(), _fR = _getSelectedReps();
    if (_fZ.length || _fS.length || _fR.length) filtered = filtered.filter(function(s) {
      if (_fZ.length && _fZ.indexOf((s['الزون'] || '').trim()) === -1) return false;
      if (_fS.length && _fS.indexOf((s['الراسل'] || '').trim()) === -1) return false;
      if (_fR.length && _fR.indexOf((s['المندوب'] || '').trim()) === -1) return false;
      return true;
    });
    D.adminReps = [];

    var sc = { 'تم': 0, 'قيد التوصيل': 0, 'مؤجل': 0, 'الغاء': 0, 'شحن': 0, 'تعديل سعر': 0 };
    var paidDone = 0, paidPA = 0, paidShip = 0, totalPaid = 0, totalComm = 0, other = 0, deliveredTotal = 0;
    var zoneMap = {}, senderMap = {};
    var fullCourierMap = {};

    filtered.forEach(function(s) {
      var st = normalizeStatusName(s['الحالة']);
      var p = Number(s['المدفوع'] || 0);
      var comm = Number(s['عمولة المندوب'] || 0);
      var isDel = _isDelivered(st);
      var isElig = _isEligible(st);
      if (st in sc) {
        sc[st]++;
        if (st === 'تم') paidDone += p;
        else if (st === 'تعديل سعر') paidPA += p;
        else if (st === 'شحن') paidShip += p;
      } else {
        other++;
      }
      if (isElig) { totalPaid += p; totalComm += comm; }
      if (isDel) deliveredTotal++;

      // Zone aggregation
      var zn = String(s['الزون'] || '').trim() || 'غير محدد';
      if (!zoneMap[zn]) zoneMap[zn] = { name: zn, total: 0, delivered: 0, open: 0, cancelled: 0, postponed: 0, paid: 0 };
      zoneMap[zn].total++;
      if (isDel) zoneMap[zn].delivered++;
      if (st === 'قيد التوصيل') zoneMap[zn].open++;
      if (st === 'الغاء') zoneMap[zn].cancelled++;
      if (st === 'مؤجل') zoneMap[zn].postponed++;
      if (isElig) zoneMap[zn].paid += p;

      // Sender aggregation
      var sn = String(s['الراسل'] || '').trim() || 'غير محدد';
      if (!senderMap[sn]) senderMap[sn] = { name: sn, total: 0, delivered: 0, open: 0, cancelled: 0, postponed: 0, paid: 0 };
      senderMap[sn].total++;
      if (isDel) senderMap[sn].delivered++;
      if (st === 'قيد التوصيل') senderMap[sn].open++;
      if (st === 'الغاء') senderMap[sn].cancelled++;
      if (st === 'مؤجل') senderMap[sn].postponed++;
      if (isElig) senderMap[sn].paid += p;

      // Full courier stats (for leaderboard & alerts regardless of status filter chip)
      var rcn = String(s['المندوب'] || '').trim() || 'غير محدد';
      if (!fullCourierMap[rcn]) fullCourierMap[rcn] = { name: rcn, total: 0, delivered: 0, backlog: 0, cancelled: 0, postponed: 0, open: 0 };
      fullCourierMap[rcn].total++;
      if (isDel) fullCourierMap[rcn].delivered++;
      if (st === 'قيد التوصيل') { fullCourierMap[rcn].open++; fullCourierMap[rcn].backlog++; }
      if (st === 'مؤجل') { fullCourierMap[rcn].postponed++; fullCourierMap[rcn].backlog++; }
      if (st === 'الغاء') fullCourierMap[rcn].cancelled++;
    });

    var totalCount = filtered.length;
    var hasDailySel = selDailies.length > 0;
    var remainingCount = Math.max(0, totalCount - deliveredTotal);
    var deliveryPct = totalCount > 0 ? Math.round((deliveredTotal / totalCount) * 100) : 0;
    var remittance = totalPaid - totalComm;
    var remPct = totalPaid > 0 ? Math.max(0, Math.min(100, Math.round((remittance / totalPaid) * 100))) : 0;
    var commPct = totalPaid > 0 ? Math.max(0, 100 - remPct) : 0;
    var noRepCount = (!hasDailySel ? _archBase : filtered).filter(function(s) { return !(s['المندوب'] || '').trim(); }).length;

    // Courier list respecting active status filter chip
    var filtered2 = D.courierStatusFilter
      ? filtered.filter(function(s) { return normalizeStatusName(s['الحالة']) === D.courierStatusFilter; })
      : filtered;
    var cmap = {};
    filtered2.forEach(function(s) {
      var cn = String(s['المندوب'] || '').trim() || 'غير محدد';
      if (!cmap[cn]) cmap[cn] = { total: 0, delivered: 0, 'تم': 0, 'قيد التوصيل': 0, 'تعديل سعر': 0, 'شحن': 0, 'مؤجل': 0, 'الغاء': 0, paidForDone: 0, paidForPA: 0, paidForShip: 0, paid: 0, commission: 0 };
      cmap[cn].total++;
      var st = normalizeStatusName(s['الحالة']);
      if (st in cmap[cn]) cmap[cn][st]++;
      var p = Number(s['المدفوع'] || 0);
      if (st === 'تم') cmap[cn].paidForDone += p;
      else if (st === 'تعديل سعر') cmap[cn].paidForPA += p;
      else if (st === 'شحن') cmap[cn].paidForShip += p;
      if (_isEligible(st)) { cmap[cn].paid += p; cmap[cn].commission += Number(s['عمولة المندوب'] || 0); }
      if (_isDelivered(st)) cmap[cn].delivered++;
    });
    var couriers = Object.entries(cmap).map(function(e) {
      var d = e[1], rate = d.total > 0 ? Math.round((d.delivered / d.total) * 100) : 0;
      return { name: e[0], total: d.total, delivered: d.delivered, rate: rate, 'تم': d['تم'], 'قيد التوصيل': d['قيد التوصيل'], 'تعديل سعر': d['تعديل سعر'], 'شحن': d['شحن'], 'مؤجل': d['مؤجل'], 'الغاء': d['الغاء'], paidForDone: d.paidForDone, paidForPA: d.paidForPA, paidForShip: d.paidForShip, paid: d.paid, commission: d.commission, remittance: d.paid - d.commission };
    }).sort(function(a, b) { return b.total - a.total; });
    var fc = D.adminRepSearch.trim() ? couriers.filter(function(c) { return c.name.toLowerCase().includes(D.adminRepSearch.toLowerCase()); }) : couriers;

    // Leaderboard & Alerts
    var allRealCouriers = Object.values(fullCourierMap).filter(function(c) { return c.name !== 'غير محدد' && c.total > 0; });
    var topPerformers = allRealCouriers.slice().sort(function(a, b) {
      var ra = Math.round((a.delivered / a.total) * 100);
      var rb = Math.round((b.delivered / b.total) * 100);
      if (rb !== ra) return rb - ra;
      return b.delivered - a.delivered;
    }).slice(0, 3);
    var backlogCourier = allRealCouriers.slice().sort(function(a, b) { return b.backlog - a.backlog; })[0] || null;
    var zoneArr = Object.values(zoneMap).sort(function(a, b) { return b.total - a.total; });
    var senderArr = Object.values(senderMap).sort(function(a, b) { return b.total - a.total; });
    var backlogZone = zoneArr.filter(function(z) { return z.name !== 'غير محدد'; }).slice().sort(function(a, b) { return (b.open + b.postponed) - (a.open + a.postponed); })[0] || null;

    var animCls = D._skipStatAnim ? '' : ' stat-card-enter';
    var scopeLabel = hasDailySel ? (enNum(selDailies.length) + ' يومية مختارة') : (_wantArchA ? 'كل المؤرشفة' : 'كل النشطة');

    var h = '<div class="space-y-4">';

    // ============================================================
    // 1. EXECUTIVE HERO CARD
    // ============================================================
    h += '<div class="qqq-exec-hero rounded-2xl shadow-sm p-3.5 sm:p-4' + animCls + '">';
    h += '<div class="flex items-center justify-between gap-2 mb-3">';
    h += '<div class="flex items-center gap-2 min-w-0">';
    h += '<span class="w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style="background:rgba(14,165,233,0.16);color:#0ea5e9;border:1px solid rgba(14,165,233,0.28);">' + icon('trending', 'w-4 h-4') + '</span>';
    h += '<div class="min-w-0"><h2 class="text-sm sm:text-base font-extrabold text-text-main leading-tight truncate">لوحة الأداء التنفيذية</h2>';
    h += '<div class="text-[10px] text-text-muted font-bold mt-0.5">' + (_wantArchA ? 'أرشيف' : 'نشطة') + ' · ' + scopeLabel + '</div></div>';
    h += '</div>';
    h += '<span class="px-2 py-1 rounded-lg text-[10px] font-extrabold tabular-nums shrink-0" style="background:rgba(16,185,129,0.12);color:' + _statsRateColor(deliveryPct) + ';border:1px solid rgba(16,185,129,0.22);">' + enNum(deliveredTotal) + ' / ' + enNum(totalCount) + '</span>';
    h += '</div>';

    h += '<div class="flex flex-col sm:flex-row items-center gap-3" style="gap:14px;">';
    h += '<div class="flex items-center justify-center shrink-0">' + _statsRingSvg(deliveryPct, 96, 9) + '</div>';
    h += '<div class="grid grid-cols-2 gap-2 w-full flex-1">';
    h += '<div class="rounded-xl p-2.5 border border-border-subtle" style="background:var(--bg-surface);"><span class="text-[10px] font-bold text-text-muted block">إجمالي الشحنات</span><div class="flex items-center justify-between mt-1"><span class="text-lg font-black text-primary tabular-nums">' + enNum(totalCount) + '</span>' + icon('package', 'w-4 h-4 text-primary') + '</div></div>';
    h += '<div class="rounded-xl p-2.5 border border-border-subtle" style="background:var(--bg-surface);"><span class="text-[10px] font-bold text-text-muted block">تم التحصيل</span><div class="flex items-center justify-between mt-1"><span class="text-lg font-black text-emerald-500 tabular-nums">' + enNum(deliveredTotal) + '</span>' + icon('check-circle', 'w-4 h-4 text-emerald-500') + '</div></div>';
    h += '<div class="rounded-xl p-2.5 border border-border-subtle" style="background:var(--bg-surface);"><span class="text-[10px] font-bold text-text-muted block">المتبقية</span><div class="flex items-center justify-between mt-1"><span class="text-lg font-black text-amber-500 tabular-nums">' + enNum(remainingCount) + '</span>' + icon('clock', 'w-4 h-4 text-amber-500') + '</div></div>';
    h += '<button type="button" data-stats-goto-norep class="rounded-xl p-2.5 border text-start cursor-pointer transition-all hover:brightness-95 dark:hover:brightness-110" style="background:' + (noRepCount > 0 ? 'rgba(239,68,68,0.08)' : 'var(--bg-surface)') + ';border-color:' + (noRepCount > 0 ? 'rgba(239,68,68,0.32)' : 'var(--border-subtle)') + ';"><span class="text-[10px] font-bold ' + (noRepCount > 0 ? 'text-red-500' : 'text-text-muted') + ' block">بدون مندوب</span><div class="flex items-center justify-between mt-1"><span class="text-lg font-black ' + (noRepCount > 0 ? 'text-red-500' : 'text-text-muted') + ' tabular-nums">' + enNum(noRepCount) + '</span>' + icon('alert-triangle', 'w-4 h-4 ' + (noRepCount > 0 ? 'text-red-500' : 'text-text-muted')) + '</div></button>';
    h += '</div></div></div>';

    // ============================================================
    // 2. FINANCIAL SNAPSHOT CARD
    // ============================================================
    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-3">';
    h += '<div class="flex items-start justify-between gap-2">';
    h += '<div><div class="text-[11px] font-bold text-text-muted flex items-center gap-1.5">' + icon('landmark', 'w-3.5 h-3.5 text-sky-500') + '<span>صافي التوريد للإدارة</span></div>';
    h += '<div class="text-2xl font-black text-sky-500 tabular-nums mt-0.5 leading-none" style="font-size:26px;">' + enNum((remittance || 0).toLocaleString('en-US')) + ' <span class="text-xs font-bold text-text-muted">ج.م</span></div></div>';
    h += '<span class="px-2 py-1 rounded-lg text-[10px] font-extrabold tabular-nums" style="background:rgba(14,165,233,0.12);color:#0ea5e9;">' + enNum(remPct) + '% من المحصّل</span>';
    h += '</div>';

    // Stacked ratio bar: Remittance vs Commission
    h += '<div class="space-y-1.5">';
    h += '<div class="qqq-stack-track" style="height:10px;">';
    if (totalPaid > 0) {
      h += '<div class="qqq-stack-seg" style="width:' + remPct + '%;background:#0ea5e9;" title="التوريد ' + remPct + '%"></div>';
      h += '<div class="qqq-stack-seg" style="width:' + commPct + '%;background:#f59e0b;" title="العمولة ' + commPct + '%"></div>';
    }
    h += '</div>';
    h += '<div class="grid grid-cols-2 gap-2">';
    h += '<div class="p-2.5 rounded-xl border border-border-subtle bg-bg-main flex items-center justify-between gap-2"><div class="min-w-0"><span class="text-[10px] font-bold text-text-muted block">إجمالي المدفوع</span><span class="text-sm font-black text-blue-500 tabular-nums">' + enNum((totalPaid || 0).toLocaleString('en-US')) + '</span></div><span class="w-7 h-7 rounded-lg bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0">' + icon('banknote', 'w-3.5 h-3.5') + '</span></div>';
    h += '<div class="p-2.5 rounded-xl border border-border-subtle bg-bg-main flex items-center justify-between gap-2"><div class="min-w-0"><span class="text-[10px] font-bold text-text-muted block">إجمالي العمولات (' + enNum(commPct) + '%)</span><span class="text-sm font-black text-amber-500 tabular-nums">' + enNum((totalComm || 0).toLocaleString('en-US')) + '</span></div><span class="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">' + icon('coins', 'w-3.5 h-3.5') + '</span></div>';
    h += '</div></div>';

    // Mini contribution of each financial status
    var finItems = [
      { label: getStatusLabel('تم'), val: paidDone, color: '#10b981' },
      { label: getStatusLabel('تعديل سعر'), val: paidPA, color: '#64748b' },
      { label: getStatusLabel('شحن'), val: paidShip, color: '#3b82f6' }
    ];
    h += '<div class="grid grid-cols-3 gap-1.5 pt-2 border-t border-border-subtle">';
    finItems.forEach(function(fi) {
      var fpct = totalPaid > 0 ? Math.round((fi.val / totalPaid) * 100) : 0;
      h += '<div class="p-2 rounded-lg bg-bg-main border border-border-subtle text-center min-w-0">';
      h += '<div class="flex items-center justify-center gap-1 text-[10px] font-bold text-text-muted truncate"><span style="width:6px;height:6px;border-radius:999px;background:' + fi.color + ';flex-shrink:0;"></span><span class="truncate">' + fi.label + '</span></div>';
      h += '<div class="text-xs font-black text-text-main tabular-nums mt-0.5">' + enNum((fi.val || 0).toLocaleString('en-US')) + '</div>';
      h += '<div class="text-[10px] font-bold tabular-nums" style="color:' + fi.color + ';">' + enNum(fpct) + '%</div>';
      h += '</div>';
    });
    h += '</div></div>';

    // ============================================================
    // 3. STATUS DISTRIBUTION (STACKED BAR + FILTER CARDS)
    // ============================================================
    var statusItems = [
      { label: getStatusLabel('قيد التوصيل'), key: 'قيد التوصيل', iconName: 'truck', count: sc['قيد التوصيل'], tc: 'text-amber-600 dark:text-amber-400', ibg: 'bg-amber-500/15', active: '245,158,11', hex: '#f59e0b' },
      { label: getStatusLabel('تم'), key: 'تم', iconName: 'check-circle', count: sc['تم'], paid: paidDone, tc: 'text-emerald-600 dark:text-emerald-400', ibg: 'bg-emerald-500/15', active: '16,185,129', hex: '#10b981' },
      { label: getStatusLabel('تعديل سعر'), key: 'تعديل سعر', iconName: 'tag', count: sc['تعديل سعر'], paid: paidPA, tc: 'text-slate-600 dark:text-slate-300', ibg: 'bg-slate-500/15', active: '148,163,184', hex: '#64748b' },
      { label: getStatusLabel('شحن'), key: 'شحن', iconName: 'send', count: sc['شحن'], paid: paidShip, tc: 'text-blue-600 dark:text-blue-400', ibg: 'bg-blue-500/15', active: '59,130,246', hex: '#3b82f6' },
      { label: getStatusLabel('الغاء'), key: 'الغاء', iconName: 'x-circle', count: sc['الغاء'], tc: 'text-red-600 dark:text-red-400', ibg: 'bg-red-500/15', active: '239,68,68', hex: '#ef4444' },
      { label: getStatusLabel('مؤجل'), key: 'مؤجل', iconName: 'clock', count: sc['مؤجل'], tc: 'text-orange-600 dark:text-orange-400', ibg: 'bg-orange-500/15', active: '249,115,22', hex: '#f97316' }
    ];
    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-3">';
    h += '<div class="flex items-center justify-between gap-2"><h3 class="text-xs sm:text-sm font-extrabold text-text-main flex items-center gap-1.5">' + icon('box', 'w-4 h-4 text-primary') + ' توزيع حالات الشحنات</h3>';
    if (D.courierStatusFilter) {
      h += '<button type="button" data-clear-cfilter class="px-2 py-0.5 rounded-lg text-[10px] font-bold text-red-500 cursor-pointer" style="background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.25);">إلغاء فلتر: ' + getStatusLabel(D.courierStatusFilter) + ' ✕</button>';
    } else {
      h += '<span class="text-[10px] text-text-muted font-bold">اضغط على حالة للتصفية</span>';
    }
    h += '</div>';

    // Proportional stacked bar
    h += '<div class="qqq-stack-track" style="height:12px;">';
    if (totalCount > 0) {
      statusItems.forEach(function(item) {
        if (!item.count) return;
        var pct = (item.count / totalCount) * 100;
        h += '<div class="qqq-stack-seg" style="width:' + pct.toFixed(2) + '%;background:' + item.hex + ';" title="' + item.label + ': ' + enNum(item.count) + ' (' + Math.round(pct) + '%)"></div>';
      });
    }
    h += '</div>';

    h += '<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">';
    statusItems.forEach(function(item, sIdx) {
      var isAct = D.courierStatusFilter === item.key;
      var pct = totalCount > 0 ? Math.round((item.count / totalCount) * 100) : 0;
      var actStyle = isAct ? ('--pulse-rgb:' + item.active + ';') : ('animation-delay:' + (120 + sIdx * 25) + 'ms;');
      var cardCls = 'stat-card' + (isAct ? ' stat-filter-active' : (animCls + ' hover:border-border-strong'));
      h += '<div data-status-filter="' + item.key + '" class="' + cardCls + ' p-2.5 rounded-xl border border-border-subtle bg-bg-main cursor-pointer transition-all flex flex-col gap-1.5" style="' + actStyle + '">';
      h += '<div class="flex items-center justify-between gap-1.5"><span class="w-6 h-6 rounded-lg ' + item.ibg + ' flex items-center justify-center shrink-0"><span class="stat-icon ' + item.tc + '">' + icon(item.iconName, 'w-3.5 h-3.5') + '</span></span><span class="text-[10px] font-extrabold tabular-nums px-1.5 py-0.5 rounded" style="background:' + item.hex + '1f;color:' + item.hex + ';">' + enNum(pct) + '%</span></div>';
      h += '<div class="min-w-0"><span class="text-[11px] font-bold text-text-main block truncate">' + item.label + '</span>';
      h += '<div class="flex justify-between gap-1 mt-0.5" style="align-items:baseline;"><span class="text-base font-black tabular-nums ' + item.tc + '">' + enNum(item.count) + '</span>';
      if (item.paid !== undefined) h += '<span class="text-[10px] font-bold tabular-nums text-text-muted truncate">' + enNum((item.paid || 0).toLocaleString('en-US')) + '</span>';
      h += '</div></div></div>';
    });
    h += '</div></div>';

    // ============================================================
    // 4. TOP PERFORMERS & QUICK ALERTS
    // ============================================================
    h += '<div class="grid grid-cols-1 md:grid-cols-2 gap-3">';
    // Top 3 Couriers
    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-2.5">';
    h += '<h3 class="text-xs sm:text-sm font-extrabold text-text-main flex items-center gap-1.5">' + icon('award', 'w-4 h-4 text-amber-500') + ' أفضل المناديب أداءً</h3>';
    if (topPerformers.length === 0) {
      h += '<div class="text-center py-4 text-xs text-text-muted">لا توجد بيانات كافية بعد.</div>';
    } else {
      var rankColors = [
        { bg: 'rgba(245,158,11,0.16)', fg: '#f59e0b', border: 'rgba(245,158,11,0.35)' },
        { bg: 'rgba(148,163,184,0.16)', fg: '#94a3b8', border: 'rgba(148,163,184,0.35)' },
        { bg: 'rgba(234,88,12,0.16)', fg: '#ea580c', border: 'rgba(234,88,12,0.32)' }
      ];
      topPerformers.forEach(function(tp, idx) {
        var r = Math.round((tp.delivered / tp.total) * 100);
        var rc = rankColors[idx] || rankColors[2];
        h += '<button type="button" data-stats-focus-courier="' + escHtml(tp.name) + '" class="qqq-stats-row w-full text-start p-2.5 rounded-xl border border-border-subtle bg-bg-main flex items-center gap-2.5 cursor-pointer">';
        h += '<span class="w-7 h-7 rounded-lg font-black text-xs tabular-nums flex items-center justify-center shrink-0" style="background:' + rc.bg + ';color:' + rc.fg + ';border:1px solid ' + rc.border + ';">#' + enNum(idx + 1) + '</span>';
        h += '<div class="flex-1 min-w-0">';
        h += '<div class="flex items-center justify-between gap-2"><span class="text-xs font-extrabold text-text-main truncate">' + escHtml(tp.name) + '</span><span class="text-xs font-black tabular-nums shrink-0" style="color:' + _statsRateColor(r) + ';">' + enNum(r) + '%</span></div>';
        h += '<div class="flex items-center gap-2 mt-1"><div class="qqq-stack-track flex-1" style="height:5px;"><div class="qqq-stack-seg" style="width:' + r + '%;background:' + _statsRateColor(r) + ';"></div></div><span class="text-[10px] font-bold text-text-muted tabular-nums shrink-0">' + enNum(tp.delivered) + '/' + enNum(tp.total) + '</span></div>';
        h += '</div></button>';
      });
    }
    h += '</div>';

    // Quick Operational Alerts
    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-2.5">';
    h += '<h3 class="text-xs sm:text-sm font-extrabold text-text-main flex items-center gap-1.5">' + icon('bell-ring', 'w-4 h-4 text-red-500') + ' تنبيهات الأداء السريعة</h3>';
    var alertsHtml = '';
    if (noRepCount > 0) {
      alertsHtml += '<button type="button" data-stats-goto-norep class="qqq-stats-row w-full text-start p-2.5 rounded-xl flex items-center justify-between gap-2 cursor-pointer" style="background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.28);">';
      alertsHtml += '<div class="flex items-center gap-2 min-w-0"><span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style="background:rgba(239,68,68,0.16);color:#ef4444;">' + icon('user-x', 'w-3.5 h-3.5') + '</span><div class="min-w-0"><div class="text-xs font-extrabold text-text-main truncate">' + enNum(noRepCount) + ' شحنة بدون مندوب</div><div class="text-[10px] text-text-muted">اضغط للتوجيه إلى الشحنات وتعيين مندوب</div></div></div>' + icon('chevron-left', 'w-4 h-4 text-red-500 shrink-0') + '</button>';
    }
    if (backlogZone && (backlogZone.open + backlogZone.postponed) > 0) {
      alertsHtml += '<div class="p-2.5 rounded-xl flex items-center justify-between gap-2" style="background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.26);">';
      alertsHtml += '<div class="flex items-center gap-2 min-w-0"><span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style="background:rgba(245,158,11,0.16);color:#f59e0b;">' + icon('map-pin', 'w-3.5 h-3.5') + '</span><div class="min-w-0"><div class="text-xs font-extrabold text-text-main truncate">أكثر زون متراكم: ' + escHtml(backlogZone.name) + '</div><div class="text-[10px] text-text-muted tabular-nums">' + enNum(backlogZone.open) + ' قيد التوصيل · ' + enNum(backlogZone.postponed) + ' مؤجل</div></div></div></div>';
    }
    if (backlogCourier && backlogCourier.backlog > 0) {
      alertsHtml += '<button type="button" data-stats-focus-courier="' + escHtml(backlogCourier.name) + '" class="qqq-stats-row w-full text-start p-2.5 rounded-xl flex items-center justify-between gap-2 cursor-pointer" style="background:rgba(14,165,233,0.08);border:1px solid rgba(14,165,233,0.25);">';
      alertsHtml += '<div class="flex items-center gap-2 min-w-0"><span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style="background:rgba(14,165,233,0.16);color:#0ea5e9;">' + icon('truck', 'w-3.5 h-3.5') + '</span><div class="min-w-0"><div class="text-xs font-extrabold text-text-main truncate">أعلى متبقي مع: ' + escHtml(backlogCourier.name) + '</div><div class="text-[10px] text-text-muted tabular-nums">' + enNum(backlogCourier.open) + ' قيد التوصيل · ' + enNum(backlogCourier.postponed) + ' مؤجل</div></div></div>' + icon('chevron-left', 'w-4 h-4 text-primary shrink-0') + '</button>';
    }
    if (!alertsHtml) {
      alertsHtml = '<div class="p-4 rounded-xl text-center flex flex-col items-center gap-1.5" style="background:rgba(16,185,129,0.08);border:1px solid rgba(16,185,129,0.24);">' + icon('check-circle', 'w-5 h-5 text-emerald-500') + '<div class="text-xs font-extrabold text-emerald-500">كل المؤشرات مستقرة وممتازة</div></div>';
    }
    h += alertsHtml + '</div></div>';

    // ============================================================
    // 5. ZONES & SENDERS BREAKDOWN (TABBED)
    // ============================================================
    var brTab = D.statsBreakdownTab === 'senders' ? 'senders' : 'zones';
    var brList = brTab === 'senders' ? senderArr : zoneArr;
    var showAllBr = !!D.statsBreakdownAll;
    var visibleBr = showAllBr ? brList : brList.slice(0, 6);
    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-3">';
    h += '<div class="flex flex-wrap items-center justify-between gap-2">';
    h += '<h3 class="text-xs sm:text-sm font-extrabold text-text-main flex items-center gap-1.5">' + icon(brTab === 'senders' ? 'building' : 'map-pin', 'w-4 h-4 text-primary') + ' ' + (brTab === 'senders' ? 'تحليل الراسلين' : 'تحليل المناطق (الزونات)') + ' <span class="text-[10px] font-bold text-text-muted tabular-nums">(' + enNum(brList.length) + ')</span></h3>';
    h += '<div class="flex border border-border-subtle p-1 bg-bg-main rounded-xl gap-1">';
    h += '<button type="button" data-stats-breakdown="zones" class="px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ' + (brTab === 'zones' ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">حسب الزون</button>';
    h += '<button type="button" data-stats-breakdown="senders" class="px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ' + (brTab === 'senders' ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">حسب الراسل</button>';
    h += '</div></div>';

    if (visibleBr.length === 0) {
      h += '<div class="text-center py-5 text-xs text-text-muted">لا توجد بيانات للعرض.</div>';
    } else {
      h += '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">';
      visibleBr.forEach(function(item) {
        var r = item.total > 0 ? Math.round((item.delivered / item.total) * 100) : 0;
        var rc = _statsRateColor(r);
        h += '<div class="p-2.5 rounded-xl border border-border-subtle bg-bg-main space-y-1.5">';
        h += '<div class="flex items-center justify-between gap-2">';
        h += '<span class="text-xs font-extrabold text-text-main truncate">' + escHtml(item.name) + '</span>';
        h += '<span class="px-1.5 py-0.5 rounded text-[10px] font-black tabular-nums shrink-0" style="background:' + rc + '1f;color:' + rc + ';">' + enNum(r) + '%</span>';
        h += '</div>';
        h += '<div class="qqq-stack-track" style="height:5px;"><div class="qqq-stack-seg" style="width:' + r + '%;background:' + rc + ';"></div></div>';
        h += '<div class="flex items-center justify-between gap-2 text-[10px] text-text-muted font-bold tabular-nums">';
        h += '<span>' + enNum(item.delivered) + '/' + enNum(item.total) + ' شحنة' + (item.cancelled ? ' · <span class="text-red-500">' + enNum(item.cancelled) + ' الغاء</span>' : '') + '</span>';
        h += '<span class="text-text-main font-extrabold">' + enNum((item.paid || 0).toLocaleString('en-US')) + '</span>';
        h += '</div></div>';
      });
      h += '</div>';
      if (brList.length > 6) {
        h += '<div class="flex justify-center pt-1"><button type="button" data-stats-breakdown-more class="px-4 py-1.5 rounded-xl border border-border-strong bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 text-[11px] font-bold text-text-main cursor-pointer">' + (showAllBr ? 'عرض أقل' : ('عرض الكل (' + enNum(brList.length) + ')')) + '</button></div>';
      }
    }
    h += '</div>';

    // ============================================================
    // 6. INTERACTIVE COURIER CARDS
    // ============================================================
    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-3">';
    h += '<div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2.5">';
    h += '<h3 class="text-sm font-extrabold text-text-main flex items-center gap-2">' + icon('users', 'w-4 h-4 text-primary') + ' أداء المناديب بالتفصيل <span class="text-[11px] text-text-muted font-bold tabular-nums">(' + enNum(fc.length) + ')</span>' + (D.courierStatusFilter ? '<span class="text-[11px] text-text-muted font-bold">— ' + getStatusLabel(D.courierStatusFilter) + ' <button type="button" data-clear-cfilter class="text-red-500 hover:text-red-400 mr-1 cursor-pointer">✕</button></span>' : '') + '</h3>';
    h += '<div class="flex items-center gap-2 w-full sm:w-auto">';
    h += '<div class="w-36 shrink-0">' + _renderCustomSelect({
      id: 'courier-sort',
      label: 'الترتيب',
      iconName: 'sliders',
      value: D.courierSortBy,
      variant: 'field',
      compact: true,
      searchable: false,
      options: [
        { value: 'نسبة-تنازلي', label: 'الأعلى نسبة' },
        { value: 'نسبة-تصاعدي', label: 'الأقل نسبة' },
        { value: 'شحنات-تنازلي', label: 'الأعلى شحنات' },
        { value: 'شحنات-تصاعدي', label: 'الأقل شحنات' },
        { value: 'توريد-تنازلي', label: 'الأعلى توريداً' }
      ]
    }) + '</div>';
    h += '<input type="text" data-admin-rep-search value="' + escHtml(D.adminRepSearch) + '" placeholder="بحث باسم المندوب..." class="flex-1 sm:w-48 bg-bg-main text-xs text-text-main border border-border-strong rounded-xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary focus:border-transparent transition-all" />';
    h += '</div></div>';

    h += '<div class="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">';
    var sorted = fc.slice().sort(function(a, b) {
      if (D.courierSortBy === 'نسبة-تنازلي') return b.rate - a.rate;
      if (D.courierSortBy === 'نسبة-تصاعدي') return a.rate - b.rate;
      if (D.courierSortBy === 'شحنات-تصاعدي') return a.total - b.total;
      if (D.courierSortBy === 'توريد-تنازلي') return b.remittance - a.remittance;
      return b.total - a.total;
    });
    if (sorted.length > 0) {
      sorted.forEach(function(c) {
        var expanded = D.expandedCouriers.has(c.name);
        var rc = _statsRateColor(c.rate);
        h += '<div data-courier-card="' + escHtml(c.name) + '" class="border border-border-subtle rounded-2xl p-3 bg-bg-main hover:border-border-strong transition-all space-y-2.5">';
        // Top header row
        h += '<div class="flex items-center justify-between gap-2">';
        h += '<div class="flex items-center gap-2.5 min-w-0">';
        h += _statsRingSvg(c.rate, 44, 4.5);
        h += '<div class="min-w-0"><h4 class="font-extrabold text-text-main text-sm truncate">' + escHtml(c.name) + '</h4>';
        h += '<div class="text-[10px] font-bold text-text-muted tabular-nums mt-0.5">' + enNum(c.delivered) + ' من ' + enNum(c.total) + ' شحنة</div></div>';
        h += '</div>';
        h += '<button type="button" data-toggle-courier="' + escHtml(c.name) + '" class="px-2.5 py-1.5 rounded-lg border border-border-subtle bg-bg-surface text-[10px] font-bold text-text-main flex items-center gap-1 cursor-pointer shrink-0 hover:border-border-strong">' + (expanded ? 'إخفاء' : 'التفاصيل') + ' ' + icon(expanded ? 'chevron-down' : 'chevron-left', 'w-3 h-3') + '</button>';
        h += '</div>';

        // Mini stacked status bar inside card
        h += '<div class="qqq-stack-track" style="height:6px;">';
        if (c.total > 0) {
          statusItems.forEach(function(si) {
            var cv = c[si.key] || 0;
            if (!cv) return;
            h += '<div class="qqq-stack-seg" style="width:' + ((cv / c.total) * 100).toFixed(2) + '%;background:' + si.hex + ';" title="' + si.label + ': ' + enNum(cv) + '"></div>';
          });
        }
        h += '</div>';

        // Direct financial preview strip (always visible)
        h += '<div class="grid grid-cols-3 gap-1.5 text-center">';
        h += '<div class="py-1.5 px-1 rounded-lg bg-blue-500/5 border border-blue-500/15"><span class="text-[9px] text-blue-500 font-bold block">المدفوع</span><span class="text-[11px] font-black text-blue-500 tabular-nums">' + enNum((c.paid || 0).toLocaleString('en-US')) + '</span></div>';
        h += '<div class="py-1.5 px-1 rounded-lg bg-amber-500/5 border border-amber-500/15"><span class="text-[9px] text-amber-500 font-bold block">العمولة</span><span class="text-[11px] font-black text-amber-500 tabular-nums">' + enNum((c.commission || 0).toLocaleString('en-US')) + '</span></div>';
        h += '<div class="py-1.5 px-1 rounded-lg bg-sky-500/5 border border-sky-500/15"><span class="text-[9px] text-sky-500 font-bold block">التوريد</span><span class="text-[11px] font-black text-sky-500 tabular-nums">' + enNum((c.remittance || 0).toLocaleString('en-US')) + '</span></div>';
        h += '</div>';

        if (expanded) {
          var items = [
            { label: getStatusLabel('قيد التوصيل'), key: 'قيد التوصيل', iconName: 'truck', tc: 'text-amber-500', bc: 'border-amber-500/15', bg: 'bg-amber-500/5' },
            { label: getStatusLabel('تم'), key: 'تم', iconName: 'check-circle', tc: 'text-emerald-500', bc: 'border-emerald-500/15', bg: 'bg-emerald-500/5', pk: 'paidForDone' },
            { label: getStatusLabel('تعديل سعر'), key: 'تعديل سعر', iconName: 'tag', tc: 'text-slate-600 dark:text-gray-400', bc: 'border-gray-500/15', bg: 'bg-gray-500/5', pk: 'paidForPA' },
            { label: getStatusLabel('شحن'), key: 'شحن', iconName: 'send', tc: 'text-blue-500', bc: 'border-blue-500/15', bg: 'bg-blue-500/5', pk: 'paidForShip' },
            { label: getStatusLabel('الغاء'), key: 'الغاء', iconName: 'x-circle', tc: 'text-red-500', bc: 'border-red-500/15', bg: 'bg-red-500/5' },
            { label: getStatusLabel('مؤجل'), key: 'مؤجل', iconName: 'clock', tc: 'text-orange-500', bc: 'border-orange-500/15', bg: 'bg-orange-500/5' }
          ];
          h += '<div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-center pt-1 border-t border-border-subtle animate-fadeIn">';
          items.forEach(function(it) {
            var cnt = c[it.key] || 0;
            var ip = c.total > 0 ? Math.round((cnt / c.total) * 100) : 0;
            h += '<div class="p-2 rounded-lg border ' + it.bc + ' ' + it.bg + '"><span class="text-[10px] flex items-center justify-center gap-1 mb-0.5 font-bold ' + it.tc + '">' + icon(it.iconName, 'w-3 h-3') + ' ' + it.label + '</span><span class="text-xs font-extrabold tabular-nums ' + it.tc + '">' + enNum(cnt) + ' <span class="text-[9px] opacity-75">(' + enNum(ip) + '%)</span></span>';
            if (it.pk) h += '<span class="text-[10px] block mt-0.5 font-bold tabular-nums ' + it.tc + '">' + enNum((c[it.pk] || 0).toLocaleString('en-US')) + '</span>';
            h += '</div>';
          });
          h += '</div>';
        }
        h += '</div>';
      });
    } else {
      h += '<div class="md:col-span-2 text-center py-6 text-text-muted text-sm">لا يوجد مناديب مطابقين للبحث</div>';
    }
    h += '</div></div></div>';
    return h;
  }

  // آخر ظهور: متصل = خلال 5 دقائق
  function _qqqPresence(u) {
    var t = u && u.last_seen ? new Date(u.last_seen).getTime() : 0;
    if (!t) return { cls: 'text-text-muted', text: 'لم يدخل بعد' };
    var d = Date.now() - t;
    if (d < 5 * 60 * 1000) return { cls: 'text-emerald-600 dark:text-emerald-400', text: '● متصل الآن' };
    var m = Math.floor(d / 60000);
    if (m < 60) return { cls: 'text-text-muted', text: 'آخر ظهور: منذ ' + m + ' دقيقة' };
    var h2 = Math.floor(m / 60);
    if (h2 < 24) return { cls: 'text-text-muted', text: 'آخر ظهور: منذ ' + h2 + ' ساعة' };
    return { cls: 'text-text-muted', text: 'آخر ظهور: منذ ' + Math.floor(h2 / 24) + ' يوم' };
  }

  function _renderAdminUsers() {
    var h = '<div class="space-y-5">';
    h += '<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-border-subtle pb-3 gap-3">';
    h += '<div><h2 class="text-lg font-bold text-text-main flex items-center gap-2">' + icon('users', 'w-5 h-5 text-primary') + ' إدارة الحسابات</h2></div>';
    h += '<button type="button" data-show-user-form class="flex items-center justify-center gap-2 bg-primary hover:bg-primary-hover text-white font-bold py-2.5 px-4 rounded-xl text-sm transition-all shadow-sm active:scale-[0.98] cursor-pointer">' + icon('user-plus', 'w-4 h-4') + (_isSupervisor(Auth.user) ? ' إضافة مندوب جديد' : ' إضافة حساب جديد') + '</button>';
    h += '</div>';


    var roleTabMap = { 'مدراء': 'admin', 'مناديب': 'rep', 'متابعة': 'follower', 'راسلين': 'sender', 'مشرفين': 'supervisor' };
    var _sup = _isSupervisor(Auth.user);
    var filteredUsers = D.usersList
      .filter(function(u) { return !_sup || u.role === 'rep'; })
      .filter(function(u) { return D.userRoleTab === 'الكل' || u.role === (roleTabMap[D.userRoleTab] || 'rep') || (D.userRoleTab === 'مدراء' && u.role === 'manager'); })
      .filter(function(u) {
        if (!D.usersSearchQuery.trim()) return true;
        var q = D.usersSearchQuery.toLowerCase();
        return (u.username || '').toLowerCase().includes(q) || (u.phone || '').includes(q) || (u.email || '').toLowerCase().includes(q);
      });

    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">';
    h += '<div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">';
    h += '<h3 class="text-sm font-bold text-text-main flex items-center gap-2">' + icon('users', 'w-4 h-4 text-primary') + (_sup ? ' قائمة المناديب (' : ' قائمة الحسابات (') + filteredUsers.length + ')</h3>';
    h += '<input type="text" data-users-search value="' + escHtml(D.usersSearchQuery) + '" placeholder="البحث بالاسم أو الموبايل..." class="w-full sm:w-64 bg-bg-main text-sm text-text-main border border-border-strong rounded-xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary focus:border-transparent transition-all" />';
    h += '</div>';

    if (!_sup) {
    h += '<div class="flex flex-wrap gap-1 p-1 bg-bg-main rounded-xl border border-border-subtle w-fit">';
    // عدّاد كل تبويب يحسب من كل الحسابات (بدون البحث)
    var roleCountMap = { 'مدراء': 'admin', 'مناديب': 'rep', 'متابعة': 'follower', 'راسلين': 'sender', 'مشرفين': 'supervisor' };
    var roleCounts = { 'الكل': D.usersList.length };
    Object.keys(roleCountMap).forEach(function(k) { roleCounts[k] = D.usersList.filter(function(u) { return u.role === roleCountMap[k] || (k === 'مدراء' && u.role === 'manager'); }).length; });
    ['الكل', 'مدراء', 'مناديب', 'متابعة', 'راسلين', 'مشرفين'].forEach(function(role) {
      h += '<button type="button" data-role-tab="' + role + '" class="px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ' + (D.userRoleTab === role ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">' + role + ' <span class="tabular-nums opacity-80">(' + enNum(roleCounts[role]) + ')</span></button>';
    });
    h += '</div>';
    }

    if (D.isUsersLoading && D.usersList.length === 0) {
      h += '<div class="text-center py-8"><div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div><p class="text-xs text-text-muted">جاري تحميل الحسابات...</p></div>';
    } else {
      h += '<div class="grid grid-cols-1 md:grid-cols-2 gap-3">';
      var user = Auth.user;
      filteredUsers.forEach(function(u) {
        var isSelf = u.id === user.id;
        var borderCls = !u.approved ? 'opacity-75 border-dashed border-red-500/35 bg-red-500/5' : 'border-border-subtle bg-bg-main';
        h += '<div class="border rounded-xl p-4 flex flex-col justify-between gap-3 transition-all hover:border-border-strong ' + borderCls + '">';
        h += '<div class="space-y-1"><div class="flex items-center justify-between gap-2"><h4 class="font-bold text-text-main text-sm truncate">' + escHtml(u.username) + (isSelf ? ' <span class="text-[11px] text-primary font-bold">(أنت)</span>' : '') + '</h4>';
        var roleColor = (u.role === 'admin' || u.role === 'manager') ? 'text-amber-600 dark:text-amber-400' : u.role === 'follower' ? 'text-emerald-600 dark:text-emerald-400' : u.role === 'sender' ? 'text-purple-600 dark:text-purple-400' : u.role === 'supervisor' ? 'text-rose-600 dark:text-rose-400' : 'text-blue-600 dark:text-blue-400';
        var roleLabel = u.role === 'admin' ? 'مدير عام' : u.role === 'manager' ? 'مدير المشروع' : u.role === 'follower' ? 'متابعة' : u.role === 'sender' ? 'راسل' : u.role === 'supervisor' ? 'مشرف' : 'مندوب';
        h += '<span class="text-xs font-bold shrink-0 ' + roleColor + '">' + roleLabel + '</span></div>';
        var pres = _qqqPresence(u);
        h += '<div class="text-xs text-text-muted flex items-center gap-2 tabular-nums"><span>' + escHtml(u.phone || '') + '</span><span aria-hidden="true">·</span><span>' + new Date(u.created_at).toLocaleDateString('en-GB') + '</span></div>';
        h += '<div class="text-[11px] font-semibold ' + pres.cls + '">' + pres.text + '</div></div>';
        h += '<div class="flex flex-wrap items-center justify-end gap-1.5 border-t pt-3 border-border-subtle">';
        if (u.role === 'rep' && !_sup) {
          var gpsMandatory = u.tracking_enabled === true;
          h += '<button type="button" data-toggle-user-gps="' + u.id + '" class="flex items-center gap-1 text-[11px] px-2.5 py-1.5 rounded-lg border font-bold transition-all cursor-pointer ' + (gpsMandatory ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-400 border-emerald-500/35' : 'bg-bg-surface hover:bg-black/5 dark:hover:bg-white/5 text-text-muted border-border-strong') + '" title="' + (gpsMandatory ? 'GPS إجباري الآن — اضغط لتجاهل الإلزام لهذا المندوب' : 'GPS غير إجباري — اضغط لإلزام المندوب بتفعيل GPS') + '">' + icon('compass', 'w-3.5 h-3.5') + (gpsMandatory ? ' GPS إلزامي' : ' تفعيل إجبار GPS') + '</button>';
        }
        h += '<button type="button" data-toggle-approve="' + u.id + '"' + (isSelf ? ' disabled' : '') + ' class="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ' + (u.approved ? 'bg-red-500/10 hover:bg-red-500/20 text-red-500 border-red-500/20' : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 border-emerald-500/20') + '" title="' + (u.approved ? 'إيقاف الحساب' : 'تفعيل الحساب') + '">' + (u.approved ? icon('user-x', 'w-3.5 h-3.5') + ' إيقاف' : icon('user-check', 'w-3.5 h-3.5') + ' تفعيل') + '</button>';
        h += '<button type="button" data-edit-user="' + u.id + '" class="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-border-subtle bg-bg-surface hover:bg-black/5 dark:hover:bg-white/5 text-text-main font-bold transition-all cursor-pointer" title="تعديل الحساب">' + icon('edit-2', 'w-3.5 h-3.5') + ' تعديل</button>';
        h += '<button type="button" data-delete-user="' + u.id + '" data-username="' + escHtml(u.username) + '"' + (isSelf ? ' disabled' : '') + ' class="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-red-500/20 bg-red-500/5 hover:bg-red-500/15 text-red-500 font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer" title="حذف الحساب نهائياً">' + icon('trash', 'w-3.5 h-3.5') + '</button>';
        h += '</div></div>';
      });
      h += '</div>';
    }
    h += '</div></div>';
    return h;
  }

  var _archiveStatsCache = { data: null, timestamp: 0 };
  var _ARCHIVE_STATS_CACHE_TTL = 60000;

  async function _fetchArchiveStats() {
    var user = Auth.user;
    if (!user || !_isAdm(user)) return;
    var now = Date.now();
    if (_archiveStatsCache.data && (now - _archiveStatsCache.timestamp) < _ARCHIVE_STATS_CACHE_TTL) {
      D.archiveStats = _archiveStatsCache.data;
      return;
    }
    try {
      var results = await Promise.all([
        supabaseClient.rpc('get_archive_summary'),
        supabaseClient.rpc('get_archive_daily_summary'),
        supabaseClient.rpc('get_archive_rep_summary')
      ]);
      if (results[0].error || results[1].error || results[2].error) throw (results[0].error || results[1].error || results[2].error);
      var data = { summary: results[0].data || [], daily: results[1].data || [], reps: results[2].data || [] };
      D.archiveStats = data;
      _archiveStatsCache = { data: data, timestamp: now };
    } catch (e) {
      console.warn('RPC get_archive_* failed, falling back to client-side computation', e);
      await _fetchArchiveStatsLegacy();
    }
  }

  async function _fetchArchiveStatsLegacy() {
    try {
      var tables = getTableNames();
      var pageSize = 1000;
      var allArchived = [];
      for (var start = 0; ; start += pageSize) {
        var result = await supabaseClient.from(tables.invoices).select('اليومية, ارشيف, الحالة, المدفوع, "عمولة المندوب", المندوب').not('ارشيف', 'is', null).range(start, start + pageSize - 1);
        if (!result.data || result.data.length === 0) break;
        result.data.forEach(function(s) {
          var v = s['ارشيف'];
          if (v === true || v === 'true' || v === '1' || (String(v).trim() !== '' && String(v).trim() !== 'false' && String(v).trim() !== '0')) allArchived.push(s);
        });
        if (result.data.length < pageSize) break;
      }
      var statusCounts = {};
      var totalPaid = 0, totalComm = 0;
      allArchived.forEach(function(s) {
        var st = normalizeStatusName(s['الحالة']);
        statusCounts[st] = (statusCounts[st] || 0) + 1;
        if (PAID_STATUSES.indexOf(st) !== -1) { totalPaid += Number(s['المدفوع'] || 0); totalComm += Number(s['عمولة المندوب'] || 0); }
      });
      var summary = Object.keys(statusCounts).map(function(st) {
        var paid = 0, comm = 0;
        allArchived.forEach(function(s) { var ss = normalizeStatusName(s['الحالة']); if (ss === st && PAID_STATUSES.indexOf(ss) !== -1) { paid += Number(s['المدفوع'] || 0); comm += Number(s['عمولة المندوب'] || 0); } });
        return { status: st, cnt: statusCounts[st], paid_sum: paid, commission_sum: comm };
      });
      var dailyMap = {};
      allArchived.forEach(function(s) {
        var d = (s['اليومية'] || '').trim(); if (!d) return;
        if (!dailyMap[d]) dailyMap[d] = { cnt: 0, paid: 0, comm: 0 };
        dailyMap[d].cnt++;
        var st = normalizeStatusName(s['الحالة']);
        if (PAID_STATUSES.indexOf(st) !== -1) { dailyMap[d].paid += Number(s['المدفوع'] || 0); dailyMap[d].comm += Number(s['عمولة المندوب'] || 0); }
      });
      var daily = Object.keys(dailyMap).map(function(d) { return { 'اليومية': d, cnt: dailyMap[d].cnt, remittance: dailyMap[d].paid - dailyMap[d].comm }; });
      var repMap = {};
      allArchived.forEach(function(s) {
        var r = (s['المندوب'] || '').trim() || 'غير محدد';
        if (!repMap[r]) repMap[r] = { cnt: 0, comm: 0, paid: 0 };
        repMap[r].cnt++;
        var st = normalizeStatusName(s['الحالة']);
        if (PAID_STATUSES.indexOf(st) !== -1) { repMap[r].comm += Number(s['عمولة المندوب'] || 0); repMap[r].paid += Number(s['المدفوع'] || 0); }
      });
      var reps = Object.keys(repMap).map(function(r) { return { 'المندوب': r, cnt: repMap[r].cnt, commission: repMap[r].comm, remittance: repMap[r].paid - repMap[r].comm }; }).sort(function(a, b) { return b.cnt - a.cnt; });
      var data = { summary: summary, daily: daily, reps: reps };
      D.archiveStats = data;
    } catch (e) { console.error('Legacy archive stats fetch failed', e); }
  }

  function _renderArchiveDonutChart(statusCounts) {
    var colors = { 'تم': '#10b981', 'تعديل سعر': '#9ca3af', 'شحن': '#3b82f6', 'الغاء': '#ef4444' };
    var total = Object.values(statusCounts).reduce(function(a, b) { return a + b; }, 0) || 1;
    var r = 60, cx = 70, cy = 70, circumference = 2 * Math.PI * r;
    var offset = 0, svg = '<svg viewBox="0 0 140 140" class="w-32 h-32 mx-auto">';
    Object.keys(statusCounts).forEach(function(key) {
      var val = statusCounts[key];
      if (!val) return;
      var frac = val / total;
      var dash = frac * circumference;
      svg += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + colors[key] + '" stroke-width="18" stroke-dasharray="' + dash + ' ' + circumference + '" stroke-dashoffset="' + (-offset) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')"/>';
      offset += dash;
    });
    svg += '</svg>';
    return svg;
  }

  function _renderArchiveSummaryBlock() {
    var data = D.archiveStats;
    if (!data) {
      if (!D._archiveStatsFetching) {
        D._archiveStatsFetching = true;
        _fetchArchiveStats().then(function() { D._archiveStatsFetching = false; if (D.adminTab === 'stats') _renderAdminTabPanel(); }, function() { D._archiveStatsFetching = false; });
      }
      return '<div class="mt-6 text-center py-6"><div class="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mx-auto mb-2"></div><p class="text-xs text-text-muted">جاري تحميل الملخص العام...</p></div>';
    }
    var statusCounts = { 'تم': 0, 'تعديل سعر': 0, 'شحن': 0, 'الغاء': 0 };
    (data.summary || []).forEach(function(row) {
      var st = (row.status || '').trim();
      if (st in statusCounts) statusCounts[st] = Number(row.cnt || 0);
    });
    var totalCount = Object.values(statusCounts).reduce(function(a, b) { return a + b; }, 0);
    var h = '<div class="mt-6 bg-bg-surface border border-border-subtle rounded-2xl p-5 shadow-sm">';
    h += '<h3 class="text-xs font-bold text-text-main mb-3 flex items-center gap-2">' + icon('box', 'w-3.5 h-3.5 text-primary') + ' ملخص عام للمؤرشفة</h3>';
    h += _renderArchiveStatusRings(statusCounts, totalCount);
    h += '</div>';
    return h;
  }

  function _renderArchiveStatusRings(statusCounts, totalCount) {
    var total = totalCount || 1;
    var r = 28, cx = 34, cy = 34, circumference = 2 * Math.PI * r;
    var groups = [
      { label: getStatusLabel('تم'), iconName: 'check-circle', ic: 'text-emerald-500', val: (statusCounts['تم'] || 0) + (statusCounts['تعديل سعر'] || 0), color: '#10b981' },
      { label: getStatusLabel('شحن'), iconName: 'send', ic: 'text-blue-500', val: statusCounts['شحن'] || 0, color: '#3b82f6' },
      { label: getStatusLabel('الغاء'), iconName: 'x-circle', ic: 'text-red-500', val: statusCounts['الغاء'] || 0, color: '#ef4444' }
    ];
    var animCls = D._skipStatAnim ? '' : ' stat-card-enter';
    var h = '<div class="grid grid-cols-3 gap-2">';
    groups.forEach(function(g, gIdx) {
      var pct = Math.round((g.val / total) * 100);
      var dash = (g.val / total) * circumference;
      h += '<div class="stat-card' + animCls + ' text-center text-text-main p-1.5 rounded-xl border border-border-subtle bg-black/[0.02] dark:bg-white/[0.03]" style="animation-delay:' + (gIdx * 60) + 'ms">';
      h += '<svg viewBox="0 0 68 68" class="w-14 h-14 mx-auto">';
      h += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--border-subtle, #e5e7eb)" stroke-width="7"/>';
      h += '<circle class="stat-ring-anim" cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + g.color + '" stroke-width="7" stroke-linecap="round" stroke-dasharray="' + dash + ' ' + circumference + '" transform="rotate(-90 ' + cx + ' ' + cy + ')" style="animation-delay:' + (gIdx * 90) + 'ms"/>';
      h += '<text x="' + cx + '" y="' + (cy + 4) + '" text-anchor="middle" font-size="13" font-weight="700" fill="currentColor" class="tabular-nums">' + pct + '%</text>';
      h += '</svg>';
      h += '<span class="text-[10px] font-bold text-text-muted flex items-center justify-center gap-1 mt-1"><span class="stat-icon ' + g.ic + '">' + icon(g.iconName, 'w-3 h-3') + '</span> ' + g.label + ' (' + g.val + ')</span>';
      h += '</div>';
    });
    h += '</div>';
    return h;
  }

  function _renderArchiveDailyBars(dailyData) {
    var monthNames = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
    var groups = {};
    var flatSorted = [];
    dailyData.forEach(function(row) {
      var parts = (row['اليومية'] || '').split('/');
      if (parts.length !== 3) return;
      var day = parseInt(parts[0], 10) || 0;
      var month = parseInt(parts[1], 10) || 1;
      var year = parseInt(parts[2], 10) || 0;
      var key = year + '-' + month;
      if (!groups[key]) groups[key] = { year: year, month: month, items: [] };
      var item = { day: day, month: month, year: year, cnt: Number(row.cnt || 0), full: row['اليومية'] };
      groups[key].items.push(item);
      flatSorted.push(item);
    });
    flatSorted.sort(function(a, b) { return (a.year * 10000 + a.month * 100 + a.day) - (b.year * 10000 + b.month * 100 + b.day); });
    var prevMap = {};
    for (var i = 0; i < flatSorted.length; i++) {
      if (i > 0) prevMap[flatSorted[i].full] = flatSorted[i - 1];
    }
    var keys = Object.keys(groups).sort(function(a, b) { return groups[b].year * 100 + groups[b].month - (groups[a].year * 100 + groups[a].month); });
    var h = '';
    var barIdx = 0;
    keys.forEach(function(key) {
      var g = groups[key];
      var maxCnt = Math.max.apply(null, g.items.map(function(it) { return it.cnt; })) || 1;
      var totalCnt = g.items.reduce(function(s, it) { return s + it.cnt; }, 0);
      var avgCnt = totalCnt / g.items.length;
      var trackHeightPx = 65;
      var minBarPx = 6;
      var topLabelsPx = 35;
      var bottomLabelPx = 19;
      var totalHeightPx = topLabelsPx + trackHeightPx + bottomLabelPx;
      var avgLinePx = Math.round((avgCnt / maxCnt) * trackHeightPx);
      h += '<div class="mb-4">';
      h += '<div class="text-xs font-bold text-text-muted mb-2">' + monthNames[g.month - 1] + ' ' + g.year + '</div>';
      h += '<div class="relative" style="height:' + totalHeightPx + 'px">';
      h += '<div class="absolute left-0 right-0 border-t border-dashed border-black/15 dark:border-white/15" style="bottom:' + (avgLinePx + bottomLabelPx) + 'px"></div>';
      h += '<div class="absolute left-0 right-0 flex items-end gap-2" style="bottom:' + bottomLabelPx + 'px">';
      g.items.sort(function(a, b) { return a.day - b.day; }).forEach(function(it) {
        var barHeightPx = Math.max(minBarPx, Math.round((it.cnt / maxCnt) * trackHeightPx));
        var isTop = it.cnt === maxCnt;
        var barBg = isTop
          ? 'background:linear-gradient(to top, var(--color-primary, #6366f1), color-mix(in srgb, var(--color-primary, #6366f1) 40%, white))'
          : 'background:linear-gradient(to top, var(--color-primary, #6366f1), color-mix(in srgb, var(--color-primary, #6366f1) 50%, white)); opacity:' + Math.max(0.5, it.cnt / maxCnt);
        var prev = prevMap[it.full];
        var growthHtml = '';
        if (prev) {
          var diff = it.cnt - prev.cnt;
          if (prev.cnt === 0 && it.cnt > 0) {
            growthHtml = '<span class="text-[9px] font-bold text-emerald-500 block leading-none">\u062C\u062F\u064A\u062F</span>';
          } else if (prev.cnt === 0 && it.cnt === 0) {
            growthHtml = '<span class="text-[9px] text-text-muted block leading-none">-</span>';
          } else {
            var growthPct = Math.round((diff / prev.cnt) * 100);
            if (diff > 0) {
              growthHtml = '<span class="text-[9px] font-bold text-emerald-500 block leading-none">\u25B2' + growthPct + '%</span>';
            } else if (diff < 0) {
              growthHtml = '<span class="text-[9px] font-bold text-red-500 block leading-none">\u25BC' + Math.abs(growthPct) + '%</span>';
            } else {
              growthHtml = '<span class="text-[9px] text-text-muted block leading-none">0%</span>';
            }
          }
        }
        var tooltipText = it.full + ' | ' + it.cnt + ' \u0634\u062D\u0646\u0629' + (prev ? ' | ' + (growthHtml ? growthHtml.replace(/<[^>]*>/g, '') : '-') : '');
        h += '<div class="flex flex-col items-center flex-shrink-0" style="width:28px">';
        h += growthHtml;
        if (isTop) h += '<span style="font-size:8px;line-height:1;margin-bottom:1px">\u2B50</span>';
        h += '<span class="text-[9px] font-bold text-primary mb-1">' + it.cnt + '</span>';
        h += '<div title="' + tooltipText + '" class="w-full rounded-t-md cursor-pointer" style="height:' + barHeightPx + 'px;' + barBg + ';transform-origin:bottom;animation:barGrow 0.35s ease-out ' + Math.min(barIdx * 18, 220) + 'ms both"></div>';
        h += '<span class="text-[9px] text-text-muted mt-1">' + it.day + '</span>';
        h += '</div>';
        barIdx++;
      });
      h += '</div></div>';
    });
    return h || '<p class="text-xs text-text-muted text-center py-4">\u0644\u0627 \u062A\u0648\u062C\u062F \u064A\u0648\u0645\u064A\u0627\u062A \u0645\u0622\u0631\u0634\u0641\u0629</p>';
  }

  var _ENTITY_CACHE_TTL = 600000;

  async function _fetchArchiveEntityRows() {
    if (D._archiveEntityRawRows && (Date.now() - D._archiveEntityCacheTs) < _ENTITY_CACHE_TTL) return;
    if (D._archiveEntityLoading) return;
    D._archiveEntityLoading = true;
    try {
      var tables = getTableNames();
      var pageSize = 1000;
      var allRows = [];
      for (var start = 0; ; start += pageSize) {
        var result = await supabaseClient.from(tables.invoices)
          .select('"اليومية", "المندوب", "الحالة", "الراسل"')
          .not('ارشيف', 'is', null)
          .range(start, start + pageSize - 1);
        if (!result.data || result.data.length === 0) break;
        allRows = allRows.concat(result.data);
        if (result.data.length < pageSize) break;
      }
      D._archiveEntityRawRows = allRows;
      D._archiveEntityCacheTs = Date.now();
    } catch (e) {
      console.error('Failed to fetch archive entity rows', e);
      Toast.error('ثبَت خطأ أثناء جلب بيانات الأدئة');
    } finally {
      D._archiveEntityLoading = false;
    }
  }

  function _getEntityDailyData(entityField, entityValue) {
    if (!D._archiveEntityRawRows || !entityValue) return [];
    var dayMap = {};
    D._archiveEntityRawRows.forEach(function(row) {
      var val = (row[entityField] || '').trim();
      if (val !== entityValue) return;
      var day = (row['اليومية'] || '').trim();
      if (!day) return;
      if (!dayMap[day]) dayMap[day] = { total: 0, success: 0, reject: 0 };
      dayMap[day].total++;
      var st = normalizeStatusName(row['الحالة']);
      if (PAID_STATUSES.indexOf(st) !== -1) dayMap[day].success++;
      else if (st === 'الغاء') dayMap[day].reject++;
    });
    var result = [];
    Object.keys(dayMap).forEach(function(day) {
      var d = dayMap[day];
      result.push({ day: day, total: d.total, success: d.success, reject: d.reject, rate: d.total > 0 ? Math.round((d.success / d.total) * 100) : 0 });
    });
    result.sort(function(a, b) {
      var ap = a.day.split('/'), bp = b.day.split('/');
      if (ap.length === 3 && bp.length === 3) {
        var aKey = parseInt(ap[2]) * 10000 + parseInt(ap[1]) * 100 + parseInt(ap[0]);
        var bKey = parseInt(bp[2]) * 10000 + parseInt(bp[1]) * 100 + parseInt(bp[0]);
        return aKey - bKey;
      }
      return a.day.localeCompare(b.day);
    });
    return result;
  }

  function _renderEntityDailyBars(data) {
    if (!data || data.length === 0) return '<p class="text-xs text-text-muted text-center py-4">لا توجد شحنات مؤرشفة لهذا المندوب/الراسل</p>';
    var monthNames = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
    var groups = {};
    var flatSorted = [];
    data.forEach(function(row) {
      var parts = row.day.split('/');
      if (parts.length !== 3) return;
      var day = parseInt(parts[0], 10) || 0;
      var month = parseInt(parts[1], 10) || 1;
      var year = parseInt(parts[2], 10) || 0;
      var key = year + '-' + month;
      if (!groups[key]) groups[key] = { year: year, month: month, items: [] };
      var item = { day: day, month: month, year: year, total: row.total, success: row.success, reject: row.reject, rate: row.rate, full: row.day };
      groups[key].items.push(item);
      flatSorted.push(item);
    });
    var maxTotal = Math.max.apply(null, data.map(function(d) { return d.total; })) || 1;
    var trackHeightPx = 65, minBarPx = 6, topLabelsPx = 35, bottomLabelPx = 19;
    var totalHeightPx = topLabelsPx + trackHeightPx + bottomLabelPx;

    var highlightHighest = null, highlightLowest = null, highlightBestRate = null, highlightWorstRate = null;
    var candidatesLowest = data.filter(function(d) { return d.total > 0; });
    data.forEach(function(d) {
      if (d.total > 0) {
        if (!highlightHighest || d.total > highlightHighest.total) highlightHighest = d;
        if (!highlightBestRate || d.rate > highlightBestRate.rate || (d.rate === highlightBestRate.rate && d.total > highlightBestRate.total)) highlightBestRate = d;
      }
    });
    if (candidatesLowest.length > 0) {
      highlightLowest = candidatesLowest[0];
      candidatesLowest.forEach(function(d) { if (d.total < highlightLowest.total) highlightLowest = d; });
    }
    var worstRateCandidates = data.filter(function(d) { return d.total >= 3; });
    if (worstRateCandidates.length > 0) {
      highlightWorstRate = worstRateCandidates[0];
      worstRateCandidates.forEach(function(d) { if (d.rate < highlightWorstRate.rate || (d.rate === highlightWorstRate.rate && d.total > highlightWorstRate.total)) highlightWorstRate = d; });
    }

    var keys = Object.keys(groups).sort(function(a, b) {
      return (groups[b].year * 100 + groups[b].month) - (groups[a].year * 100 + groups[a].month);
    });
    var h = '';
    keys.forEach(function(key) {
      var g = groups[key];
      h += '<div class="mb-4">';
      h += '<div class="text-xs font-bold text-text-muted mb-2">' + monthNames[g.month - 1] + ' ' + g.year + '</div>';
      h += '<div class="relative" style="height:' + totalHeightPx + 'px">';
      h += '<div class="absolute left-0 right-0 flex items-end gap-2" style="bottom:' + bottomLabelPx + 'px">';
      g.items.sort(function(a, b) { return a.day - b.day; }).forEach(function(it) {
        var barHeightPx = Math.max(minBarPx, Math.round((it.total / maxTotal) * trackHeightPx));
        var rate = it.rate;
        var barColor;
        if (rate >= 85) barColor = 'linear-gradient(to top, #059669, #10b981)';
        else if (rate >= 60) barColor = 'linear-gradient(to top, #d97706, #f59e0b)';
        else barColor = 'linear-gradient(to top, #dc2626, #ef4444)';

        var badges = '';
        var isHighest = highlightHighest && it.full === highlightHighest.full;
        var isLowest = highlightLowest && it.full === highlightLowest.full && highlightHighest && highlightLowest.full !== highlightHighest.full;
        var isBestRate = highlightBestRate && it.full === highlightBestRate.full;
        var isWorstRate = highlightWorstRate && it.full === highlightWorstRate.full;
        if (isHighest) badges += '<span style="font-size:8px;line-height:1;margin-bottom:1px" title="أكثر عدد شحنات">📈</span>';
        if (isLowest) badges += '<span style="font-size:8px;line-height:1;margin-bottom:1px" title="أقل عدد شحنات">📉</span>';
        if (isBestRate) badges += '<span style="font-size:8px;line-height:1;margin-bottom:1px" title="أفضل نسبة تسليم">⭐</span>';
        if (isWorstRate) badges += '<span style="font-size:8px;line-height:1;margin-bottom:1px" title="أسوأ نسبة تسليم">⚠️</span>';

        var tooltipText = it.full + ' | ' + it.total + ' شحنة | ناجح: ' + it.success + ' | مرفوض: ' + it.reject + ' | نسبة: ' + it.rate + '%';
        h += '<div class="flex flex-col items-center flex-shrink-0" style="width:28px">';
        h += badges;
        h += '<span class="text-[9px] font-bold text-text-muted mb-0.5">' + it.total + '</span>';
        h += '<span class="text-[9px] font-bold mb-1" style="color:' + (rate >= 85 ? '#10b981' : rate >= 60 ? '#f59e0b' : '#ef4444') + '">' + rate + '%</span>';
        h += '<div title="' + tooltipText + '" class="w-full rounded-t-md cursor-pointer" style="height:' + barHeightPx + 'px;background:' + barColor + ';transform-origin:bottom;animation:barGrow 0.5s ease-out"></div>';
        h += '<span class="text-[9px] text-text-muted mt-1">' + it.day + '</span>';
        h += '</div>';
      });
      h += '</div></div>';
    });
    return h;
  }
