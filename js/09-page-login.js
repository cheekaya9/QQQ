'use strict';

  /* ================================================================
     SECTION 9: PAGE — LOGIN
     ================================================================ */

  function renderLogin() {
    const isDark = Theme.isDark;
    const savedPhone = localStorage.getItem('loginPhone') || '';
    const savedPassword = localStorage.getItem('loginPassword') || '';
    const savedRemember = localStorage.getItem('loginRemember');

    root.innerHTML = `
    <div class="min-h-screen flex flex-col justify-center items-center p-4 sm:p-6 relative overflow-hidden bg-bg-main transition-colors duration-200">
      <button type="button" id="login-theme-toggle" class="absolute top-4 left-4 w-10 h-10 rounded-xl border border-border-subtle bg-bg-surface hover:bg-black/5 dark:hover:bg-white/5 text-text-main flex items-center justify-center shadow-sm transition-colors z-20 cursor-pointer" title="${isDark ? 'الوضع العادي' : 'الوضع الليلي'}">
        ${isDark ? icon('sun', 'w-5 h-5 text-amber-400') : icon('moon', 'w-5 h-5 text-slate-700')}
      </button>
      <div class="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-primary/15 blur-[100px] rounded-full pointer-events-none"></div>
      <div class="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-600/15 blur-[100px] rounded-full pointer-events-none"></div>

      <div class="w-full max-w-md bg-bg-surface p-6 sm:p-8 rounded-2xl shadow-xl shadow-black/10 dark:shadow-black/50 border border-border-subtle relative z-10 animate-fadeIn">
        <div class="flex flex-col items-center mb-7">
          <div class="bg-primary/15 border border-primary/25 p-3.5 rounded-2xl mb-3.5">
            ${icon('truck', 'w-9 h-9 text-primary')}
          </div>
          <h1 class="text-2xl font-extrabold text-text-main mb-1">App Test</h1>
          <p id="login-subtitle" class="text-text-muted text-sm">سجل دخولك لمتابعة شحناتك</p>
        </div>

        <form id="login-form" class="space-y-5">
          <div>
            <label class="block text-sm font-medium text-text-muted mb-1.5" for="login-phone">رقم الموبايل أو البريد الإلكتروني</label>
            <input id="login-phone" type="text" dir="auto" value="${escHtml(savedPhone)}" class="w-full bg-bg-main text-text-main border border-border-strong rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all" placeholder="">
          </div>
          <div>
            <label class="block text-sm font-medium text-text-muted mb-1.5" for="login-password">كلمة المرور</label>
            <div class="relative">
              <input id="login-password" type="password" dir="ltr" value="${escHtml(savedPassword)}" class="w-full bg-bg-main text-text-main border border-border-strong rounded-xl px-4 py-3 pl-11 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all" placeholder="">
              <button type="button" id="login-toggle-pw" class="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main transition-colors cursor-pointer">
                ${icon('eye', 'w-5 h-5')}
              </button>
            </div>
          </div>
          <div class="flex items-center">
            <input id="login-remember" type="checkbox" ${savedRemember === null || savedRemember === 'true' ? 'checked' : ''} class="w-4 h-4 rounded border-border-strong bg-bg-main text-primary focus:ring-primary focus:ring-offset-bg-main cursor-pointer">
            <label for="login-remember" class="mr-2 text-sm text-text-muted select-none cursor-pointer">تذكر تسجيل الدخول</label>
          </div>
          <div class="space-y-3">
            <button type="submit" id="login-submit" class="w-full bg-primary hover:bg-primary-hover text-white font-bold py-3.5 px-4 rounded-xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer">
              ${icon('log-in', 'w-5 h-5')}
              <span>تسجيل الدخول</span>
            </button>
          </div>
        </form>

        <form id="register-form" class="space-y-4 hidden">
          <div>
            <label class="block text-sm font-medium text-text-muted mb-1.5" for="reg-name">اسم صاحب الحساب</label>
            <div class="relative">
              <span class="absolute inset-y-0 right-0 flex items-center pr-3 text-text-muted pointer-events-none">${icon('user', 'w-5 h-5')}</span>
              <input id="reg-name" type="text" dir="auto" class="w-full bg-bg-main text-text-main border border-border-strong rounded-xl pr-10 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all" placeholder="">
            </div>
          </div>
          <div>
            <label class="block text-sm font-medium text-text-muted mb-1.5" for="reg-phone">رقم الموبايل</label>
            <div class="relative">
              <span class="absolute inset-y-0 right-0 flex items-center pr-3 text-text-muted pointer-events-none">${icon('phone', 'w-5 h-5')}</span>
              <input id="reg-phone" type="tel" dir="ltr" class="w-full bg-bg-main text-text-main border border-border-strong rounded-xl pr-10 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all" placeholder="">
            </div>
          </div>
          <div>
            <label class="block text-sm font-medium text-text-muted mb-1.5" for="reg-email">البريد الإلكتروني <span class="text-xs opacity-75">(اختياري)</span></label>
            <div class="relative">
              <span class="absolute inset-y-0 right-0 flex items-center pr-3 text-text-muted pointer-events-none">${icon('mail', 'w-5 h-5')}</span>
              <input id="reg-email" type="email" dir="ltr" class="w-full bg-bg-main text-text-main border border-border-strong rounded-xl pr-10 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all" placeholder="اختياري">
            </div>
          </div>
          <div>
            <label class="block text-sm font-medium text-text-muted mb-1.5" for="reg-password">كلمة المرور</label>
            <div class="relative">
              <span class="absolute inset-y-0 right-0 flex items-center pr-3 text-text-muted pointer-events-none">${icon('lock', 'w-5 h-5')}</span>
              <input id="reg-password" type="password" dir="ltr" class="w-full bg-bg-main text-text-main border border-border-strong rounded-xl pr-10 px-4 py-3 pl-11 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all" placeholder="">
              <button type="button" id="reg-toggle-pw" class="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main transition-colors cursor-pointer">${icon('eye', 'w-5 h-5')}</button>
            </div>
          </div>
          <div>
            <label class="block text-sm font-medium text-text-muted mb-1.5" for="reg-confirm">تأكيد كلمة المرور</label>
            <div class="relative">
              <span class="absolute inset-y-0 right-0 flex items-center pr-3 text-text-muted pointer-events-none">${icon('check-circle', 'w-5 h-5')}</span>
              <input id="reg-confirm" type="password" dir="ltr" class="w-full bg-bg-main text-text-main border border-border-strong rounded-xl pr-10 px-4 py-3 pl-11 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all" placeholder="">
              <button type="button" id="reg-toggle-confirm" class="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main transition-colors cursor-pointer">${icon('eye', 'w-5 h-5')}</button>
            </div>
          </div>
          <div class="space-y-3 pt-2">
            <button type="submit" id="reg-submit" class="w-full bg-primary hover:bg-primary-hover text-white font-bold py-3.5 px-4 rounded-xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer">
              ${icon('user-plus', 'w-5 h-5')}
              <span>إنشاء حساب جديد</span>
            </button>
          </div>
        </form>

        <div class="mt-6 text-center space-y-2">
          <button id="login-toggle-mode" class="text-sm text-primary hover:text-primary-hover transition-colors cursor-pointer">
            ليس لديك حساب؟ إنشاء حساب جديد
          </button>
          <div>
            <button type="button" id="login-toggle-supa" class="text-[11px] text-text-muted hover:text-primary transition-colors cursor-pointer inline-flex items-center gap-1">
              ${icon('database', 'w-3.5 h-3.5')}
              <span>إعدادات ربط Supabase</span>
            </button>
          </div>
        </div>

        <div id="login-supa-panel" class="hidden mt-4 p-4 rounded-xl bg-bg-main border border-border-strong space-y-3 text-xs">
          <div class="flex items-center justify-between">
            <span class="font-bold text-text-main">ربط مشروع Supabase</span>
            <span id="login-supa-badge" class="text-[10px] font-bold px-2 py-0.5 rounded bg-primary/15 text-primary"></span>
          </div>
          <div>
            <label class="block text-[11px] text-text-muted mb-1" for="login-supa-url">Supabase URL</label>
            <input id="login-supa-url" type="text" dir="ltr" class="w-full bg-bg-surface text-text-main border border-border-strong rounded-lg px-3 py-2 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-primary" placeholder="https://your-project.supabase.co">
          </div>
          <div>
            <label class="block text-[11px] text-text-muted mb-1" for="login-supa-key">Supabase Anon Key</label>
            <input id="login-supa-key" type="text" dir="ltr" class="w-full bg-bg-surface text-text-main border border-border-strong rounded-lg px-3 py-2 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-primary" placeholder="eyJ...">
          </div>
          <div class="flex gap-2">
            <button type="button" id="login-supa-save" class="flex-1 bg-primary hover:bg-primary-hover text-white font-bold py-2 px-3 rounded-lg cursor-pointer">حفظ واختبار الاتصال</button>
            <button type="button" id="login-supa-reset" class="px-3 py-2 rounded-lg border border-border-strong text-text-muted hover:text-text-main font-bold cursor-pointer">افتراضي</button>
          </div>
          <div id="login-supa-msg" class="hidden text-[11px] leading-relaxed"></div>
        </div>
      </div>
    </div>`;

    bindLoginEvents();
  }

  function bindLoginEvents() {
    let showRegister = false;
    let showPassword = false;
    let showRegPassword = false;
    let showRegConfirm = false;

    const phoneInput = document.getElementById('login-phone');
    const passwordInput = document.getElementById('login-password');
    const rememberCheck = document.getElementById('login-remember');

    // Auto-save to localStorage (debounced on input to keep typing silky smooth)
    let _saveTimer = null;
    function saveLoginRemember() {
      localStorage.setItem('loginRemember', String(rememberCheck.checked));
      if (rememberCheck.checked) {
        localStorage.setItem('loginPhone', phoneInput.value);
        localStorage.setItem('loginPassword', passwordInput.value);
      } else {
        localStorage.removeItem('loginPhone');
        localStorage.removeItem('loginPassword');
      }
    }
    function scheduleSaveLoginRemember() {
      clearTimeout(_saveTimer);
      _saveTimer = setTimeout(saveLoginRemember, 120);
    }
    phoneInput.addEventListener('input', scheduleSaveLoginRemember);
    passwordInput.addEventListener('input', scheduleSaveLoginRemember);
    rememberCheck.addEventListener('change', saveLoginRemember);

    // Theme toggle (in-place without re-rendering form)
    document.getElementById('login-theme-toggle').addEventListener('click', function() {
      Theme.toggle();
      this.title = Theme.isDark ? 'الوضع العادي' : 'الوضع الليلي';
      this.innerHTML = Theme.isDark ? icon('sun', 'w-5 h-5 text-amber-400') : icon('moon', 'w-5 h-5 text-slate-700');
    });

    // Show/hide password
    document.getElementById('login-toggle-pw').addEventListener('click', function() {
      showPassword = !showPassword;
      passwordInput.type = showPassword ? 'text' : 'password';
      this.innerHTML = showPassword ? icon('eye-off', 'w-5 h-5') : icon('eye', 'w-5 h-5');
    });

    // Toggle mode
    document.getElementById('login-toggle-mode').addEventListener('click', function() {
      showRegister = !showRegister;
      document.getElementById('login-form').classList.toggle('hidden', showRegister);
      document.getElementById('register-form').classList.toggle('hidden', !showRegister);
      document.getElementById('login-subtitle').textContent = showRegister ? 'إنشاء حساب جديد لمتابعة شحناتك' : 'سجل دخولك لمتابعة شحناتك';
      this.textContent = showRegister ? 'لديك حساب بالفعل؟ تسجيل الدخول' : 'ليس لديك حساب؟ إنشاء حساب جديد';
      // Clear all fields (match React toggleMode)
      phoneInput.value = '';
      passwordInput.value = '';
      ['reg-name','reg-phone','reg-email','reg-password','reg-confirm'].forEach(id => { const el = document.getElementById(id); if(el) el.value = ''; });
    });

    // Register show/hide passwords
    document.getElementById('reg-toggle-pw').addEventListener('click', function() {
      showRegPassword = !showRegPassword;
      document.getElementById('reg-password').type = showRegPassword ? 'text' : 'password';
      this.innerHTML = showRegPassword ? icon('eye-off', 'w-5 h-5') : icon('eye', 'w-5 h-5');
    });
    document.getElementById('reg-toggle-confirm').addEventListener('click', function() {
      showRegConfirm = !showRegConfirm;
      document.getElementById('reg-confirm').type = showRegConfirm ? 'text' : 'password';
      this.innerHTML = showRegConfirm ? icon('eye-off', 'w-5 h-5') : icon('eye', 'w-5 h-5');
    });

    // Login form submit
    document.getElementById('login-form').addEventListener('submit', async function(e) {
      e.preventDefault();
      const btn = document.getElementById('login-submit');
      if (btn.disabled) return;

      const phone = phoneInput.value.trim();
      const password = passwordInput.value.trim();

      if (!phone || !password) {
        Toast.error('الرجاء إدخال رقم الهاتف أو البريد الإلكتروني وكلمة المرور');
        return;
      }

      clearTimeout(_saveTimer);
      saveLoginRemember();

      btn.disabled = true;
      btn.innerHTML = '<svg class="w-5 h-5 animate-spin shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10" stroke-dasharray="31.42" stroke-dashoffset="10" /></svg><span>جاري تسجيل الدخول...</span>';

      // Paint loading state immediately before running auth work
      await new Promise(function(resolve) { requestAnimationFrame(resolve); });

      // Check dev credentials
      const storedDevPhone = localStorage.getItem('dev_phone');
      const storedDevPass = localStorage.getItem('dev_pass');
      const expectedPhone = storedDevPhone ? atob(storedDevPhone).replace('__dev__', '') : DEV_PHONE_DEFAULT;
      const expectedPass = storedDevPass ? atob(storedDevPass).replace('__dev__', '') : DEV_PASS_DEFAULT;

      if (phone === expectedPhone && password === expectedPass) {
        const devUser = {
          id: 'dev-account',
          username: 'المطور',
          email: 'dev@system.local',
          phone: expectedPhone,
          role: 'admin',
          approved: true,
          parent_id: null,
          created_at: new Date().toISOString(),
        };
        Auth.loginAsDev(devUser);
        Toast.success('مرحباً أيها المطور');
        navigate('/dev');
        return;
      }

      const res = await Auth.login(phone, password, rememberCheck.checked);

      if (res.success) {
        btn.innerHTML = '<svg class="w-5 h-5 animate-spin shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10" stroke-dasharray="31.42" stroke-dashoffset="10" /></svg><span>تم التحقق، جاري الدخول...</span>';
        Toast.success('تم تسجيل الدخول بنجاح');
        requestAnimationFrame(function() { navigate('/'); });
      } else {
        Toast.error(res.error || 'فشل تسجيل الدخول');
        btn.disabled = false;
        btn.innerHTML = icon('log-in', 'w-5 h-5') + '<span>تسجيل الدخول</span>';
      }
    });

    // Register form submit
    document.getElementById('register-form').addEventListener('submit', async function(e) {
      e.preventDefault();
      const name = document.getElementById('reg-name').value.trim();
      const phone = document.getElementById('reg-phone').value.trim();
      const email = document.getElementById('reg-email').value.trim();
      const pw = document.getElementById('reg-password').value.trim();
      const confirm = document.getElementById('reg-confirm').value.trim();

      if (!name || !phone || !pw || !confirm) {
        Toast.error('الرجاء ملء جميع الحقول المطلوبة');
        return;
      }
      if (email && !email.includes('@')) {
        Toast.error('يرجى إدخال بريد إلكتروني صحيح');
        return;
      }
      if (pw !== confirm) {
        Toast.error('كلمة المرور وتأكيدها غير متطابقين');
        return;
      }


      const btn = document.getElementById('reg-submit');
      btn.disabled = true;
      btn.innerHTML = '<svg class="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10" stroke-dasharray="31.42" stroke-dashoffset="10" /></svg>';

      try {
        const tables = getTableNames();
        const { error } = await supabaseClient.from(tables.users).insert([{
          username: name,
          phone: phone,
          email: email || null,
          password: pw,
          role: 'rep',
          approved: false,
        }]);

        if (error) {
          if (error.message.includes('duplicate')) {
            Toast.error('رقم الموبايل أو البريد الإلكتروني مسجل بالفعل');
          } else {
            Toast.error('حدث خطأ أثناء إنشاء الحساب: ' + error.message);
          }
          btn.disabled = false;
          btn.innerHTML = icon('user-plus', 'w-5 h-5') + '<span>إنشاء حساب جديد</span>';
          return;
        }

        Toast.success('تم إنشاء الحساب بنجاح، يرجى انتظار موافقة المدير');
        // Switch back to login mode
        showRegister = false;
        document.getElementById('login-form').classList.remove('hidden');
        document.getElementById('register-form').classList.add('hidden');
        document.getElementById('login-subtitle').textContent = 'سجل دخولك لمتابعة شحناتك';
        document.getElementById('login-toggle-mode').textContent = 'ليس لديك حساب؟ إنشاء حساب جديد';
        phoneInput.value = phone;
        ['reg-name','reg-phone','reg-email','reg-password','reg-confirm'].forEach(id => { const el = document.getElementById(id); if(el) el.value = ''; });
        btn.disabled = false;
        btn.innerHTML = icon('user-plus', 'w-5 h-5') + '<span>إنشاء حساب جديد</span>';
      } catch(err) {
        Toast.error('فشل الاتصال بالخادم');
        btn.disabled = false;
        btn.innerHTML = icon('user-plus', 'w-5 h-5') + '<span>إنشاء حساب جديد</span>';
      }
    });

    const supaPanel = document.getElementById('login-supa-panel');
    const supaUrlIn = document.getElementById('login-supa-url');
    const supaKeyIn = document.getElementById('login-supa-key');
    const supaBadge = document.getElementById('login-supa-badge');
    const supaMsg = document.getElementById('login-supa-msg');

    function refreshSupaPanelFields() {
      const cfg = getSupabaseConfig();
      const isCustom = !!(localStorage.getItem('dev_supabase_url') || localStorage.getItem('dev_supabase_key'));
      supaUrlIn.value = cfg.url || '';
      supaKeyIn.value = cfg.key || '';
      supaBadge.textContent = isCustom ? 'مخصص' : 'افتراضي';
      supaBadge.className = 'text-[10px] font-bold px-2 py-0.5 rounded ' + (isCustom ? 'bg-amber-500/15 text-amber-500' : 'bg-primary/15 text-primary');
    }

    document.getElementById('login-toggle-supa').addEventListener('click', function() {
      supaPanel.classList.toggle('hidden');
      if (!supaPanel.classList.contains('hidden')) {
        refreshSupaPanelFields();
      }
    });

    document.getElementById('login-supa-save').addEventListener('click', async function() {
      const rawUrl = normalizeSupabaseUrl(supaUrlIn.value);
      const rawKey = supaKeyIn.value.trim();
      if (!rawUrl || !rawKey) {
        Toast.error('يرجى إدخال رابط Supabase والمفتاح');
        return;
      }
      const enc = encryptConfig(rawUrl, rawKey);
      localStorage.setItem('dev_supabase_url', enc.url);
      localStorage.setItem('dev_supabase_key', enc.key);
      recreateClient();
      refreshSupaPanelFields();

      supaMsg.className = 'text-[11px] text-primary leading-relaxed';
      supaMsg.textContent = 'جاري فحص الاتصال بجدول المستخدمين...';
      supaMsg.classList.remove('hidden');

      try {
        const tables = getTableNames();
        const res = await supabaseClient.from(tables.users).select('id').limit(1);
        if (res.error) {
          supaMsg.className = 'text-[11px] text-red-500 leading-relaxed';
          supaMsg.textContent = 'تعذر الوصول لجدول المستخدمين (' + tables.users + '): ' + res.error.message;
        } else {
          supaMsg.className = 'text-[11px] text-emerald-500 leading-relaxed';
          supaMsg.textContent = 'تم الربط بنجاح! يمكنك تسجيل الدخول الآن.';
          Toast.success('تم ربط قاعدة البيانات بنجاح');
        }
      } catch (err) {
        supaMsg.className = 'text-[11px] text-red-500 leading-relaxed';
        supaMsg.textContent = 'فشل الاتصال: ' + (err.message || '');
      }
    });

    document.getElementById('login-supa-reset').addEventListener('click', function() {
      localStorage.removeItem('dev_supabase_url');
      localStorage.removeItem('dev_supabase_key');
      recreateClient();
      refreshSupaPanelFields();
      supaMsg.className = 'text-[11px] text-text-muted leading-relaxed';
      supaMsg.textContent = 'تمت الاستعادة إلى الإعداد الافتراضي.';
      supaMsg.classList.remove('hidden');
      Toast.info('تمت استعادة إعدادات Supabase الافتراضية');
    });
  }
