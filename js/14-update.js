// تحديث موحّد للموقع وللتطبيق المغلّف: الصفحة تقارن رقم نسختها برقم version.json على الخادم،
// وإن اختلف تعرض شريطاً "تحديث الآن". عند الضغط تُنزَّل ملفات النسخة الجديدة مع شريط تقدّم ثم تُعاد تحميل الصفحة.
(function () {
  var meta = document.querySelector('meta[name="app-version"]');
  var current = meta ? String(meta.getAttribute('content') || '') : '';
  var checking = false;
  var shown = false;

  function box(css) { var d = document.createElement('div'); d.style.cssText = css; return d; }

  function showBanner() {
    if (shown) return;
    shown = true;
    var bar = box('position:fixed;left:12px;right:12px;top:calc(env(safe-area-inset-top,0px) + 12px);z-index:2147483647;padding:12px 14px;border-radius:14px;background:#0f766e;color:#fff;font:700 14px system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);direction:rtl');
    bar.id = 'app-update-banner';
    bar.setAttribute('role', 'status');
    var row = box('display:flex;align-items:center;justify-content:space-between;gap:10px');
    var txt = document.createElement('span');
    txt.textContent = 'يوجد تحديث جديد للتطبيق';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'تحديث الآن';
    btn.style.cssText = 'flex-shrink:0;border:0;border-radius:10px;padding:8px 12px;background:#fff;color:#0f766e;font:700 13px system-ui,sans-serif;cursor:pointer';
    row.appendChild(txt);
    row.appendChild(btn);
    bar.appendChild(row);
    document.body.appendChild(bar);
    btn.addEventListener('click', function () { startUpdate(bar, txt, row); });
  }

  function startUpdate(bar, txt, row) {
    row.style.display = 'none';
    txt.textContent = 'جاري تنزيل التحديث...';
    var track = box('margin-top:10px;height:8px;border-radius:6px;background:rgba(255,255,255,.3);overflow:hidden');
    var fill = box('height:100%;width:0%;background:#fff;transition:width .2s');
    track.appendChild(fill);
    bar.appendChild(track);
    var label = box('margin-top:6px;font:600 12px system-ui,sans-serif;opacity:.9');
    bar.appendChild(label);

    fetch('index.html?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.text(); })
      .then(function (html) {
        var urls = [];
        var re = /(?:src|href)="([^"]+)"/g, m;
        while ((m = re.exec(html))) {
          var u = m[1];
          if (/^(https?:|data:|#)/.test(u) || u.indexOf('/api/') === 0) continue;
          if (urls.indexOf(u) === -1) urls.push(u);
        }
        var done = 0;
        function update() {
          var pct = urls.length ? Math.round((done / urls.length) * 100) : 100;
          fill.style.width = pct + '%';
          label.textContent = pct + '%';
        }
        update();
        return Promise.all(urls.map(function (u) {
          return fetch(u, { cache: 'no-store' }).catch(function () {}).then(function () { done++; update(); });
        }));
      })
      .then(function () {
        txt.textContent = 'اكتمل التنزيل، جاري تطبيق التحديث...';
        setTimeout(function () { window.location.reload(); }, 400);
      })
      .catch(function () {
        txt.textContent = 'تعذّر التنزيل، حاول مرة أخرى';
        row.style.display = 'flex';
        bar.removeChild(track);
        bar.removeChild(label);
        shown = false;
      });
  }

  function check() {
    if (checking || !current) return;
    checking = true;
    fetch('version.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.v || String(j.v) === current) return;
        // الرسالة لا تُغلق: إن اختفت من الصفحة لأي سبب تُعاد إضافتها
        if (!document.getElementById('app-update-banner')) { shown = false; showBanner(); }
      })
      .catch(function () {})
      .then(function () { checking = false; });
  }

  setTimeout(check, 20 * 1000);
  setInterval(check, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });

  // ---- تحديث تطبيق APK من داخل التطبيق (يعمل فقط داخل غلاف الأندرويد) ----
  var isApk = !!(window.QQQ && typeof window.QQQ.installUpdate === 'function' && typeof window.QQQ.checkApkUpdate === 'function');
  var apkUi = null;
  var apkShown = false;

  function showApkBanner(remoteCode) {
    if (apkUi) return;
    var bar = box('position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;padding:12px 14px;border-radius:14px;background:#0f766e;color:#fff;font:700 14px system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);direction:rtl');
    bar.id = 'apk-update-banner';
    var row = box('display:flex;align-items:center;justify-content:space-between;gap:10px');
    var txt = document.createElement('span');
    txt.textContent = 'يوجد تحديث جديد لتطبيق الهاتف';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'تحديث التطبيق';
    btn.style.cssText = 'flex-shrink:0;border:0;border-radius:10px;padding:8px 12px;background:#fff;color:#0f766e;font:700 13px system-ui,sans-serif;cursor:pointer';
    row.appendChild(txt);
    row.appendChild(btn);
    bar.appendChild(row);
    var track = box('margin-top:10px;height:8px;border-radius:6px;background:rgba(255,255,255,.3);overflow:hidden;display:none');
    var fill = box('height:100%;width:0%;background:#fff;transition:width .2s');
    track.appendChild(fill);
    bar.appendChild(track);
    var label = box('margin-top:6px;font:600 12px system-ui,sans-serif;opacity:.9');
    bar.appendChild(label);
    document.body.appendChild(bar);
    apkUi = { bar: bar, txt: txt, row: row, track: track, fill: fill, label: label, remoteCode: remoteCode };
    btn.addEventListener('click', function () {
      row.style.display = 'none';
      track.style.display = 'block';
      txt.textContent = 'جاري تنزيل التحديث...';
      fill.style.width = '0%';
      label.textContent = '0%';
      window.QQQ.installUpdate();
    });
  }

  window.__apkUpdateAvailable = function (code) { showApkBanner(code); };

  window.__apkProgress = function (pct) {
    if (!apkUi) return;
    if (pct < 0) {
      apkUi.txt.textContent = pct === -2
        ? 'فعّل "التثبيت من مصادر غير معروفة" لهذا التطبيق ثم اضغط تحديث مرة أخرى'
        : 'تعذّر تنزيل التحديث، حاول مرة أخرى';
      apkUi.row.style.display = 'flex';
      apkUi.track.style.display = 'none';
      apkUi.label.textContent = '';
      return;
    }
    apkUi.fill.style.width = pct + '%';
    apkUi.label.textContent = pct + '%';
    if (pct >= 100) apkUi.txt.textContent = 'اكتمل التنزيل، افتح مُثبّت الأندرويد للتحديث...';
  };

  function checkApk() {
    if (!isApk || apkUi) return;
    try { window.QQQ.checkApkUpdate(); } catch (e) {}
  }

  if (isApk) {
    setTimeout(checkApk, 15 * 1000);
    setInterval(checkApk, 30 * 60 * 1000);
  }
})();
