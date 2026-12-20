'use strict';

/* ================================================================
   SECTION 10c-5: FOLLOWER — EXPORT TAB & MULTI-SELECT FILTERS
   ================================================================ */

  // ===== اختيار متعدد لأي فلتر (قائمة بخانات) =====
  function _getSelectedZones() { if (Array.isArray(D.filters.zones) && D.filters.zones.length) return D.filters.zones; return D.filters.zone ? [D.filters.zone] : []; }
  function _getSelectedReps() { if (Array.isArray(D.filters.reps) && D.filters.reps.length) return D.filters.reps; return D.filters.rep ? [D.filters.rep] : []; }
  // فلتر الحالات في تبويب التصدير أُزيل: لا يُطبَّق أي فلتر حالة
  function _getExportStatuses() { return []; }
  function _getCallStatuses() { if (Array.isArray(D.callStatuses) && D.callStatuses.length) return D.callStatuses; return D.callStatus ? [D.callStatus] : []; }

  // اختيار متعدد: زر يفتح نافذة في منتصف الشاشة بها قائمة بعمود تمرير
  function _msHtml(cfg) {
    (window._msRegistry = window._msRegistry || {})[cfg.id] = cfg;
    var sel = (cfg.selected || []).filter(function(v) { return cfg.options.some(function(o) { return o.value === v; }); });
    var txt = !sel.length ? cfg.allLabel : (sel.length === 1 ? sel[0] : (enNum(sel.length) + ' ' + cfg.plural));
    return '<button type="button" id="' + cfg.id + '" data-ms-open class="w-full min-w-0 px-1.5 sm:px-2.5 py-1.5 rounded-xl border text-[11px] sm:text-xs font-bold flex items-center gap-1 cursor-pointer ' + (sel.length ? 'bg-primary/10 border-primary text-primary' : 'bg-bg-surface border-border-strong text-text-main') + '">' + icon(cfg.icon, 'w-3.5 h-3.5 shrink-0') + '<span class="truncate">' + escHtml(txt) + '</span></button>';
  }

  // يربط زر الاختيار المتعدد بعد الرسم؛ cfg: {id, get(), set(arr), apply()}
  function _msBind(cfg) {
    var btn = document.getElementById(cfg.id);
    if (!btn) return;
    var full = Object.assign({}, (window._msRegistry || {})[cfg.id] || {}, cfg);
    btn.addEventListener('click', function(e) {
      e.preventDefault();
      try { _msOpen(full); } catch (err) { if (typeof Toast !== 'undefined' && Toast.error) Toast.error('خطأ في الفلتر: ' + (err && err.message ? err.message : err)); }
    });
  }

  function _msOpen(cfg) {
    if (document.getElementById(cfg.id + '-modal')) return;
    var cur = (cfg.get() || []).slice();
    var overlay = document.createElement('div');
    overlay.id = cfg.id + '-modal';
    overlay.setAttribute('style', 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px;');
    var h = '<div role="dialog" aria-modal="true" style="width:100%;max-width:24rem;max-height:80vh;display:flex;flex-direction:column;overflow:hidden" class="bg-bg-surface border border-border-strong rounded-2xl shadow-xl">';
    h += '<div class="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-border-subtle">';
    h += '<span class="text-sm font-bold text-text-main truncate">' + escHtml(cfg.title || cfg.allLabel) + '</span>';
    h += '<button type="button" data-ms-close aria-label="إغلاق" class="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg text-text-muted hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer">✕</button></div>';
    h += '<div style="flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:8px">';
    if (!cfg.options.length) h += '<div class="px-2 py-3 text-xs text-text-muted font-bold text-center">اختر اليومية أولاً</div>';
    cfg.options.forEach(function(o) {
      var chk = cur.indexOf(o.value) !== -1;
      h += '<label class="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"><input type="checkbox" data-ms-check value="' + escHtml(o.value) + '"' + (chk ? ' checked' : '') + ' class="accent-primary w-4 h-4"><span class="flex-1 truncate">' + escHtml(o.label) + '</span>' + (o.count != null ? '<span class="text-[10px] text-text-muted tabular-nums">' + enNum(o.count || 0) + '</span>' : '') + '</label>';
    });
    h += '</div>';
    h += '<div class="flex items-center gap-2 px-3 py-2.5 border-t border-border-subtle">';
    h += '<button type="button" data-ms-clear class="flex-1 px-3 py-2 rounded-xl border border-border-strong text-xs font-bold text-text-main cursor-pointer">مسح الاختيار</button>';
    h += '<button type="button" data-ms-done class="flex-1 px-3 py-2 rounded-xl bg-primary text-white text-xs font-bold cursor-pointer">تم</button>';
    h += '</div></div>';
    overlay.innerHTML = h;
    document.body.appendChild(overlay);

    function onKey(e) { if (e.key === 'Escape') close(); }
    function close() {
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      cfg.set(cur.slice());
      cfg.apply();
    }
    document.addEventListener('keydown', onKey);
    overlay.addEventListener('click', function(e) { if (e.target === overlay) close(); });
    overlay.querySelector('[data-ms-close]').addEventListener('click', close);
    overlay.querySelector('[data-ms-done]').addEventListener('click', close);
    overlay.querySelector('[data-ms-clear]').addEventListener('click', function() {
      cur = [];
      overlay.querySelectorAll('input[data-ms-check]').forEach(function(c) { c.checked = false; });
    });
    overlay.querySelectorAll('input[data-ms-check]').forEach(function(cb) {
      cb.addEventListener('change', function() {
        var v = this.value, i = cur.indexOf(v);
        if (this.checked && i === -1) cur.push(v);
        if (!this.checked && i !== -1) cur.splice(i, 1);
      });
    });
  }

  // الراسلون المختارون في الفلتر (اختيار متعدد)
  function _getSelectedSenders() {
    if (Array.isArray(D.filters.senders) && D.filters.senders.length) return D.filters.senders;
    return D.filters.sender ? [D.filters.sender] : [];
  }

  function _renderFollowerExportTab() {
    var archMode = D.exportArchive || 'نشطة';
    var dailyCounts = {};
    D.shipments.forEach(function(s) {
      var arch = _isArchived(s);
      if (archMode === 'نشطة' && arch) return;
      if (archMode === 'مؤرشفة' && !arch) return;
      var d = (s['اليومية'] || '').trim();
      if (d) dailyCounts[d] = (dailyCounts[d] || 0) + 1;
    });
    if (Array.isArray(D.dailyOptions) && D.dailyOptions.length > 0) {
      D.dailyOptions.forEach(function(d) {
        var dt = (d || '').trim();
        if (!dt) return;
        if (archMode === 'نشطة' && !(D.activeDailies && D.activeDailies.has(dt))) return;
        if (archMode === 'مؤرشفة' && !(D.archivedDailies && D.archivedDailies.has(dt))) return;
        if (!dailyCounts[dt]) dailyCounts[dt] = ((archMode === 'مؤرشفة' ? D.adminArchCounts : D.adminActiveCounts) || {})[dt] || 0;
      });
    }
    var dailies = Object.keys(dailyCounts).sort(function(a, b) { return _dailyToSortVal(b) - _dailyToSortVal(a); });
    if (D.exportDaily && !Object.prototype.hasOwnProperty.call(dailyCounts, D.exportDaily)) D.exportDaily = '';

    var isFetchingExportData = (archMode === 'نشطة' && D._followerActiveLoading) ||
      ((archMode === 'مؤرشفة' || archMode === 'الكل') && D._followerArchivedLoading) ||
      (D.exportDaily && D._followerDailyLoading === D.exportDaily);

    var filteredList = _getExportFilteredShipments();
    var senderGroups = _groupShipmentsBySender(filteredList);
    var canShare = _canShareXlsxFiles();

    var h = '<div class="space-y-2.5 animate-fadeIn">';
    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 sm:p-4 shadow-sm space-y-2.5">';
    h += '<div class="grid grid-cols-1 gap-1.5">';
    h += '<div class="relative"><div class="absolute inset-y-0 right-0 flex items-center pr-2.5 pointer-events-none">' + icon('search', 'w-3.5 h-3.5 text-text-muted') + '</div><input type="text" data-export-search value="' + escHtml(D.exportSearch || '') + '" class="w-full bg-bg-main text-text-main border border-border-strong rounded-xl pr-8 pl-2.5 py-1.5 text-xs focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary text-right" placeholder="بحث باسم الراسل..." /></div>';

    h += '</div>';

    if (D.exportDaily) h += '<div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border-subtle text-[11px] text-text-muted font-bold">';
    if (D.exportDaily) h += '<span>عدد الراسلين: <span class="text-text-main font-black tabular-nums">' + enNum(senderGroups.length) + '</span></span>';
    if (D.exportDaily) h += '<span>إجمالي الشحنات المطابقة: <span class="text-primary font-black tabular-nums">' + enNum(filteredList.length) + '</span></span>';
    if (D.exportDaily) h += '</div>';
    h += '</div>';
    if (!D.exportDaily) {
      h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-8 text-center text-xs text-text-muted font-bold shadow-sm">اختر اليومية لعرض الشحنات والراسلين</div>';
      h += '</div>';
      return h;
    }

    if (D.senderPhonesRestricted && (D.registeredSenders || []).length === 0) {
      h += '<div class="p-2.5 rounded-xl border border-border-subtle bg-bg-surface text-[11px] text-text-muted font-bold">لم يتم تحميل أرقام الراسلين تلقائياً — اكتب رقم واتساب الراسل في الخانة وسيتم حفظه لاستخدامه لاحقاً.</div>';
    }

    if (isFetchingExportData && filteredList.length === 0) {
      h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-8 text-center shadow-sm"><div class="animate-spin rounded-full h-7 w-7 border-b-2 border-primary mx-auto mb-2"></div><p class="text-xs font-bold text-text-muted">جاري تحميل بيانات الشحنات...</p></div></div>';
      return h;
    }

    if (senderGroups.length === 0) {
      h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-8 text-center shadow-sm">';
      h += '<div class="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-2">' + icon('building', 'w-5 h-5') + '</div>';
      h += '<p class="text-sm font-bold text-text-main">لا توجد شحنات أو راسلون مطابقون</p>';
      h += '<p class="text-xs text-text-muted mt-1">غيّر اليومية أو الحالة أو نطاق الشحنات أعلاه</p>';
      h += '</div></div>';
      return h;
    }

    h += '<div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">';
    senderGroups.forEach(function(g, idx) {
      var phoneVal = _getSenderPhone(g.sender, g.registeredPhone);
      h += '<div class="bg-bg-surface border ' + (g.isRegistered ? 'border-emerald-500/35' : 'border-border-subtle') + ' rounded-2xl p-3 shadow-sm space-y-2.5" data-export-sender-card="' + idx + '">';
      h += '<div class="flex items-start justify-between gap-2">';
      h += '<div class="flex items-center gap-2 min-w-0">';
      h += '<div class="w-8 h-8 rounded-xl ' + (g.isRegistered ? 'bg-emerald-500/15 text-emerald-500' : 'bg-primary/10 text-primary') + ' flex items-center justify-center shrink-0">' + icon('building', 'w-4 h-4') + '</div>';
      h += '<div class="min-w-0"><div class="flex items-center gap-1.5 min-w-0"><span class="text-xs sm:text-sm font-extrabold text-text-main truncate">' + escHtml(g.sender) + '</span>' + (g.isRegistered ? '<span class="px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[9px] font-extrabold shrink-0">حساب مسجل</span>' : '') + '</div><div class="text-[10px] text-text-muted">إجمالي المبالغ: <span class="font-bold text-text-main tabular-nums">' + enNum(g.totalAmount) + '</span> · المدفوع: <span class="font-bold text-emerald-500 tabular-nums">' + enNum(g.totalPaid) + '</span></div></div>';
      h += '</div>';
      h += '<span class="px-2 py-0.5 rounded-lg bg-primary/15 text-primary text-xs font-black tabular-nums shrink-0">' + enNum(g.shipments.length) + ' شحنة</span>';
      h += '</div>';


      var directNum = !!g.isRegistered && !!_formatPhoneWA(phoneVal);
      if (directNum) h += '<div class="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400 text-left" dir="ltr">' + escHtml(phoneVal) + '</div>';
      h += '<div class="flex flex-wrap gap-1.5">';
      h += '<button type="button" data-export-send-wa="' + idx + '" data-wa-mode="' + (directNum ? 'direct' : 'share') + '" class="flex-1 min-w-[140px] py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-colors ' + (g.shipments.length === 0 ? 'opacity-60' : '') + '">' + icon(directNum ? 'message-circle' : 'send', 'w-3.5 h-3.5 shrink-0') + '<span>' + (directNum ? 'تصدير وإرسال لواتساب' : 'مشاركة إلى واتساب') + '</span></button>';
      h += '</div>';
      h += '</div>';
    });
    h += '</div></div>';
    return h;
  }

  function _bindFollowerExportEvents() {
    var filteredList = _getExportFilteredShipments();
    var senderGroups = _groupShipmentsBySender(filteredList);

    var searchEl = document.querySelector('[data-export-search]');
    if (searchEl) {
      var _exT;
      searchEl.addEventListener('input', function() {
        var val = this.value;
        D.exportSearch = val;
        clearTimeout(_exT);
        _exT = setTimeout(function() {
          D._skipStatAnim = true;
          _renderDashboardMain();
          var el = document.querySelector('[data-export-search]');
          if (el) { el.focus(); el.setSelectionRange(val.length, val.length); }
        }, 220);
      });
    }

    var archBtn = document.querySelector('[data-export-archive]');
    if (archBtn) {
      archBtn.addEventListener('click', function() {
        var order = ['نشطة', 'مؤرشفة'];
        var idx = order.indexOf(D.exportArchive || 'نشطة');
        D.exportArchive = order[(idx + 1) % order.length];
        D.exportDaily = '';
        D._skipStatAnim = true;
        _renderDashboardMain();
        if ((D.exportArchive === 'مؤرشفة' || D.exportArchive === 'الكل') && typeof _ensureFollowerArchivedShipments === 'function' && !D._followerArchivedLoaded) {
          _ensureFollowerArchivedShipments().then(function() {
            if (D.repSubTab === 'export') {
              D._skipStatAnim = true;
              _renderDashboardMain();
            }
          });
        }
      });
    }

    var refBtn = document.querySelector('[data-export-refresh-phones]');
    if (refBtn) {
      refBtn.addEventListener('click', function() {
        _fetchSenderPhones(true).then(function() {
          Toast.success('تم تحديث أرقام الراسلين');
          _renderDashboardMain();
        });
      });
    }

    document.querySelectorAll('[data-export-phone]').forEach(function(inp) {
      inp.addEventListener('change', function() {
        var key = this.getAttribute('data-sender-key');
        _saveSenderPhone(key, this.value);
      });
    });

    function getGroupPhoneInputVal(idx) {
      var card = document.querySelector('[data-export-sender-card="' + idx + '"]');
      var inp = card ? card.querySelector('[data-export-phone]') : null;
      return inp ? inp.value : null;
    }

    document.querySelectorAll('[data-export-send-wa]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var idx = parseInt(this.getAttribute('data-export-send-wa'), 10);
        var g = senderGroups[idx];
        if (!g) return;
        if (this.getAttribute('data-wa-mode') === 'direct') _handleSenderExportAction(g.sender, g.shipments, 'whatsapp', null, g.registeredPhone);
        else _handleSenderExportAction(g.sender, g.shipments, 'share-wa');
      });
    });

    document.querySelectorAll('[data-export-download]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var idx = parseInt(this.getAttribute('data-export-download'), 10);
        var g = senderGroups[idx];
        if (!g) return;
        _handleSenderExportAction(g.sender, g.shipments, 'download');
      });
    });

    document.querySelectorAll('[data-export-share]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var idx = parseInt(this.getAttribute('data-export-share'), 10);
        var g = senderGroups[idx];
        if (!g) return;
        _handleSenderExportAction(g.sender, g.shipments, 'share');
      });
    });
  }
