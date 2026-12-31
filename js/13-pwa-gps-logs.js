'use strict';

/* ================================================================
   SECTION 13: PWA / PUSH NOTIFICATIONS / CALL LOGS / GPS / MAPS
   ================================================================ */

(function () {
  var CALL_LOGS_LS_KEY = 'courier_call_logs_v1';
  // تصنيف من أجرى الاتصال: مندوب / متابعة / راسل / إدارة (السجلات القديمة بدون دور تُعد غير معروفة)
  function _callActorGroup(l) {
    var r = (l && l.actor_role) || '';
    if (r === 'rep' || r === 'follower' || r === 'sender') return r;
    if (r === 'admin' || r === 'manager' || r === 'supervisor') return 'staff';
    return 'unknown';
  }
  var GPS_LOCS_LS_KEY = 'courier_rep_locations_v1';
  var LIVE_GITHUB_URL = 'https://cheekaya9.github.io/QQQ/';

  function _urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var rawData = window.atob(base64);
    var outputArray = new Uint8Array(rawData.length);
    for (var i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  function _haversineMeters(lat1, lng1, lat2, lng2) {
    var R = 6371000;
    var toRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * toRad;
    var dLng = (lng2 - lng1) * toRad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function _formatTimeAgo(isoStr) {
    if (!isoStr) return '—';
    var ts = new Date(isoStr).getTime();
    if (!ts || isNaN(ts)) return '—';
    var diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return 'منذ ' + enNum(diffSec) + ' ث';
    var min = Math.floor(diffSec / 60);
    if (min < 60) return 'منذ ' + enNum(min) + ' د';
    var hr = Math.floor(min / 60);
    if (hr < 24) return 'منذ ' + enNum(hr) + ' س';
    return new Date(isoStr).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function _isMissingTableErr(err) {
    if (!err) return false;
    var msg = String(err.message || err.details || '');
    return err.code === '42P01' || err.code === 'PGRST205' || msg.indexOf('does not exist') !== -1 || msg.indexOf('Could not find the table') !== -1;
  }

  // حذف السجلات للمدير فقط (لا يشمل المشرف)
  function _isAdminOnlyDelete() {
    var u = typeof Auth !== 'undefined' ? Auth.user : null;
    var r = u ? String(u.role || '').trim().toLowerCase() : '';
    return r === 'admin' || r === 'manager';
  }

  function _isAdminOrManager() {
    var u = typeof Auth !== 'undefined' ? Auth.user : null;
    var r = u ? String(u.role || '').trim().toLowerCase() : '';
    return r === 'admin' || r === 'manager' || r === 'supervisor';
  }

  function _toCairoDay(isoStr) {
    if (!isoStr) return '';
    var d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    try {
      var formatted = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Cairo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(d);
      var clean = typeof enNum === 'function' ? enNum(formatted).trim() : String(formatted).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
    } catch (e) {}
    return new Date(d.getTime() + 2 * 3600000).toISOString().slice(0, 10);
  }

  /* ================================================================
     1. PWA & BACKGROUND / OS NOTIFICATIONS
     ================================================================ */
  var PwaPushManager = {
    swRegistration: null,
    deferredPrompt: null,
    vapidPublicKey: '',
    swUpdateWaiting: false,

    init: function () {
      var self = this;
      window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        self.deferredPrompt = e;
      });

      window.addEventListener('appinstalled', function () {
        self.deferredPrompt = null;
        Toast.success('تم تثبيت التطبيق بنجاح على جهازك');
      });

      if ('serviceWorker' in navigator) {
        var refreshing = false;
        navigator.serviceWorker.addEventListener('controllerchange', function () {
          if (refreshing) return;
          // لا نعيد التحميل وصاحب الصفحة يعمل عليها: ننتظر إخفاء الصفحة (أو الخروج منها)
          if (document.hidden) {
            refreshing = true;
            window.location.reload();
            return;
          }
          // لا رسالة ولا إعادة تحميل هنا: التحديث الظاهر للمستخدم عبر شريط التحديث الموحّد (js/14-update.js)
        });
        navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).then(function (reg) {
          self.swRegistration = reg;
          if (reg.waiting) {
            self.swUpdateWaiting = true;
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          reg.addEventListener('updatefound', function () {
            var newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', function () {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                self.swUpdateWaiting = true;
                newWorker.postMessage({ type: 'SKIP_WAITING' });
                Toast.info('جاري تطبيق التحديث الجديد تلقائياً...');
              }
            });
          });
          document.addEventListener('visibilitychange', function () {
            if (!document.hidden && self.swRegistration) {
              self.swRegistration.update().catch(function () {});
            }
          });
          self.syncBackgroundConfig();
        }).catch(function () {});
      }
    },

    isStandalone: function () {
      return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        window.navigator.standalone === true ||
        document.referrer.indexOf('android-app://') === 0;
    },

    isIOS: function () {
      return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
    },

    syncBackgroundConfig: async function () {
      try {
        if (!('caches' in window)) return;
        var cfg = typeof getSupabaseConfig === 'function' ? getSupabaseConfig() : null;
        var tables = typeof getTableNames === 'function' ? getTableNames() : { invoices: 'invoices' };
        var user = typeof Auth !== 'undefined' ? Auth.user : null;
        if (!cfg || !cfg.url || !cfg.key || !user) return;
        var cache = await caches.open('courier-notif-cfg');
        await cache.put('./__notif_cfg.json', new Response(JSON.stringify({
          url: cfg.url,
          key: cfg.key,
          table: tables.invoices,
          role: user.role,
          username: user.username || ''
        })));
        if (this.swRegistration && 'periodicSync' in this.swRegistration) {
          try {
            var status = await navigator.permissions.query({ name: 'periodic-background-sync' });
            if (status.state === 'granted') {
              await this.swRegistration.periodicSync.register('check-shipments', { minInterval: 15 * 60 * 1000 });
            }
          } catch (e) {}
        }
      } catch (e) {}
    },

    triggerInstall: async function () {
      if (this.deferredPrompt) {
        this.deferredPrompt.prompt();
        var choice = await this.deferredPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          this.deferredPrompt = null;
          return true;
        }
        return false;
      }
      this.openPwaModal();
      return false;
    },

    requestNotificationsAndPush: async function () {
      if (!('Notification' in window)) {
        Toast.error('هذا المتصفح لا يدعم إشعارات النظام');
        return false;
      }
      var perm = Notification.permission;
      if (perm !== 'granted') {
        perm = await Notification.requestPermission();
      }
      if (perm !== 'granted') {
        Toast.error('تم رفض إذن الإشعارات — فعّله من إعدادات الموقع في المتصفح');
        return false;
      }

      await this.syncBackgroundConfig();

      // Optional Web Push subscription when a VAPID Public Key is configured
      try {
        var cfgRes = await fetch('/api/maps-config');
        var ct = cfgRes.headers.get('content-type') || '';
        if (cfgRes.ok && ct.indexOf('application/json') !== -1) {
          var json = await cfgRes.json();
          if (json && json.vapidPublicKey) this.vapidPublicKey = json.vapidPublicKey;
        }
      } catch (e) {}

      var customVapid = localStorage.getItem('dev_vapid_public_key') || this.vapidPublicKey;
      if (customVapid && this.swRegistration && 'pushManager' in this.swRegistration) {
        try {
          var sub = await this.swRegistration.pushManager.getSubscription();
          if (!sub) {
            sub = await this.swRegistration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: _urlBase64ToUint8Array(customVapid.trim())
            });
          }
          if (sub && typeof supabaseClient !== 'undefined' && Auth.user && Auth.user.id !== 'demo-rep') {
            var subJson = sub.toJSON();
            await supabaseClient.from('push_subscriptions').upsert([{
              user_id: String(Auth.user.id || ''),
              username: Auth.user.username || '',
              role: Auth.user.role || '',
              endpoint: subJson.endpoint,
              p256dh: subJson.keys ? subJson.keys.p256dh : '',
              auth: subJson.keys ? subJson.keys.auth : ''
            }], { onConflict: 'endpoint' });
          }
        } catch (e) {}
      }

      this.notifyOS('تم تفعيل إشعارات النظام', 'ستظهر تنبيهات تحديث الشحنات في شريط الإشعارات الآن.', 'notif-enabled');
      Toast.success('تم تفعيل إشعارات النظام بنجاح');
      return true;
    },

    notifyOS: async function (title, body, tag) {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      try {
        var reg = this.swRegistration || (navigator.serviceWorker ? await navigator.serviceWorker.getRegistration() : null);
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, {
            body: body,
            icon: './icons/icon-192.png',
            badge: './icons/icon-192.png',
            dir: 'rtl',
            lang: 'ar',
            tag: tag || ('courier-' + Date.now()),
            renotify: true,
            vibrate: [180, 80, 180],
            data: { url: './' }
          });
          return;
        }
      } catch (e) {}
      try {
        new Notification(title, { body: body, icon: './icons/icon-192.png', dir: 'rtl', lang: 'ar' });
      } catch (e2) {}
    },

    openPwaModal: function () {
      var self = this;
      var perm = ('Notification' in window) ? Notification.permission : 'unsupported';
      var isInstalled = this.isStandalone();
      var canPrompt = !!this.deferredPrompt;
      var isIOS = this.isIOS();

      var h = '<div class="text-right space-y-3 max-h-[75vh] overflow-y-auto pr-0.5 text-xs">';
      // 1) App install / APK section
      h += '<div class="p-3 rounded-xl border border-primary/25 bg-primary/5 space-y-2">';
      h += '<div class="font-bold text-text-main flex items-center gap-1.5 text-sm">' + icon('smartphone', 'w-4 h-4 text-primary') + ' تثبيت التطبيق وربطه بالمستودع</div>';
      if (isInstalled) {
        h += '<div class="text-emerald-500 font-bold flex items-center gap-1">' + icon('check-circle', 'w-3.5 h-3.5') + ' التطبيق مثبّت ويعمل كتطبيق مستقل الآن.</div>';
      } else if (canPrompt) {
        h += '<p class="text-text-muted leading-relaxed">ثبّت التطبيق مباشرة على شاشة الموبايل ليفتح بدون متصفح ويتحدّث تلقائياً مع كل تعديل على GitHub.</p>';
        h += '<button type="button" data-pwa-do-install class="w-full py-2.5 px-3 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer">' + icon('download', 'w-4 h-4') + ' تثبيت التطبيق الآن</button>';
      } else if (isIOS) {
        h += '<p class="text-text-muted leading-relaxed">على آيفون (Safari): اضغط على زر <b>مشاركة (Share)</b> بالأسفل ثم اختر <b>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</b>.</p>';
      } else {
        h += '<p class="text-text-muted leading-relaxed">من قائمة المتصفح (⋮) اختر <b>تثبيت التطبيق / Install app</b> أو <b>الإضافة للشاشة الرئيسية</b> ليتم تثبيته كتطبيق أندرويد متكامل.</p>';
      }
      h += '</div>';

      // 2) Closed-app OS Notifications section
      h += '<div class="p-3 rounded-xl border border-border-strong bg-bg-main space-y-2">';
      h += '<div class="flex items-center justify-between gap-2">';
      h += '<span class="font-bold text-text-main flex items-center gap-1.5">' + icon('bell-ring', 'w-4 h-4 text-amber-500') + ' إشعارات النظام (خارج التطبيق)</span>';
      var permLbl = perm === 'granted' ? '<span class="text-emerald-500 font-bold">مفعّلة</span>' : (perm === 'denied' ? '<span class="text-red-500 font-bold">محظورة</span>' : '<span class="text-amber-500 font-bold">غير مفعّلة</span>');
      h += permLbl + '</div>';
      h += '<p class="text-[11px] text-text-muted leading-relaxed">يستخدم التطبيق Service Worker لعرض إشعارات الهاتف الرسمية ودعم المزامنة الدورية في الخلفية. ملاحظة: لاستلام إشعار فوري والجهاز مغلق تماماً، يلزم ربط خادم إرسال Web Push (VAPID) لحفظ اشتراك الجهاز.</p>';
      h += '<div class="flex gap-2">';
      h += '<button type="button" data-pwa-enable-notif class="flex-1 py-2 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-600 dark:text-amber-400 font-bold cursor-pointer">' + (perm === 'granted' ? 'إعادة التحقق واختبار إشعار' : 'تفعيل الإشعارات الآن') + '</button>';
      h += '</div></div>';

      // 3) Live-syncing Android APK (TWA) Guide — One-time install
      h += '<div class="p-3 rounded-xl border border-border-strong bg-bg-main space-y-2">';
      h += '<div class="font-bold text-text-main flex items-center gap-1.5">' + icon('package', 'w-4 h-4 text-sky-500') + ' تثبيت APK مرة واحدة فقط (تحديث تلقائي مباشر)</div>';
      h += '<p class="text-[11px] text-text-muted leading-relaxed">يعمل هذا التطبيق بتقنية <b>PWA / Trusted Web Activity</b>؛ لذلك يُثبَّت الـ APK على الهاتف <b>مرة واحدة فقط</b>، ومع تفعيل تحديث الشبكة المباشر يظهر أي تعديل ترفعه على مستودع GitHub فوراً داخل التطبيق دون الحاجة لإعادة تثبيت الـ APK:</p>';
      h += '<ol class="list-decimal list-inside space-y-1 text-[11px] text-text-muted">';
      h += '<li>ارفع ملفات المشروع (شاملة <code class="text-primary">sw.js</code> و <code class="text-primary">manifest.json</code> و <code class="text-primary">.well-known/assetlinks.json</code>) إلى مستودع GitHub.</li>';
      h += '<li>أنشئ ملف APK لمرة واحدة عبر <a href="https://www.pwabuilder.com/" target="_blank" rel="noopener noreferrer" class="text-primary underline font-bold">PWABuilder.com</a> ← أدخل رابط المستودع بالأسفل ← <b>Package For Stores → Android → Generate</b>.</li>';
      h += '<li>أو بأمر الطرفية: <code dir="ltr" class="block mt-1 p-1.5 rounded bg-bg-surface border border-border-subtle text-[10px] select-all">npx @bubblewrap/cli init --manifest ' + LIVE_GITHUB_URL + 'manifest.json</code></li>';
      h += '</ol>';
      h += '<div class="flex items-center gap-1.5 pt-1">';
      h += '<input type="text" readonly dir="ltr" value="' + LIVE_GITHUB_URL + '" class="flex-1 min-w-0 bg-bg-surface border border-border-subtle rounded-lg px-2 py-1.5 text-[11px] font-mono text-text-main" />';
      h += '<button type="button" data-copy-gh-url class="px-2.5 py-1.5 rounded-lg bg-primary/15 text-primary font-bold cursor-pointer shrink-0">نسخ الرابط</button>';
      h += '</div></div>';

      h += '</div>';
      _showDialog('التطبيق والـ APK والإشعارات', h);

      var instBtn = document.querySelector('[data-pwa-do-install]');
      if (instBtn) instBtn.addEventListener('click', function () { self.triggerInstall(); });
      var notifBtn = document.querySelector('[data-pwa-enable-notif]');
      if (notifBtn) notifBtn.addEventListener('click', async function () {
        await self.requestNotificationsAndPush();
        self.openPwaModal();
      });
      var copyBtn = document.querySelector('[data-copy-gh-url]');
      if (copyBtn) copyBtn.addEventListener('click', function () {
        navigator.clipboard.writeText(LIVE_GITHUB_URL).then(function () { Toast.success('تم نسخ رابط المستودع'); });
      });
    }
  };

  /* ================================================================
     2. REP CALL & WHATSAPP ATTEMPT TRACKER (ANTI-FAKE AUDIT)
     ================================================================ */
  var CallTracker = {
    tableMissing: false,
    _pendingCall: null,
    _visBound: false,
    filters: { rep: '', actor: 'all', channel: 'all', flag: 'all', search: '' },

    init: function () {
      if (this._visBound) return;
      this._visBound = true;
      var self = this;
      document.addEventListener('visibilitychange', function () {
        if (!self._pendingCall) return;
        if (document.hidden) {
          self._pendingCall.leftAppAt = Date.now();
        } else {
          self._handleReturnFromCall();
        }
      });
    },

    _readLocal: function () {
      try {
        var raw = localStorage.getItem(CALL_LOGS_LS_KEY);
        return raw ? JSON.parse(raw) : [];
      } catch (e) { return []; }
    },

    _writeLocal: function (arr) {
      try {
        localStorage.setItem(CALL_LOGS_LS_KEY, JSON.stringify((arr || []).slice(0, 300)));
      } catch (e) {}
    },

    logAttempt: async function (shipment, phone, channel) {
      this.init();
      var user = typeof Auth !== 'undefined' ? Auth.user : null;
      var nowIso = new Date().toISOString();
      var cleanPhone = (typeof _formatPhoneWA === 'function' ? _formatPhoneWA(phone) : '') || String(phone || '').trim();
      var localId = 'cl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      var entry = {
        local_id: localId,
        id: null,
        shipment_id: String((shipment && (shipment.id || shipment.m)) || ''),
        shipment_code: String((shipment && shipment['كود الشحنة']) || ''),
        customer_name: String((shipment && shipment['اسم العميل']) || ''),
        daily: String((shipment && shipment['اليومية']) || '').trim(),
        phone: String(phone || cleanPhone || ''),
        channel: channel || 'call',
        rep_name: String((user && user.role === 'rep' && user.username) || (shipment && shipment['المندوب']) || 'غير محدد'),
        actor_role: String((user && user.role) || ''),
        actor_username: String((user && user.username) || ''),
        rep_phone: String((user && user.phone) || ''),
        sender_name: String((shipment && shipment['الراسل']) || 'غير محدد'),
        duration_sec: null,
        outcome: channel === 'whatsapp' ? 'فتح واتساب' : 'جاري الاتصال',
        status_flag: channel === 'whatsapp' ? 'whatsapp_opened' : 'pending',
        created_at: nowIso
      };

      var list = this._readLocal();
      list.unshift(entry);
      this._writeLocal(list);

      if (channel === 'call') {
        this._pendingCall = {
          localId: localId,
          supabaseId: null,
          shipment: shipment,
          phone: entry.phone,
          startedAt: Date.now(),
          leftAppAt: null,
          handled: false
        };
        // Fallback check in case browser dialer sheet doesn't trigger visibilitychange hidden
        setTimeout(function () {
          if (CallTracker._pendingCall && CallTracker._pendingCall.localId === localId && !CallTracker._pendingCall.handled && !document.hidden) {
            // Only show quick check if user didn't leave after 1.5s (desktop / blocked dialer)
            CallTracker._openOutcomePrompt(CallTracker._pendingCall, 0, true);
          }
        }, 2200);
      }

      if (user && user.id !== 'demo-rep' && !this.tableMissing && typeof supabaseClient !== 'undefined') {
        try {
          var payload = {
            shipment_id: entry.shipment_id,
            shipment_code: entry.shipment_code,
            customer_name: entry.customer_name,
            daily: entry.daily || null,
            phone: entry.phone,
            channel: entry.channel,
            rep_name: entry.rep_name,
            rep_phone: entry.rep_phone,
            sender_name: entry.sender_name,
            actor_role: entry.actor_role || null,
            actor_username: entry.actor_username || null,
            duration_sec: entry.duration_sec,
            outcome: entry.outcome,
            status_flag: entry.status_flag,
            created_at: entry.created_at
          };
          var res = await supabaseClient.from('rep_call_logs').insert([payload]).select('id').maybeSingle();
          if (res.error) {
            if (window.QQQSessionExpired) QQQSessionExpired(res.error);
            if (_isMissingTableErr(res.error)) this.tableMissing = true;
          } else if (res.data && res.data.id) {
            entry.id = res.data.id;
            if (this._pendingCall && this._pendingCall.localId === localId) {
              this._pendingCall.supabaseId = res.data.id;
            }
            var cur = this._readLocal();
            var idx = cur.findIndex(function (x) { return x.local_id === localId; });
            if (idx !== -1) { cur[idx].id = res.data.id; this._writeLocal(cur); }
          }
        } catch (e) {}
      }
      return entry;
    },

    _handleReturnFromCall: function () {
      var p = this._pendingCall;
      if (!p || p.handled) return;
      var refTime = p.leftAppAt || p.startedAt;
      var awaySec = Math.max(0, Math.round((Date.now() - refTime) / 1000));
      p.handled = true;
      var flag = awaySec < 3 ? 'suspicious' : 'verified';
      this._updateLogEntry(p.localId, p.supabaseId, {
        duration_sec: awaySec,
        status_flag: flag,
        outcome: awaySec < 3 ? 'ارتداد سريع (<3ث)' : 'انتهى الاتصال'
      });
      this._openOutcomePrompt(p, awaySec, false);
    },

    _updateLogEntry: async function (localId, supabaseId, patch) {
      var list = this._readLocal();
      var idx = list.findIndex(function (x) { return x.local_id === localId || (supabaseId && x.id === supabaseId); });
      if (idx !== -1) {
        Object.assign(list[idx], patch);
        this._writeLocal(list);
      }
      if (supabaseId && !this.tableMissing && typeof supabaseClient !== 'undefined') {
        try {
          await supabaseClient.from('rep_call_logs').update(patch).eq('id', supabaseId);
        } catch (e) {}
      }
    },

    _openOutcomePrompt: function (pending, awaySec, isQuickFallback) {
      if (!pending || pending._promptShown) return;
      pending._promptShown = true;
      if (isQuickFallback) pending.handled = true;
      var cust = (pending.shipment && pending.shipment['اسم العميل']) || pending.phone;
      var isSusp = awaySec < 3;
      var h = '<div class="text-right space-y-3 text-xs">';
      h += '<div class="p-2.5 rounded-xl bg-bg-main border border-border-subtle flex items-center justify-between gap-2">';
      h += '<div><div class="font-bold text-text-main">' + escHtml(cust) + '</div><div class="text-[11px] text-text-muted" dir="ltr">' + escHtml(pending.phone) + '</div></div>';
      h += '<span class="px-2 py-1 rounded-lg text-[10px] font-bold ' + (isSusp ? 'bg-red-500/15 text-red-500' : 'bg-emerald-500/15 text-emerald-500') + '">' + (isQuickFallback ? 'تأكيد الحالة' : ('مدة الخروج: ' + enNum(awaySec) + ' ث')) + '</span>';
      h += '</div>';
      h += '<p class="text-text-muted font-semibold">سجّل نتيجة المكالمة ليتم توثيقها للإدارة والراسل:</p>';
      h += '<div class="grid grid-cols-2 gap-2">';
      var outcomes = [
        { label: 'تم الرد', flag: 'verified', cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20' },
        { label: 'لا يرد', flag: isSusp ? 'suspicious' : 'verified', cls: 'border-amber-500/40 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20' },
        { label: 'مغلق', flag: isSusp ? 'suspicious' : 'verified', cls: 'border-orange-500/40 bg-orange-500/10 text-orange-500 hover:bg-orange-500/20' },
        { label: 'رقم خطأ', flag: isSusp ? 'suspicious' : 'verified', cls: 'border-red-500/40 bg-red-500/10 text-red-500 hover:bg-red-500/20' }
      ];
      outcomes.forEach(function (o) {
        h += '<button type="button" data-call-outcome="' + escHtml(o.label) + '" data-call-flag="' + o.flag + '" class="py-2.5 px-3 rounded-xl border font-bold cursor-pointer transition-colors ' + o.cls + '">' + escHtml(o.label) + '</button>';
      });
      h += '</div></div>';
      _showDialog('توثيق نتيجة المكالمة', h);
      document.querySelectorAll('[data-call-outcome]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var out = this.getAttribute('data-call-outcome');
          var flg = this.getAttribute('data-call-flag');
          CallTracker._updateLogEntry(pending.localId, pending.supabaseId, {
            outcome: out,
            status_flag: flg,
            duration_sec: pending.duration_sec !== undefined ? pending.duration_sec : awaySec
          });
          CallTracker._pendingCall = null;
          _closeDialog();
          Toast.success('تم توثيق نتيجة المكالمة: ' + out);
        });
      });
    },

    fetchLogs: async function (opts) {
      opts = opts || {};
      var user = typeof Auth !== 'undefined' ? Auth.user : null;
      var localLogs = this._readLocal();
      var remoteLogs = [];
      if (user && user.id !== 'demo-rep' && typeof supabaseClient !== 'undefined') {
        try {
          var q = supabaseClient.from('rep_call_logs').select('*').order('created_at', { ascending: false }).limit(opts.limit || (user && user.role === 'follower' ? 5000 : 200));
          if (opts.senderName) q = q.eq('sender_name', opts.senderName);
          if (opts.repName) q = q.eq('rep_name', opts.repName);
          var res = await q;
          if (res.error) {
            if (_isMissingTableErr(res.error)) this.tableMissing = true;
          } else if (Array.isArray(res.data)) {
            this.tableMissing = false;
            remoteLogs = res.data;
          }
        } catch (e) {}
      }

      // Merge remote + unsynced local logs
      var seen = {};
      var merged = [];
      remoteLogs.forEach(function (r) {
        var key = 'id_' + r.id;
        seen[key] = true;
        seen['sig_' + r.phone + '_' + String(r.created_at || '').slice(0, 16)] = true;
        merged.push(r);
      });
      localLogs.forEach(function (l) {
        if (opts.senderName && (l.sender_name || '').trim() !== opts.senderName.trim()) return;
        if (opts.repName && (l.rep_name || '').trim() !== opts.repName.trim()) return;
        var sig = 'sig_' + l.phone + '_' + String(l.created_at || '').slice(0, 16);
        if ((l.id && seen['id_' + l.id]) || seen[sig]) return;
        merged.push(l);
      });
      merged.sort(function (a, b) {
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
      });
      return merged;
    },

    deleteRepLogs: function (repName, rerenderFn) {
      var self = this;
      if (!_isAdminOnlyDelete() || !repName) return;
      var h = '<div class="text-right space-y-3 text-xs">';
      h += '<p class="text-text-main leading-relaxed">هل أنت متأكد من حذف جميع سجلات مكالمات المندوب <b class="text-red-500">' + escHtml(repName) + '</b> نهائياً؟</p>';
      h += '<p class="text-[11px] text-text-muted">لا يمكن التراجع عن هذا الإجراء بعد التنفيذ.</p>';
      h += '<div class="flex items-center justify-end gap-2 pt-1">';
      h += '<button type="button" data-calllog-del-cancel class="px-3 py-2 rounded-xl border border-border-strong bg-bg-main text-text-main font-bold cursor-pointer">الغاء</button>';
      h += '<button type="button" data-calllog-del-confirm class="px-3.5 py-2 rounded-xl bg-red-500 hover:bg-red-600 text-white font-bold flex items-center gap-1.5 cursor-pointer">' + icon('trash', 'w-3.5 h-3.5') + ' تأكيد الحذف</button>';
      h += '</div></div>';
      _showDialog('تأكيد حذف سجل المكالمات', h);

      var cancelBtn = document.querySelector('[data-calllog-del-cancel]');
      if (cancelBtn) cancelBtn.addEventListener('click', function () { _closeDialog(); });

      var confirmBtn = document.querySelector('[data-calllog-del-confirm]');
      if (confirmBtn) {
        confirmBtn.addEventListener('click', async function () {
          confirmBtn.disabled = true;
          confirmBtn.textContent = 'جاري الحذف...';
          try {
            if (typeof supabaseClient !== 'undefined' && supabaseClient) {
              var res = await supabaseClient.from('rep_call_logs').delete().eq('rep_name', repName);
              if (res && res.error) throw res.error;
            }
            var localRemaining = self._readLocal().filter(function (x) { return x.rep_name !== repName; });
            self._writeLocal(localRemaining);
            if (self.filters.rep === repName) self.filters.rep = '';
            var sName = (typeof Auth !== 'undefined' && Auth.user && Auth.user.role === 'sender') ? (Auth.user.username || '') : '';
            var fresh = await self.fetchLogs({ senderName: sName });
            if (typeof D !== 'undefined') D.callLogs = fresh;
            _closeDialog();
            Toast.success('تم حذف سجل مكالمات المندوب: ' + repName);
            if (typeof rerenderFn === 'function') rerenderFn();
          } catch (err) {
            confirmBtn.disabled = false;
            confirmBtn.innerHTML = icon('trash', 'w-3.5 h-3.5') + ' تأكيد الحذف';
            Toast.error('تعذر حذف سجل المكالمات: ' + ((err && err.message) || 'حدث خطأ'));
          }
        });
      }
    },

    bindDeleteEvents: function (rerenderFn) {
      var self = this;
      document.querySelectorAll('[data-calllog-delete-rep]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var repName = this.getAttribute('data-calllog-delete-rep');
          self.deleteRepLogs(repName, rerenderFn);
        });
      });
    },

    // عتبة «رد»: عدد الثواني التي تعتبر المكالمة بعدها «رد» (افتراضياً 3، يحددها المدير على جهازه)
    getAnswerThreshold: function () {
      try { var v = parseInt(localStorage.getItem('calltrack_answer_sec'), 10); if (v >= 1 && v <= 60) return v; } catch (e) {}
      return 3;
    },
    setAnswerThreshold: function (v) {
      var n = Math.max(1, Math.min(60, parseInt(v, 10) || 3));
      try { localStorage.setItem('calltrack_answer_sec', String(n)); } catch (e) {}
      return n;
    },
    // التصنيف المعروض: المكالمة بمدة محسوبة تُصنَّف بالعتبة الحالية، والباقي كما هو محفوظ
    flagOf: function (l, thr) {
      if (l.channel === 'call' && l.duration_sec != null && l.duration_sec !== '') {
        return Number(l.duration_sec) >= thr ? 'verified' : 'suspicious';
      }
      return l.status_flag;
    },

    renderKpiStripHtml: function (logs) {
      var allLogs = Array.isArray(logs) ? logs : [];
      var thr = CallTracker.getAnswerThreshold();
      var totalCalls = allLogs.filter(function (l) { return l.channel === 'call'; }).length;
      var verifiedCalls = allLogs.filter(function (l) { return CallTracker.flagOf(l, thr) === 'verified'; }).length;
      var suspiciousCalls = allLogs.filter(function (l) { return CallTracker.flagOf(l, thr) === 'suspicious'; }).length;
      var waCount = allLogs.filter(function (l) { return l.channel === 'whatsapp'; }).length;
      var curFlag = (CallTracker.filters && CallTracker.filters.flag) || 'all';
      var kpiCard = function (label, key, val, tc, ibg, ic, accentHex) {
        var act = curFlag === key;
        var st = act ? ' style="border-color:' + accentHex + ';box-shadow:0 0 0 2px rgba(14,165,233,0.28);"' : '';
        return '<button type="button" data-calllog-kpi="' + key + '" class="bg-bg-surface border border-border-subtle rounded-xl p-2.5 flex items-center justify-between gap-2 text-start cursor-pointer transition-all hover:brightness-95 dark:hover:brightness-110"' + st + '><div class="min-w-0"><span class="text-[11px] text-text-muted font-bold block leading-tight">' + label + '</span><span class="text-base font-black ' + tc + ' tabular-nums">' + enNum(val) + '</span></div><span class="w-7 h-7 rounded-lg ' + ibg + ' ' + tc + ' flex items-center justify-center shrink-0">' + icon(ic, 'w-3.5 h-3.5') + '</span></button>';
      };
      var s = '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2">';
      s += kpiCard('إجمالي الاتصالات', 'all', totalCalls, 'text-primary', 'bg-primary/15', 'phone', '#0ea5e9');
      s += kpiCard('مكالمات فعلية', 'verified', verifiedCalls, 'text-emerald-500', 'bg-emerald-500/15', 'check-circle', '#10b981');
      s += kpiCard('ارتداد سريع (مشبوه)', 'suspicious', suspiciousCalls, 'text-red-500', 'bg-red-500/15', 'alert-triangle', '#ef4444');
      s += kpiCard('واتساب', 'whatsapp_opened', waCount, 'text-green-500', 'bg-green-500/15', 'message-circle', '#22c55e');
      s += '</div>';
      return s;
    },

    renderLogsPanelHtml: function (logs, opts) {
      opts = opts || {};
      var allLogs = Array.isArray(logs) ? logs : [];
      var _actorLabels = { rep: 'المندوب', follower: 'المتابعة', sender: 'الراسل', staff: 'الإدارة' };
      var thr = CallTracker.getAnswerThreshold();
      var repsCounts = {};
      allLogs.forEach(function (l) {
        if (l.rep_name) repsCounts[l.rep_name] = (repsCounts[l.rep_name] || 0) + 1;
      });
      var repsList = Object.keys(repsCounts).sort();

      var filtered = allLogs.filter(function (l) {
        if (CallTracker.filters.rep && l.rep_name !== CallTracker.filters.rep) return false;
        if (CallTracker.filters.actor && CallTracker.filters.actor !== 'all' && _callActorGroup(l) !== CallTracker.filters.actor) return false;
        if (CallTracker.filters.channel !== 'all' && l.channel !== CallTracker.filters.channel) return false;
        if (CallTracker.filters.flag !== 'all' && CallTracker.flagOf(l, thr) !== CallTracker.filters.flag) return false;
        if (CallTracker.filters.search.trim()) {
          var q = CallTracker.filters.search.toLowerCase();
          var hay = [l.customer_name, l.phone, l.shipment_code, l.rep_name, l.sender_name, l.outcome].join(' ').toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });

      var h = '<div class="space-y-3">';
      if (this.tableMissing && Auth.user && Auth.user.role === 'admin') {
        h += '<div class="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 text-xs flex items-start gap-2">' + icon('alert-triangle', 'w-4 h-4 shrink-0 mt-0.5') + '<div><b>ملاحظة الإعداد:</b> يتم الحفظ محلياً الآن. لتخزين سجل المكالمات ومواقع المناديب مركزياً في Supabase، شغّل ملف <code class="font-mono">supabase/tracking_and_logs.sql</code> في SQL Editor.</div></div>';
      }

      if (_isAdminOrManager()) {
        h += '<div class="p-2.5 rounded-xl border border-border-subtle bg-bg-surface flex flex-col gap-1">';
        h += '<div class="flex flex-wrap items-center gap-2 text-xs font-bold text-text-main"><span>اعتبر المكالمة «رد» إذا بلغت</span>';
        h += '<button type="button" data-calllog-thr-step="-1" class="w-7 h-7 rounded-lg border border-border-strong bg-bg-main font-black cursor-pointer">−</button>';
        h += '<input type="number" min="1" max="60" data-calllog-thr-input value="' + thr + '" class="w-14 text-center tabular-nums bg-bg-main text-xs font-black text-text-main border border-border-strong rounded-lg px-1 py-1 focus:outline-none focus:ring-1 focus:ring-primary" />';
        h += '<button type="button" data-calllog-thr-step="1" class="w-7 h-7 rounded-lg border border-border-strong bg-bg-main font-black cursor-pointer">+</button>';
        h += '<span>ثانية</span></div>';
        h += '</div>';
      }

      // Compact KPI strip
      h += CallTracker.renderKpiStripHtml(allLogs);

      // Filters
      h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 space-y-2">';
      h += '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2">';
      h += '<input type="text" data-calllog-search value="' + escHtml(this.filters.search) + '" placeholder="بحث بالرقم، العميل، الكود..." class="col-span-2 sm:col-span-1 bg-bg-main text-xs text-text-main border border-border-strong rounded-xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary" />';
      if (!opts.hideRepFilter) {
        h += _renderCustomSelect({
          id: 'calllog-rep', label: 'المندوب', placeholder: 'كل المناديب', iconName: 'user',
          value: CallTracker.filters.rep || 'الكل', variant: 'filter', compact: true,
          emptyOption: { value: 'الكل', label: 'كل المناديب (' + repsList.length + ')' },
          options: repsList.map(function (rn) { return { value: rn, label: rn }; }),
          searchPlaceholder: 'ابحث عن المندوب...'
        });
      }
      // فلتر من أجرى الاتصال: للمدير فقط
      if (_isAdminOrManager()) {
        h += _renderCustomSelect({
          id: 'calllog-actor', label: 'من أجرى الاتصال', placeholder: 'كل من أجرى الاتصال', iconName: 'users',
          value: CallTracker.filters.actor || 'all', variant: 'filter', compact: true,
          emptyOption: { value: 'all', label: 'كل من أجرى الاتصال' },
          options: [{ value: 'rep', label: 'المندوب' }, { value: 'follower', label: 'المتابعة' }, { value: 'sender', label: 'الراسل' }, { value: 'staff', label: 'الإدارة' }]
        });
      }
      h += '</div></div>';

      // Per-rep delete controls (admin / manager only)
      if (!opts.hideRepFilter && _isAdminOnlyDelete() && repsList.length > 0) {
        h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 space-y-2">';
        h += '<div class="text-xs font-bold text-text-main flex items-center gap-1.5">' + icon('users', 'w-4 h-4 text-primary') + '<span>إدارة سجلات مكالمات المناديب</span></div>';
        h += '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">';
        repsList.forEach(function (rn) {
          h += '<div class="p-2.5 rounded-xl border border-border-subtle bg-bg-main flex items-center justify-between gap-2">';
          h += '<div class="min-w-0"><div class="text-xs font-bold text-text-main truncate">' + escHtml(rn) + '</div><div class="text-[10px] text-text-muted tabular-nums">' + enNum(repsCounts[rn]) + ' سجل</div></div>';
          h += '<button type="button" data-calllog-delete-rep="' + escHtml(rn) + '" class="px-2.5 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-500 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0">' + icon('trash', 'w-3.5 h-3.5') + '<span>حذف سجل مكالمات المندوب</span></button>';
          h += '</div>';
        });
        h += '</div></div>';
      }

      // Rows
      if (filtered.length === 0) {
        h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-8 text-center text-xs text-text-muted">لا توجد محاولات اتصال مسجلة بعد وفق الفلاتر الحالية.</div>';
      } else {
        h += '<div class="space-y-2">';
        filtered.slice(0, 120).forEach(function (l) {
          var isSusp = CallTracker.flagOf(l, thr) === 'suspicious';
          var isVer = CallTracker.flagOf(l, thr) === 'verified';
          var isWA = l.channel === 'whatsapp';
          var badgeCls = isWA ? 'bg-green-500/15 text-green-500' : (isSusp ? 'bg-red-500/15 text-red-500' : (isVer ? 'bg-emerald-500/15 text-emerald-500' : 'bg-amber-500/15 text-amber-500'));
          var badgeTxt = isWA ? 'واتساب' : (isSusp ? 'مشبوه (<' + thr + 'ث)' : (isVer ? 'اتصال فعلي' : 'جاري/معلق'));

          h += '<div class="bg-bg-surface border ' + (isSusp ? 'border-red-500/35' : 'border-border-subtle') + ' rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">';
          h += '<div class="space-y-1 min-w-0">';
          h += '<div class="flex flex-wrap items-center gap-1.5">';
          h += '<span class="px-2 py-0.5 rounded-lg text-[10px] font-bold ' + badgeCls + '">' + badgeTxt + '</span>';
          h += '<span class="text-xs font-bold text-text-main truncate adm-c-name">' + escHtml(l.customer_name || 'عميل') + '</span>';
          if (l.shipment_code) h += '<span class="text-[10px] font-mono text-primary bg-primary/10 px-1.5 py-0.5 rounded">' + escHtml(l.shipment_code) + '</span>';
          h += '</div>';
          h += '<div class="flex flex-wrap items-center gap-2 text-[11px] text-text-muted">';
          h += '<span dir="ltr" class="font-mono font-bold text-text-main">' + escHtml(l.phone) + '</span>';
          h += '<span>·</span><span>بواسطة: <b class="text-text-main">' + escHtml(_actorLabels[_callActorGroup(l)] || '—') + (l.actor_username && String(l.actor_username).trim() !== String(l.rep_name || '').trim() ? ' (' + escHtml(l.actor_username) + ')' : '') + '</b></span>';
          h += '<span>·</span><span>المندوب: <b class="text-text-main adm-c-rep">' + escHtml(l.rep_name) + '</b></span>';
          if (l.sender_name && l.sender_name !== 'غير محدد') h += '<span>·</span><span>الراسل: <b class="adm-c-send">' + escHtml(l.sender_name) + '</b></span>';
          h += '</div></div>';
          h += '<div class="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 text-[11px]">';
          h += '<span class="font-bold ' + (isSusp ? 'text-red-500' : 'text-text-main') + '">' + escHtml(l.outcome || '—') + (l.duration_sec != null ? (' (' + enNum(l.duration_sec) + 'ث)') : '') + '</span>';
          h += '<span class="text-[10px] text-text-muted tabular-nums">' + _formatTimeAgo(l.created_at) + '</span>';
          h += '</div></div>';
        });
        h += '</div>';
      }
      h += '</div>';
      return h;
    }
  };

  /* ================================================================
     3. REP GPS ENFORCEMENT, CONSENT & LIVE TRACKING
     ================================================================ */
  /* ================================================================
     إشعارات الخلفية في تطبيق الأندرويد (بدون Firebase):
     يسجّل الجهاز رمزاً خاصاً به، وخدمة التطبيق تستعلم عن الشحنات الجديدة من الخادم حتى والتطبيق مغلق.
     ================================================================ */
  var NativePush = {
    _key: function () {
      var u = typeof Auth !== 'undefined' && Auth.user ? (Auth.user.id || Auth.user.username) : '';
      return 'qqq_push_token_' + u;
    },
    available: function () { return !!(window.QQQ && typeof window.QQQ.startPush === 'function'); },
    ensure: async function () {
      try {
        var u = typeof Auth !== 'undefined' ? Auth.user : null;
        if (!this.available() || !u || (u.role !== 'rep' && u.role !== 'sender') || u.id === 'demo-rep') return;
        var tok = '';
        try { tok = localStorage.getItem(this._key()) || ''; } catch (e) {}
        if (tok.length < 32 || !window.QQQ.hasPush()) {
          if (tok.length < 32) {
            var r = await supabaseClient.rpc('register_device');
            if (r.error || !r.data) return;
            tok = String(r.data);
            try { localStorage.setItem(this._key(), tok); } catch (e) {}
          }
          window.QQQ.startPush(tok);
        }
        if (typeof window.QQQ.batteryOk === 'function' && !window.QQQ.batteryOk()) {
          var asked = false;
          try { asked = localStorage.getItem('qqq_battery_asked') === '1'; } catch (e) {}
          if (!asked) {
            try { localStorage.setItem('qqq_battery_asked', '1'); } catch (e) {}
            window.QQQ.requestBatteryExemption();
          }
        }
      } catch (e) {}
    },
    stop: async function () {
      try {
        if (!this.available()) return;
        var tok = '';
        try { tok = localStorage.getItem(this._key()) || ''; localStorage.removeItem(this._key()); } catch (e) {}
        window.QQQ.stopPush();
        if (tok) await supabaseClient.rpc('unregister_device', { p_token: tok });
      } catch (e) {}
    }
  };
  window.NativePush = NativePush;

  var GpsTracker = {
    watchId: null,
    isActive: false,
    verified: false,
    checkingGate: false,
    gateAttempted: false,
    createdAt: Date.now(),
    lastSentAt: 0,
    lastVerifiedAt: 0,
    lastLat: null,
    lastLng: null,
    lastAccuracy: null,
    lastError: '',
    tableMissing: false,
    _enforceTimer: null,
    _enforceVisBound: false,
    _permWatcherBound: false,

    _consentKey: function () {
      var u = typeof Auth !== 'undefined' && Auth.user ? (Auth.user.id || Auth.user.username || 'rep') : 'rep';
      return 'rep_gps_consent_' + u;
    },

    hasConsent: function () {
      return localStorage.getItem(this._consentKey()) === 'true';
    },

    isMandatory: function () {
      var u = typeof Auth !== 'undefined' ? Auth.user : null;
      return !!(u && u.role === 'rep' && u.tracking_enabled === true);
    },

    // خطأ مؤقت (انتهاء المهلة/إشارة ضعيفة بعد العودة للتطبيق) لا يُعتبر إيقافاً للـ GPS إلا إذا استمر أكثر من دقيقتين
    _isSoftFailure: function (err) {
      if (err && err.code === 1) return false;
      if (!this.lastVerifiedAt) return false;
      return (Date.now() - this.lastVerifiedAt) < 120000;
    },

    isVerifiedActive: function () {
      return !!(this.isActive && this.verified && !this.lastError && this.lastLat != null);
    },

    shouldBlockDashboard: function () {
      return this.isMandatory() && !this.isVerifiedActive();
    },

    _bindEnforcementWatchers: function () {
      var self = this;
      if (!this._permWatcherBound && navigator.permissions && navigator.permissions.query) {
        this._permWatcherBound = true;
        navigator.permissions.query({ name: 'geolocation' }).then(function (status) {
          status.onchange = function () {
            if (status.state === 'denied') {
              self.verified = false;
              self.isActive = false;
              self.lastError = 'تم إيقاف أو رفض صلاحية الموقع من المتصفح';
              if (self.watchId !== null && 'geolocation' in navigator) {
                navigator.geolocation.clearWatch(self.watchId);
                self.watchId = null;
              }
              if (self.isMandatory()) Toast.error('تم تعطيل GPS — أعد تفعيله لعرض الشحنات');
              if (typeof _rerenderDashboard === 'function') _rerenderDashboard();
            } else if (status.state === 'granted' && self.isMandatory() && !self.isVerifiedActive()) {
              self.requestMandatoryFix(true);
            }
          };
        }).catch(function () {});
      }

      if (!this._enforceVisBound) {
        this._enforceVisBound = true;
        document.addEventListener('visibilitychange', function () {
          if (!document.hidden && typeof Auth !== 'undefined' && Auth.user && Auth.user.role === 'rep') {
            // بعد العودة من واتساب/الخرائط قد يتوقف تتبع الموقع في الخلفية: نعيد تشغيله بدون إظهار أي نافذة
            if (self.isMandatory() && self.isActive) self.start(true);
            self._verifyMandatoryAlive();
          }
        });
      }

      if (this._enforceTimer) clearInterval(this._enforceTimer);
      this._enforceTimer = setInterval(function () {
        if (typeof Auth !== 'undefined' && Auth.user && Auth.user.role === 'rep') {
          self._verifyMandatoryAlive();
        }
      }, 25000);
    },

    _verifyMandatoryAlive: async function () {
      var prevMandatory = this.isMandatory();
      if (typeof Auth !== 'undefined' && typeof Auth.refreshCurrentUser === 'function') {
        await Auth.refreshCurrentUser();
      }
      var nowMandatory = this.isMandatory();
      if (prevMandatory !== nowMandatory) {
        if (nowMandatory && !this.isActive) this.requestMandatoryFix(true);
        if (typeof _rerenderDashboard === 'function') _rerenderDashboard();
        return;
      }
      if (!nowMandatory) return;

      if (!this.isActive || !this.verified || (Date.now() - this.lastVerifiedAt) > 90000) {
        var self = this;
        if (!('geolocation' in navigator)) {
          self.verified = false;
          self.lastError = 'الجهاز لا يدعم GPS';
          if (typeof _rerenderDashboard === 'function') _rerenderDashboard();
          return;
        }
        var okCb = function (pos) {
          var wasBlocked = !self.isVerifiedActive();
          self.isActive = true;
          self._recordPoint(pos, false);
          if (wasBlocked && typeof _rerenderDashboard === 'function') _rerenderDashboard();
        };
        var failCb = function (err) {
          if (self._isSoftFailure(err)) return; // مؤقت: نترك الشحنات ظاهرة ونعيد المحاولة بعد قليل
          self.verified = false;
          self.isActive = false;
          self.lastError = err && err.code === 1
            ? 'تم رفض إذن الموقع — فعّله لمتابعة الشحنات'
            : 'تم إغلاق GPS على الهاتف — أعد تشغيله لعرض الشحنات';
          Toast.error(self.lastError);
          if (typeof _rerenderDashboard === 'function') _rerenderDashboard();
        };
        navigator.geolocation.getCurrentPosition(
          okCb,
          function (err) {
            if (err && err.code === 1) return failCb(err);
            navigator.geolocation.getCurrentPosition(okCb, failCb, { enableHighAccuracy: true, maximumAge: 15000, timeout: 12000 });
          },
          { enableHighAccuracy: false, maximumAge: 60000, timeout: 6000 }
        );
      }
    },

    initAutoStartIfConsented: function () {
      var user = typeof Auth !== 'undefined' ? Auth.user : null;
      if (!user || user.role !== 'rep') return;
      this._bindEnforcementWatchers();
      if (this.isMandatory()) {
        if (!this.isVerifiedActive()) {
          this.requestMandatoryFix(true);
        }
        return;
      }
      if (this.hasConsent() && !this.isActive) {
        this.start(true);
      }
    },

    requestMandatoryFix: function (silent) {
      var self = this;
      if (!('geolocation' in navigator)) {
        this.lastError = 'الجهاز لا يدعم تحديد الموقع GPS';
        this.verified = false;
        this.checkingGate = false;
        if (!silent) Toast.error(this.lastError);
        if (typeof _rerenderDashboard === 'function') _rerenderDashboard();
        return;
      }
      this.checkingGate = true;
      this.lastError = '';
      if (!silent && typeof _rerenderDashboard === 'function') _rerenderDashboard();

      var onOk = function (pos) {
        self.checkingGate = false;
        self.gateAttempted = true;
        self.start(true);
        self._recordPoint(pos, true);
        if (!silent) Toast.success('تم تأكيد تفعيل GPS — تم فتح الشحنات');
        if (typeof _rerenderDashboard === 'function') _rerenderDashboard();
      };
      var onFail = function (err) {
        self.checkingGate = false;
        self.gateAttempted = true;
        self.verified = false;
        self.isActive = false;
        self.lastError = err && err.code === 1
          ? 'تم رفض صلاحية الموقع — يرجى السماح للمتصفح بالوصول إلى الموقع GPS'
          : 'تعذر تشغيل GPS — تأكد من فتح خدمة الموقع (Location) على هاتفك ثم أعد المحاولة';
        if (!silent) Toast.error(self.lastError);
        if (typeof _rerenderDashboard === 'function') _rerenderDashboard();
      };

      // محاولة سريعة بآخر موقع معروف (تفتح فوراً غالباً)، وإن فشلت نجرّب GPS عالي الدقة
      navigator.geolocation.getCurrentPosition(
        onOk,
        function () {
          navigator.geolocation.getCurrentPosition(onOk, onFail, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
        },
        { enableHighAccuracy: false, maximumAge: 30000, timeout: 5000 }
      );
    },

    _readLocalMap: function () {
      try {
        var raw = localStorage.getItem(GPS_LOCS_LS_KEY);
        return raw ? JSON.parse(raw) : [];
      } catch (e) { return []; }
    },

    _saveLocalPoint: function (pt) {
      var arr = this._readLocalMap();
      arr.unshift(pt);
      // Keep max 200 recent points
      try { localStorage.setItem(GPS_LOCS_LS_KEY, JSON.stringify(arr.slice(0, 200))); } catch (e) {}
    },

    _recordPoint: async function (pos, force) {
      var lat = Number(pos.coords.latitude);
      var lng = Number(pos.coords.longitude);
      var accuracy = pos.coords.accuracy != null ? Math.round(pos.coords.accuracy) : null;
      var speed = pos.coords.speed != null ? Number((pos.coords.speed * 3.6).toFixed(1)) : 0;

      var now = Date.now();
      this.lastVerifiedAt = now;
      var firstUnlock = !this.verified;
      this.verified = true;
      this.lastError = '';

      var moved = (this.lastLat != null && this.lastLng != null)
        ? _haversineMeters(this.lastLat, this.lastLng, lat, lng)
        : 999;

      if (!force && !firstUnlock && (now - this.lastSentAt) < 20000 && moved < 25) return;

      this.lastSentAt = now;
      this.lastLat = lat;
      this.lastLng = lng;
      this.lastAccuracy = accuracy;

      var user = typeof Auth !== 'undefined' ? Auth.user : null;
      if (!user) return;
      var pt = {
        rep_name: user.username || 'مندوب',
        rep_phone: user.phone || '',
        lat: lat,
        lng: lng,
        accuracy: accuracy,
        speed: speed,
        recorded_at: new Date().toISOString()
      };
      this._saveLocalPoint(pt);

      if (user.id !== 'demo-rep' && !this.tableMissing && typeof supabaseClient !== 'undefined') {
        try {
          var res = await supabaseClient.from('rep_locations').insert([pt]);
          if (res.error && _isMissingTableErr(res.error)) this.tableMissing = true;
        } catch (e) {}
      }

      var statusEl = document.getElementById('rep-gps-coords');
      if (statusEl) {
        statusEl.textContent = lat.toFixed(5) + ', ' + lng.toFixed(5) + (accuracy ? (' (±' + accuracy + 'م)') : '');
      }
      if (firstUnlock && this.isMandatory() && typeof _rerenderDashboard === 'function') {
        _rerenderDashboard();
      }
    },

    start: function (silent) {
      var self = this;
      if (!('geolocation' in navigator)) {
        this.lastError = 'الجهاز لا يدعم GPS';
        this.verified = false;
        if (!silent) Toast.error('هذا المتصفح لا يدعم تحديد الموقع GPS');
        return;
      }
      localStorage.setItem(this._consentKey(), 'true');
      this.isActive = true;
      this.lastError = '';
      if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId);
      this.watchId = navigator.geolocation.watchPosition(
        function (pos) { self._recordPoint(pos, false); },
        function (err) {
          if (self.isMandatory() && self._isSoftFailure(err)) {
            // انقطاع مؤقت: نعيد تشغيل المتابعة بعد ثوانٍ بدون حجب الشحنات
            setTimeout(function () { if (self.isActive) self.start(true); }, 3000);
            return;
          }
          self.verified = false;
          self.lastError = err && err.code === 1 ? 'تم رفض إذن الموقع من المتصفح' : 'تعذر التقاط إشارة GPS';
          if (err && err.code === 1) {
            self.stop(true);
            Toast.error('يرجى السماح بصلاحية الموقع GPS من إعدادات المتصفح');
          } else if (self.isMandatory()) {
            self.isActive = false;
            Toast.error('انقطع اتصال GPS — يجب تفعيل الموقع لمتابعة الشحنات');
          }
          if (typeof _rerenderDashboard === 'function') _rerenderDashboard();
        },
        { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 }
      );
      if (!silent) Toast.success('تم تفعيل مشاركة موقع GPS المباشر');
    },

    stop: function (force) {
      if (!force && this.isMandatory()) {
        Toast.error('لا يمكن إيقاف GPS لأن الإدارة فعّلت التتبع الإلزامي لحسابك');
        return false;
      }
      if (this.watchId !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(this.watchId);
      }
      this.watchId = null;
      this.isActive = false;
      this.verified = false;
      localStorage.setItem(this._consentKey(), 'false');
      return true;
    },

    pingNow: function () {
      var self = this;
      if (!('geolocation' in navigator)) { Toast.error('الجهاز لا يدعم GPS'); return; }
      Toast.info('جاري تحديد الموقع...');
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          self.isActive = true;
          self._recordPoint(pos, true);
          Toast.success('تم تحديث موقعك للإدارة');
          if (typeof _rerenderDashboard === 'function') _rerenderDashboard();
        },
        function (err) {
          if (self.isMandatory()) {
            self.verified = false;
            self.isActive = false;
            self.lastError = err && err.code === 1 ? 'تم رفض إذن الموقع' : 'خدمة GPS مغلقة على الهاتف';
            if (typeof _rerenderDashboard === 'function') _rerenderDashboard();
          }
          Toast.error('تعذر التقاط الإحداثيات — تأكد من تفعيل GPS');
        },
        { enableHighAccuracy: true, timeout: 15000 }
      );
    },

    fetchAllLocations: async function () {
      var localPts = this._readLocalMap();
      var remotePts = [];
      if (Auth.user && Auth.user.id !== 'demo-rep' && typeof supabaseClient !== 'undefined') {
        try {
          var res = await supabaseClient.from('rep_locations').select('*').order('recorded_at', { ascending: false }).limit(500);
          if (res.error) {
            if (_isMissingTableErr(res.error)) this.tableMissing = true;
          } else if (Array.isArray(res.data)) {
            this.tableMissing = false;
            remotePts = res.data;
          }
        } catch (e) {}
      }
      var all = remotePts.length ? remotePts.concat(localPts) : localPts;
      // Deduplicate closely timed points
      var seen = {};
      var out = [];
      all.forEach(function (pt) {
        if (pt.lat == null || pt.lng == null) return;
        var k = (pt.rep_name || '') + '_' + String(pt.recorded_at || '').slice(0, 19);
        if (seen[k]) return;
        seen[k] = true;
        out.push(pt);
      });
      out.sort(function (a, b) {
        return new Date(b.recorded_at || 0).getTime() - new Date(a.recorded_at || 0).getTime();
      });
      return out;
    }
  };

  /* ================================================================
     4. LEAFLET + OPENSTREETMAP ADMIN LIVE TRACKING MAP (KEYLESS)
     ================================================================ */
  var MapsTracker = {
    _mapsLoadPromise: null,
    _map: null,
    _markers: [],
    _polyline: null,
    _polylineGlow: null,
    _lastBounds: null,
    _statusFilter: 'all',
    _searchQuery: '',
    _layerMode: (function () { try { return localStorage.getItem('gps_layer_mode') === 'sat' ? 'sat' : 'auto'; } catch (e) { return 'auto'; } })(),
    _expanded: false,
    selectedRep: 'الكل',
    selectedDay: '',
    _calMonth: '',
    _calOpen: false,
    locationsCache: [],

    _repStatusOf: function (latest) {
      var ageMin = Math.max(0, Math.floor((Date.now() - new Date((latest && latest.recorded_at) || 0).getTime()) / 60000));
      if (ageMin < 10) return { key: 'live', label: 'نشط الآن', color: '#10b981', softBg: 'rgba(16,185,129,0.14)', border: 'rgba(16,185,129,0.35)', ageMin: ageMin };
      if (ageMin < 60) return { key: 'recent', label: 'منذ ' + enNum(ageMin) + ' د', color: '#f59e0b', softBg: 'rgba(245,158,11,0.14)', border: 'rgba(245,158,11,0.35)', ageMin: ageMin };
      return { key: 'offline', label: 'غير متصل', color: '#64748b', softBg: 'rgba(100,116,139,0.14)', border: 'rgba(100,116,139,0.3)', ageMin: ageMin };
    },

    _haversineKm: function (lat1, lng1, lat2, lng2) {
      var R = 6371;
      var toRad = function (d) { return (d * Math.PI) / 180; };
      var dLat = toRad(lat2 - lat1);
      var dLng = toRad(lng2 - lng1);
      var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
        Math.sin(dLng / 2) * Math.sin(dLng / 2);
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    },

    _fmtClockTime: function (isoStr) {
      if (!isoStr) return '';
      var d = new Date(isoStr);
      if (isNaN(d.getTime())) return '';
      try {
        return enNum(d.toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }));
      } catch (e) {
        return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      }
    },

    _calcRouteStats: function (pts) {
      var list = (pts || []).slice().reverse();
      var valid = list.filter(function (p) { return !isNaN(Number(p.lat)) && !isNaN(Number(p.lng)); });
      var dist = 0;
      for (var i = 1; i < valid.length; i++) {
        dist += this._haversineKm(Number(valid[i - 1].lat), Number(valid[i - 1].lng), Number(valid[i].lat), Number(valid[i].lng));
      }
      var startAt = valid.length ? valid[0].recorded_at : null;
      var endAt = valid.length ? valid[valid.length - 1].recorded_at : null;
      var durText = '';
      if (startAt && endAt) {
        var mins = Math.max(0, Math.round((new Date(endAt).getTime() - new Date(startAt).getTime()) / 60000));
        if (mins >= 60) durText = enNum(Math.floor(mins / 60)) + 'س ' + enNum(mins % 60) + 'د';
        else durText = enNum(mins) + 'د';
      }
      return {
        distanceKm: dist,
        count: valid.length,
        startTime: this._fmtClockTime(startAt),
        endTime: this._fmtClockTime(endAt),
        durationText: durText
      };
    },

    _setExpanded: function (flag) {
      this._expanded = !!flag;
      var card = document.getElementById('admin-gps-map-card');
      if (card) card.classList.toggle('qqq-gps-expanded', this._expanded);
      var btn = document.querySelector('[data-gps-expand]');
      if (btn) {
        btn.title = this._expanded ? 'تصغير الخريطة' : 'توسيع الخريطة';
        btn.setAttribute('aria-pressed', this._expanded ? 'true' : 'false');
        btn.innerHTML = this._expanded ? icon('x', 'w-4 h-4') : icon('external-link', 'w-4 h-4');
      }
      document.body.style.overflow = this._expanded ? 'hidden' : '';
      var self = this;
      setTimeout(function () { if (self._map) self._map.invalidateSize(); }, 90);
    },

    _applyTileLayer: function () {
      if (!this._map || !window.L) return;
      var L = window.L;
      var isDark = document.documentElement.classList.contains('dark');
      this._darkNow = isDark;
      try { if (this._tileLayer) this._map.removeLayer(this._tileLayer); } catch (e) {}
      if (this._layerMode === 'sat') {
        this._tileLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
          maxZoom: 19,
          attribution: 'Tiles &copy; Esri'
        }).addTo(this._map);
      } else if (isDark) {
        this._tileLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
          subdomains: 'abcd',
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap &copy; CARTO'
        }).addTo(this._map);
      } else {
        this._tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap'
        }).addTo(this._map);
      }
      var layerBtn = document.querySelector('[data-gps-layer-toggle]');
      if (layerBtn) {
        layerBtn.title = this._layerMode === 'sat' ? 'عرض الخريطة العادية' : 'عرض القمر الصناعي';
        layerBtn.innerHTML = this._layerMode === 'sat' ? icon('map', 'w-4 h-4') : icon('compass', 'w-4 h-4');
        layerBtn.style.background = this._layerMode === 'sat' ? '#0ea5e9' : 'var(--bg-surface)';
        layerBtn.style.color = this._layerMode === 'sat' ? '#fff' : 'var(--text-main)';
      }
    },

    _getRepDayGroups: function (pts) {
      var daysMap = {};
      (pts || []).forEach(function (pt) {
        var day = _toCairoDay(pt.recorded_at);
        if (!day) return;
        if (!daysMap[day]) daysMap[day] = [];
        daysMap[day].push(pt);
      });
      var daysDesc = Object.keys(daysMap).sort(function (a, b) {
        return b.localeCompare(a);
      });
      return { daysMap: daysMap, daysDesc: daysDesc };
    },

    _resolveSelectedDay: function (daysDesc) {
      if (!daysDesc || !daysDesc.length) {
        this.selectedDay = '';
        if (!this._calMonth) {
          this._calMonth = _toCairoDay(new Date().toISOString()).slice(0, 7);
        }
        return '';
      }
      if (!this.selectedDay || daysDesc.indexOf(this.selectedDay) === -1) {
        this.selectedDay = daysDesc[0];
        this._calMonth = this.selectedDay.slice(0, 7);
      } else if (!this._calMonth || !/^\d{4}-\d{2}$/.test(this._calMonth)) {
        this._calMonth = this.selectedDay.slice(0, 7);
      }
      return this.selectedDay;
    },

    _shiftMonth: function (ym, delta) {
      var parts = String(ym || '').split('-');
      var y = parseInt(parts[0], 10) || new Date().getFullYear();
      var m = parseInt(parts[1], 10) || (new Date().getMonth() + 1);
      var dt = new Date(Date.UTC(y, m - 1 + delta, 1));
      var ny = dt.getUTCFullYear();
      var nm = String(dt.getUTCMonth() + 1).padStart(2, '0');
      return ny + '-' + nm;
    },

    _renderCalendarHtml: function (daysMap, daysDesc) {
      var ym = this._calMonth || (this.selectedDay ? this.selectedDay.slice(0, 7) : _toCairoDay(new Date().toISOString()).slice(0, 7));
      var parts = ym.split('-');
      var year = parseInt(parts[0], 10);
      var month = parseInt(parts[1], 10);
      var monthNames = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
      var weekDays = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
      var firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
      var daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
      var ymStr = year + '-' + String(month).padStart(2, '0');

      var h = '<div id="gps-date-calendar" class="bg-bg-surface border border-border-strong rounded-2xl p-3 space-y-2.5 shadow-sm">';
      h += '<div class="flex items-center justify-between gap-2">';
      h += '<div class="flex items-center gap-1.5">';
      h += '<button type="button" data-gps-cal-prev class="w-7 h-7 rounded-lg border border-border-strong bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 text-text-main flex items-center justify-center cursor-pointer" title="الشهر السابق">' + icon('arrow-right', 'w-3.5 h-3.5') + '</button>';
      h += '<span class="text-xs font-bold text-text-main px-1.5">' + escHtml(monthNames[month - 1] + ' ' + enNum(year)) + '</span>';
      h += '<button type="button" data-gps-cal-next class="w-7 h-7 rounded-lg border border-border-strong bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 text-text-main flex items-center justify-center cursor-pointer" title="الشهر التالي">' + icon('chevron-left', 'w-3.5 h-3.5') + '</button>';
      h += '</div>';
      h += '<div class="flex items-center gap-2 text-[10px] text-text-muted">';
      h += '<span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-emerald-500"></span>يوم به مسار (' + enNum(daysDesc.length) + ')</span>';
      h += '</div></div>';

      h += '<div class="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-text-muted">';
      weekDays.forEach(function (wd) { h += '<div class="py-1">' + wd + '</div>'; });
      h += '</div>';

      h += '<div class="grid grid-cols-7 gap-1">';
      for (var blank = 0; blank < firstDow; blank++) {
        h += '<div class="h-9"></div>';
      }
      for (var dayNum = 1; dayNum <= daysInMonth; dayNum++) {
        var dayKey = ymStr + '-' + String(dayNum).padStart(2, '0');
        var ptsCount = (daysMap[dayKey] || []).length;
        var hasRoute = ptsCount > 0;
        var isSelected = dayKey === this.selectedDay;
        if (hasRoute) {
          var btnCls = isSelected
            ? 'bg-primary text-white border-primary shadow-sm'
            : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-400 border-emerald-500/40';
          var dotCls = isSelected ? 'bg-white' : 'bg-emerald-500';
          h += '<button type="button" data-gps-pick-day="' + dayKey + '" title="' + escHtml(dayKey + ' — ' + enNum(ptsCount) + ' نقطة') + '" class="h-9 rounded-lg border text-xs font-extrabold flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ' + btnCls + '">';
          h += '<span class="leading-none tabular-nums">' + enNum(dayNum) + '</span>';
          h += '<span class="w-1.5 h-1.5 rounded-full ' + dotCls + '"></span>';
          h += '</button>';
        } else {
          h += '<button type="button" disabled class="h-9 rounded-lg border border-transparent text-xs text-text-muted opacity-30 flex items-center justify-center cursor-not-allowed tabular-nums">' + enNum(dayNum) + '</button>';
        }
      }
      h += '</div>';

      if (daysDesc.length > 0) {
        h += '<div class="pt-2 border-t border-border-subtle flex flex-wrap items-center gap-1.5">';
        h += '<span class="text-[10px] text-text-muted font-bold">الأيام المسجلة:</span>';
        daysDesc.slice(0, 15).forEach(function (dk) {
          var active = dk === MapsTracker.selectedDay;
          h += '<button type="button" data-gps-pick-day="' + dk + '" class="px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer tabular-nums ' + (active ? 'bg-primary text-white border-primary' : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/35') + '"><span class="w-1.5 h-1.5 rounded-full ' + (active ? 'bg-white' : 'bg-emerald-500') + '"></span><span>' + dk + ' (' + enNum(daysMap[dk].length) + ')</span></button>';
        });
        h += '</div>';
      }
      h += '</div>';
      return h;
    },

    deleteRepLocations: function (repName, rerenderFn) {
      var self = this;
      if (!_isAdminOnlyDelete() || !repName || repName === 'الكل') return;
      var h = '<div class="text-right space-y-3 text-xs">';
      h += '<p class="text-text-main leading-relaxed">هل أنت متأكد من حذف جميع مسارات وإحداثيات المندوب <b class="text-red-500">' + escHtml(repName) + '</b> نهائياً؟</p>';
      h += '<p class="text-[11px] text-text-muted">لا يمكن التراجع عن هذا الإجراء بعد التنفيذ.</p>';
      h += '<div class="flex items-center justify-end gap-2 pt-1">';
      h += '<button type="button" data-gps-del-cancel class="px-3 py-2 rounded-xl border border-border-strong bg-bg-main text-text-main font-bold cursor-pointer">الغاء</button>';
      h += '<button type="button" data-gps-del-confirm class="px-3.5 py-2 rounded-xl bg-red-500 hover:bg-red-600 text-white font-bold flex items-center gap-1.5 cursor-pointer">' + icon('trash', 'w-3.5 h-3.5') + ' تأكيد الحذف</button>';
      h += '</div></div>';
      _showDialog('تأكيد حذف سجل المسارات', h);

      var cancelBtn = document.querySelector('[data-gps-del-cancel]');
      if (cancelBtn) cancelBtn.addEventListener('click', function () { _closeDialog(); });

      var confirmBtn = document.querySelector('[data-gps-del-confirm]');
      if (confirmBtn) {
        confirmBtn.addEventListener('click', async function () {
          confirmBtn.disabled = true;
          confirmBtn.textContent = 'جاري الحذف...';
          try {
            if (typeof supabaseClient !== 'undefined' && supabaseClient) {
              var res = await supabaseClient.from('rep_locations').delete().eq('rep_name', repName);
              if (res && res.error) throw res.error;
            }
            if (typeof GpsTracker !== 'undefined') {
              var localRemaining = GpsTracker._readLocalMap().filter(function (pt) { return (pt.rep_name || 'مندوب') !== repName; });
              try { localStorage.setItem(GPS_LOCS_LS_KEY, JSON.stringify(localRemaining)); } catch (e) {}
              var fresh = await GpsTracker.fetchAllLocations();
              if (typeof D !== 'undefined') D.gpsLocations = fresh;
              self.locationsCache = fresh;
            }
            self.selectedDay = '';
            self._calMonth = '';
            self._calOpen = false;
            _closeDialog();
            Toast.success('تم حذف سجل مسارات المندوب: ' + repName);
            if (typeof rerenderFn === 'function') rerenderFn();
          } catch (err) {
            confirmBtn.disabled = false;
            confirmBtn.innerHTML = icon('trash', 'w-3.5 h-3.5') + ' تأكيد الحذف';
            Toast.error('تعذر حذف سجل مسارات المندوب: ' + ((err && err.message) || 'حدث خطأ'));
          }
        });
      }
    },

    _refreshCalendarInPlace: function (rerenderFn) {
      var wrap = document.getElementById('gps-date-cal-wrap');
      if (!wrap) return;
      if (!this._calOpen || this.selectedRep === 'الكل') {
        wrap.innerHTML = '';
        return;
      }
      var repPts = (this.locationsCache || []).filter(function (pt) {
        return (pt.rep_name || 'مندوب') === MapsTracker.selectedRep;
      });
      var grouped = this._getRepDayGroups(repPts);
      this._resolveSelectedDay(grouped.daysDesc);
      wrap.innerHTML = this._renderCalendarHtml(grouped.daysMap, grouped.daysDesc);
      this._bindCalendarInnerEvents(rerenderFn);
    },

    _bindCalendarInnerEvents: function (rerenderFn) {
      var self = this;
      var wrap = document.getElementById('gps-date-cal-wrap') || document;
      var prevBtn = wrap.querySelector('[data-gps-cal-prev]');
      if (prevBtn) {
        prevBtn.addEventListener('click', function () {
          self._calMonth = self._shiftMonth(self._calMonth, -1);
          self._calOpen = true;
          self._refreshCalendarInPlace(rerenderFn);
        });
      }
      var nextBtn = wrap.querySelector('[data-gps-cal-next]');
      if (nextBtn) {
        nextBtn.addEventListener('click', function () {
          self._calMonth = self._shiftMonth(self._calMonth, 1);
          self._calOpen = true;
          self._refreshCalendarInPlace(rerenderFn);
        });
      }
      wrap.querySelectorAll('[data-gps-pick-day]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var day = this.getAttribute('data-gps-pick-day');
          if (!day) return;
          self.selectedDay = day;
          self._calMonth = day.slice(0, 7);
          self._calOpen = false;
          if (typeof rerenderFn === 'function') rerenderFn();
        });
      });
    },

    bindPanelEvents: function (rerenderFn) {
      var self = this;
      var toggleBtn = document.querySelector('[data-gps-date-toggle]');
      if (toggleBtn) {
        toggleBtn.addEventListener('click', function () {
          self._calOpen = !self._calOpen;
          self._refreshCalendarInPlace(rerenderFn);
        });
      }
      this._bindCalendarInnerEvents(rerenderFn);

      var delBtn = document.querySelector('[data-gps-delete-rep]');
      if (delBtn) {
        delBtn.addEventListener('click', function () {
          self.deleteRepLocations(self.selectedRep, rerenderFn);
        });
      }

      var allBtn = document.querySelector('[data-gps-show-all]');
      if (allBtn) {
        allBtn.addEventListener('click', function () {
          if (self._expanded) self._setExpanded(false);
          self.selectedRep = 'الكل';
          self.selectedDay = '';
          self._calMonth = '';
          self._calOpen = false;
          if (typeof rerenderFn === 'function') rerenderFn();
        });
      }

      document.querySelectorAll('[data-gps-status-filter]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var key = this.getAttribute('data-gps-status-filter') || 'all';
          self._statusFilter = (self._statusFilter === key && key !== 'all') ? 'all' : key;
          self.selectedRep = 'الكل';
          if (typeof rerenderFn === 'function') rerenderFn();
        });
      });

      document.querySelectorAll('[data-gps-day-step]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var dir = Number(this.getAttribute('data-gps-day-step')) || 0;
          var repPts = (self.locationsCache || []).filter(function (pt) { return (pt.rep_name || 'مندوب') === self.selectedRep; });
          var grouped = self._getRepDayGroups(repPts);
          var desc = grouped.daysDesc || [];
          var idx = desc.indexOf(self.selectedDay);
          if (idx === -1) return;
          // desc is newest-first: -1 (older) => idx + 1, +1 (newer) => idx - 1
          var nextIdx = dir < 0 ? idx + 1 : idx - 1;
          if (nextIdx >= 0 && nextIdx < desc.length) {
            self.selectedDay = desc[nextIdx];
            self._calMonth = self.selectedDay.slice(0, 7);
            self._calOpen = false;
            if (typeof rerenderFn === 'function') rerenderFn();
          }
        });
      });

      var searchInp = document.querySelector('[data-gps-search]');
      if (searchInp) {
        searchInp.addEventListener('input', function () {
          self._searchQuery = String(this.value || '');
          var q = self._searchQuery.trim().toLowerCase();
          document.querySelectorAll('[data-gps-rep-card]').forEach(function (card) {
            var nm = String(card.getAttribute('data-gps-rep-card') || '').toLowerCase();
            card.style.display = (!q || nm.indexOf(q) !== -1) ? '' : 'none';
          });
        });
      }

      var fitBtn = document.querySelector('[data-gps-fit]');
      if (fitBtn) {
        fitBtn.addEventListener('click', function () {
          if (!self._map || !self._lastBounds || !self._lastBounds.length || !window.L) return;
          if (self._lastBounds.length === 1) self._map.setView(self._lastBounds[0], 15, { animate: true });
          else self._map.fitBounds(window.L.latLngBounds(self._lastBounds), { padding: [44, 44], maxZoom: 16, animate: true });
        });
      }

      var layerBtn = document.querySelector('[data-gps-layer-toggle]');
      if (layerBtn) {
        layerBtn.addEventListener('click', function () {
          self._layerMode = self._layerMode === 'sat' ? 'auto' : 'sat';
          try { localStorage.setItem('gps_layer_mode', self._layerMode); } catch (e) {}
          self._applyTileLayer();
        });
      }

      var expandBtn = document.querySelector('[data-gps-expand]');
      if (expandBtn) {
        expandBtn.addEventListener('click', function () {
          self._setExpanded(!self._expanded);
        });
      }
      if (this._expanded) {
        this._setExpanded(true);
      } else {
        document.body.style.overflow = '';
      }
    },

    loadLeaflet: async function () {
      if (window.L && typeof window.L.map === 'function') {
        return window.L;
      }
      if (this._mapsLoadPromise) return this._mapsLoadPromise;

      this._mapsLoadPromise = new Promise(function (resolve, reject) {
        if (!document.querySelector('link[href*="leaflet/1.9.4/leaflet"]')) {
          var css = document.createElement('link');
          css.rel = 'stylesheet';
          css.href = 'vendor/leaflet/leaflet.css';
          css.crossOrigin = 'anonymous';
          document.head.appendChild(css);
        }
        var script = document.createElement('script');
        script.src = 'vendor/leaflet/leaflet.js';
        script.crossOrigin = 'anonymous';
        script.onload = function () {
          if (window.L && typeof window.L.map === 'function') {
            resolve(window.L);
          } else {
            reject(new Error('LEAFLET_LOAD_FAILED'));
          }
        };
        script.onerror = function () {
          reject(new Error('LEAFLET_LOAD_FAILED'));
        };
        document.head.appendChild(script);
      });

      try {
        return await this._mapsLoadPromise;
      } catch (e) {
        this._mapsLoadPromise = null;
        throw e;
      }
    },

    renderAdminGpsSectionHtml: function (locations) {
      var self = this;
      var locs = Array.isArray(locations) ? locations : this.locationsCache;
      var byRep = {};
      locs.forEach(function (pt) {
        var rn = pt.rep_name || 'مندوب';
        if (!byRep[rn]) byRep[rn] = [];
        byRep[rn].push(pt);
      });
      var allRepNames = Object.keys(byRep);

      var counts = { all: allRepNames.length, live: 0, recent: 0, offline: 0 };
      var repMeta = {};
      allRepNames.forEach(function (rn) {
        var st = self._repStatusOf(byRep[rn][0]);
        repMeta[rn] = st;
        counts[st.key]++;
      });

      // Sort: live first, then recent, then offline, then by most recent update
      allRepNames.sort(function (a, b) {
        var rank = { live: 0, recent: 1, offline: 2 };
        var ra = rank[repMeta[a].key], rb = rank[repMeta[b].key];
        if (ra !== rb) return ra - rb;
        return new Date(byRep[b][0].recorded_at || 0).getTime() - new Date(byRep[a][0].recorded_at || 0).getTime();
      });

      var filterKey = this._statusFilter || 'all';
      var visibleReps = filterKey === 'all' ? allRepNames : allRepNames.filter(function (rn) { return repMeta[rn].key === filterKey; });
      if (this.selectedRep !== 'الكل' && !byRep[this.selectedRep]) this.selectedRep = 'الكل';

      var selectedGrouped = null;
      var selectedStats = null;
      if (this.selectedRep !== 'الكل') {
        selectedGrouped = this._getRepDayGroups(byRep[this.selectedRep] || []);
        this._resolveSelectedDay(selectedGrouped.daysDesc);
        var dayPts = this.selectedDay ? (selectedGrouped.daysMap[this.selectedDay] || []) : [];
        selectedStats = this._calcRouteStats(dayPts);
      }

      var h = '<div class="space-y-3">';

      // Top Header Bar
      h += '<div class="flex items-center justify-between gap-2">';
      h += '<h2 class="text-base sm:text-lg font-extrabold text-text-main flex items-center gap-2 min-w-0">' + icon('compass', 'w-5 h-5 text-primary shrink-0') + '<span class="truncate">تتبع المناديب (GPS)</span></h2>';
      h += '<div class="flex items-center gap-1.5 shrink-0">';
      if (this.selectedRep !== 'الكل') {
        h += '<button type="button" data-gps-show-all class="px-2.5 py-1.5 rounded-xl bg-bg-surface border border-border-strong text-text-main text-xs font-bold cursor-pointer hover:border-primary/40 transition-colors">عرض الكل</button>';
      }
      h += '<button type="button" data-gps-refresh class="px-2.5 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 border border-primary/30 text-primary text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors">' + icon('refresh-cw', 'w-3.5 h-3.5') + '<span>تحديث</span></button>';
      h += '</div></div>';

      // KPI Status Filter Cards (2x2 mobile, 4 cols desktop)
      var kpis = [
        { key: 'all', label: 'الكل', val: counts.all, col: '#0ea5e9', bg: 'rgba(14,165,233,0.12)', bdr: 'rgba(14,165,233,0.45)', ic: 'users' },
        { key: 'live', label: 'نشط الآن', val: counts.live, col: '#10b981', bg: 'rgba(16,185,129,0.12)', bdr: 'rgba(16,185,129,0.45)', ic: 'radio' },
        { key: 'recent', label: 'منذ فترة', val: counts.recent, col: '#f59e0b', bg: 'rgba(245,158,11,0.12)', bdr: 'rgba(245,158,11,0.45)', ic: 'clock' },
        { key: 'offline', label: 'غير متصل', val: counts.offline, col: '#64748b', bg: 'rgba(100,116,139,0.12)', bdr: 'rgba(100,116,139,0.45)', ic: 'map-pin' }
      ];
      h += '<div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">';
      kpis.forEach(function (k) {
        var isAct = (self.selectedRep === 'الكل' && filterKey === k.key);
        h += '<button type="button" data-gps-status-filter="' + k.key + '" class="stat-card text-right rounded-xl px-2.5 py-2 border cursor-pointer transition-all flex items-center justify-between gap-2" style="background:' + (isAct ? k.bg : 'var(--bg-surface)') + ';border-color:' + (isAct ? k.bdr : 'var(--border-subtle)') + ';">';
        h += '<div class="min-w-0">';
        h += '<div class="text-[10px] font-bold text-text-muted flex items-center gap-1">' + (k.key === 'live' && k.val > 0 ? '<span style="width:6px;height:6px;border-radius:50%;background:#10b981;display:inline-block;"></span>' : '') + '<span>' + k.label + '</span></div>';
        h += '<div class="text-base font-black tabular-nums leading-tight" style="color:' + k.col + ';">' + enNum(k.val) + '</div>';
        h += '</div>';
        h += '<span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style="background:' + k.bg + ';color:' + k.col + ';">' + icon(k.ic, 'w-3.5 h-3.5') + '</span>';
        h += '</button>';
      });
      h += '</div>';

      // Courier Selector + Selected Rep Day Stepper Bar
      h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-2.5 space-y-2.5 shadow-sm">';
      h += '<div class="flex flex-col sm:flex-row sm:items-center gap-2">';
      h += '<div class="flex-1 min-w-0">';
      h += _renderCustomSelect({
        id: 'gps-rep',
        label: 'المندوب',
        placeholder: 'جميع المناديب',
        iconName: 'user',
        value: this.selectedRep || 'الكل',
        variant: 'field',
        compact: true,
        emptyOption: { value: 'الكل', label: 'جميع المناديب (' + enNum(allRepNames.length) + ')' },
        options: allRepNames.map(function (rn) { return { value: rn, label: rn + (repMeta[rn].key === 'live' ? ' • نشط' : ''), count: byRep[rn].length }; }),
        searchPlaceholder: 'ابحث عن المندوب...'
      });
      h += '</div>';

      if (this.selectedRep !== 'الكل' && selectedGrouped) {
        var dIdx = selectedGrouped.daysDesc.indexOf(this.selectedDay);
        var hasOlder = dIdx !== -1 && dIdx < selectedGrouped.daysDesc.length - 1;
        var hasNewer = dIdx > 0;
        h += '<div class="flex items-center gap-1 shrink-0">';
        h += '<button type="button" data-gps-day-step="-1" ' + (hasOlder ? '' : 'disabled') + ' class="h-9 px-2 rounded-xl border border-border-strong bg-bg-main text-text-main flex items-center justify-center cursor-pointer' + (hasOlder ? '' : ' opacity-35 cursor-not-allowed') + '" title="اليوم السابق">' + icon('arrow-right', 'w-4 h-4') + '</button>';
        h += '<button type="button" data-gps-date-toggle class="flex-1 sm:flex-none h-9 bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 border border-border-strong rounded-xl px-2.5 text-xs font-bold text-text-main flex items-center justify-center gap-1.5 cursor-pointer">';
        h += icon('calendar', 'w-3.5 h-3.5 text-primary shrink-0');
        h += '<span class="tabular-nums">' + (this.selectedDay ? escHtml(this.selectedDay) : 'بدون أيام') + '</span>';
        h += '<span class="text-[10px] px-1.5 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 tabular-nums">' + enNum(selectedGrouped.daysDesc.length) + '</span>';
        h += '</button>';
        h += '<button type="button" data-gps-day-step="1" ' + (hasNewer ? '' : 'disabled') + ' class="h-9 px-2 rounded-xl border border-border-strong bg-bg-main text-text-main flex items-center justify-center cursor-pointer' + (hasNewer ? '' : ' opacity-35 cursor-not-allowed') + '" title="اليوم التالي" style="transform:scaleX(-1);">' + icon('arrow-right', 'w-4 h-4') + '</button>';
        if (_isAdminOnlyDelete()) {
          h += '<button type="button" data-gps-delete-rep class="h-9 px-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-500 text-xs font-bold flex items-center justify-center cursor-pointer shrink-0" title="حذف سجل مسارات المندوب">' + icon('trash', 'w-4 h-4') + '</button>';
        }
        h += '</div>';
      }
      h += '</div>';

      if (this.selectedRep !== 'الكل' && selectedStats) {
        h += '<div class="grid grid-cols-3 gap-1.5 pt-2 border-t border-border-subtle text-center">';
        h += '<div class="rounded-xl py-1.5 px-2 bg-bg-main border border-border-subtle"><div class="text-[9.5px] font-bold text-text-muted">المسافة</div><div class="text-xs font-black text-primary tabular-nums">' + enNum(selectedStats.distanceKm.toFixed(1)) + ' km</div></div>';
        h += '<div class="rounded-xl py-1.5 px-2 bg-bg-main border border-border-subtle"><div class="text-[9.5px] font-bold text-text-muted">النقاط</div><div class="text-xs font-black text-emerald-500 tabular-nums">' + enNum(selectedStats.count) + '</div></div>';
        h += '<div class="rounded-xl py-1.5 px-2 bg-bg-main border border-border-subtle"><div class="text-[9.5px] font-bold text-text-muted">مدة التتبع</div><div class="text-xs font-black text-text-main tabular-nums">' + (selectedStats.durationText ? escHtml(selectedStats.durationText) : '-') + '</div></div>';
        h += '</div>';
      }

      if (this.selectedRep !== 'الكل' && selectedGrouped) {
        h += '<div id="gps-date-cal-wrap">';
        if (this._calOpen) {
          h += this._renderCalendarHtml(selectedGrouped.daysMap, selectedGrouped.daysDesc);
        }
        h += '</div>';
      }
      h += '</div>';

      if (GpsTracker.tableMissing) {
        h += '<div class="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 text-xs flex items-start gap-2">' + icon('alert-triangle', 'w-4 h-4 shrink-0 mt-0.5') + '<div><b>تنبيه قاعدة البيانات:</b> لعرض مواقع المناديب الحقيقية من جميع الأجهزة، نفّذ ملف <code class="font-mono">supabase/tracking_and_logs.sql</code> في Supabase.</div></div>';
      }

      // Interactive Map Card with Floating Mobile Controls
      h += '<div id="admin-gps-map-card" class="bg-bg-surface border border-border-subtle rounded-2xl overflow-hidden shadow-sm">';
      h += '<div id="admin-gps-map-status" class="px-3 py-2 border-b border-border-subtle text-[11px] text-text-muted flex items-center justify-between gap-2"><span>جاري تهيئة الخريطة...</span><span class="tabular-nums">' + enNum(visibleReps.length) + ' مندوب</span></div>';
      h += '<div class="relative">';
      h += '<div id="admin-gps-map" dir="ltr" class="w-full bg-bg-main relative z-0" style="height:56vh;min-height:360px;max-height:600px;"></div>';
      // Floating controls toolbar (top-right inside map so it never collides with Leaflet zoom on left)
      h += '<div style="position:absolute;top:10px;right:10px;z-index:450;display:flex;flex-direction:column;gap:6px;">';
      h += '<button type="button" data-gps-expand title="' + (this._expanded ? 'تصغير الخريطة' : 'توسيع الخريطة') + '" style="width:36px;height:36px;border-radius:11px;border:1px solid var(--border-strong);background:var(--bg-surface);color:var(--text-main);display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 6px 16px rgba(0,0,0,0.2);">' + (this._expanded ? icon('x', 'w-4 h-4') : icon('external-link', 'w-4 h-4')) + '</button>';
      h += '<button type="button" data-gps-fit title="تركيز على النقاط" style="width:36px;height:36px;border-radius:11px;border:1px solid var(--border-strong);background:var(--bg-surface);color:var(--text-main);display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 6px 16px rgba(0,0,0,0.2);">' + icon('target', 'w-4 h-4') + '</button>';
      h += '<button type="button" data-gps-layer-toggle title="' + (this._layerMode === 'sat' ? 'عرض الخريطة العادية' : 'عرض القمر الصناعي') + '" style="width:36px;height:36px;border-radius:11px;border:1px solid var(--border-strong);background:' + (this._layerMode === 'sat' ? '#0ea5e9' : 'var(--bg-surface)') + ';color:' + (this._layerMode === 'sat' ? '#fff' : 'var(--text-main)') + ';display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 6px 16px rgba(0,0,0,0.2);">' + (this._layerMode === 'sat' ? icon('map', 'w-4 h-4') : icon('compass', 'w-4 h-4')) + '</button>';
      h += '</div>';
      // Compact Route Legend / Overlay at bottom of map when inspecting a rep
      if (this.selectedRep !== 'الكل' && selectedStats && selectedStats.count >= 2) {
        h += '<div dir="rtl" style="position:absolute;bottom:10px;left:10px;right:10px;z-index:450;pointer-events:none;display:flex;justify-content:center;">';
        h += '<div style="pointer-events:auto;background:var(--bg-surface);border:1px solid var(--border-strong);border-radius:999px;padding:5px 12px;display:inline-flex;align-items:center;gap:10px;font-size:10.5px;font-weight:800;color:var(--text-main);box-shadow:0 8px 22px rgba(0,0,0,0.24);">';
        h += '<span style="display:inline-flex;align-items:center;gap:4px;"><span style="width:7px;height:7px;border-radius:50%;background:#10b981;"></span>' + escHtml(selectedStats.startTime) + '</span>';
        h += '<span style="color:var(--text-muted);">←</span>';
        h += '<span style="display:inline-flex;align-items:center;gap:4px;"><span style="width:7px;height:7px;border-radius:50%;background:#0ea5e9;"></span>' + escHtml(selectedStats.endTime) + '</span>';
        h += '<span style="color:var(--border-strong);">|</span>';
        h += '<span style="color:#0ea5e9;font-variant-numeric:tabular-nums;">' + enNum(selectedStats.distanceKm.toFixed(1)) + ' km</span>';
        h += '</div></div>';
      }
      h += '</div></div>';

      // Actionable Mobile Courier Cards List
      h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 sm:p-4 space-y-2.5 shadow-sm">';
      h += '<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">';
      h += '<h3 class="text-xs font-extrabold text-text-main flex items-center gap-1.5">' + icon('map-pin', 'w-4 h-4 text-primary') + '<span>قائمة المناديب (' + enNum(visibleReps.length) + ')</span></h3>';
      if (allRepNames.length > 0) {
        h += '<div class="relative w-full sm:w-56"><span class="absolute inset-y-0 right-0 flex items-center pr-2.5 pointer-events-none text-text-muted">' + icon('search', 'w-3.5 h-3.5') + '</span>';
        h += '<input type="text" data-gps-search value="' + escHtml(this._searchQuery || '') + '" placeholder="ابحث باسم المندوب..." class="w-full bg-bg-main text-text-main border border-border-strong rounded-xl pr-8 pl-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary" /></div>';
      }
      h += '</div>';

      if (visibleReps.length === 0) {
        h += '<p class="text-xs text-text-muted text-center py-6">' + (allRepNames.length === 0 ? 'لا توجد إحداثيات GPS مسجلة بعد. عند تفعيل المندوب لزر «تفعيل GPS» من صفحته سيظهر هنا وعلى الخريطة فوراً.' : 'لا يوجد مناديب مطابقون لهذا الفلتر حالياً.') + '</p>';
      } else {
        var q = String(this._searchQuery || '').trim().toLowerCase();
        h += '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">';
        visibleReps.forEach(function (rn) {
          var latest = byRep[rn][0];
          var meta = repMeta[rn];
          var isSelected = self.selectedRep === rn;
          var gLink = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(latest.lat + ',' + latest.lng);
          var hideStyle = (q && rn.toLowerCase().indexOf(q) === -1) ? 'display:none;' : '';
          var phoneDigits = String(latest.rep_phone || '').replace(/[^\d+]/g, '');

          h += '<div data-gps-rep-card="' + escHtml(rn) + '" class="rounded-xl p-3 border transition-all space-y-2" style="' + hideStyle + 'background:var(--bg-main);border-color:' + (isSelected ? '#0ea5e9' : 'var(--border-subtle)') + ';">';
          // Card header
          h += '<div class="flex items-center justify-between gap-2">';
          h += '<div class="flex items-center gap-2 min-w-0">';
          h += '<span style="width:9px;height:9px;border-radius:50%;background:' + meta.color + ';flex:none;box-shadow:' + (meta.key === 'live' ? '0 0 0 3px rgba(16,185,129,0.22)' : 'none') + ';"></span>';
          h += '<span class="text-xs font-extrabold text-text-main truncate">' + escHtml(rn) + '</span>';
          h += '</div>';
          h += '<span style="font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;background:' + meta.softBg + ';color:' + meta.color + ';border:1px solid ' + meta.border + ';flex:none;">' + escHtml(meta.label) + '</span>';
          h += '</div>';
          // Meta line
          h += '<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-text-muted tabular-nums">';
          h += '<span>' + escHtml(_formatTimeAgo(latest.recorded_at)) + '</span>';
          h += '<span>' + enNum(byRep[rn].length) + ' نقطة</span>';
          if (latest.speed) h += '<span>' + enNum(latest.speed) + ' km/h</span>';
          if (latest.accuracy) h += '<span>±' + enNum(latest.accuracy) + 'm</span>';
          h += '</div>';
          // Actions row (mobile-friendly tap targets)
          h += '<div class="flex items-center gap-1.5 pt-1">';
          h += '<button type="button" data-gps-focus-rep="' + escHtml(rn) + '" class="flex-1 py-2 px-2.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ' + (isSelected ? 'bg-primary text-white' : 'bg-primary/10 hover:bg-primary/20 text-primary') + '">' + icon('navigation', 'w-3.5 h-3.5') + '<span>' + (isSelected ? 'المسار معروض' : 'عرض المسار') + '</span></button>';
          if (phoneDigits) {
            h += '<a href="tel:' + escHtml(phoneDigits) + '" class="py-2 px-2.5 rounded-lg border border-border-strong bg-bg-surface text-blue-500 hover:bg-blue-500/10 flex items-center justify-center no-underline" title="اتصال بالمندوب">' + icon('phone', 'w-3.5 h-3.5') + '</a>';
          }
          h += '<a href="' + escHtml(gLink) + '" target="_blank" rel="noopener noreferrer" class="py-2 px-2.5 rounded-lg border border-border-strong bg-bg-surface text-text-muted hover:text-primary flex items-center justify-center no-underline" title="فتح في خرائط جوجل">' + icon('external-link', 'w-3.5 h-3.5') + '</a>';
          h += '</div></div>';
        });
        h += '</div>';
      }
      h += '</div></div>';
      return h;
    },

    mountMap: async function (locations) {
      var container = document.getElementById('admin-gps-map');
      var statusEl = document.getElementById('admin-gps-map-status');
      if (!container) return;

      var locs = Array.isArray(locations) ? locations : this.locationsCache;
      this.locationsCache = locs;

      try {
        var L = await this.loadLeaflet();

        // Re-check container exists after async await
        container = document.getElementById('admin-gps-map');
        statusEl = document.getElementById('admin-gps-map-status');
        if (!container) return;

        this._markers.forEach(function (m) { try { m.remove(); } catch (e) {} });
        this._markers = [];
        if (this._polyline) { try { this._polyline.remove(); } catch (e) {} this._polyline = null; }
        if (this._polylineGlow) { try { this._polylineGlow.remove(); } catch (e) {} this._polylineGlow = null; }
        if (this._themeObs) { try { this._themeObs.disconnect(); } catch (e) {} this._themeObs = null; }
        if (this._map) { try { this._map.remove(); } catch (e) {} this._map = null; }

        var defaultCenter = [30.0444, 31.2357]; // Cairo default
        this._map = L.map(container, {
          center: defaultCenter,
          zoom: 11,
          zoomControl: true
        });

        var _mapRef = this;
        this._applyTileLayer();
        this._themeObs = new MutationObserver(function () {
          var d = document.documentElement.classList.contains('dark');
          if (d === _mapRef._darkNow || !_mapRef._map || _mapRef._layerMode === 'sat') return;
          _mapRef._applyTileLayer();
        });
        this._themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

        var byRep = {};
        locs.forEach(function (pt) {
          var rn = pt.rep_name || 'مندوب';
          if (!byRep[rn]) byRep[rn] = [];
          byRep[rn].push(pt);
        });

        var boundsPts = [];
        var hasPoints = false;
        var selected = this.selectedRep;
        var filterKey = this._statusFilter || 'all';
        var self = this;
        var repNames;
        if (selected !== 'الكل') {
          repNames = byRep[selected] ? [selected] : [];
        } else {
          repNames = Object.keys(byRep).filter(function (rn) {
            if (filterKey === 'all') return true;
            return self._repStatusOf(byRep[rn][0]).key === filterKey;
          });
        }
        var activeDayPtsCount = 0;

        if (selected !== 'الكل') {
          var selectedGrouped = this._getRepDayGroups(byRep[selected] || []);
          this._resolveSelectedDay(selectedGrouped.daysDesc);
        }

        repNames.forEach(function (rn) {
          var pts = byRep[rn];
          if (selected !== 'الكل') {
            var grouped = self._getRepDayGroups(pts);
            pts = self.selectedDay ? (grouped.daysMap[self.selectedDay] || []) : [];
          }
          if (!pts || !pts.length) return;
          activeDayPtsCount += pts.length;
          var latest = pts[0];
          var lat = Number(latest.lat);
          var lng = Number(latest.lng);
          if (isNaN(lat) || isNaN(lng)) return;
          var pos = [lat, lng];
          boundsPts.push(pos);
          hasPoints = true;

          var meta = self._repStatusOf(latest);
          var badgeBg = meta.color;

          // Draw movement polyline + Start marker when inspecting a single rep's day
          if (selected !== 'الكل' && pts.length >= 2) {
            var pathCoords = [];
            pts.slice().reverse().forEach(function (p) {
              var pLat = Number(p.lat);
              var pLng = Number(p.lng);
              if (!isNaN(pLat) && !isNaN(pLng)) {
                var c = [pLat, pLng];
                boundsPts.push(c);
                pathCoords.push(c);
              }
            });
            if (pathCoords.length >= 2) {
              self._polylineGlow = L.polyline(pathCoords, {
                color: '#0ea5e9',
                opacity: 0.25,
                weight: 9,
                lineCap: 'round',
                lineJoin: 'round'
              }).addTo(self._map);
              self._polyline = L.polyline(pathCoords, {
                color: '#0ea5e9',
                opacity: 0.95,
                weight: 4,
                lineCap: 'round',
                lineJoin: 'round'
              }).addTo(self._map);
              // Start point pin
              var startPin = L.divIcon({
                className: 'courier-start-pin',
                html: '<div dir="rtl" style="transform:translate(-50%,-50%);background:#10b981;color:#fff;padding:2px 7px;border-radius:999px;font-family:Cairo,sans-serif;font-size:10px;font-weight:800;border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.3);white-space:nowrap;">بداية</div>',
                iconSize: [0, 0],
                iconAnchor: [0, 0]
              });
              self._markers.push(L.marker(pathCoords[0], { icon: startPin }).addTo(self._map));
            }
          }

          var pingHtml = meta.key === 'live' ? '<span class="qqq-gps-ping"></span>' : '';
          var pinHtml = '<div dir="rtl" style="position:relative;transform:translate(-50%,-50%);display:inline-flex;align-items:center;gap:5px;background:' + badgeBg + ';color:#fff;padding:4px 10px;border-radius:999px;font-family:Cairo,sans-serif;font-size:11px;font-weight:800;border:2px solid #fff;box-shadow:0 4px 14px rgba(0,0,0,0.35);white-space:nowrap;cursor:pointer;">' + pingHtml + '<span style="position:relative;z-index:1;">' + escHtml(rn) + '</span></div>';
          var pinIcon = L.divIcon({
            className: 'courier-map-pin',
            html: pinHtml,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
            popupAnchor: [0, -14]
          });

          var marker = L.marker(pos, { icon: pinIcon, title: rn, zIndexOffset: meta.key === 'live' ? 500 : 100 }).addTo(self._map);

          var dirHref = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(latest.lat + ',' + latest.lng);
          var phoneDigits = String(latest.rep_phone || '').replace(/[^\d+]/g, '');
          var infoDiv = document.createElement('div');
          infoDiv.setAttribute('dir', 'rtl');
          infoDiv.style.cssText = 'font-family:Cairo,sans-serif;min-width:190px;color:#0f172a;text-align:right;font-size:12px;';
          infoDiv.innerHTML =
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;">' +
              '<span style="font-weight:800;font-size:13px;">' + escHtml(rn) + '</span>' +
              '<span style="font-size:10px;font-weight:800;padding:1px 7px;border-radius:999px;background:' + meta.softBg + ';color:' + meta.color + ';">' + escHtml(meta.label) + '</span>' +
            '</div>' +
            '<div style="color:#475569;font-size:11px;margin-bottom:3px;">آخر تحديث: <b>' + escHtml(_formatTimeAgo(latest.recorded_at)) + '</b></div>' +
            '<div style="color:#64748b;font-size:10.5px;margin-bottom:8px;font-variant-numeric:tabular-nums;">' +
              (latest.accuracy ? ('الدقة: ±' + enNum(latest.accuracy) + 'م') : '') +
              (latest.speed ? ((latest.accuracy ? ' · ' : '') + enNum(latest.speed) + ' km/h') : '') +
            '</div>' +
            '<div style="display:flex;gap:6px;">' +
              '<a href="' + escHtml(dirHref) + '" target="_blank" rel="noopener noreferrer" style="flex:1;text-align:center;background:#0ea5e9;color:#fff;padding:6px 8px;border-radius:8px;font-weight:700;font-size:11px;text-decoration:none;">خرائط جوجل</a>' +
              (phoneDigits ? ('<a href="tel:' + escHtml(phoneDigits) + '" style="background:#f1f5f9;color:#0f172a;padding:6px 10px;border-radius:8px;font-weight:700;font-size:11px;text-decoration:none;">اتصال</a>') : '') +
            '</div>';
          marker.bindPopup(infoDiv);
          self._markers.push(marker);
        });

        this._lastBounds = boundsPts.slice();
        if (hasPoints) {
          if (boundsPts.length === 1) {
            this._map.setView(boundsPts[0], 15);
          } else {
            this._map.fitBounds(L.latLngBounds(boundsPts), { padding: [44, 44], maxZoom: 16 });
          }
        }
        setTimeout(function () {
          if (self._map) self._map.invalidateSize();
        }, 80);
        if (statusEl) {
          if (selected !== 'الكل') {
            statusEl.innerHTML = '<span class="text-emerald-500 font-bold truncate">' + (hasPoints ? ('مسار ' + escHtml(selected) + ' · ' + escHtml(this.selectedDay)) : 'لا توجد نقاط لهذا اليوم') + '</span><span class="tabular-nums shrink-0">' + enNum(activeDayPtsCount) + ' نقطة</span>';
          } else {
            statusEl.innerHTML = '<span class="text-emerald-500 font-bold truncate">' + (hasPoints ? ('معروض ' + enNum(repNames.length) + ' مندوب مباشر') : 'لا توجد مواقع مطابقة') + '</span><span class="tabular-nums shrink-0">' + enNum(locs.length) + ' نقطة</span>';
          }
        }
      } catch (err) {
        if (!container) return;
        var msg = 'تعذر تحميل الخريطة التفاعلية الآن. يمكنك استخدام أزرار «خرائط جوجل» بالأسفل.';
        if (statusEl) statusEl.innerHTML = '<span class="text-amber-500 font-bold">عرض بديل (بدون خريطة تفاعلية)</span>';
        container.innerHTML = '<div class="h-full flex flex-col items-center justify-center p-6 text-center gap-2 text-xs text-text-muted">' + icon('map', 'w-10 h-10 text-primary/60') + '<p class="max-w-md leading-relaxed">' + escHtml(msg) + '</p></div>';
      }
    }
  };

  /* ================================================================
     5. REP SHIPMENT ADDITION & MODIFICATION AUDIT TRACKER (BY DAY)
     ================================================================ */
  var ShipmentAuditTracker = {
    tableMissing: false,
    _localRepUpdated: {},
    filters: { day: 'all', action: 'all', search: '' },

    _userSuffix: function () {
      var u = typeof Auth !== 'undefined' ? Auth.user : null;
      return u ? String(u.id || u.username || 'rep') : 'rep';
    },

    _snapKey: function () {
      return 'rep_ship_audit_snap_' + this._userSuffix();
    },

    _logsKey: function () {
      return 'rep_ship_audit_logs_' + this._userSuffix();
    },

    markLocalRepChange: function (shipmentId) {
      if (!shipmentId) return;
      this._localRepUpdated[String(shipmentId)] = Date.now();
    },

    _readLogsLocal: function () {
      try {
        var raw = localStorage.getItem(this._logsKey());
        return raw ? JSON.parse(raw) : [];
      } catch (e) { return []; }
    },

    _writeLogsLocal: function (arr) {
      try {
        localStorage.setItem(this._logsKey(), JSON.stringify((arr || []).slice(0, 400)));
      } catch (e) {}
    },

    _dayOfIso: function (isoOrDate) {
      if (!isoOrDate) return new Date().toISOString().slice(0, 10);
      var str = String(isoOrDate).trim();
      var m = str.match(/(\d{4}-\d{2}-\d{2})/);
      if (m) return m[1];
      var d = new Date(str);
      if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
      return new Date().toISOString().slice(0, 10);
    },

    _buildDetailsFromShipment: function (s) {
      return {
        phone: String(s['الهاتف'] || ''),
        zone: String(s['الزون'] || ''),
        address: String(s['العنوان'] || ''),
        amount: s['المبلغ'] != null ? String(s['المبلغ']) : '',
        paid: s['المدفوع'] != null ? String(s['المدفوع']) : '',
        status: String(s['الحالة'] || ''),
        daily: String(s['اليومية'] || ''),
        sender: String(s['الراسل'] || ''),
        notes: String(s['ملاحظات'] || '')
      };
    },

    _pickSnapFields: function (s) {
      return {
        'المندوب': String(s['المندوب'] || ''),
        'الحالة': String(s['الحالة'] || ''),
        'المبلغ': s['المبلغ'] != null ? String(s['المبلغ']) : '',
        'المدفوع': s['المدفوع'] != null ? String(s['المدفوع']) : '',
        'العنوان': String(s['العنوان'] || ''),
        'الزون': String(s['الزون'] || ''),
        'الهاتف': String(s['الهاتف'] || ''),
        'المنتج': String(s['المنتج'] || ''),
        'ملاحظات': String(s['ملاحظات'] || ''),
        'اليومية': String(s['اليومية'] || ''),
        'سبب الحالة': String(s['سبب الحالة'] || ''),
        'حدث': String(s['حدث'] || ''),
        'الموظف': String(s['الموظف'] || '')
      };
    },

    syncFromShipments: function (shipments) {
      var user = typeof Auth !== 'undefined' ? Auth.user : null;
      if (!user || user.role !== 'rep' || !Array.isArray(shipments)) return;

      var prevRaw = null;
      try { prevRaw = localStorage.getItem(this._snapKey()); } catch (e) {}
      var prevMap = prevRaw ? JSON.parse(prevRaw) : null;
      var existingLogs = this._readLogsLocal();
      var nowIso = new Date().toISOString();
      var todayDay = nowIso.slice(0, 10);
      var addedLogs = [];
      var nextMap = {};

      var fieldOrder = ['الحالة', 'المبلغ', 'المدفوع', 'العنوان', 'الزون', 'الهاتف', 'المنتج', 'ملاحظات', 'اليومية', 'سبب الحالة', 'حدث'];
      var self = this;

      shipments.forEach(function (s) {
        var sid = String(s.id || s.m || '');
        if (!sid) return;
        var snap = self._pickSnapFields(s);
        nextMap[sid] = snap;

        if (!prevMap) return; // First baseline build handled below
        var old = prevMap[sid];
        var repTouchedRecently = self._localRepUpdated[sid] && (Date.now() - self._localRepUpdated[sid]) < 15000;

        if (!old) {
          addedLogs.push({
            local_id: 'aud_add_' + sid + '_' + Date.now(),
            shipment_id: sid,
            shipment_code: String(s['كود الشحنة'] || ''),
            customer_name: String(s['اسم العميل'] || 'عميل'),
            rep_name: String(s['المندوب'] || user.username || ''),
            actor_name: String(s['الموظف'] || 'الإدارة / التسكين'),
            action_type: 'assigned',
            changes: [{ field: 'تسكين وإضافة شحنة', oldVal: '', newVal: (s['الحالة'] || 'قيد التوصيل') }],
            details: self._buildDetailsFromShipment(s),
            log_day: self._dayOfIso(s['التاريخ'] || s.created_at || todayDay),
            created_at: nowIso
          });
        } else if (!repTouchedRecently) {
          var diffs = [];
          fieldOrder.forEach(function (f) {
            var ov = String(old[f] || '').trim();
            var nv = String(snap[f] || '').trim();
            if (ov !== nv) {
              diffs.push({ field: f, oldVal: ov || '—', newVal: nv || '—' });
            }
          });
          if (diffs.length > 0) {
            addedLogs.push({
              local_id: 'aud_upd_' + sid + '_' + Date.now(),
              shipment_id: sid,
              shipment_code: String(s['كود الشحنة'] || ''),
              customer_name: String(s['اسم العميل'] || 'عميل'),
              rep_name: String(s['المندوب'] || user.username || ''),
              actor_name: String(s['الموظف'] || 'الإدارة'),
              action_type: 'updated',
              changes: diffs,
              details: self._buildDetailsFromShipment(s),
              log_day: todayDay,
              created_at: nowIso
            });
          }
        }
      });

      try { localStorage.setItem(this._snapKey(), JSON.stringify(nextMap)); } catch (e) {}
      if (addedLogs.length > 0) {
        this._writeLogsLocal(addedLogs.concat(existingLogs));
      }
    },

    _copyMap: {},
    dailyCounts: {},

    // عدد التحديثات لكل يومية للمندوب (من قاعدة البيانات، صف واحد لكل يومية)
    loadDayCounts: function () {
      var self = this;
      return Promise.resolve(supabaseClient.rpc('rep_audit_daily_counts')).then(function (res) {
        if (res && !res.error && Array.isArray(res.data)) {
          var m = {};
          res.data.forEach(function (r) { if (r && r.daily) m[String(r.daily).trim()] = Number(r.cnt) || 0; });
          self.dailyCounts = m;
        }
      }).catch(function () {});
    },

    copyLog: function (key) {
      var it = this._copyMap[key];
      if (!it) return;
      var d = it.details || {};
      var txt =
        '\uD83E\uDE99 كود الشحنة: ' + enNum(it.shipment_code || '') + '\n' +
        '\uD83D\uDC64 العميل: ' + enNum(it.customer_name || '') + '\n' +
        '\uD83D\uDCDE الهاتف: ' + enNum(d.phone || '') + '\n' +
        '\uD83D\uDCCD العنوان: ' + enNum(d.address || '') + '\n' +
        '\uD83D\uDCE6 الزون: ' + enNum(d.zone || '') + '\n' +
        '\uD83D\uDCB0 المبلغ: ' + enNum(d.amount || '') + ' ج\n' +
        '\uD83D\uDCB5 المدفوع: ' + enNum(d.paid || '') + '\n' +
        '\uD83D\uDCCB الحالة: ' + enNum(d.status || '') + '\n' +
        '\uD83C\uDFE2 الراسل: ' + enNum(d.sender || '') + '\n' +
        '\uD83D\uDC64 المندوب: ' + enNum(it.rep_name || '');
      if (!navigator.clipboard) { Toast.error('النسخ غير مدعوم في هذا المتصفح'); return; }
      navigator.clipboard.writeText(txt).then(function () { Toast.success('تم نسخ تفاصيل الشحنة'); }).catch(function () { Toast.error('فشل النسخ'); });
    },

    loadForCurrentDay: function (shipments) {
      var f = this.filters.day;
      if (!f || f === 'all') return Promise.resolve([]);
      return this.fetchLogs(shipments, f);
    },

    deleteRepDay: async function (day, password) {
      var user = typeof Auth !== 'undefined' ? Auth.user : null;
      if (!user || user.role !== 'rep' || !day || day === 'all') throw new Error('invalid');
      // بريد الدخول: من بيانات الحساب، أو من رقم الهاتف كما يفعل تسجيل الدخول
      var loginEmail = String(user.email || '').trim();
      if (!loginEmail && user.phone) loginEmail = String(user.phone).replace(/\s+/g, '') + '@qqq.app';
      if (!loginEmail || !window.supabase || typeof getSupabaseConfig !== 'function') throw new Error('no-verify');
      // التحقق من كلمة المرور بجلسة منفصلة لا تمس جلسة المستخدم الحالية
      var cfg = getSupabaseConfig();
      var verifier = window.supabase.createClient(cfg.url, cfg.key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      });
      var v = await verifier.auth.signInWithPassword({ email: loginEmail, password: password });
      if (v.error || !v.data || !v.data.user) {
        var em = String((v.error && v.error.message) || '').toLowerCase();
        throw new Error(em.indexOf('invalid') !== -1 ? 'bad-pass' : 'verify-failed');
      }
      var repName = (user.username || '').trim();
      var del = await supabaseClient.from('shipment_audit_logs').delete()
        .eq('rep_name', repName).eq('details->>daily', day).select('id');
      if (del.error) throw del.error;
      var kept = this._readLogsLocal().filter(function (l) {
        return String((l.details && l.details.daily) || '').trim() !== day;
      });
      this._writeLogsLocal(kept);
      return (del.data || []).length;
    },

    fetchLogs: async function (shipments, day) {
      var user = typeof Auth !== 'undefined' ? Auth.user : null;
      if (!user) return [];
      var isRep = user.role === 'rep';
      // المندوب: لا يُجلب شيء إلا بعد اختيار يومية محددة
      if (isRep && (!day || day === 'all')) return [];
      var repName = isRep && user.username ? user.username.trim() : '';
      var remoteLogs = [];
      if (user.id !== 'demo-rep' && typeof supabaseClient !== 'undefined') {
        try {
          var q = supabaseClient
            .from('shipment_audit_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(300);
          if (isRep && repName) {
            // تحديثات المندوب لشحناته نفسه لا تُعرض له، وتُعرض التسكينات وتحديثات الآخرين فقط
            q = q.eq('rep_name', repName)
              .eq('details->>daily', day)
              .or('actor_role.is.null,actor_role.neq.rep,actor_username.neq.' + repName);
          }
          var res = await q;
          if (res.error) {
            if (_isMissingTableErr(res.error)) this.tableMissing = true;
          } else if (Array.isArray(res.data)) {
            this.tableMissing = false;
            remoteLogs = res.data.filter(function (l) {
              return !(isRep && l.actor_role === 'rep' && l.actor_username === repName);
            });
          }
        } catch (e) {}
      }

      var localLogs = this._readLogsLocal();
      var merged = [];
      var seen = {};
      var self = this;

      function addItem(item) {
        var key = item.id ? ('db_' + item.id) : (item.local_id || (item.shipment_id + '_' + item.action_type + '_' + String(item.created_at || '').slice(0, 16)));
        if (seen[key]) return;
        seen[key] = true;
        if (!item.log_day) item.log_day = self._dayOfIso(item.created_at);
        merged.push(item);
      }

      remoteLogs.forEach(addItem);
      localLogs.forEach(addItem);

      // Include shipment creation/dispatch baseline from invoices rows when not already captured
      if (Array.isArray(shipments)) {
        var hasBaselineForSid = {};
        merged.forEach(function (m) {
          if (m.action_type === 'added' || m.action_type === 'assigned') hasBaselineForSid[String(m.shipment_id)] = true;
        });
        shipments.slice(0, 250).forEach(function (s) {
          var sid = String(s.id || s.m || '');
          if (!sid || hasBaselineForSid[sid]) return;
          var day = self._dayOfIso(s['التاريخ'] || s.created_at);
          var actor = String(s['الموظف'] || '').trim() || 'الإدارة / التسكين';
          var changes = [{ field: 'إضافة وتسكين شحنة', oldVal: '', newVal: String(s['الحالة'] || 'جديدة') }];
          if (s['حدث']) {
            changes.push({ field: 'حدث مسجل', oldVal: '', newVal: String(s['حدث']) });
          }
          addItem({
            local_id: 'base_' + sid,
            shipment_id: sid,
            shipment_code: String(s['كود الشحنة'] || ''),
            customer_name: String(s['اسم العميل'] || 'عميل'),
            rep_name: String(s['المندوب'] || ''),
            actor_name: actor,
            action_type: s['حدث'] ? 'updated' : 'added',
            changes: changes,
            details: self._buildDetailsFromShipment(s),
            log_day: day,
            created_at: s.created_at || (day + 'T12:00:00Z')
          });
        });
      }

      merged.sort(function (a, b) {
        var dayCmp = String(b.log_day || '').localeCompare(String(a.log_day || ''));
        if (dayCmp !== 0) return dayCmp;
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
      });
      return merged;
    },

    getTodayCount: function (shipments) {
      var today = new Date().toISOString().slice(0, 10);
      var logs = this._readLogsLocal();
      var cnt = logs.filter(function (l) { return (l.log_day || '').slice(0, 10) === today; }).length;
      if (!cnt && Array.isArray(shipments)) {
        cnt = shipments.filter(function (s) {
          return String(s['التاريخ'] || s.created_at || '').slice(0, 10) === today;
        }).length;
      }
      return cnt;
    },

    _formatDayLabel: function (dayStr) {
      if (!dayStr) return 'غير محدد';
      var today = new Date().toISOString().slice(0, 10);
      var yest = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      if (dayStr === today) return 'اليوم · ' + dayStr;
      if (dayStr === yest) return 'أمس · ' + dayStr;
      return dayStr;
    },

    renderLogsHtml: function (logs, repDailies) {
      var all = Array.isArray(logs) ? logs : [];
      this._copyMap = {};
      var isRepView = !!(typeof Auth !== 'undefined' && Auth.user && Auth.user.role === 'rep');
      // القائمة المنسدلة والتجميع بأسماء «اليومية» (من بيانات الشحنة) بدل التواريخ
      var NO_DAILY = 'بدون يومية';
      function dailyOf(l) { return String((l.details && l.details.daily) || '').trim() || NO_DAILY; }
      var dailyMap = {};
      all.forEach(function (l) {
        var d = dailyOf(l);
        var t = new Date(l.created_at || 0).getTime() || 0;
        if (!dailyMap[d]) dailyMap[d] = { count: 0, last: 0 };
        dailyMap[d].count++;
        if (t > dailyMap[d].last) dailyMap[d].last = t;
      });
      var repTotal = 0;
      if (isRepView && repDailies && typeof repDailies === 'object') {
        // عدّاد كل يومية = عدد تحديثات السجل فيها، و«كل اليوميات» = عدد اليوميات
        var dailyCountsNow = this.dailyCounts || {};
        Object.keys(repDailies).forEach(function (dk) {
          repTotal += 1; // عدد اليوميات
          dailyMap[dk] = { count: Number(dailyCountsNow[dk]) || 0, last: dailyMap[dk] ? dailyMap[dk].last : 0 };
        });
      }
      // الأحدث نشاطًا أولاً
      var dailyKeys = Object.keys(dailyMap).sort(function (a, b) { return dailyMap[b].last - dailyMap[a].last; });
      // قيمة فلتر قديمة (تاريخ أو «اليوم فقط») لا تطابق أي يومية = كل اليوميات
      var curDaily = (this.filters.day && this.filters.day !== 'all' && dailyMap[this.filters.day]) ? this.filters.day : 'all';
      var repNeedsDay = isRepView && curDaily === 'all';

      var filtered = repNeedsDay ? [] : all.filter(function (l) {
        if (curDaily !== 'all' && dailyOf(l) !== curDaily) return false;
        if (ShipmentAuditTracker.filters.action !== 'all') {
          if (ShipmentAuditTracker.filters.action === 'added' && l.action_type !== 'added' && l.action_type !== 'assigned') return false;
          if (ShipmentAuditTracker.filters.action === 'updated' && l.action_type !== 'updated') return false;
        }
        if (ShipmentAuditTracker.filters.search.trim()) {
          var q = ShipmentAuditTracker.filters.search.toLowerCase();
          var det = l.details || {};
          var chgTxt = Array.isArray(l.changes) ? l.changes.map(function (c) { return (c.field || '') + ' ' + (c.oldVal || '') + ' ' + (c.newVal || ''); }).join(' ') : '';
          var hay = [l.customer_name, l.shipment_code, l.actor_name, det.phone, det.zone, det.address, det.daily, chgTxt].join(' ').toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });

      var h = '<div class="space-y-2.5">';
      h += '<div class="sticky top-12 sm:top-14 z-30 bg-bg-surface/95 backdrop-blur-md border border-border-subtle rounded-xl p-2.5 space-y-2 shadow-sm">';
      h += '<div class="flex items-center gap-1.5 text-xs font-bold text-text-main">' + icon('history', 'w-4 h-4 text-primary') + '<span>سجل إضافات وتعديلات الإدارة والتسكين</span></div>';

      // بحث + قائمتان منسدلتان (الأيام / العمليات) بجانب بعض بنفس تصميم قوائم الزون والراسل واليومية
      h += '<div class="space-y-1.5">';
      h += '<input type="text" data-audit-search value="' + escHtml(this.filters.search) + '" placeholder="بحث بالعميل، الكود، الموظف..." class="w-full bg-bg-main text-xs text-text-main border border-border-strong rounded-xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary" />';
      h += '<div class="grid grid-cols-2 gap-1.5">';
      var auditDayOpts = dailyKeys.map(function (dk) {
        return { value: dk, label: dk, count: dailyMap[dk].count };
      });
      var auditActionOpts = [
        { value: 'added', label: 'إضافة وتسكين شحنات' },
        { value: 'updated', label: 'تعديل وتحديث بيانات' }
      ];
      h += _renderCustomSelect({
        id: 'audit-day', label: 'اليومية', placeholder: 'كل اليوميات (' + enNum(isRepView ? repTotal : all.length) + ')', iconName: 'calendar',
        value: curDaily, variant: 'filter', compact: true,
        emptyOption: { value: 'all', label: 'كل اليوميات', count: isRepView ? repTotal : all.length },
        options: auditDayOpts, searchPlaceholder: 'ابحث عن اليومية...'
      });
      h += _renderCustomSelect({
        id: 'audit-action', label: 'العمليات', placeholder: 'كل العمليات', iconName: 'sliders',
        value: this.filters.action || 'all', variant: 'filter', compact: true,
        emptyOption: { value: 'all', label: 'كل العمليات' },
        options: auditActionOpts, searchable: false
      });
      h += '</div></div></div>';

      if (isRepView && curDaily !== 'all') {
        h += '<div class="bg-bg-surface border border-border-subtle rounded-xl p-2.5 space-y-2 shadow-sm">';
        if (!this._delOpen) {
          h += '<button type="button" data-audit-del-open class="w-full px-3 py-2 rounded-xl border border-red-500/40 text-red-600 dark:text-red-400 text-xs font-bold cursor-pointer">حذف سجل «' + escHtml(curDaily) + '»</button>';
        } else {
          h += '<p class="text-[11px] text-text-muted">لحذف سجل «' + escHtml(curDaily) + '» أدخل كلمة مرور حسابك للتأكيد. لا يمكن التراجع عن الحذف.</p>';
          h += '<input type="password" data-audit-del-pass autocomplete="current-password" placeholder="كلمة المرور" class="w-full bg-bg-main text-xs text-text-main border border-border-subtle rounded-xl px-3 py-2 outline-none">';
          h += '<div class="grid grid-cols-2 gap-2">';
          h += '<button type="button" data-audit-del-cancel class="px-3 py-2 rounded-xl border border-border-strong text-xs font-bold text-text-main cursor-pointer">الغاء</button>';
          h += '<button type="button" data-audit-del-confirm class="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer">تأكيد الحذف</button>';
          h += '</div>';
        }
        h += '</div>';
      }

      if (repNeedsDay) {
        h += '<div class="bg-bg-surface border border-border-subtle rounded-xl p-8 text-center text-xs text-text-muted">اختر اليومية من القائمة أعلاه لعرض سجل التحديثات.</div>';
        h += '</div>';
        return h;
      }

      if (filtered.length === 0) {
        h += '<div class="bg-bg-surface border border-border-subtle rounded-xl p-8 text-center text-xs text-text-muted">لا توجد حركات إضافة أو تعديل مسجلة وفق الفلتر المختار.</div>';
        h += '</div>';
        return h;
      }

      // تجميع السجلات حسب اسم اليومية
      var groups = {};
      var groupOrder = [];
      filtered.slice(0, 150).forEach(function (item) {
        var d = dailyOf(item);
        if (!groups[d]) { groups[d] = []; groupOrder.push(d); }
        groups[d].push(item);
      });

      groupOrder.forEach(function (dayKey) {
        var items = groups[dayKey];
        h += '<div class="space-y-1.5">';
        h += '<div class="flex items-center justify-between px-2 py-1 rounded-lg bg-bg-surface border border-border-subtle text-[11px] font-bold">';
        h += '<span class="text-primary flex items-center gap-1.5">' + icon('calendar', 'w-3.5 h-3.5') + '<span>' + escHtml(dayKey) + '</span></span>';
        h += '<span class="text-text-muted tabular-nums">' + enNum(items.length) + ' سجل</span>';
        h += '</div>';

        items.forEach(function (it) {
          var isUpd = it.action_type === 'updated';
          var isAssg = it.action_type === 'assigned';
          var tagCls = isUpd ? 'bg-amber-500/15 text-amber-500' : (isAssg ? 'bg-sky-500/15 text-sky-500' : 'bg-emerald-500/15 text-emerald-500');
          var tagTxt = isUpd ? 'تعديل / تحديث' : (isAssg ? 'تسكين شحنة' : 'شحنة جديدة');
          var det = it.details || {};
          var timeLbl = '';
          try {
            var dt = new Date(it.created_at);
            if (!isNaN(dt.getTime())) timeLbl = dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
          } catch (e) {}

          h += '<div class="bg-bg-surface border border-border-subtle rounded-xl p-2.5 space-y-1.5 shadow-sm">';
          h += '<div class="flex items-center justify-between gap-2">';
          h += '<div class="flex flex-wrap items-center gap-1.5 min-w-0">';
          h += '<span class="px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ' + tagCls + '">' + tagTxt + '</span>';
          h += '<span class="text-xs font-bold text-text-main truncate adm-c-name">' + escHtml(it.customer_name || 'عميل') + '</span>';
          if (it.shipment_code) h += '<span class="text-[10px] font-mono text-primary bg-primary/10 px-1.5 py-0.5 rounded shrink-0">' + escHtml(it.shipment_code) + '</span>';
          h += '</div>';
          var copyKey = String(it.id ? ('db_' + it.id) : (it.local_id || (it.shipment_id + '_' + it.action_type + '_' + String(it.created_at || '').slice(0, 16))));
          ShipmentAuditTracker._copyMap[copyKey] = it;
          h += '<div class="flex items-center gap-1 shrink-0">';
          h += '<span class="text-[10px] text-text-muted tabular-nums">' + escHtml(timeLbl || String(it.log_day || '').slice(0, 10)) + '</span>';
          h += '<button type="button" data-log-copy="' + escHtml(copyKey) + '" title="نسخ التفاصيل" class="text-text-muted hover:text-text-main transition-colors p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer">' + icon('copy', 'w-4 h-4') + '</button>';
          h += '</div>';
          h += '</div>';

          h += '<div class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-text-muted">';
          h += '<span>بواسطة: <b class="text-text-main">' + escHtml(it.actor_name || 'الإدارة') + '</b></span>';
          if (det.amount) h += '<span>· <b class="text-primary tabular-nums adm-c-amt">' + enNum(det.amount) + '</b></span>';
          h += '</div>';

          if (det.phone) {
            h += '<div class="text-[10px] text-text-muted truncate">' + '<span dir="ltr" class="font-mono text-text-main">' + escHtml(det.phone) + '</span>' + '</div>';
          }

          if (Array.isArray(it.changes) && it.changes.length > 0) {
            h += '<div class="pt-1 border-t border-border-subtle space-y-1">';
            it.changes.forEach(function (ch) {
              h += '<div class="text-[11px] flex flex-wrap items-center gap-1">';
              h += '<span class="font-bold text-text-main">' + escHtml(ch.field || 'تحديث') + ':</span>';
              if (ch.oldVal) {
                h += '<span class="text-red-500/90 line-through">' + escHtml(ch.oldVal) + '</span>';
                h += '<span class="text-text-muted">←</span>';
              }
              h += '<span class="text-emerald-600 dark:text-emerald-400 font-bold">' + escHtml(ch.newVal || '—') + '</span>';
              h += '</div>';
            });
            h += '</div>';
          }
          h += '</div>';
        });
        h += '</div>';
      });

      h += '</div>';
      return h;
    }
  };

  window.PwaPushManager = PwaPushManager;
  window.CallTracker = CallTracker;
  window.GpsTracker = GpsTracker;
  window.MapsTracker = MapsTracker;
  window.ShipmentAuditTracker = ShipmentAuditTracker;

  PwaPushManager.init();
  CallTracker.init();
})();
