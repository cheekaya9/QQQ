'use strict';

  /* ================================================================
     SECTION 11: PAGE — DEV SETTINGS (STUB)
     ================================================================ */

  function renderDevSettings() {
    root.innerHTML = `
    <div class="min-h-screen bg-bg-main flex flex-col transition-colors duration-200" dir="rtl">
      <header class="bg-bg-surface border-b border-border-subtle sticky top-0 z-40 px-4 py-3 shadow-sm transition-colors duration-200">
        <div class="max-w-5xl mx-auto w-full flex items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="bg-primary/15 border border-primary/25 p-2 rounded-xl shrink-0">
              ${icon('settings', 'w-5 h-5 text-primary')}
            </div>
            <div>
              <h1 class="font-extrabold text-text-main text-base sm:text-lg leading-tight">إعدادات المطور</h1>
              <p class="text-xs text-text-muted">إدارة وتخصيص النظام</p>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button type="button" id="dev-back" class="px-3 h-9 sm:h-10 rounded-xl border border-border-subtle bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 text-text-main text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap">
              ${icon('arrow-right', 'w-4 h-4 text-primary')}
              <span>لوحة التحكم</span>
            </button>
            <button type="button" id="dev-theme" class="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-border-subtle bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 text-text-main flex items-center justify-center transition-colors cursor-pointer" title="${Theme.isDark ? 'الوضع العادي' : 'الوضع الليلي'}">
              ${Theme.isDark ? icon('sun', 'w-4 h-4 sm:w-5 sm:h-5 text-amber-400') : icon('moon', 'w-4 h-4 sm:w-5 sm:h-5 text-slate-700')}
            </button>
            <button type="button" id="dev-logout" class="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-border-subtle bg-bg-main hover:bg-red-500/10 text-red-500 flex items-center justify-center transition-colors cursor-pointer" title="تسجيل الخروج">
              ${icon('log-out', 'w-4 h-4 sm:w-5 sm:h-5')}
            </button>
          </div>
        </div>
      </header>
      <main class="flex-1 p-4 sm:p-6 max-w-5xl mx-auto w-full">
        <div class="bg-bg-surface border border-border-subtle rounded-2xl p-8 shadow-sm text-center animate-fadeIn">
          <div class="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-3">
            ${icon('settings', 'w-6 h-6 text-primary')}
          </div>
          <h2 class="text-base font-bold text-text-main mb-1">صفحة إعدادات المطور</h2>
          <p class="text-xs text-text-muted">قيد الإنشاء — يمكنك العودة للوحة التحكم في أي وقت</p>
        </div>
      </main>
    </div>`;

    document.getElementById('dev-back').addEventListener('click', function() {
      navigate('/');
    });
    document.getElementById('dev-theme').addEventListener('click', function() {
      Theme.toggle();
      this.title = Theme.isDark ? 'الوضع العادي' : 'الوضع الليلي';
      this.innerHTML = Theme.isDark ? icon('sun', 'w-4 h-4 sm:w-5 sm:h-5 text-amber-400') : icon('moon', 'w-4 h-4 sm:w-5 sm:h-5 text-slate-700');
    });
    document.getElementById('dev-logout').addEventListener('click', function() {
      Auth.logout();
      navigate('/login');
    });
  }
