'use strict';

  /* ================================================================
     SECTION 5: AUTH SYSTEM
     ================================================================ */

  const Auth = {
    user: null,
    isLoading: true,

    init() {
      const stored = localStorage.getItem('courier_user');
      if (stored) {
        try {
          this.user = JSON.parse(stored);
          if (this.user.id === 'demo-rep') this._seedDemoShipments(this.user.username);
        } catch(e) { localStorage.removeItem('courier_user'); }
      }
      this.isLoading = false;
    },

    loginAsDev(devUser) {
      this.user = devUser;
      localStorage.setItem('courier_user', JSON.stringify(devUser));
    },

    loginAsDemo() {
      const mockUser = {
        id: 'demo-rep',
        username: 'أحمد رجب (مندوب تجريبي)',
        email: 'demo@elsayed-delivery.com',
        phone: '01000000000',
        role: 'rep',
        approved: true,
        parent_id: null,
        created_at: new Date().toISOString()
      };
      this._seedDemoShipments(mockUser.username);
      this.user = mockUser;
      localStorage.setItem('courier_user', JSON.stringify(mockUser));
    },

    async login(phone, password, remember) {
      this.isLoading = true;
      try {
        const rawInput = String(phone || '').trim().replace(/[\u0660-\u0669]/g, function(d) {
          return String('\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'.indexOf(d));
        }).replace(/[\u06F0-\u06F9]/g, function(d) {
          return String('\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9'.indexOf(d));
        });
        const cleanInput = rawInput;
        const cleanPassword = String(password || '').trim();
        const tables = getTableNames();
        const looksLikeEmail = cleanInput.includes('@');
        const USER_COLS = 'id,auth_id,username,phone,email,role,approved,tracking_enabled,parent_id,created_at';

        // (1) Supabase Auth أولاً: جلسة حقيقية تحميها سياسات الأمان؛ البريد يُستخرج من الدالة login_email
        try {
          let authEmail = '';
          try {
            const er = await supabaseClient.rpc('login_email', { p_identifier: cleanInput });
            if (!er.error && er.data) authEmail = String(er.data);
          } catch (e) {}
          if (!authEmail) authEmail = looksLikeEmail ? cleanInput : (/^[0-9+]{6,20}$/.test(cleanInput) ? cleanInput + '@qqq.app' : '');
          if (authEmail && supabaseClient && supabaseClient.auth) {
            const ar = await supabaseClient.auth.signInWithPassword({ email: authEmail, password: cleanPassword });
            if (ar.error && /not confirmed/i.test(String(ar.error.message || ''))) {
              return { success: false, error: 'البريد الإلكتروني غير مؤكد في Supabase Authentication.' };
            }
            if (!ar.error && ar.data && ar.data.user) {
              const pr = await supabaseClient.from(tables.users).select(USER_COLS).eq('auth_id', ar.data.user.id).maybeSingle();
              const prof = pr && pr.data;
              if (prof) {
                if (prof.approved !== true) {
                  supabaseClient.auth.signOut().catch(function() {});
                  return { success: false, error: 'حسابك موجود ولكنه غير مفعل بعد من قبل الإدارة.' };
                }
                this.user = prof;
                if (remember) localStorage.setItem('courier_user', JSON.stringify(prof));
                else sessionStorage.setItem('courier_user', JSON.stringify(prof));
                return { success: true };
              }
              supabaseClient.auth.signOut().catch(function() {});
            }
          }
        } catch (e) { /* ننتقل للمسار القديم أدناه */ }

        let publicUser = null;
        let publicTableMissing = false;
        let lookupError = null;

        try {
          const orFilter = 'phone.eq."' + cleanInput + '",username.eq."' + cleanInput + '",email.eq."' + cleanInput + '"';
          let { data, error } = await supabaseClient
            .from(tables.users)
            .select('*')
            .or(orFilter)
            .maybeSingle();

          if (error && (error.code === 'PGRST116' || String(error.message || '').includes('multiple'))) {
            const multiRes = await supabaseClient
              .from(tables.users)
              .select('*')
              .or(orFilter)
              .limit(1);
            if (!multiRes.error && Array.isArray(multiRes.data)) {
              data = multiRes.data[0] || null;
              error = null;
            }
          }

          if (error) {
            if (error.message.includes('relation "public.users" does not exist') || error.message.includes('Could not find the table') || error.code === '42P01' || error.code === 'PGRST205') {
              publicTableMissing = true;
            } else {
              lookupError = error;
            }
          } else {
            publicUser = data || null;
          }
        } catch (e) {
          lookupError = e;
        }

        if (lookupError && !looksLikeEmail) {
          let errorMsg = 'حدث خطأ أثناء الاتصال بالخادم: ' + (lookupError.message || '');
          if (String(lookupError.message || '').includes('column') && String(lookupError.message || '').includes('does not exist')) {
            errorMsg = 'أحد الأعمدة المطلوبة غير موجود في جدول "users". تفاصيل الخطأ: ' + lookupError.message;
          }
          return { success: false, error: errorMsg };
        }

        const resolvedEmail = (publicUser && publicUser.email) ? String(publicUser.email).trim() : (looksLikeEmail ? cleanInput : '');
        let finalUser = null;

        if (publicUser && publicUser.password) {
          let passwordMatch = false;
          const storedPass = String(publicUser.password || '');
          if (storedPass.startsWith('$2')) {
            if (typeof bcrypt === 'undefined') {
              return { success: false, error: 'مكتبة التحقق من كلمة المرور غير محملة، يرجى تحديث الصفحة والمحاولة مجدداً.' };
            }
            passwordMatch = typeof bcrypt.compare === 'function'
              ? await bcrypt.compare(cleanPassword, storedPass)
              : bcrypt.compareSync(cleanPassword, storedPass);
          } else {
            passwordMatch = storedPass === cleanPassword;
          }
          if (passwordMatch) {
            finalUser = publicUser;
          }
        }

        if (!finalUser && resolvedEmail && supabaseClient && supabaseClient.auth) {
          const { data: authData, error: authErr } = await supabaseClient.auth.signInWithPassword({
            email: resolvedEmail,
            password: cleanPassword
          });

          if (!authErr && authData && authData.user) {
            const au = authData.user;
            const meta = au.user_metadata || {};
            const appMeta = au.app_metadata || {};
            finalUser = publicUser || {
              id: au.id,
              auth_id: au.id,
              username: meta.username || meta.full_name || meta.name || resolvedEmail.split('@')[0],
              phone: au.phone || meta.phone || '',
              email: au.email || resolvedEmail,
              role: meta.role || appMeta.role || 'rep',
              approved: meta.approved !== false,
              tracking_enabled: meta.tracking_enabled === true,
              parent_id: null,
              created_at: au.created_at || new Date().toISOString()
            };
          } else if (!publicUser || !publicUser.password) {
            if (authErr && String(authErr.message || '').toLowerCase().includes('email not confirmed')) {
              return { success: false, error: 'البريد الإلكتروني غير مؤكد في Supabase Authentication.' };
            }
            return { success: false, error: 'بيانات الدخول غير صحيحة (البريد/الموبايل أو كلمة المرور خاطئة).' };
          }
        }

        if (!finalUser) {
          if (publicTableMissing) {
            return { success: false, error: 'جدول المستخدمين "users" غير موجود في قاعدة بيانات Supabase الخاصة بك.' };
          }
          return { success: false, error: 'بيانات الدخول غير صحيحة (رقم الهاتف أو كلمة المرور خاطئة).' };
        }

        if (finalUser.approved !== undefined && finalUser.approved !== true) {
          if (supabaseClient && supabaseClient.auth) {
            supabaseClient.auth.signOut().catch(function() {});
          }
          return { success: false, error: 'حسابك موجود ولكنه غير مفعل بعد من قبل الإدارة.' };
        }

        finalUser = Object.assign({}, finalUser); delete finalUser.password; // لا نحفظ كلمة المرور في المتصفح
        this.user = finalUser;
        if (remember) {
          localStorage.setItem('courier_user', JSON.stringify(finalUser));
        } else {
          sessionStorage.setItem('courier_user', JSON.stringify(finalUser));
        }
        return { success: true };
      } catch(err) {
        return { success: false, error: err.message || 'حدث خطأ أثناء الاتصال بالخادم.' };
      } finally {
        this.isLoading = false;
      }
    },

    async refreshCurrentUser() {
      if (!this.user || !this.user.id || this.user.id === 'demo-rep' || this.user.id === 'dev-account') return this.user;
      try {
        const tables = getTableNames();
        let res = await supabaseClient
          .from(tables.users)
          .select('id,auth_id,username,phone,email,role,approved,tracking_enabled,parent_id,created_at')
          .eq('id', this.user.id)
          .maybeSingle();
        if ((res.error || !res.data) && this.user.email) {
          res = await supabaseClient
            .from(tables.users)
            .select('id,auth_id,username,phone,email,role,approved,tracking_enabled,parent_id,created_at')
            .eq('email', this.user.email)
            .maybeSingle();
        }
        if (!res.error && res.data) {
          this.user = res.data;
          if (localStorage.getItem('courier_user')) localStorage.setItem('courier_user', JSON.stringify(res.data));
          if (sessionStorage.getItem('courier_user')) sessionStorage.setItem('courier_user', JSON.stringify(res.data));
        }
      } catch (e) {}
      return this.user;
    },

    logout() {
      this.user = null;
      localStorage.removeItem('courier_user');
      sessionStorage.removeItem('courier_user');
      if (typeof supabaseClient !== 'undefined' && supabaseClient && supabaseClient.auth) {
        supabaseClient.auth.signOut().catch(function() {});
      }
      if (typeof D !== 'undefined') {
        D.shipments = [];
        D.usersList = [];
        D.dailyOptions = [];
        D.archiveStats = null;
        D._archiveEntityRawRows = null;
        D._archiveEntityAttempted = false;
        D.notifications = [];
        D.isLoading = true;
      }
    },

    _seedDemoShipments(courierName) {
      if (localStorage.getItem('demo_shipments')) return;
      const mock = [
        {m:"1","اسم العميل":"أحمد محمود الشناوي","العنوان":"شارع جامعة الدول العربية خلف قدورة","الزون":"المهندسين","المنتج":"ساعة ذكية Smart Watch T900","الهاتف":"01012345678","هاتف بديل":"01198765432","المبلغ":1250,"الراسل":"متجر الأناقة للملابس","كود الشحنة":"EL-9081","المندوب":courierName,"الحالة":"قيد التوصيل","سبب الحالة":null,"ملاحظات":"الرجاء الاتصال قبل الوصول بنصف ساعة","الصافي":1150,"الشحن":100,"عدد":1,"تقفيل":"لا","عمولة المندوب":50,"اليومية":"2026-05-19","نوع المندوب":"اساسي","ارشيف":false},
        {m:"2","اسم العميل":"مريم عمر الفاروق","العنوان":"شارع 9 أمام محطة مترو المعادي","الزون":"المعادي","المنتج":"فستان سواريه تركي أحمر","الهاتف":"01234567890","هاتف بديل":"01511223344","المبلغ":2200,"الراسل":"بوتيك فاشن وبس","كود الشحنة":"EL-4432","المندوب":courierName,"الحالة":"تم","سبب الحالة":null,"ملاحظات":"التسليم في مكتب الدور الثالث شركة التقنية","الصافي":2100,"الشحن":100,"عدد":1,"تقفيل":"نعم","عمولة المندوب":50,"اليومية":"2026-05-19","نوع المندوب":"اساسي","ارشيف":false},
        {m:"3","اسم العميل":"كريم عبد العزيز","العنوان":"شارع التسعين الشمالي بجوار داون تاون","الزون":"التجمع الخامس","المنتج":"حذاء رياضي نايكي مقاس 43","الهاتف":"01006543210","هاتف بديل":"","المبلغ":1850,"الراسل":"سبورتس وير زون","كود الشحنة":"EL-2210","المندوب":courierName,"الحالة":"مؤجل","سبب الحالة":"العميل خارج المنزل حتى الغد","ملاحظات":"طلب تأجيل ليوم الخميس القادم","الصافي":1750,"الشحن":100,"عدد":1,"تقفيل":"لا","عمولة المندوب":50,"اليومية":"2026-05-19","نوع المندوب":"اساسي","ارشيف":false},
        {m:"4","اسم العميل":"شيماء عبد الرحمن","العنوان":"شارع عباس العقاد بجوار حديقة الطفل","الزون":"مدينة نصر","المنتج":"مجموعة مستحضرات تجميل ومكياج","الهاتف":"01123450987","هاتف بديل":"01077665544","المبلغ":950,"الراسل":"بيوتي هير بلانت","كود الشحنة":"EL-6112","المندوب":courierName,"الحالة":"الغاء","سبب الحالة":"العميل ألغى الأوردر لارتفاع السعر","ملاحظات":"مرفوض الاستلام لوجود عيوب بالعلبة الخارجية","الصافي":850,"الشحن":100,"عدد":1,"تقفيل":"لا","عمولة المندوب":15,"اليومية":"2026-05-18","نوع المندوب":"اساسي","ارشيف":false},
        {m:"5","اسم العميل":"محمد حسن الجيار","العنوان":"الحي الأول بالقرب من هايبر وان","الزون":"الشيخ زايد","المنتج":"ماكينة حلاقة كيمي ريبون","الهاتف":"01543210987","هاتف بديل":"","المبلغ":450,"الراسل":"سوق دوت أولاد رجب","كود الشحنة":"EL-8004","المندوب":courierName,"الحالة":"قيد التوصيل","سبب الحالة":null,"ملاحظات":"تأكيد السعر 450 والشحن مجاني","الصافي":450,"الشحن":0,"عدد":1,"تقفيل":"لا","عمولة المندوب":40,"اليومية":"2026-05-19","نوع المندوب":"اساسي","ارشيف":false},
        {m:"6","اسم العميل":"منى زكي الشافعي","العنوان":"شارع شبرا الرئيسي أمام مكتب بريد شبرا","الزون":"شبرا","المنتج":"شنطة لابتوب 15.6 بوصة ضد الماء","الهاتف":"01033445566","هاتف بديل":"01200998877","المبلغ":680,"الراسل":"لابتوب ماركت","كود الشحنة":"EL-7751","المندوب":courierName,"الحالة":"تعديل سعر","سبب الحالة":"تم الاتصال 3 مرات مغلق ولا يرد","ملاحظات":"المحاولة القادمة غداً صباحاً","الصافي":630,"الشحن":50,"عدد":1,"تقفيل":"لا","عمولة المندوب":50,"اليومية":"2026-05-19","نوع المندوب":"اساسي","ارشيف":false},
        {m:"7","اسم العميل":"هشام سليم المصري","العنوان":"شارع النزهة بجوار سيتي ستارز","الزون":"مصر الجديدة","المنتج":"طقم كاسات زجاجي فاخر","الهاتف":"01144556677","هاتف بديل":"","المبلغ":800,"الراسل":"بيت العائلة للهدايا","كود الشحنة":"EL-1033","المندوب":courierName,"الحالة":"شحن","سبب الحالة":null,"ملاحظات":"قابل للكسر، يرجى التعامل برفق للغاية","الصافي":720,"الشحن":80,"عدد":1,"تقفيل":"لا","عمولة المندوب":50,"اليومية":"2026-05-19","نوع المندوب":"اساسي","ارشيف":false},
        {m:"8","اسم العميل":"طارق علام","العنوان":"شارع التحرير بالقرب من سينما التحرير","الزون":"الدقي","المنتج":"غلاية مياه كهربائية ستانلس","الهاتف":"01599887766","هاتف بديل":"01233442211","المبلغ":550,"الراسل":"الأجهزة العصرية والمنزلية","كود الشحنة":"EL-3001","المندوب":courierName,"الحالة":"تم","سبب الحالة":null,"ملاحظات":"تم التأكيد مع العميل قبل الشحن","الصافي":500,"الشحن":50,"عدد":1,"تقفيل":"نعم","عمولة المندوب":40,"اليومية":"2026-05-19","نوع المندوب":"اساسي","ارشيف":false}
      ];
      localStorage.setItem('demo_shipments', JSON.stringify(mock));
    }
  };
