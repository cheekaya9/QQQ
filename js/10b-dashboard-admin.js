'use strict';

/* ================================================================
   SECTION 10b: PAGE — DASHBOARD (ADMIN)
   ================================================================ */

  var _dailySummaryCache = { data: null, timestamp: 0 };
  var _DAILY_SUMMARY_CACHE_TTL = 60000;

  function _isDelivered(status) {
    if (!status) return false;
    return ['تم', 'تم التسليم', 'تعديل سعر', 'شحن', 'استلم جزئي'].includes(status.trim());
  }

  function _resetUserForm() {
    D.formUsername = ''; D.formPhone = ''; D.formEmail = ''; D.formPassword = '';
    D.formRole = 'rep'; D.formApproved = true; D.formGpsRequired = true; D.editingUser = null; D.showUserForm = false;
  }

  async function _fetchDailyOptions() {
    var user = Auth.user;
    if (!user || user.role !== 'admin') return;
    var now = Date.now();
    if (_dailySummaryCache.data && (now - _dailySummaryCache.timestamp) < _DAILY_SUMMARY_CACHE_TTL) {
      D.adminDailyCounts = _dailySummaryCache.data.countMap;
      D.archivedDailies = _dailySummaryCache.data.archived;
      D.dailyOptions = _dailySummaryCache.data.dailies;
      return;
    }
    try {
      var result = await supabaseClient.rpc('get_daily_summary');
      if (result.error || !result.data) {
        await _fetchDailyOptionsLegacy();
        return;
      }
      var countMap = {};
      var archived = new Set();
      result.data.forEach(function(row) {
        var d = (row['اليومية'] || '').trim();
        if (!d) return;
        countMap[d] = Number(row.total) || 0;
        if (row.is_archived) archived.add(d);
      });
      D.adminDailyCounts = countMap;
      D.archivedDailies = archived;
      var dailies = Object.keys(countMap);
      D.dailyOptions = dailies.sort(function(a, b) {
        var aA = archived.has(a) ? 1 : 0, bA = archived.has(b) ? 1 : 0;
        if (aA !== bA) return aA - bA;
        var dA = a.match(/(\d+)-(\d+)/), dB = b.match(/(\d+)-(\d+)/);
        if (dA && dB) return (parseInt(dB[2]) * 100 + parseInt(dB[1])) - (parseInt(dA[2]) * 100 + parseInt(dA[1]));
        return _dailyToSortVal(b) - _dailyToSortVal(a);
      });
      _dailySummaryCache = { data: { countMap: countMap, archived: archived, dailies: D.dailyOptions }, timestamp: now };
    } catch(e) {
      console.error('RPC get_daily_summary failed, falling back to legacy', e);
      await _fetchDailyOptionsLegacy();
    }
  }

  async function _fetchDailyOptionsLegacy() {
    try {
      var tables = getTableNames();
      var pageSize = 1000;
      var dailyMap = new Map();
      var countMap = {};
      for (var start = 0; ; start += pageSize) {
        var result = await supabaseClient.from(tables.invoices).select('اليومية, ارشيف').not('اليومية', 'is', null).range(start, start + pageSize - 1);
        if (!result.data || result.data.length === 0) break;
        result.data.forEach(function(r) {
          var d = (r['اليومية'] || '').trim();
          if (!d) return;
          countMap[d] = (countMap[d] || 0) + 1;
          var v = r['ارشيف'];
          var isArch = v === true || v === 'true' || v === '1' || (String(v).trim() !== '' && String(v).trim() !== 'false' && String(v).trim() !== '0');
          if (isArch) dailyMap.set(d, true);
          if (!dailyMap.has(d)) dailyMap.set(d, false);
        });
        if (result.data.length < pageSize) break;
      }
      D.adminDailyCounts = countMap;
      var archived = new Set();
      var dailies = [];
      dailyMap.forEach(function(isArch, d) { dailies.push(d); if (isArch) archived.add(d); });
      D.archivedDailies = archived;
      D.dailyOptions = dailies.sort(function(a, b) {
        var aA = archived.has(a) ? 1 : 0, bA = archived.has(b) ? 1 : 0;
        if (aA !== bA) return aA - bA;
        var dA = a.match(/(\d+)-(\d+)/), dB = b.match(/(\d+)-(\d+)/);
        if (dA && dB) return (parseInt(dB[2]) * 100 + parseInt(dB[1])) - (parseInt(dA[2]) * 100 + parseInt(dA[1]));
        return _dailyToSortVal(b) - _dailyToSortVal(a);
      });
    } catch(e) { console.error('Failed to fetch daily options', e); }
  }

  function _syncAdminPendingUserNotifications(users, isPoll) {
    var user = Auth.user;
    if (!user || user.role !== 'admin') return;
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
    var timeStr = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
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
    if (!user || user.role !== 'admin') return;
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
        if (D.formRole === 'rep') await callAdminUsers({ action: 'gps', id: D.editingUser.id, enabled: gpsReq });
        Toast.success('تم تعديل حساب المندوب بنجاح');
      } else {
        var created = await callAdminUsers({ action: 'create', username: D.formUsername.trim(), phone: D.formPhone.trim(), password: D.formPassword.trim(), role: D.formRole, approved: D.formApproved });
        if (D.formRole === 'rep' && !gpsReq && created && created.id) await callAdminUsers({ action: 'gps', id: created.id, enabled: false });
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
      h += '<div><label class="block text-xs font-bold text-text-muted mb-1">البريد الإلكتروني <span class="font-normal opacity-75">(اختياري)</span></label><div class="relative"><span class="absolute inset-y-0 right-0 flex items-center pr-3 text-text-muted pointer-events-none">' + icon('mail', 'w-4 h-4') + '</span><input type="email" dir="ltr" data-form-email value="' + escHtml(D.formEmail) + '" class="w-full bg-bg-main text-sm text-text-main border border-border-strong rounded-xl pr-10 pl-3 py-2.5 text-right focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all" placeholder="اختياري — rep@example.com" /></div></div>';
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
          { value: 'admin', label: 'مدير النظام (admin)' }
        ]
      }) + '</div>';
      h += '<div class="flex flex-col justify-center gap-2 pt-2 sm:pt-5"><label class="flex items-center gap-2 cursor-pointer select-none"><input type="checkbox" data-form-approved' + (D.formApproved ? ' checked' : '') + ' class="w-4 h-4 rounded border-border-strong text-primary bg-bg-main focus:ring-primary" /><span class="text-xs font-bold text-text-main">تفعيل الحساب مباشرة</span></label><label data-form-gps-wrap class="flex items-center gap-2 cursor-pointer select-none" style="' + (D.formRole === 'rep' ? '' : 'display:none') + '"><input type="checkbox" data-form-gps-required' + (D.formGpsRequired ? ' checked' : '') + ' class="w-4 h-4 rounded border-border-strong text-emerald-500 bg-bg-main focus:ring-emerald-500" /><span class="text-xs font-bold text-text-main">إجبار المندوب على تفعيل GPS لفتح الشحنات</span></label></div>';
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
    _showDialog(D.editingUser ? 'تعديل حساب: ' + (D.editingUser.username || '') : 'إنشاء حساب جديد', _userModalHtml());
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
    return window.CallTracker ? CallTracker.renderLogsPanelHtml(D.callLogs) : '';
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

  function _renderAdminTabContent() {
    if (D.adminTab === 'stats') return _renderAdminStats();
    if (D.adminTab === 'archive') return _renderArchiveStats();
    if (D.adminTab === 'calls') return _renderAdminCallLogs();
    if (D.adminTab === 'gps') return _renderAdminGps();
    if (D.adminTab === 'usage') return _renderAdminUsage();
    if (D.adminTab === 'shipments') { D.repSubTab = 'shipments'; return _renderRepFollowerView(); }
    return _renderAdminUsers();
  }

  function _renderAdminView() {
    var h = '<div class="space-y-4">';
    h += '<div class="grid grid-cols-2 sm:flex border border-border-subtle p-1 bg-bg-surface rounded-2xl shadow-sm gap-1">';
    var tabs = [
      { id: 'stats', label: 'الإحصائيات', ico: 'trending' },
      { id: 'calls', label: 'سجل المكالمات', ico: 'phone-call' },
      { id: 'gps', label: 'خريطة GPS', ico: 'compass' },
      { id: 'users', label: 'الحسابات', ico: 'users' },
      { id: 'archive', label: 'المؤرشفة', ico: 'box' },
      { id: 'shipments', label: 'الشحنات', ico: 'box' },
      { id: 'usage', label: 'الاستهلاك', ico: 'trending' }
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

  function _renderAdminStats() {
    var filtered = D.selectedDaily === 'الكل' ? D.shipments : D.shipments.filter(function(s) { return (s['اليومية'] || '').trim() === D.selectedDaily; });
    D.adminReps = [];
    var sc = { 'تم': 0, 'قيد التوصيل': 0, 'مؤجل': 0, 'الغاء': 0, 'شحن': 0, 'تعديل سعر': 0 };
    var paidDone = 0, paidPA = 0, paidShip = 0, totalPaid = 0, totalComm = 0, other = 0;
    filtered.forEach(function(s) {
      var st = (s['الحالة'] || '').trim();
      if (st === 'الغاء') st = 'الغاء';
      if (st in sc) { sc[st]++; var p = Number(s['المدفوع'] || 0); if (st === 'تم') paidDone += p; else if (st === 'تعديل سعر') paidPA += p; else if (st === 'شحن') paidShip += p; }
      else other++;
      if (_isEligible(st)) { totalPaid += Number(s['المدفوع'] || 0); totalComm += Number(s['عمولة المندوب'] || 0); }
    });

    var filtered2 = D.courierStatusFilter ? filtered.filter(function(s) { return (s['الحالة'] || '').trim() === D.courierStatusFilter; }) : filtered;
    var cmap = {};
    filtered2.forEach(function(s) {
      var cn = s['المندوب'] || 'غير محدد';
      if (!cmap[cn]) cmap[cn] = { total: 0, delivered: 0, 'تم': 0, 'قيد التوصيل': 0, 'تعديل سعر': 0, 'شحن': 0, 'مؤجل': 0, 'الغاء': 0, paidForDone: 0, paidForPA: 0, paidForShip: 0, paid: 0, commission: 0 };
      cmap[cn].total++;
      var st = (s['الحالة'] || '').trim();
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
      return { name: e[0], total: d.total, rate: rate, 'تم': d['تم'], 'قيد التوصيل': d['قيد التوصيل'], 'تعديل سعر': d['تعديل سعر'], 'شحن': d['شحن'], 'مؤجل': d['مؤجل'], 'الغاء': d['الغاء'], paidForDone: d.paidForDone, paidForPA: d.paidForPA, paidForShip: d.paidForShip, paid: d.paid, commission: d.commission, remittance: d.paid - d.commission };
    }).sort(function(a, b) { return b.total - a.total; });

    var fc = D.adminRepSearch.trim() ? couriers.filter(function(c) { return c.name.toLowerCase().includes(D.adminRepSearch.toLowerCase()); }) : couriers;

    var dailyList = D.dailyOptions;
    var archiveSet = D.archivedDailies;
    var activeDays = dailyList.filter(function(d) { return !archiveSet.has(d); });
    var archivedDays = dailyList.filter(function(d) { return archiveSet.has(d); });

    var h = '<div class="space-y-5">';
    h += '<div class="flex flex-col sm:flex-row sm:items-center justify-between border-b border-border-subtle pb-3 gap-3">';
    h += '<div><h2 class="text-lg font-bold text-text-main flex items-center gap-2">' + icon('trending', 'w-5 h-5 text-primary') + ' إحصائيات النظام العامة</h2></div>';
    h += '<div class="flex items-center gap-2 w-full sm:w-auto">';
    var adminRepOpts = (function() {
      var base = D.selectedDaily === 'الكل' ? D.shipments : D.shipments.filter(function(s) { return (s['اليومية'] || '').trim() === D.selectedDaily; });
      var cnt = {};
      base.forEach(function(s) { var r = (s['المندوب'] || '').trim(); if (r) cnt[r] = (cnt[r] || 0) + 1; });
      return Object.keys(cnt).sort().map(function(r) { return { value: r, label: r, count: cnt[r] }; });
    })();
    var adminDailyOpts = dailyList
      .filter(function(day) { return (D.archiveFilter === 'نشطة' && !archiveSet.has(day)) || (D.archiveFilter === 'مؤرشفة' && archiveSet.has(day)); })
      .map(function(day) { return { value: day, label: day, count: D.adminDailyCounts[day] || 0, isArchived: archiveSet.has(day) }; });
    h += '<div class="flex-1 sm:w-52">' + _renderCustomSelect({
      id: 'admin-daily',
      label: 'اليومية',
      placeholder: 'كل اليوميات',
      iconName: 'calendar',
      value: D.selectedDaily,
      variant: 'filter',
      compact: true,
      emptyOption: { value: 'الكل', label: 'كل اليوميات' },
      options: adminDailyOpts,
      searchPlaceholder: 'ابحث عن اليومية...'
    }) + '</div>';
    var archActiveAdmin = D.archiveFilter === 'نشطة';
    var archLabelAdmin = archActiveAdmin ? 'نشطة' : 'مؤرشفة';
    var archCountAdmin = archActiveAdmin ? activeDays.length : archivedDays.length;
    var archColorAdmin = archActiveAdmin ? 'bg-primary/10 border-primary text-primary' : 'bg-red-500/10 border-red-500/40 text-red-500';
    h += '<button type="button" data-admin-archive class="shrink-0 text-center px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ' + archColorAdmin + '">' + icon('archive', 'w-3.5 h-3.5') + '<span>' + archLabelAdmin + '</span><span class="tabular-nums">(' + archCountAdmin + ')</span></button></div></div>';

    var totalAll = D.selectedDaily === 'الكل' ? null : filtered.length;
    var noRepCount = (D.selectedDaily === 'الكل' ? D.shipments : filtered).filter(function(s) { return !(s['المندوب'] || '').trim(); }).length;

    var animCls = D._skipStatAnim ? '' : ' stat-card-enter';
    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 shadow-sm space-y-2">';
    h += '<h3 class="text-[11px] font-bold text-text-main flex items-center gap-1.5">' + icon('box', 'w-3.5 h-3.5 text-primary') + ' توزيع حالات الشحنات</h3>';
    h += '<div class="grid grid-cols-2 gap-2">';
    h += '<div class="stat-card' + animCls + ' px-2.5 py-2 rounded-xl bg-primary/5 border border-primary/20 flex items-center justify-between gap-2" style="animation-delay:0ms"><div><span class="text-[11px] font-bold text-text-muted block">الشحنات</span><span class="text-base font-black text-primary tabular-nums">' + (totalAll === null ? '—' : enNum(totalAll)) + '</span></div><span class="w-7 h-7 rounded-lg bg-primary/15 flex items-center justify-center shrink-0"><span class="stat-icon text-primary">' + icon('package', 'w-3.5 h-3.5') + '</span></span></div>';
    h += '<div class="stat-card' + animCls + ' px-2.5 py-2 rounded-xl bg-red-500/5 border border-red-500/20 flex items-center justify-between gap-2" style="animation-delay:40ms"><div><span class="text-[11px] font-bold text-text-muted block">بدون مندوب</span><span class="text-base font-black text-red-500 tabular-nums">' + enNum(noRepCount) + '</span></div><span class="w-7 h-7 rounded-lg bg-red-500/15 flex items-center justify-center shrink-0"><span class="stat-icon text-red-500">' + icon('alert-triangle', 'w-3.5 h-3.5') + '</span></span></div>';
    h += '</div>';
    h += '<div class="grid grid-cols-3 gap-1.5 sm:gap-2">';
    h += '<div class="stat-card' + animCls + ' px-2 py-2 rounded-xl border border-border-subtle bg-bg-main flex items-center justify-between gap-1.5" style="animation-delay:80ms"><div class="min-w-0"><span class="text-[10px] font-bold text-text-muted block truncate">المدفوع</span><span class="text-xs sm:text-sm font-black text-blue-600 dark:text-blue-400 tabular-nums">' + (totalPaid || 0).toLocaleString() + '</span></div><span class="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-blue-500/15 flex items-center justify-center shrink-0"><span class="stat-icon text-blue-600 dark:text-blue-400">' + icon('banknote', 'w-3.5 h-3.5') + '</span></span></div>';
    h += '<div class="stat-card' + animCls + ' px-2 py-2 rounded-xl border border-border-subtle bg-bg-main flex items-center justify-between gap-1.5" style="animation-delay:120ms"><div class="min-w-0"><span class="text-[10px] font-bold text-text-muted block truncate">العمولة</span><span class="text-xs sm:text-sm font-black text-amber-600 dark:text-amber-400 tabular-nums">' + (totalComm || 0).toLocaleString() + '</span></div><span class="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-amber-500/15 flex items-center justify-center shrink-0"><span class="stat-icon text-amber-600 dark:text-amber-400">' + icon('coins', 'w-3.5 h-3.5') + '</span></span></div>';
    h += '<div class="stat-card' + animCls + ' px-2 py-2 rounded-xl border border-border-subtle bg-bg-main flex items-center justify-between gap-1.5" style="animation-delay:160ms"><div class="min-w-0"><span class="text-[10px] font-bold text-text-muted block truncate">التوريد</span><span class="text-xs sm:text-sm font-black text-sky-600 dark:text-sky-400 tabular-nums">' + ((totalPaid - totalComm) || 0).toLocaleString() + '</span></div><span class="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-sky-500/15 flex items-center justify-center shrink-0"><span class="stat-icon text-sky-600 dark:text-sky-400">' + icon('landmark', 'w-3.5 h-3.5') + '</span></span></div>';
    h += '</div>';

    var statusItems = [
      { label: 'قيد التوصيل', key: 'قيد التوصيل', iconName: 'truck', count: sc['قيد التوصيل'], tc: 'text-amber-600 dark:text-amber-400', ibg: 'bg-amber-500/15', active: '245,158,11' },
      { label: 'تم', key: 'تم', iconName: 'check-circle', count: sc['تم'], paid: paidDone, tc: 'text-emerald-600 dark:text-emerald-400', ibg: 'bg-emerald-500/15', active: '16,185,129' },
      { label: 'تعديل سعر', key: 'تعديل سعر', iconName: 'tag', count: sc['تعديل سعر'], paid: paidPA, tc: 'text-slate-600 dark:text-slate-300', ibg: 'bg-slate-500/15', active: '148,163,184' },
      { label: 'شحن', key: 'شحن', iconName: 'send', count: sc['شحن'], paid: paidShip, tc: 'text-blue-600 dark:text-blue-400', ibg: 'bg-blue-500/15', active: '59,130,246' },
      { label: 'الغاء', key: 'الغاء', iconName: 'x-circle', count: sc['الغاء'], tc: 'text-red-600 dark:text-red-400', ibg: 'bg-red-500/15', active: '239,68,68' },
      { label: 'مؤجل', key: 'مؤجل', iconName: 'clock', count: sc['مؤجل'], tc: 'text-orange-600 dark:text-orange-400', ibg: 'bg-orange-500/15', active: '249,115,22' },
    ];
    h += '<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 sm:gap-2">';
    statusItems.forEach(function(item, sIdx) {
      var isAct = D.courierStatusFilter === item.key;
      var actStyle = isAct ? ('--pulse-rgb:' + item.active + ';') : ('animation-delay:' + (200 + sIdx * 30) + 'ms;');
      var cardCls = 'stat-card' + (isAct ? ' stat-filter-active' : (animCls + ' hover:border-border-strong'));
      h += '<div data-status-filter="' + item.key + '" class="' + cardCls + ' px-2 py-2 rounded-xl border border-border-subtle bg-bg-main cursor-pointer transition-all flex items-center justify-between gap-1.5" style="' + actStyle + '">';
      h += '<div class="flex items-center gap-1.5 min-w-0"><span class="w-6 h-6 rounded-lg ' + item.ibg + ' flex items-center justify-center shrink-0"><span class="stat-icon ' + item.tc + '">' + icon(item.iconName, 'w-3.5 h-3.5') + '</span></span><div class="min-w-0"><span class="text-[11px] font-bold text-text-main block truncate">' + item.label + '</span>';
      if (item.paid !== undefined) h += '<span class="text-[10px] font-bold tabular-nums ' + item.tc + '">' + (item.paid || 0).toLocaleString() + '</span>';
      h += '</div></div>';
      h += '<span class="text-sm font-black tabular-nums shrink-0 ' + item.tc + '">' + item.count + '</span>';
      h += '</div>';
    });
    h += '</div></div>';

    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-4 sm:p-5 shadow-sm">';
    h += '<div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-4">';
    h += '<h3 class="text-sm font-bold text-text-main flex items-center gap-2">' + icon('users', 'w-4 h-4 text-primary') + ' إحصائيات المناديب بالتفصيل (' + fc.length + ')' + (D.courierStatusFilter ? '<span class="text-xs text-text-muted font-normal">— فلتر: ' + D.courierStatusFilter + ' <button type="button" data-clear-cfilter class="text-red-500 hover:text-red-400 mr-1 text-sm cursor-pointer">✕</button></span>' : '') + '</h3>';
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
        { value: 'شحنات-تصاعدي', label: 'الأقل شحنات' }
      ]
    }) + '</div>';
    h += '<input type="text" data-admin-rep-search value="' + escHtml(D.adminRepSearch) + '" placeholder="البحث باسم المندوب..." class="flex-1 sm:w-48 bg-bg-main text-xs sm:text-sm text-text-main border border-border-strong rounded-xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary focus:border-transparent transition-all" />';
    h += '</div></div>';

    h += '<div class="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">';
    var sorted = fc.slice().sort(function(a, b) {
      if (D.courierSortBy === 'نسبة-تنازلي') return b.rate - a.rate;
      if (D.courierSortBy === 'نسبة-تصاعدي') return a.rate - b.rate;
      if (D.courierSortBy === 'شحنات-تصاعدي') return a.total - b.total;
      return b.total - a.total;
    });
    if (sorted.length > 0) {
      sorted.forEach(function(c) {
        h += '<div class="border border-border-subtle rounded-xl p-4 bg-bg-main hover:border-border-strong transition-all">';
        h += '<div class="flex justify-between items-start mb-3"><div><h4 class="font-bold text-text-main text-sm flex items-center gap-1.5">' + icon('user', 'w-4 h-4 text-primary shrink-0') + escHtml(c.name) + '</h4>';
        h += '<span class="text-xs text-text-muted cursor-pointer hover:text-primary transition-colors flex items-center gap-1 mt-0.5" data-toggle-courier="' + escHtml(c.name) + '">' + (D.expandedCouriers.has(c.name) ? icon('chevron-down', 'w-3 h-3 inline') : icon('chevron-left', 'w-3 h-3 inline')) + icon('target', 'w-3.5 h-3.5 text-primary inline') + ' معدل التسليم: <span class="tabular-nums font-bold">' + c.rate + '%</span></span></div>';
        h += '<div class="text-left"><span class="text-xs font-bold bg-primary/10 text-primary px-2.5 py-1 rounded-lg tabular-nums inline-flex items-center gap-1">' + icon('package', 'w-3.5 h-3.5') + ' ' + c.total + ' شحنة</span></div></div>';
        h += '<div class="w-full bg-black/10 dark:bg-white/10 rounded-full h-1.5 mb-3 overflow-hidden"><div class="bg-emerald-500 h-1.5 rounded-full transition-all duration-500" style="width:' + c.rate + '%"></div></div>';

        if (D.expandedCouriers.has(c.name)) {
          var items = [
            { label: 'قيد التوصيل', key: 'قيد التوصيل', iconName: 'truck', tc: 'text-amber-500', bc: 'border-amber-500/15', bg: 'bg-amber-500/5' },
            { label: 'تم', key: 'تم', iconName: 'check-circle', tc: 'text-emerald-500', bc: 'border-emerald-500/15', bg: 'bg-emerald-500/5', pk: 'paidForDone' },
            { label: 'تعديل سعر', key: 'تعديل سعر', iconName: 'tag', tc: 'text-slate-600 dark:text-gray-400', bc: 'border-gray-500/15', bg: 'bg-gray-500/5', pk: 'paidForPA' },
            { label: 'شحن', key: 'شحن', iconName: 'send', tc: 'text-blue-500', bc: 'border-blue-500/15', bg: 'bg-blue-500/5', pk: 'paidForShip' },
            { label: 'الغاء', key: 'الغاء', iconName: 'x-circle', tc: 'text-red-500', bc: 'border-red-500/15', bg: 'bg-red-500/5' },
            { label: 'مؤجل', key: 'مؤجل', iconName: 'clock', tc: 'text-orange-500', bc: 'border-orange-500/15', bg: 'bg-orange-500/5' },
          ];
          h += '<div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-center animate-fadeIn">';
          items.forEach(function(it) {
            h += '<div class="stat-card p-2 rounded-lg border ' + it.bc + ' ' + it.bg + '"><span class="text-[11px] flex items-center justify-center gap-1 mb-0.5 font-bold ' + it.tc + '"><span class="stat-icon">' + icon(it.iconName, 'w-3.5 h-3.5') + '</span> ' + it.label + '</span><span class="text-xs font-extrabold tabular-nums ' + it.tc + '">' + (c[it.key] || 0) + '</span>';
            if (it.pk) h += '<span class="text-[10px] block mt-0.5 font-bold tabular-nums ' + it.tc + '">' + (c[it.pk] || 0).toLocaleString() + '</span>';
            h += '</div>';
          });
          h += '<div class="col-span-full h-px bg-border-subtle my-1"></div>';
          h += '<div class="stat-card bg-blue-500/5 p-2 rounded-lg border border-blue-500/15"><span class="text-[11px] text-blue-500 flex items-center justify-center gap-1 mb-0.5 font-bold"><span class="stat-icon">' + icon('banknote', 'w-3.5 h-3.5') + '</span> المدفوع</span><span class="text-xs font-extrabold text-blue-500 tabular-nums">' + (c.paid || 0).toLocaleString() + '</span></div>';
          h += '<div class="stat-card bg-amber-500/5 p-2 rounded-lg border border-amber-500/15"><span class="text-[11px] text-amber-500 flex items-center justify-center gap-1 mb-0.5 font-bold"><span class="stat-icon">' + icon('coins', 'w-3.5 h-3.5') + '</span> عمولة</span><span class="text-xs font-extrabold text-amber-500 tabular-nums">' + (c.commission || 0).toLocaleString() + '</span></div>';
          h += '<div class="stat-card bg-sky-500/5 p-2 rounded-lg border border-sky-500/15"><span class="text-[11px] text-sky-500 flex items-center justify-center gap-1 mb-0.5 font-bold"><span class="stat-icon">' + icon('landmark', 'w-3.5 h-3.5') + '</span> التوريد</span><span class="text-xs font-extrabold text-sky-500 tabular-nums">' + (c.remittance || 0).toLocaleString() + '</span></div>';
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
    h += '<button type="button" data-show-user-form class="flex items-center justify-center gap-2 bg-primary hover:bg-primary-hover text-white font-bold py-2.5 px-4 rounded-xl text-sm transition-all shadow-sm active:scale-[0.98] cursor-pointer">' + icon('user-plus', 'w-4 h-4') + ' إضافة حساب جديد</button>';
    h += '</div>';


    var roleTabMap = { 'مدراء': 'admin', 'مناديب': 'rep', 'متابعة': 'follower', 'راسلين': 'sender' };
    var filteredUsers = D.usersList
      .filter(function(u) { return D.userRoleTab === 'الكل' || u.role === (roleTabMap[D.userRoleTab] || 'rep'); })
      .filter(function(u) {
        if (!D.usersSearchQuery.trim()) return true;
        var q = D.usersSearchQuery.toLowerCase();
        return (u.username || '').toLowerCase().includes(q) || (u.phone || '').includes(q) || (u.email || '').toLowerCase().includes(q);
      });

    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">';
    h += '<div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">';
    h += '<h3 class="text-sm font-bold text-text-main flex items-center gap-2">' + icon('users', 'w-4 h-4 text-primary') + ' قائمة الحسابات (' + filteredUsers.length + ')</h3>';
    h += '<input type="text" data-users-search value="' + escHtml(D.usersSearchQuery) + '" placeholder="البحث باسم أو هاتف أو بريد..." class="w-full sm:w-64 bg-bg-main text-sm text-text-main border border-border-strong rounded-xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary focus:border-transparent transition-all" />';
    h += '</div>';

    h += '<div class="flex flex-wrap gap-1 p-1 bg-bg-main rounded-xl border border-border-subtle w-fit">';
    // عدّاد كل تبويب يحسب من كل الحسابات (بدون البحث)
    var roleCountMap = { 'مدراء': 'admin', 'مناديب': 'rep', 'متابعة': 'follower', 'راسلين': 'sender' };
    var roleCounts = { 'الكل': D.usersList.length };
    Object.keys(roleCountMap).forEach(function(k) { roleCounts[k] = D.usersList.filter(function(u) { return u.role === roleCountMap[k]; }).length; });
    ['الكل', 'مدراء', 'مناديب', 'متابعة', 'راسلين'].forEach(function(role) {
      h += '<button type="button" data-role-tab="' + role + '" class="px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ' + (D.userRoleTab === role ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">' + role + ' <span class="tabular-nums opacity-80">(' + enNum(roleCounts[role]) + ')</span></button>';
    });
    h += '</div>';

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
        var roleColor = u.role === 'admin' ? 'text-amber-600 dark:text-amber-400' : u.role === 'follower' ? 'text-emerald-600 dark:text-emerald-400' : u.role === 'sender' ? 'text-purple-600 dark:text-purple-400' : 'text-blue-600 dark:text-blue-400';
        var roleLabel = u.role === 'admin' ? 'مدير' : u.role === 'follower' ? 'متابعة' : u.role === 'sender' ? 'راسل' : 'مندوب';
        h += '<span class="text-xs font-bold shrink-0 ' + roleColor + '">' + roleLabel + '</span></div>';
        var pres = _qqqPresence(u);
        h += '<div class="text-xs text-text-muted flex items-center gap-2 tabular-nums"><span>' + escHtml(u.phone || '') + '</span><span aria-hidden="true">·</span><span>' + new Date(u.created_at).toLocaleDateString('en-GB') + '</span></div>';
        h += '<div class="text-[11px] font-semibold ' + pres.cls + '">' + pres.text + '</div></div>';
        h += '<div class="flex flex-wrap items-center justify-end gap-1.5 border-t pt-3 border-border-subtle">';
        if (u.role === 'rep') {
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
    if (!user || user.role !== 'admin') return;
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
        var st = (s['الحالة'] || '').trim();
        if (st === 'الغاء') st = 'الغاء';
        statusCounts[st] = (statusCounts[st] || 0) + 1;
        var eligible = st === 'تم' || st === 'تعديل سعر' || st === 'شحن';
        if (eligible) { totalPaid += Number(s['المدفوع'] || 0); totalComm += Number(s['عمولة المندوب'] || 0); }
      });
      var summary = Object.keys(statusCounts).map(function(st) {
        var paid = 0, comm = 0;
        allArchived.forEach(function(s) { var ss = (s['الحالة'] || '').trim(); if (ss === 'الغاء') ss = 'الغاء'; if (ss === st && (ss === 'تم' || ss === 'تعديل سعر' || ss === 'شحن')) { paid += Number(s['المدفوع'] || 0); comm += Number(s['عمولة المندوب'] || 0); } });
        return { status: st, cnt: statusCounts[st], paid_sum: paid, commission_sum: comm };
      });
      var dailyMap = {};
      allArchived.forEach(function(s) {
        var d = (s['اليومية'] || '').trim(); if (!d) return;
        if (!dailyMap[d]) dailyMap[d] = { cnt: 0, paid: 0, comm: 0 };
        dailyMap[d].cnt++;
        var st = (s['الحالة'] || '').trim(); if (st === 'الغاء') st = 'الغاء';
        if (st === 'تم' || st === 'تعديل سعر' || st === 'شحن') { dailyMap[d].paid += Number(s['المدفوع'] || 0); dailyMap[d].comm += Number(s['عمولة المندوب'] || 0); }
      });
      var daily = Object.keys(dailyMap).map(function(d) { return { 'اليومية': d, cnt: dailyMap[d].cnt, remittance: dailyMap[d].paid - dailyMap[d].comm }; });
      var repMap = {};
      allArchived.forEach(function(s) {
        var r = (s['المندوب'] || '').trim() || 'غير محدد';
        if (!repMap[r]) repMap[r] = { cnt: 0, comm: 0, paid: 0 };
        repMap[r].cnt++;
        var st = (s['الحالة'] || '').trim(); if (st === 'الغاء') st = 'الغاء';
        if (st === 'تم' || st === 'تعديل سعر' || st === 'شحن') { repMap[r].comm += Number(s['عمولة المندوب'] || 0); repMap[r].paid += Number(s['المدفوع'] || 0); }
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

  function _renderArchiveStatusRings(statusCounts, totalCount) {
    var total = totalCount || 1;
    var r = 28, cx = 34, cy = 34, circumference = 2 * Math.PI * r;
    var groups = [
      { label: 'تم', iconName: 'check-circle', ic: 'text-emerald-500', val: (statusCounts['تم'] || 0) + (statusCounts['تعديل سعر'] || 0), color: '#10b981' },
      { label: 'شحن', iconName: 'send', ic: 'text-blue-500', val: statusCounts['شحن'] || 0, color: '#3b82f6' },
      { label: 'الغاء', iconName: 'x-circle', ic: 'text-red-500', val: statusCounts['الغاء'] || 0, color: '#ef4444' }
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
      var st = (row['الحالة'] || '').trim();
      if (st === 'الغاء') st = 'الغاء';
      if (st === 'تم' || st === 'شحن' || st === 'تعديل سعر') dayMap[day].success++;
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

  function _renderArchiveRepDayPerformance() {
    var h = '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 shadow-sm">';
    h += '<h3 class="text-xs font-bold text-text-main mb-3 flex items-center gap-2">' + icon('users', 'w-4 h-4 text-primary') + ' أداء المندوب عبر اليوميات</h3>';
    var repDayOpts = [];
    if (D.archiveStats && D.archiveStats.reps) {
      D.archiveStats.reps.forEach(function(r) {
        var name = (r['المندوب'] || '').trim();
        if (name && name !== 'غير محدد') repDayOpts.push({ value: name, label: name, count: r.cnt || 0 });
      });
    }
    h += '<div class="mb-3">' + _renderCustomSelect({
      id: 'archive-rep-day',
      label: 'أداء المندوب',
      placeholder: '— اختر —',
      iconName: 'users',
      value: D._archiveRepDaySelected || '',
      variant: 'field',
      emptyOption: { value: '', label: '— اختر —' },
      options: repDayOpts,
      searchPlaceholder: 'ابحث باسم المندوب...'
    }) + '</div>';
    if (D._archiveEntityLoading && !D._archiveEntityRawRows) {
      h += '<div class="text-center py-4"><div class="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mx-auto mb-1"></div><p class="text-[10px] text-text-muted">جاري تحميل البيانات...</p></div>';
    } else if (!D._archiveRepDaySelected) {
    } else {
      var entityData = _getEntityDailyData('المندوب', D._archiveRepDaySelected);
      if (entityData.length === 0) {
        h += '<p class="text-xs text-text-muted text-center py-4">لا توجد شحنات مؤرشفة لهذا المندوب</p>';
      } else {
        h += '<div class="mb-2 text-[11px] text-text-muted tabular-nums">إجمالي: ' + entityData.reduce(function(s, d) { return s + d.total; }, 0) + ' شحنة في ' + entityData.length + ' يومية</div>';
        h += _renderEntityDailyBars(entityData);
      }
    }
    h += '</div>';
    return h;
  }

  function _renderArchiveSenderDayPerformance() {
    var h = '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 shadow-sm">';
    h += '<h3 class="text-xs font-bold text-text-main mb-3 flex items-center gap-2">' + icon('box', 'w-4 h-4 text-primary') + ' أداء الراسل عبر اليوميات</h3>';
    var senderDayOpts = [];
    if (D._archiveEntityRawRows) {
      var senderSet = {};
      D._archiveEntityRawRows.forEach(function(row) {
        var s = (row['الراسل'] || '').trim();
        if (s) senderSet[s] = (senderSet[s] || 0) + 1;
      });
      var senders = Object.keys(senderSet).sort(function(a, b) { return senderSet[b] - senderSet[a]; });
      senders.forEach(function(s) {
        senderDayOpts.push({ value: s, label: s, count: senderSet[s] });
      });
    }
    h += '<div class="mb-3">' + _renderCustomSelect({
      id: 'archive-sender-day',
      label: 'أداء الراسل',
      placeholder: D._archiveEntityRawRows ? '— اختر —' : 'جاري التحميل...',
      iconName: 'building',
      value: D._archiveSenderDaySelected || '',
      variant: 'field',
      emptyOption: { value: '', label: '— اختر —' },
      options: senderDayOpts,
      searchPlaceholder: 'ابحث باسم الراسل...'
    }) + '</div>';
    if (D._archiveEntityLoading && !D._archiveEntityRawRows) {
      h += '<div class="text-center py-4"><div class="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mx-auto mb-1"></div><p class="text-[10px] text-text-muted">جاري تحميل البيانات...</p></div>';
    } else if (!D._archiveSenderDaySelected) {
    } else {
      var entityData = _getEntityDailyData('الراسل', D._archiveSenderDaySelected);
      if (entityData.length === 0) {
        h += '<p class="text-xs text-text-muted text-center py-4">لا توجد شحنات مؤرشفة لهذا الراسل</p>';
      } else {
        h += '<div class="mb-2 text-[11px] text-text-muted tabular-nums">إجمالي: ' + entityData.reduce(function(s, d) { return s + d.total; }, 0) + ' شحنة في ' + entityData.length + ' يومية</div>';
        h += _renderEntityDailyBars(entityData);
      }
    }
    h += '</div>';
    return h;
  }

  function _renderArchiveStats() {
    var data = D.archiveStats;
    if (!data) {
      return '<div class="text-center py-8"><div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div><p class="text-xs text-text-muted">جاري تحميل إحصائيات المؤرشفة...</p></div>';
    }

    var statusCounts = { 'تم': 0, 'تعديل سعر': 0, 'شحن': 0, 'الغاء': 0 };
    var totalPaid = 0, totalComm = 0;
    (data.summary || []).forEach(function(row) {
      var st = (row.status || '').trim();
      if (st === 'الغاء') st = 'الغاء';
      if (st in statusCounts) statusCounts[st] = Number(row.cnt || 0);
      totalPaid += Number(row.paid_sum || 0);
      totalComm += Number(row.commission_sum || 0);
    });
    var totalRemittance = totalPaid - totalComm;
    var totalCount = Object.values(statusCounts).reduce(function(a, b) { return a + b; }, 0);

    var statusItems = [
      { label: 'تم', key: 'تم', tc: 'text-emerald-500', bc: 'border-emerald-500/10', bg: 'bg-emerald-500/5' },
      { label: 'تعديل سعر', key: 'تعديل سعر', tc: 'text-slate-600 dark:text-gray-400', bc: 'border-gray-500/10', bg: 'bg-gray-500/5' },
      { label: 'شحن', key: 'شحن', tc: 'text-blue-500', bc: 'border-blue-500/10', bg: 'bg-blue-500/5' },
      { label: 'الغاء', key: 'الغاء', tc: 'text-red-500', bc: 'border-red-500/10', bg: 'bg-red-500/5' },
    ];

    var h = '<div class="space-y-6">';
    h += '<div class="flex items-center border-b border-border-subtle pb-3 gap-2">';
    h += icon('box', 'w-5 h-5 text-primary');
    h += '<h2 class="text-lg font-bold text-text-main">تحليل المؤرشفة</h2>';
    h += '</div>';
    h += '<div class="grid grid-cols-2 gap-3 items-start">';
    h += _renderArchiveRepDayPerformance();
    h += _renderArchiveSenderDayPerformance();
    h += '</div>';

    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-5 shadow-sm">';
    h += '<h3 class="text-xs font-bold text-text-main mb-3 flex items-center gap-2">' + icon('users', 'w-3.5 h-3.5 text-primary') + ' أداء المناديب في المؤرشف</h3>';
    if (data.reps && data.reps.length) {
      var repsMax = data.reps[0].cnt || 1;
      var repsTotal = data.reps.reduce(function(s, r) { return s + Number(r.cnt || 0); }, 0);
      h += '<div class="space-y-3' + (data.reps.length > 6 ? ' max-h-[280px] overflow-y-auto pr-1' : '') + '">';
      data.reps.forEach(function(row, idx) {
        var cnt = Number(row.cnt || 0);
        var barW = repsMax > 0 ? Math.max(8, Math.round((cnt / repsMax) * 100)) : 8;
        var share = repsTotal > 0 ? Math.round((cnt / repsTotal) * 100) : 0;
        var rankColors = [
          'bg-amber-400/20 border border-amber-400/40 text-amber-500',
          'bg-slate-400/20 border border-slate-400/40 text-slate-400',
          'bg-amber-600/20 border border-amber-600/40 text-amber-600'
        ];
        var rankClass = idx < 3 ? rankColors[idx] : 'bg-black/5 dark:bg-white/5 text-text-muted border border-border-subtle';
        var rankContent = idx < 3 ? '<span class="stat-icon">' + icon('award', 'w-4 h-4') + '</span>' : (idx + 1);
        h += '<div class="stat-card flex items-center gap-3 p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5">';
        h += '<div class="flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold tabular-nums ' + rankClass + '">' + rankContent + '</div>';
        h += '<div class="flex-1 min-w-0">';
        h += '<div class="flex items-center gap-2 mb-1">';
        h += '<span class="text-xs font-bold text-text-main truncate">' + escHtml(row['المندوب'] || '') + '</span>';
        h += '<span class="text-[10px] text-text-muted tabular-nums">' + share + '% من الإجمالي</span>';
        h += '</div>';
        h += '<div class="flex items-center gap-2">';
        h += '<div class="flex-1 h-3 bg-black/5 dark:bg-white/5 rounded-full overflow-hidden">';
        h += '<div class="h-full rounded-full transition-all duration-500" style="width:' + barW + '%;background:linear-gradient(to right, var(--color-primary, #6366f1), color-mix(in srgb, var(--color-primary, #6366f1) 60%, white))"></div>';
        h += '</div>';
        h += '<span class="text-[10px] font-bold text-primary flex-shrink-0 tabular-nums inline-flex items-center gap-1">' + icon('package', 'w-3 h-3') + ' ' + cnt + '</span>';
        h += '</div>';
        h += '<div class="flex items-center gap-2 mt-1 text-[11px] font-semibold tabular-nums">';
        h += '<span class="text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">' + icon('coins', 'w-3 h-3') + ' ' + Number(row.commission || 0).toLocaleString() + ' عمولة</span>';
        h += '<span class="text-text-muted" aria-hidden="true">·</span>';
        h += '<span class="text-sky-600 dark:text-sky-400 inline-flex items-center gap-1">' + icon('landmark', 'w-3 h-3') + ' ' + Number(row.remittance || 0).toLocaleString() + ' توريد</span>';
        h += '</div>';
        h += '</div></div>';
      });
      h += '</div>';
    } else {
      h += '<p class="text-xs text-text-muted text-center py-4">لا توجد بيانات مناديب مؤرشفة</p>';
    }
    h += '</div>';

    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-5 shadow-sm">';
    h += '<h3 class="text-xs font-bold text-text-main mb-3 flex items-center gap-2">' + icon('box', 'w-3.5 h-3.5 text-primary') + ' ملخص عام</h3>';
    h += _renderArchiveStatusRings(statusCounts, totalCount);
    h += '</div>';

    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-5 shadow-sm">';
    h += '<h3 class="text-xs font-bold text-text-main mb-3 flex items-center gap-2">' + icon('box', 'w-3.5 h-3.5 text-primary') + ' تفصيل حسب اليومية المؤرشفة</h3>';
    h += _renderArchiveDailyBars(data.daily);
    h += '</div>';


    h += '</div>';
    return h;
  }
