'use strict';

  /* ================================================================
     SECTION 11: PAGE — DEV SETTINGS
     ================================================================ */

  function renderDevSettings() {
    const cfg = getSupabaseConfig();
    const tables = getTableNames();
    const hasCustom = !!(localStorage.getItem('dev_supabase_url') || localStorage.getItem('dev_supabase_key') || localStorage.getItem('dev_invoices_table') || localStorage.getItem('dev_users_table'));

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
              <p class="text-xs text-text-muted">إدارة ربط قاعدة بيانات Supabase</p>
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
      <main class="flex-1 p-4 sm:p-6 max-w-3xl mx-auto w-full space-y-4 animate-fadeIn">
        <div class="bg-bg-surface border border-border-subtle rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm font-bold text-text-main flex items-center gap-2">
              ${icon('database', 'w-4 h-4 text-primary')}
              <span>إعدادات اتصال Supabase</span>
            </h2>
            <span class="text-[11px] font-bold px-2.5 py-1 rounded-lg ${hasCustom ? 'bg-amber-500/15 text-amber-500' : 'bg-emerald-500/15 text-emerald-500'}">
              ${hasCustom ? 'إعداد مخصص' : 'الإعداد الافتراضي'}
            </span>
          </div>

          <div class="space-y-3">
            <div>
              <label class="block text-xs font-medium text-text-muted mb-1" for="dev-cfg-url">Supabase URL</label>
              <input id="dev-cfg-url" type="text" dir="ltr" value="${escHtml(cfg.url)}" class="w-full bg-bg-main text-text-main text-xs border border-border-strong rounded-xl px-3 py-2.5 font-mono focus:outline-none focus:ring-2 focus:ring-primary" placeholder="https://your-project.supabase.co">
            </div>
            <div>
              <label class="block text-xs font-medium text-text-muted mb-1" for="dev-cfg-key">Supabase Anon Key</label>
              <input id="dev-cfg-key" type="text" dir="ltr" value="${escHtml(cfg.key)}" class="w-full bg-bg-main text-text-main text-xs border border-border-strong rounded-xl px-3 py-2.5 font-mono focus:outline-none focus:ring-2 focus:ring-primary" placeholder="eyJ...">
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-medium text-text-muted mb-1" for="dev-cfg-invoices">اسم جدول الشحنات</label>
                <input id="dev-cfg-invoices" type="text" dir="ltr" value="${escHtml(tables.invoices)}" class="w-full bg-bg-main text-text-main text-xs border border-border-strong rounded-xl px-3 py-2.5 font-mono focus:outline-none focus:ring-2 focus:ring-primary" placeholder="invoices">
              </div>
              <div>
                <label class="block text-xs font-medium text-text-muted mb-1" for="dev-cfg-users">اسم جدول المستخدمين</label>
                <input id="dev-cfg-users" type="text" dir="ltr" value="${escHtml(tables.users)}" class="w-full bg-bg-main text-text-main text-xs border border-border-strong rounded-xl px-3 py-2.5 font-mono focus:outline-none focus:ring-2 focus:ring-primary" placeholder="users">
              </div>
            </div>
          </div>

          <div id="dev-cfg-status" class="hidden text-xs rounded-xl p-3 border"></div>

          <div class="flex flex-wrap gap-2 pt-1">
            <button type="button" id="dev-cfg-save" class="text-xs bg-primary hover:bg-primary-hover text-white font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer">
              ${icon('save', 'w-4 h-4')}
              <span>حفظ وفحص الاتصال</span>
            </button>
            ${hasCustom ? `
            <button type="button" id="dev-cfg-reset" class="text-xs bg-bg-main text-text-muted border border-border-strong font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 hover:text-text-main transition-all cursor-pointer">
              ${icon('refresh-cw', 'w-4 h-4')}
              <span>إعادة للافتراضي</span>
            </button>` : ''}
          </div>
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

    document.getElementById('dev-cfg-save').addEventListener('click', async function() {
      const rawUrl = normalizeSupabaseUrl(document.getElementById('dev-cfg-url').value);
      const rawKey = document.getElementById('dev-cfg-key').value.trim();
      const invTable = document.getElementById('dev-cfg-invoices').value.trim() || 'invoices';
      const usrTable = document.getElementById('dev-cfg-users').value.trim() || 'users';
      const statusBox = document.getElementById('dev-cfg-status');

      if (!rawUrl || !rawKey) {
        Toast.error('يرجى إدخال Supabase URL و Anon Key');
        return;
      }

      const enc = encryptConfig(rawUrl, rawKey);
      localStorage.setItem('dev_supabase_url', enc.url);
      localStorage.setItem('dev_supabase_key', enc.key);
      localStorage.setItem('dev_invoices_table', encode(invTable));
      localStorage.setItem('dev_users_table', encode(usrTable));
      recreateClient();

      statusBox.className = 'text-xs rounded-xl p-3 border border-primary/30 bg-primary/10 text-primary';
      statusBox.textContent = 'جاري اختبار الاتصال بقاعدة البيانات...';
      statusBox.classList.remove('hidden');

      try {
        const res = await supabaseClient.from(usrTable).select('id').limit(1);
        if (res.error) {
          statusBox.className = 'text-xs rounded-xl p-3 border border-red-500/30 bg-red-500/10 text-red-500';
          statusBox.textContent = 'تم الحفظ لكن فشل الاستعلام من جدول "' + usrTable + '": ' + res.error.message;
        } else {
          statusBox.className = 'text-xs rounded-xl p-3 border border-emerald-500/30 bg-emerald-500/10 text-emerald-500';
          statusBox.textContent = 'تم حفظ الإعدادات والاتصال بقاعدة البيانات بنجاح.';
          Toast.success('تم ربط Supabase بنجاح');
        }
      } catch (e) {
        statusBox.className = 'text-xs rounded-xl p-3 border border-red-500/30 bg-red-500/10 text-red-500';
        statusBox.textContent = 'تعذر الاتصال بالخادم: ' + (e.message || '');
      }
    });

    const resetBtn = document.getElementById('dev-cfg-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', function() {
        localStorage.removeItem('dev_supabase_url');
        localStorage.removeItem('dev_supabase_key');
        localStorage.removeItem('dev_invoices_table');
        localStorage.removeItem('dev_users_table');
        recreateClient();
        Toast.success('تمت استعادة إعدادات Supabase الافتراضية');
        renderDevSettings();
      });
    }
  }
