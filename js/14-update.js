// تحديث موحّد للموقع وللتطبيق المغلّف: الصفحة تقارن رقم نسختها برقم version.json على الخادم،
// وإن اختلف تعرض شريطاً "تحديث الآن". يعمل داخل المتصفح وداخل WebView بدون الاعتماد على Service Worker.
(function () {
  var meta = document.querySelector('meta[name="app-version"]');
  var current = meta ? String(meta.getAttribute('content') || '') : '';
  var checking = false;
  var shown = false;

  function showBanner() {
    if (shown) return;
    shown = true;
    var bar = document.createElement('div');
    bar.id = 'app-update-banner';
    bar.setAttribute('role', 'status');
    bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;border-radius:14px;background:#0f766e;color:#fff;font:700 14px system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);direction:rtl';
    var txt = document.createElement('span');
    txt.textContent = 'يوجد تحديث جديد للتطبيق';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'تحديث الآن';
    btn.style.cssText = 'flex-shrink:0;border:0;border-radius:10px;padding:8px 12px;background:#fff;color:#0f766e;font:700 13px system-ui,sans-serif;cursor:pointer';
    btn.addEventListener('click', function () { window.location.reload(); });
    bar.appendChild(txt);
    bar.appendChild(btn);
    document.body.appendChild(bar);
  }

  function check() {
    if (checking || !current) return;
    checking = true;
    fetch('version.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && j.v && String(j.v) !== current) showBanner(); })
      .catch(function () {})
      .then(function () { checking = false; });
  }

  setTimeout(check, 20 * 1000);
  setInterval(check, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
})();
