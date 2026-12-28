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
  function _isAdm(u) { return !!(u && (u.role === 'admin' || u.role === 'manager' || u.role === 'supervisor')); }
  function _isSupervisor(u) { return !!(u && u.role === 'supervisor'); }

  // قواعد المدفوع الموحدة (نفس قواعد lok):
  // - إلى «تم»: ينسخ المبلغ الأصلي.  - إلى «تعديل سعر» أو «شحن»: السعر المكتوب إلزامي ويُحفظ في المدفوع.
  // - من حالة مالية (تم/تعديل سعر/شحن) إلى أي حالة أخرى: يُفرَّغ المدفوع.  - غير ذلك: لا تغيير.
  // يرجع { needsPrice, paid }: paid === undefined تعني لا تغيّر العمود، و null تعني تفريغه.
  function resolvePaidForStatus(oldSt, newSt, amount, curPaid, enteredPrice) {
    var PAID = ['تم', 'تعديل سعر', 'شحن'];
    var o = String(oldSt == null ? '' : oldSt).trim();
    var n = String(newSt == null ? '' : newSt).trim();
    if (n === 'تم') {
      var a = (amount == null || String(amount).trim() === '') ? '0' : amount;
      return { needsPrice: false, paid: a };
    }
    if (n === 'تعديل سعر' || n === 'شحن') {
      var e = enteredPrice == null ? '' : enNum(enteredPrice).trim();
      if (e !== '' && isFinite(Number(e)) && Number(e) >= 0) return { needsPrice: false, paid: e };
      return { needsPrice: true, paid: undefined };
    }
    if (PAID.indexOf(o) !== -1) return { needsPrice: false, paid: null };
    return { needsPrice: false, paid: undefined };
  }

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
