// نبضة الحضور: تسجّل آخر ظهور للحساب الحالي كل دقيقة أثناء فتح التطبيق (تظهر للمدير في إدارة الحسابات)
(function () {
  var t = null;
  function schedule(ms) { clearTimeout(t); t = setTimeout(ping, ms); }
  function ping() {
    try {
      if (document.visibilityState === 'hidden' || typeof supabaseClient === 'undefined' || !supabaseClient) return schedule(60000);
      supabaseClient.auth.getSession().then(function (r) {
        if (!(r && r.data && r.data.session)) return;
        return supabaseClient.rpc('touch_last_seen');
      }).catch(function () {}).then(function () { schedule(60000); });
    } catch (e) { schedule(60000); }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { clearTimeout(t); ping(); }
  });
  schedule(5000);
})();
