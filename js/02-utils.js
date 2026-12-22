'use strict';

  /* ================================================================
     SECTION 2: UTILITIES
     ================================================================ */

  function enNum(s) {
    return String(s == null ? '' : s).replace(/[\u0660-\u0669]/g, d => String('\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'.indexOf(d)));
  }

  function formatDate(date) {
    const pad = n => String(n).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth()+1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
  }

  // المدير والمشرف يستخدمان نفس لوحة الإدارة (المشرف بتبويبات وصلاحيات أقل)
  function _isAdm(u) { return !!(u && (u.role === 'admin' || u.role === 'supervisor')); }
  function _isSupervisor(u) { return !!(u && u.role === 'supervisor'); }

  function getPanelTitle(role) {
    var r = String(role || '').trim().toLowerCase();
    if (r === 'admin' || r === 'manager') return 'لوحة المدير';
    if (r === 'supervisor') return 'لوحة المشرف';
    if (r === 'rep') return 'لوحة المندوب';
    if (r === 'follower') return 'لوحة المتابعة';
    if (r === 'sender') return 'لوحة الراسل';
    if (r === 'user') return 'لوحة مدخل البيانات';
    return 'لوحة التحكم';
  }

  function escHtml(s) {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }
