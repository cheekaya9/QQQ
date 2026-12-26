// تحديث موحّد للموقع وللتطبيق المغلّف.
// الصفحة تقارن رقم نسختها برقم version.json على الخادم، وتفحص (داخل APK) وجود نسخة أحدث من التطبيق.
// عند وجود تحديث تظهر نافذة في منتصف الشاشة: "لاحقًا" / "تحديث الآن".
// إن اختار المستخدم "لاحقًا" يبقى زر صغير ثابت "تحديث متاح" يفتح النافذة في أي وقت.
(function () {
  var meta = document.querySelector('meta[name="app-version"]');
  var current = meta ? String(meta.getAttribute('content') || '') : '';
  var checking = false;

  var isApk = !!(window.QQQ && typeof window.QQQ.installUpdate === 'function' && typeof window.QQQ.checkApkUpdate === 'function');

  // التحديثات المعلّقة: web (ملفات الموقع) و apk (نسخة التطبيق). تُعرض بالترتيب.
  var pending = { web: false, apk: false };
  var autoShown = { web: false, apk: false };
  var dlg = null;          // عناصر النافذة المفتوحة
  var busy = false;
  var busyKind = '';
  var chip = null;

  var F = 'font-family:inherit;';
  function el(tag, css, text) {
    var e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text != null) e.textContent = text;
    return e;
  }

  function nextKind() { return pending.web ? 'web' : (pending.apk ? 'apk' : ''); }

  // ---------- الزر الثابت "تحديث متاح" ----------
  function updateChip() {
    var need = !!nextKind() && !dlg;
    if (!need) {
      if (chip && chip.parentNode) chip.parentNode.removeChild(chip);
      chip = null;
      return;
    }
    if (chip) return;
    chip = el('button',
      'position:fixed;left:14px;bottom:calc(env(safe-area-inset-bottom,0px) + 16px);z-index:2147483000;display:flex;align-items:center;gap:8px;' +
      'border:0;border-radius:999px;padding:9px 14px;background:#0ea5e9;color:#fff;font-weight:800;font-size:13px;cursor:pointer;' +
      'box-shadow:0 6px 18px rgba(14,165,233,.45);direction:rtl;' + F);
    chip.type = 'button';
    chip.id = 'app-update-chip';
    chip.setAttribute('aria-label', 'تحديث متاح');
    var dot = el('span', 'width:9px;height:9px;border-radius:50%;background:#fff;box-shadow:0 0 0 3px rgba(255,255,255,.35);flex:none');
    chip.appendChild(dot);
    chip.appendChild(el('span', '', 'تحديث متاح'));
    chip.addEventListener('click', function () { openDialog(nextKind()); });
    document.body.appendChild(chip);
  }

  // ---------- نافذة التحديث ----------
  function closeDialog() {
    if (dlg && dlg.overlay.parentNode) dlg.overlay.parentNode.removeChild(dlg.overlay);
    document.removeEventListener('keydown', updOnKey, true);
    dlg = null;
    updateChip();
  }

  function updOnKey(e) {
    if (e.key === 'Escape' && dlg) { e.preventDefault(); e.stopPropagation(); if (!busy) closeDialog(); }
  }

  function openDialog(kind) {
    if (!kind || dlg) return;
    if (chip && chip.parentNode) { chip.parentNode.removeChild(chip); chip = null; }

    var overlay = el('div',
      'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:20px;' +
      'background:rgba(15,23,42,.55);direction:rtl;' + F);
    overlay.id = 'app-update-dialog';
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    // لا يُغلق بالضغط خارج النافذة (barrierDismissible: false)

    var card = el('div',
      'width:100%;max-width:380px;border-radius:20px;padding:22px 20px 18px;background:var(--bg-surface,#fff);color:var(--text-main,#0f172a);' +
      'box-shadow:0 20px 50px rgba(0,0,0,.35);border:1px solid var(--border-subtle,rgba(15,23,42,.07));text-align:right;' + F);

    var head = el('div', 'display:flex;align-items:center;gap:12px;margin-bottom:12px');
    var ic = el('div', 'width:42px;height:42px;border-radius:14px;flex:none;display:flex;align-items:center;justify-content:center;background:rgba(14,165,233,.14);color:#0ea5e9');
    ic.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 11l5 5 5-5"/><path d="M5 21h14"/></svg>';
    var title = el('div', 'font-weight:900;font-size:18px;line-height:1.4', 'تحديث جديد متاح');
    head.appendChild(ic);
    head.appendChild(title);

    var body = el('div', 'font-size:14px;line-height:1.8;color:var(--text-muted,#64748b)');
    body.textContent = kind === 'apk'
      ? 'نسخة جديدة من التطبيق جاهزة. ستُنزَّل داخل التطبيق وتُثبَّت فوق النسخة الحالية، وكل بياناتك تبقى كما هي.'
      : 'نسخة جديدة جاهزة. ستُنزَّل داخل التطبيق ويُعاد تشغيله تلقائيًا، وكل بياناتك تبقى كما هي.';

    var prog = el('div', 'display:none;margin-top:16px');
    var track = el('div', 'height:8px;border-radius:99px;background:var(--border-strong,rgba(15,23,42,.14));overflow:hidden');
    var fill = el('div', 'height:100%;width:0%;border-radius:99px;background:#0ea5e9;transition:width .2s');
    track.appendChild(fill);
    var status = el('div', 'margin-top:8px;font-size:13px;font-weight:600;color:var(--text-muted,#64748b)');
    prog.appendChild(track);
    prog.appendChild(status);

    var err = el('div', 'display:none;margin-top:12px;font-size:12.5px;line-height:1.7;font-weight:600;color:#dc2626');

    var actions = el('div', 'display:flex;gap:10px;margin-top:20px');
    var later = el('button',
      'flex:1;height:46px;border-radius:14px;border:1px solid var(--border-strong,rgba(15,23,42,.14));background:transparent;color:var(--text-main,#0f172a);font-weight:800;font-size:15px;cursor:pointer;outline:none;' + F, 'لاحقًا');
    later.type = 'button';
    var go = el('button',
      'flex:1.4;height:46px;border-radius:14px;border:0;background:#0ea5e9;color:#fff;font-weight:900;font-size:15px;cursor:pointer;outline:none;box-shadow:0 4px 14px rgba(14,165,233,.4);' + F, 'تحديث الآن');
    go.type = 'button';
    actions.appendChild(later);
    actions.appendChild(go);

    card.appendChild(head);
    card.appendChild(body);
    card.appendChild(prog);
    card.appendChild(err);
    card.appendChild(actions);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    dlg = { overlay: overlay, kind: kind, body: body, prog: prog, fill: fill, status: status, err: err, later: later, go: go };
    document.addEventListener('keydown', updOnKey, true);

    later.addEventListener('click', function () { if (!busy) closeDialog(); });
    go.addEventListener('click', function () { if (!busy) startUpdate(kind); });
    try { go.focus(); } catch (e) {}
  }

  function setBusy(on, kind) {
    busy = on;
    busyKind = on ? kind : '';
    if (!dlg) return;
    dlg.later.disabled = on;
    dlg.go.disabled = on;
    dlg.later.style.opacity = on ? '.5' : '1';
    dlg.go.style.opacity = on ? '.6' : '1';
    dlg.later.style.cursor = dlg.go.style.cursor = on ? 'default' : 'pointer';
  }

  function showError(msg) {
    if (!dlg) return;
    setBusy(false);
    dlg.prog.style.display = 'none';
    dlg.err.style.display = 'block';
    dlg.err.textContent = msg;
    dlg.go.textContent = 'حاول تاني';
  }

  function startUpdate(kind) {
    if (!dlg) return;
    dlg.err.style.display = 'none';
    dlg.prog.style.display = 'block';
    dlg.fill.style.width = '0%';
    dlg.status.textContent = 'جاري التحميل... 0%';
    setBusy(true, kind);
    if (kind === 'apk') {
      try { window.QQQ.installUpdate(); }
      catch (e) { showError('تعذّر التحديث. حاول مرة أخرى.'); }
    } else {
      downloadWeb();
    }
  }

  // ---------- تحديث الموقع: تنزيل ملفات النسخة الجديدة ثم إعادة التحميل ----------
  function downloadWeb() {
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
          if (!dlg) return;
          dlg.fill.style.width = pct + '%';
          dlg.status.textContent = 'جاري التحميل... ' + pct + '%';
        }
        update();
        return Promise.all(urls.map(function (u) {
          return fetch(u, { cache: 'no-store' }).catch(function () {}).then(function () { done++; update(); });
        }));
      })
      .then(function () {
        if (dlg) dlg.status.textContent = 'اكتمل التحميل، جاري تطبيق التحديث...';
        setTimeout(function () { window.location.reload(); }, 400);
      })
      .catch(function () { showError('تعذّر تنزيل التحديث. تأكد من الاتصال بالإنترنت ثم حاول مرة أخرى.'); });
  }

  // ---------- فحص نسخة الموقع ----------
  function offer(kind) {
    pending[kind] = true;
    // النافذة تظهر تلقائيًا مرة واحدة لكل نوع؛ بعد "لاحقًا" يبقى الزر الثابت فقط
    if (!autoShown[kind] && !dlg) {
      autoShown[kind] = true;
      openDialog(nextKind());
    }
    updateChip();
  }

  function check() {
    if (checking || !current) return;
    checking = true;
    fetch('version.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.v || String(j.v) === current) return;
        offer('web');
      })
      .catch(function () {})
      .then(function () { checking = false; });
  }

  setTimeout(check, 20 * 1000);
  setInterval(check, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });

  // ---------- تحديث تطبيق APK من داخل التطبيق (يعمل فقط داخل غلاف الأندرويد) ----------
  window.__apkUpdateAvailable = function () { offer('apk'); };

  window.__apkProgress = function (pct) {
    if (!dlg || dlg.kind !== 'apk') return;
    if (pct < 0) {
      showError(pct === -2
        ? 'تعذّر التحديث. فعّل «التثبيت من مصادر غير معروفة» لهذا التطبيق من الإعدادات، ثم اضغط «حاول تاني».'
        : 'تعذّر تنزيل التحديث. حاول مرة أخرى.');
      return;
    }
    dlg.fill.style.width = pct + '%';
    dlg.status.textContent = pct >= 100
      ? 'جاري فتح شاشة التثبيت... اضغط «تحديث» في شاشة التثبيت، وبعدها افتح التطبيق.'
      : 'جاري التحميل... ' + pct + '%';
    if (pct >= 100) {
      setBusy(false);
      dlg.go.style.display = 'none';
      dlg.later.textContent = 'إغلاق';
    }
  };

  function checkApk() {
    if (!isApk || pending.apk) return;
    try { window.QQQ.checkApkUpdate(); } catch (e) {}
  }

  if (isApk) {
    setTimeout(checkApk, 15 * 1000);
    setInterval(checkApk, 30 * 60 * 1000);
  }
})();
