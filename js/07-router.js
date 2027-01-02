'use strict';

  /* ================================================================
     SECTION 7: ROUTER
     ================================================================ */

  const root = document.getElementById('root');

  function navigate(path) {
    const target = '#' + path;
    if (window.location.hash === target) {
      handleRoute();
    } else {
      window.location.hash = target;
    }
  }

  function _clearDashIntervals() {
    if (typeof D !== 'undefined') {
      if (D.pollInterval) { clearInterval(D.pollInterval); D.pollInterval = null; }
      if (D.notifPollInterval) { clearInterval(D.notifPollInterval); D.notifPollInterval = null; }
    }
  }

  function handleRoute() {
    Theme.apply();
    const hash = window.location.hash || '#/';

    if (hash === '#/login' && Auth.user) {
      // حساب مسجّل الدخول: الرجوع لا يعود إلى صفحة الدخول أبداً، بل يبقى في الصفحة الرئيسية (الخروج وحده يعيد للدخول)
      history.replaceState(null, '', '#/');
      handleRoute();
      return;
    }
    if (hash === '#/login') {
      _clearDashIntervals();
      window.scrollTo(0, 0);
      renderLogin();
    } else if (hash === '#/desk') {
      _clearDashIntervals();
      if (Auth.user && window.QQQDesk && QQQDesk.canOpen(Auth.user)) {
        window.scrollTo(0, 0);
        QQQDesk.render();
      } else {
        navigate('/');
      }
    } else if (hash === '#/dev') {
      _clearDashIntervals();
      if (Auth.user && Auth.user.id === 'dev-account') {
        window.scrollTo(0, 0);
        renderDevSettings();
      } else {
        navigate('/');
      }
    } else {
      if (Auth.user) {
        renderDashboard();
      } else {
        navigate('/login');
      }
    }
  }

  window.addEventListener('hashchange', handleRoute);
