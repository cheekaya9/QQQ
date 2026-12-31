'use strict';

  /* ================================================================
     SECTION 2: UTILITIES
     ================================================================ */

  function enNum(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))
      .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0));
  }

  function formatDate(date) {
    const pad = n => String(n).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth()+1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
  }

  // المدير والمشرف يستخدمان نفس لوحة الإدارة (المشرف بتبويبات وصلاحيات أقل)
  function _isAdm(u) { return !!(u && (u.role === 'admin' || u.role === 'manager' || u.role === 'supervisor')); }
  function _isSupervisor(u) { return !!(u && u.role === 'supervisor'); }

  // أسماء الحالات الموحدة في عموم النظام (القيم الداخلية محفوظة لتوافق قاعدة البيانات والتقارير)
  var UNIFIED_STATUSES = ['قيد التوصيل', 'تم', 'تعديل سعر', 'شحن', 'الغاء', 'مؤجل'];
  var PAID_STATUSES = ['تم', 'تعديل سعر', 'شحن'];

  var STATUS_LABELS = {
    'تم': 'تم التسليم',
    'تعديل سعر': 'تعديل سعر',
    'شحن': 'دفع شحن',
    'الغاء': 'الغاء',
    'مؤجل': 'مؤجل',
    'قيد التوصيل': 'قيد التوصيل',
    'قيد': 'قيد التوصيل',
    'بحاجة لمتابعة': 'بحاجة الي متابعة'
  };

  function normalizeStatusName(st) {
    var s = String(st == null ? '' : st).trim();
    if (s === 'تم التسليم' || s === 'استلم جزئي') return 'تم';
    if (s === 'جزئي او مدفوع' || s === 'جزئي أو مدفوع') return 'تعديل سعر';
    if (s === 'دفع شحن') return 'شحن';
    if (s === 'قيد') return 'قيد التوصيل';
    if (s === 'إلغاء') return 'الغاء';
    return s;
  }

  function getStatusLabel(st) {
    var s = String(st == null ? '' : st).trim();
    if (!s) return '';
    if (Object.prototype.hasOwnProperty.call(STATUS_LABELS, s)) return STATUS_LABELS[s];
    var norm = normalizeStatusName(s);
    if (Object.prototype.hasOwnProperty.call(STATUS_LABELS, norm)) return STATUS_LABELS[norm];
    return s;
  }

  function needsPriceAndReason(st) {
    var s = normalizeStatusName(st);
    return s === 'تعديل سعر' || s === 'شحن';
  }

  // قواعد المدفوع الموحدة:
  // - إلى «تم»: ينسخ المبلغ الأصلي.  - إلى «تعديل سعر» أو «شحن»: السعر المكتوب إلزامي ويُحفظ في المدفوع.
  // - من حالة مالية (تم/تعديل سعر/شحن) إلى أي حالة أخرى: يُفرَّغ المدفوع.  - غير ذلك: لا تغيير.
  // يرجع { needsPrice, paid }: paid === undefined تعني لا تغيّر العمود، و null تعني تفريغه.
  function resolvePaidForStatus(oldSt, newSt, amount, curPaid, enteredPrice) {
    var o = normalizeStatusName(oldSt);
    var n = normalizeStatusName(newSt);
    if (n === 'تم') {
      var a = (amount == null || String(amount).trim() === '') ? '0' : amount;
      return { needsPrice: false, paid: a };
    }
    if (n === 'تعديل سعر' || n === 'شحن') {
      var e = enteredPrice == null ? '' : enNum(enteredPrice).trim();
      if (e !== '' && isFinite(Number(e)) && Number(e) >= 0) return { needsPrice: false, paid: e };
      return { needsPrice: true, paid: undefined };
    }
    if (PAID_STATUSES.indexOf(o) !== -1) return { needsPrice: false, paid: null };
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
