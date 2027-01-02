'use strict';

  /* ================================================================
     SECTION 16: DESK — صفحة تسكين الشحنات (نسخة الكمبيوتر) داخل QQQ
     تُحمَّل من desk/index.html داخل iframe من نفس الموقع. الجلسة تأتي من QQQ
     (رمز الدخول فقط، بلا refresh token) فلا يوجد تسجيل دخول ثانٍ.
     ================================================================ */

  const QQQDesk = {
    ROLES: ['admin', 'manager', 'supervisor'],

    canOpen(u) {
      return !!(u && this.ROLES.indexOf(String(u.role || '').toLowerCase()) >= 0);
    },

    // تُستدعى من الصفحة المضمّنة: الجلسة الحالية من supabase-js (يجدد الرمز تلقائياً عند اللزوم)
    async session(force) {
      try {
        if (typeof supabaseClient === 'undefined' || !supabaseClient || !supabaseClient.auth) return null;
        let r = await supabaseClient.auth.getSession();
        let s = r && r.data && r.data.session;
        const soon = Math.floor(Date.now() / 1000) + 120;
        if (s && (force || (s.expires_at || 0) < soon)) {
          const rr = await supabaseClient.auth.refreshSession();
          if (rr && rr.data && rr.data.session) s = rr.data.session;
        }
        if (!s || !s.access_token) return null;
        return { access_token: s.access_token, expires_at: s.expires_at, auth_id: s.user && s.user.id };
      } catch (e) { return null; }
    },

    exit() { navigate('/'); },

    ready() {
      const ld = document.getElementById('desk-loading');
      if (ld) ld.classList.add('hidden');
      this._pushTheme();
    },

    fail(msg) {
      const ld = document.getElementById('desk-loading');
      if (ld) ld.innerHTML = '<div class="text-center space-y-3"><p class="text-red-500 font-bold text-sm">' + escHtml(msg || 'تعذّر فتح الصفحة') + '</p><button id="desk-retry" class="px-4 py-2 rounded-xl bg-primary text-white text-sm font-bold cursor-pointer">إعادة المحاولة</button></div>';
      const b = document.getElementById('desk-retry');
      if (b) b.addEventListener('click', function() { QQQDesk.render(); });
    },

    // الوضع الليلي من داخل الصفحة المضمّنة ← QQQ
    themeChanged(t) {
      const dark = t === 'dark';
      if (Theme.isDark === dark) return;
      Theme.isDark = dark;
      Theme.apply();
      try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch (e) {}
      this._syncThemeBtn();
    },

    _pushTheme() {
      try {
        const f = document.getElementById('desk-frame');
        if (f && f.contentWindow && typeof f.contentWindow.setHostTheme === 'function') f.contentWindow.setHostTheme(Theme.isDark ? 'dark' : 'light');
      } catch (e) {}
    },

    _syncThemeBtn() {
      const b = document.getElementById('desk-theme');
      if (!b) return;
      b.title = Theme.isDark ? 'الوضع العادي' : 'الوضع الليلي';
      b.innerHTML = Theme.isDark ? icon('sun', 'w-4 h-4 text-amber-400') : icon('moon', 'w-4 h-4 text-slate-700');
    },

    render() {
      const user = Auth.user;
      let h = '<div class="desk-page">';
      h += '<header class="bg-bg-surface border-b border-border-subtle h-12 sm:h-14 px-2.5 sm:px-4 flex items-center shadow-sm shrink-0" style="flex:none">';
      h += '<div class="w-full flex justify-between items-center gap-2">';
      h += '<div class="flex items-center gap-2 min-w-0"><div class="bg-primary/15 border border-primary/25 p-1.5 rounded-lg shrink-0">' + icon('monitor', 'w-4 h-4 sm:w-5 sm:h-5 text-primary') + '</div>';
      h += '<div class="min-w-0"><h1 class="font-extrabold text-text-main text-xs sm:text-base leading-tight truncate">تسكين الشحنات</h1><p class="text-[10px] sm:text-xs text-text-muted truncate leading-tight">مرحباً، ' + escHtml(user.username) + '</p></div></div>';
      h += '<div class="flex items-center gap-1.5 sm:gap-2 shrink-0">';
      h += '<button id="desk-theme" class="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl border border-border-subtle bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 text-text-main flex items-center justify-center transition-colors cursor-pointer"></button>';
      h += '<button id="desk-back" class="h-8 sm:h-9 px-3 rounded-lg sm:rounded-xl border border-border-subtle bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 text-text-main flex items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer" title="الرجوع للوحة المدير">' + icon('log-out', 'w-4 h-4') + ' رجوع</button>';
      h += '</div></div></header>';
      h += '<div class="desk-body">';
      h += '<div id="desk-loading" class="desk-loading"><div class="flex items-center gap-2 text-text-muted text-xs font-bold"><div class="animate-spin rounded-full h-4 w-4 border-b-2 border-primary"></div><span>جاري تحميل صفحة التسكين...</span></div></div>';
      h += '<iframe id="desk-frame" title="تسكين الشحنات" class="desk-frame" src="desk/index.html?host=qqq&v=20261389"></iframe>';
      h += '</div></div>';
      root.innerHTML = h;
      this._syncThemeBtn();
      document.getElementById('desk-back').addEventListener('click', function() { QQQDesk.exit(); });
      document.getElementById('desk-theme').addEventListener('click', function() {
        Theme.toggle();
        QQQDesk._syncThemeBtn();
        QQQDesk._pushTheme();
      });
    }
  };
  window.QQQDesk = QQQDesk;
