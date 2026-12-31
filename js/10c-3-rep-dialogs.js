'use strict';

/* ================================================================
   SECTION 10c-3: REP / FOLLOWER — MAPS, CALLS & ACTION DIALOGS
   ================================================================ */

  async function _geocodeEgyptQuery(query, preferZone) {
    var q = String(query || '').trim();
    if (!q) return null;
    try {
      var pUrl = 'https://photon.komoot.io/api/?limit=4&lat=30.0444&lon=31.2357&q=' + encodeURIComponent(q);
      var res = await fetch(pUrl);
      if (res.ok) {
        var json = await res.json();
        var egHits = (json && json.features ? json.features : []).filter(function(f) {
          return f && f.properties && (f.properties.countrycode === 'EG' || f.properties.country === 'مصر' || f.properties.country === 'Egypt');
        });
        if (egHits.length) {
          var chosen = egHits[0];
          if (preferZone) {
            var zMatch = egHits.find(function(f) {
              var p = f.properties;
              var txt = [p.name, p.street, p.district, p.city, p.state].filter(Boolean).join(' ');
              return txt.indexOf(preferZone) !== -1;
            });
            if (zMatch) chosen = zMatch;
          }
          var p = chosen.properties;
          var lbl = [p.name || p.street, p.district, p.city || p.state].filter(Boolean).join('، ');
          return {
            lat: Number(chosen.geometry.coordinates[1]).toFixed(6),
            lng: Number(chosen.geometry.coordinates[0]).toFixed(6),
            label: lbl || q
          };
        }
      }
    } catch(e) {}
    try {
      var nUrl = 'https://nominatim.openstreetmap.org/search?format=json&countrycodes=eg&accept-language=ar&limit=3&q=' + encodeURIComponent(q);
      var nRes = await fetch(nUrl);
      if (nRes.ok) {
        var nJson = await nRes.json();
        if (Array.isArray(nJson) && nJson.length) {
          var nHit = nJson[0];
          if (preferZone) {
            var nz = nJson.find(function(item) { return (item.display_name || '').indexOf(preferZone) !== -1; });
            if (nz) nHit = nz;
          }
          return {
            lat: Number(nHit.lat).toFixed(6),
            lng: Number(nHit.lon).toFixed(6),
            label: (nHit.display_name || q).split(',').slice(0, 3).join('، ')
          };
        }
      }
    } catch(e) {}
    return null;
  }

  async function _geocodeEgyptCandidates(candidates, preferZone) {
    for (var i = 0; i < candidates.length; i++) {
      var c = String(candidates[i] || '').trim();
      if (!c) continue;
      var hit = await _geocodeEgyptQuery(c, preferZone);
      if (hit) return hit;
    }
    return null;
  }

  function _showMapOptionsDialog(shipment) {
    var parsed = _parseEgyptianAddress(shipment['الزون'], shipment['العنوان']);
    var content = '<div class="text-right space-y-3 max-h-[75vh] overflow-y-auto pr-0.5">';
    content += '<div class="p-2.5 rounded-xl bg-bg-main border border-border-subtle text-xs leading-relaxed">';
    content += '<span class="text-[10px] font-bold text-text-muted block mb-0.5">العنوان الأصلي</span>';
    content += '<span class="text-primary font-bold">' + escHtml(parsed.rawZone || '') + '</span>' + (parsed.rawAddr ? ' — <span class="text-text-main">' + escHtml(parsed.rawAddr) + '</span>' : '');
    content += '</div>';

    content += '<div id="map-geo-result" class="p-2.5 rounded-xl border border-border-subtle bg-bg-main text-xs">';
    if (parsed.isExact) {
      content += '<div class="flex items-center justify-between gap-2 mb-2"><span class="font-bold text-emerald-500 flex items-center gap-1.5">' + icon('check-circle', 'w-4 h-4') + ' إحداثيات دقيقة جاهزة</span><span class="text-[11px] font-mono text-text-muted">' + escHtml(parsed.primaryQuery) + '</span></div>';
      content += '<a href="' + escHtml(parsed.dirUrl) + '" target="_blank" rel="noopener noreferrer" class="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors no-underline">' + icon('navigation', 'w-4 h-4') + ' فتح الاتجاه المباشر بالإحداثيات</a>';
    } else {
      content += '<div class="flex items-center gap-2 text-text-muted"><div class="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-primary shrink-0"></div><span>جاري تحويل العنوان إلى إحداثيات GPS...</span></div>';
    }
    content += '</div>';

    content += '<div>';
    content += '<label class="text-[11px] font-bold text-text-muted block mb-1">نص البحث المعدل (يمكنك التعديل قبل الفتح)</label>';
    content += '<div class="flex gap-1.5">';
    content += '<input type="text" data-map-custom-query value="' + escHtml(parsed.primaryQuery || parsed.rawAddr) + '" class="flex-1 min-w-0 bg-bg-main text-text-main border border-border-strong rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary" />';
    content += '<button type="button" data-map-lookup class="shrink-0 px-3 py-2 rounded-xl border border-primary/40 bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold cursor-pointer transition-colors" title="تحديث الإحداثيات لهذا النص">' + icon('target', 'w-4 h-4') + '</button>';
    content += '</div></div>';

    var qInit = encodeURIComponent(parsed.primaryQuery || parsed.rawAddr);
    content += '<div class="grid grid-cols-1 gap-2">';
    content += '<a data-map-link-search href="https://www.google.com/maps/search/?api=1&query=' + qInit + '" target="_blank" rel="noopener noreferrer" class="w-full py-2.5 px-3 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors no-underline">' + icon('search', 'w-4 h-4') + ' بحث في خرائط جوجل (الأكثر دقة للأسماء)</a>';
    content += '<div class="grid grid-cols-2 gap-2">';
    content += '<a data-map-link-dir href="https://www.google.com/maps/dir/?api=1&destination=' + qInit + '&travelmode=driving" target="_blank" rel="noopener noreferrer" class="py-2.5 px-2.5 rounded-xl border border-border-strong bg-bg-main hover:border-primary/50 text-text-main font-bold text-xs flex items-center justify-center gap-1.5 transition-colors no-underline">' + icon('navigation', 'w-3.5 h-3.5 text-primary') + ' اتجاه مباشر</a>';
    content += '<a data-map-link-waze href="https://waze.com/ul?q=' + qInit + '&navigate=yes" target="_blank" rel="noopener noreferrer" class="py-2.5 px-2.5 rounded-xl border border-border-strong bg-bg-main hover:border-sky-500/50 text-text-main font-bold text-xs flex items-center justify-center gap-1.5 transition-colors no-underline">' + icon('map-pin', 'w-3.5 h-3.5 text-sky-500') + ' تطبيق Waze</a>';
    content += '</div></div>';

    if (parsed.landmarkQuery || (parsed.zoneQuery && parsed.zoneQuery !== parsed.primaryQuery)) {
      content += '<div class="pt-2 border-t border-border-subtle space-y-1.5">';
      content += '<span class="text-[11px] font-bold text-text-muted block">بدائل سريعة إذا تعذر العثور على الشارع:</span>';
      if (parsed.landmarkQuery) {
        content += '<a href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(parsed.landmarkQuery) + '" target="_blank" rel="noopener noreferrer" class="w-full py-2 px-3 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold text-xs flex items-center justify-between gap-2 transition-colors no-underline"><span class="truncate">المعلم القريب: ' + escHtml(parsed.landmarkQuery) + '</span>' + icon('navigation', 'w-3.5 h-3.5 shrink-0') + '</a>';
      }
      if (parsed.zoneQuery && parsed.zoneQuery !== parsed.primaryQuery) {
        content += '<a href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(parsed.zoneQuery) + '" target="_blank" rel="noopener noreferrer" class="w-full py-2 px-3 rounded-xl border border-border-subtle bg-bg-main hover:border-border-strong text-text-main font-bold text-xs flex items-center justify-between gap-2 transition-colors no-underline"><span class="truncate">الزون فقط: ' + escHtml(parsed.zoneQuery) + '</span>' + icon('map-pin', 'w-3.5 h-3.5 shrink-0 text-text-muted') + '</a>';
      }
      content += '</div>';
    }
    content += '</div>';

    _showDialog('توجيه الخريطة وتحويل العنوان', content);

    var inp = document.querySelector('[data-map-custom-query]');
    var lSearch = document.querySelector('[data-map-link-search]');
    var lDir = document.querySelector('[data-map-link-dir]');
    var lWaze = document.querySelector('[data-map-link-waze]');
    function syncCustomLinks() {
      if (!inp) return;
      var v = inp.value.trim();
      var enc = encodeURIComponent(v);
      if (lSearch) lSearch.href = 'https://www.google.com/maps/search/?api=1&query=' + enc;
      if (lDir) lDir.href = 'https://www.google.com/maps/dir/?api=1&destination=' + enc + '&travelmode=driving';
      if (lWaze) lWaze.href = 'https://waze.com/ul?q=' + enc + '&navigate=yes';
    }
    if (inp) inp.addEventListener('input', syncCustomLinks);

    async function runGeoLookup(cands) {
      var box = document.getElementById('map-geo-result');
      if (!box) return;
      box.innerHTML = '<div class="flex items-center gap-2 text-text-muted"><div class="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-primary shrink-0"></div><span>جاري تحويل العنوان إلى إحداثيات GPS...</span></div>';
      var hit = await _geocodeEgyptCandidates(cands, parsed.cleanZone);
      var stillBox = document.getElementById('map-geo-result');
      if (!stillBox) return;
      if (hit) {
        var coordsStr = hit.lat + ',' + hit.lng;
        var exactDir = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(coordsStr) + '&travelmode=driving';
        stillBox.innerHTML =
          '<div class="space-y-2">' +
            '<div class="flex items-start justify-between gap-2">' +
              '<span class="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">' + icon('check-circle', 'w-4 h-4 shrink-0') + ' ' + escHtml(hit.label) + '</span>' +
              '<span class="text-[10px] font-mono text-text-muted shrink-0" dir="ltr">' + escHtml(coordsStr) + '</span>' +
            '</div>' +
            '<a href="' + escHtml(exactDir) + '" target="_blank" rel="noopener noreferrer" class="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors no-underline">' + icon('navigation', 'w-4 h-4') + ' فتح الاتجاه المباشر بالإحداثيات (دقيق)</a>' +
          '</div>';
      } else {
        stillBox.innerHTML = '<div class="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-semibold">' + icon('alert-triangle', 'w-4 h-4 shrink-0') + '<span>لم تتوفر إحداثيات تلقائية — استخدم زر «بحث في خرائط جوجل» أو Waze بالأسفل.</span></div>';
      }
    }

    var lookupBtn = document.querySelector('[data-map-lookup]');
    if (lookupBtn && inp) {
      lookupBtn.addEventListener('click', function() {
        var val = inp.value.trim();
        if (val) runGeoLookup([val.replace(/،?\s*,?\s*مصر\s*$/i, ''), val]);
      });
    }

    if (!parsed.isExact) {
      runGeoLookup([parsed.searchBase, parsed.primaryQuery, parsed.landmarkBase, parsed.cleanZone]);
    }
  }

  function _handleCall(shipment) {
    var phones = _extractPhones(shipment);
    if (!phones.length) { Toast.error('لا يوجد رقم هاتف صالح لهذه الشحنة'); return; }
    var content = '<div class="grid grid-cols-1 gap-2">';
    phones.forEach(function(p, i) {
      var cls = i === 0 ? 'border-emerald-400 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20' : 'border-sky-400 bg-sky-500/10 text-sky-600 dark:text-sky-400 hover:bg-sky-500/20';
      content += '<a href="' + escHtml('tel:' + _formatPhoneCall(p)) + '" data-call-pick-phone="' + escHtml(p) + '" class="block p-4 rounded-xl border-2 text-center font-bold text-lg no-underline cursor-pointer transition-colors ' + cls + '">' + icon('phone', 'w-4 h-4 inline ml-2') + '<span dir="ltr">' + escHtml(p) + '</span></a>';
    });
    content += '</div>';
    _showDialog('اختر رقم للاتصال', content);
    document.querySelectorAll('[data-call-pick-phone]').forEach(function(link) {
      link.addEventListener('click', function() {
        var ph = this.getAttribute('data-call-pick-phone');
        setTimeout(_closeDialog, 120);
        if (window.CallTracker) CallTracker.logAttempt(shipment, ph, 'call');
      });
    });
  }

  function _handleWA(shipment) {
    var phones = _extractPhones(shipment);
    if (!phones.length) { Toast.error('لا يوجد رقم هاتف صالح لهذه الشحنة'); return; }
    _showWADialog(shipment, phones);
  }

  function _showWADialog(shipment, phonesList) {
    var phones = phonesList || _extractPhones(shipment);
    if (!phones.length) { Toast.error('لا يوجد رقم هاتف صالح لهذه الشحنة'); return; }
    var content = '<div class="grid grid-cols-1 gap-2">';
    phones.forEach(function(p, i) {
      var cls = i === 0 ? 'border-emerald-400 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20' : 'border-purple-400 bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-500/20';
      content += '<a href="' + escHtml(_buildWAUrl(p, shipment)) + '" target="_blank" rel="noopener noreferrer" data-wa-pick-phone="' + escHtml(p) + '" class="block p-4 rounded-xl border-2 text-center font-bold text-lg no-underline cursor-pointer transition-colors ' + cls + '">' + icon('message-circle', 'w-4 h-4 inline ml-2') + '<span dir="ltr">' + escHtml(p) + '</span></a>';
    });
    content += '</div>';
    _showDialog('اختر رقم لإرسال الواتساب', content);
    document.querySelectorAll('[data-wa-pick-phone]').forEach(function(link) {
      link.addEventListener('click', function() {
        var ph = this.getAttribute('data-wa-pick-phone');
        setTimeout(_closeDialog, 120);
        if (window.CallTracker) CallTracker.logAttempt(shipment, ph, 'whatsapp');
      });
    });
  }

  function _showPostponeDialog(shipment) {
    if (_isArchived(shipment)) { Toast.error('لا يمكن تعديل شحنة مؤرشفة'); return; }
    var reasons = ['مؤجل غداً', 'مؤجل الأحد أو الاثنين', 'مؤجل الاربع أو الخميس أو الجمعه'];
    var colors = ['border-amber-400 bg-amber-500/10 text-amber-600 dark:text-amber-400', 'border-orange-400 bg-orange-500/10 text-orange-600 dark:text-orange-400', 'border-yellow-400 bg-yellow-500/10 text-yellow-600 dark:text-yellow-400'];
    var content = '<div class="grid grid-cols-1 gap-2" id="pd-reasons-list">';
    reasons.forEach(function(r, i) {
      content += '<button data-postpone-reason="' + escHtml(r) + '" class="p-3 rounded-xl border-2 cursor-pointer text-center font-bold text-sm transition-colors hover:bg-opacity-20 ' + colors[i] + '">⏰ ' + escHtml(r) + '</button>';
    });
    content += '<button data-postpone-other class="p-3 rounded-xl border-2 cursor-pointer text-center font-bold text-sm transition-colors border-slate-400 bg-slate-500/10 text-slate-600 dark:text-slate-400 hover:bg-opacity-20">✏️ سبب آخر</button>';
    content += '</div>';
    content += '<div id="pd-other-box" class="hidden mt-3 text-right">';
    content += '<label class="text-sm font-bold text-text-muted mb-1 block">اكتب السبب</label>';
    content += '<textarea data-postpone-other-text rows="3" class="w-full p-2.5 rounded-xl border border-border-strong bg-bg-main text-text-main text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-400" placeholder="اكتب سبب التأجيل هنا..."></textarea>';
    content += '<button data-postpone-other-confirm class="w-full mt-2 bg-amber-600 hover:bg-amber-700 text-white font-bold py-2.5 rounded-xl text-sm cursor-pointer transition-colors">تأكيد</button>';
    content += '</div>';
    _showDialog('اختر سبب التأجيل', content);

    document.querySelectorAll('[data-postpone-reason]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var reason = this.getAttribute('data-postpone-reason');
        _closeDialog();
        _updateStatus(shipment, 'مؤجل', { 'سبب الحالة': reason });
      });
    });

    var otherBtn = document.querySelector('[data-postpone-other]');
    var otherBox = document.getElementById('pd-other-box');
    var reasonsList = document.getElementById('pd-reasons-list');
    if (otherBtn) {
      otherBtn.addEventListener('click', function() {
        reasonsList.classList.add('hidden');
        otherBox.classList.remove('hidden');
        var textEl = document.querySelector('[data-postpone-other-text]');
        if (textEl) textEl.focus();
      });
    }
    var confirmOtherBtn = document.querySelector('[data-postpone-other-confirm]');
    if (confirmOtherBtn) {
      confirmOtherBtn.addEventListener('click', function() {
        var textEl = document.querySelector('[data-postpone-other-text]');
        var reason = textEl ? textEl.value.trim() : '';
        if (!reason) { Toast.error('يرجى كتابة السبب'); return; }
        _closeDialog();
        _updateStatus(shipment, 'مؤجل', { 'سبب الحالة': reason });
      });
    }
  }

  function _showRejectDialog(shipment) {
    if (_isArchived(shipment)) { Toast.error('لا يمكن تعديل شحنة مؤرشفة'); return; }
    var reasons = ['العميل طلب الالغاء', 'العميل مسافر', 'المنطقه خارج نطاق التوصيل', 'العنوان غير صحيح', 'المنتج غير مطابق', 'المنتج تالف', 'تهرب بعد التنسيق', 'رقم الموبيل او الواتساب غير صحيح'];
    var colors = ['border-pink-400 bg-pink-500/10 text-pink-600 dark:text-pink-400', 'border-orange-400 bg-orange-500/10 text-orange-600 dark:text-orange-400', 'border-amber-400 bg-amber-500/10 text-amber-600 dark:text-amber-400', 'border-sky-400 bg-sky-500/10 text-sky-600 dark:text-sky-400', 'border-purple-400 bg-purple-500/10 text-purple-600 dark:text-purple-400', 'border-rose-400 bg-rose-500/10 text-rose-600 dark:text-rose-400', 'border-teal-400 bg-teal-500/10 text-teal-600 dark:text-teal-400', 'border-yellow-400 bg-yellow-500/10 text-yellow-600 dark:text-yellow-400'];
    var content = '<div class="grid grid-cols-1 gap-1.5" id="pr-reasons-list">';
    reasons.forEach(function(r, i) {
      content += '<button data-reject-reason="' + escHtml(r) + '" class="p-2.5 rounded-xl border-2 cursor-pointer text-center font-bold text-sm transition-colors hover:bg-opacity-20 ' + colors[i] + '">❌ ' + escHtml(r) + '</button>';
    });
    content += '<button data-reject-other class="p-2.5 rounded-xl border-2 cursor-pointer text-center font-bold text-sm transition-colors border-slate-400 bg-slate-500/10 text-slate-600 dark:text-slate-400 hover:bg-opacity-20">✏️ سبب آخر</button>';
    content += '</div>';
    content += '<div id="pr-other-box" class="hidden mt-3 text-right">';
    content += '<label class="text-sm font-bold text-text-muted mb-1 block">اكتب السبب</label>';
    content += '<textarea data-reject-other-text rows="3" class="w-full p-2.5 rounded-xl border border-border-strong bg-bg-main text-text-main text-sm font-bold focus:outline-none focus:ring-2 focus:ring-rose-400" placeholder="اكتب سبب الرفض هنا..."></textarea>';
    content += '<button data-reject-other-confirm class="w-full mt-2 bg-rose-600 hover:bg-rose-700 text-white font-bold py-2.5 rounded-xl text-sm cursor-pointer transition-colors">تأكيد</button>';
    content += '</div>';
    _showDialog('اختر سبب الرفض', content);

    document.querySelectorAll('[data-reject-reason]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var reason = this.getAttribute('data-reject-reason');
        _closeDialog();
        _updateStatus(shipment, 'الغاء', { 'سبب الحالة': reason });
      });
    });

    var otherBtn = document.querySelector('[data-reject-other]');
    var otherBox = document.getElementById('pr-other-box');
    var reasonsList = document.getElementById('pr-reasons-list');
    if (otherBtn) {
      otherBtn.addEventListener('click', function() {
        reasonsList.classList.add('hidden');
        otherBox.classList.remove('hidden');
        var textEl = document.querySelector('[data-reject-other-text]');
        if (textEl) textEl.focus();
      });
    }
    var confirmOtherBtn = document.querySelector('[data-reject-other-confirm]');
    if (confirmOtherBtn) {
      confirmOtherBtn.addEventListener('click', function() {
        var textEl = document.querySelector('[data-reject-other-text]');
        var reason = textEl ? textEl.value.trim() : '';
        if (!reason) { Toast.error('يرجى كتابة السبب'); return; }
        _closeDialog();
        _updateStatus(shipment, 'الغاء', { 'سبب الحالة': reason });
      });
    }
  }

  var _peMode = 'تعديل سعر';

  function _showPriceEditDialog(shipment, opts) {
    if (_isArchived(shipment)) { Toast.error('لا يمكن تعديل شحنة مؤرشفة'); return; }
    opts = opts || {};
    _peMode = (opts.initialMode === 'شحن' || opts.initialMode === 'تعديل سعر') ? opts.initialMode : 'تعديل سعر';
    var _curSt = normalizeStatusName(shipment['الحالة']);
    var _peInitial = opts.initialPrice !== undefined && opts.initialPrice !== null
      ? String(opts.initialPrice)
      : (((_curSt === 'تعديل سعر' || _curSt === 'شحن') && shipment['المدفوع'] != null) ? String(shipment['المدفوع']) : '');
    var _peReasonInit = opts.initialReason !== undefined && opts.initialReason !== null
      ? String(opts.initialReason)
      : String(shipment['سبب الحالة'] || '').trim();
    var _codeLbl = String(shipment['كود الشحنة'] || '').trim();
    var _custLbl = String(shipment['اسم العميل'] || '').trim();
    var content = '';
    if (_codeLbl || _custLbl) {
      content += '<div class="mb-3 p-2.5 rounded-xl bg-bg-main border border-border-subtle text-right text-xs font-bold text-text-muted">';
      if (_custLbl) content += '<span class="text-text-main">' + escHtml(_custLbl) + '</span>';
      if (_codeLbl) content += (_custLbl ? ' • ' : '') + '<span class="tabular-nums">' + escHtml(_codeLbl) + '</span>';
      content += '</div>';
    }
    content += '<div class="flex gap-2 mb-3">';
    content += '<button type="button" data-pe-mode="تعديل سعر" class="flex-1 p-3 rounded-xl border-2 cursor-pointer text-center font-bold text-sm transition-colors ' + (_peMode === 'تعديل سعر' ? 'border-purple-400 bg-purple-500/20 text-purple-600 dark:text-purple-400' : 'border-purple-400/30 bg-purple-500/5 text-purple-500/70') + '">💰 ' + getStatusLabel('تعديل سعر') + '</button>';
    content += '<button type="button" data-pe-mode="شحن" class="flex-1 p-3 rounded-xl border-2 cursor-pointer text-center font-bold text-sm transition-colors ' + (_peMode === 'شحن' ? 'border-sky-400 bg-sky-500/20 text-sky-600 dark:text-sky-400' : 'border-sky-400/30 bg-sky-500/5 text-sky-500/70') + '">🚚 ' + getStatusLabel('شحن') + '</button>';
    content += '</div>';
    content += '<div class="text-right"><label class="text-sm font-bold text-text-muted mb-1 block">السعر الجديد <span class="text-red-500">*</span></label>';
    content += '<input type="number" data-pe-price class="w-full p-2.5 rounded-xl border border-border-strong bg-bg-main text-text-main text-sm font-bold focus:outline-none focus:ring-2 focus:ring-purple-400" placeholder="أدخل السعر الجديد" inputmode="decimal" value="' + escHtml(_peInitial) + '" />';
    content += '<p class="text-[11px] text-text-muted mt-1">يمكن كتابة 0 إذا كان العميل قد دفع مسبقًا.</p></div>';
    content += '<div class="text-right mt-3"><label class="text-sm font-bold text-text-muted mb-1 block">سبب الحالة <span class="text-text-muted font-normal">(اختياري)</span></label>';
    content += '<textarea data-pe-reason rows="2" class="w-full p-2.5 rounded-xl border border-border-strong bg-bg-main text-text-main text-sm focus:outline-none focus:ring-2 focus:ring-purple-400" placeholder="مثال: العميل دفع مسبقًا">' + escHtml(_peReasonInit) + '</textarea></div>';
    content += '<div class="flex gap-2 mt-4">';
    content += '<button type="button" data-pe-cancel class="flex-1 bg-bg-main border border-border-strong text-text-muted font-bold py-2.5 rounded-xl text-sm cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors">الغاء</button>';
    content += '<button type="button" data-pe-confirm class="flex-1 bg-purple-600 hover:bg-purple-700 text-white font-bold py-2.5 rounded-xl text-sm cursor-pointer transition-colors">تحديث</button>';
    content += '</div>';
    _showDialog('تحديث الحالة', content);

    setTimeout(function() {
      var pi = document.querySelector('[data-pe-price]');
      if (pi) { pi.focus(); pi.select && pi.select(); }
    }, 30);

    document.querySelectorAll('[data-pe-mode]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        _peMode = this.getAttribute('data-pe-mode');
        document.querySelectorAll('[data-pe-mode]').forEach(function(b) {
          var mode = b.getAttribute('data-pe-mode');
          var isActive = mode === _peMode;
          b.className = 'flex-1 p-3 rounded-xl border-2 cursor-pointer text-center font-bold text-sm transition-colors ' + (isActive
            ? (mode === 'تعديل سعر' ? 'border-purple-400 bg-purple-500/20 text-purple-600 dark:text-purple-400' : 'border-sky-400 bg-sky-500/20 text-sky-600 dark:text-sky-400')
            : (mode === 'تعديل سعر' ? 'border-purple-400/30 bg-purple-500/5 text-purple-500/70' : 'border-sky-400/30 bg-sky-500/5 text-sky-500/70'));
        });
      });
    });
    document.querySelector('[data-pe-cancel]') && document.querySelector('[data-pe-cancel]').addEventListener('click', function() {
      if (typeof opts.onCancel === 'function') opts.onCancel();
      else _closeDialog();
    });
    document.querySelector('[data-pe-confirm]') && document.querySelector('[data-pe-confirm]').addEventListener('click', function() {
      var priceEl = document.querySelector('[data-pe-price]');
      var priceRaw = priceEl ? enNum(priceEl.value).trim() : '';
      var priceNum = Number(priceRaw);
      if (priceRaw === '' || !isFinite(priceNum) || priceNum < 0) {
        Toast.error('يرجى إدخال السعر الجديد (يُقبل 0)');
        if (priceEl) { priceEl.focus(); priceEl.select && priceEl.select(); }
        return;
      }
      var reasonEl = document.querySelector('[data-pe-reason]');
      var reasonTxt = reasonEl ? reasonEl.value.trim() : '';
      if (typeof opts.onConfirm === 'function') {
        _closeDialog();
        opts.onConfirm({ status: _peMode, price: priceRaw, reason: reasonTxt });
        return;
      }
      var extra = { 'المدفوع': priceRaw, 'سبب الحالة': reasonTxt };
      _closeDialog();
      _updateStatus(shipment, _peMode, extra);
    });
  }

  /* ---- Admin shipments tab: three-dot menu + full shipment edit ---- */
  var _ADMIN_EDIT_FIELDS = [
    { key: 'اسم العميل', label: 'اسم العميل', type: 'text' },
    { key: 'العنوان', label: 'العنوان', type: 'text' },
    { key: 'الزون', label: 'الزون', type: 'text' },
    { key: 'المنتج', label: 'المنتج', type: 'text' },
    { key: 'الهاتف', label: 'الهاتف', type: 'tel', dir: 'ltr' },
    { key: 'هاتف بديل', label: 'هاتف بديل', type: 'tel', dir: 'ltr' },
    { key: 'المبلغ', label: 'المبلغ', type: 'number' },
    { key: 'الراسل', label: 'الراسل', type: 'text' },
    { key: 'المندوب', label: 'المندوب', type: 'select' },
    { key: 'الحالة', label: 'الحالة', type: 'select' }
  ];

  function _showAdminShipmentMenu(shipment) {
    var content = '<div class="flex flex-col gap-2">';
    content += '<button type="button" data-asm-copy class="w-full py-2.5 px-3 rounded-xl border border-border-strong bg-bg-main text-text-main font-bold text-sm cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors flex items-center justify-center gap-2">' + icon('copy', 'w-4 h-4') + '<span>نسخ تفاصيل الشحنة</span></button>';
    content += '<button type="button" data-asm-edit class="w-full py-2.5 px-3 rounded-xl border border-primary/40 bg-primary/10 text-primary font-bold text-sm cursor-pointer hover:bg-primary/15 transition-colors flex items-center justify-center gap-2">' + icon('file-text', 'w-4 h-4') + '<span>تعديل الشحنة</span></button>';
    content += '</div>';
    _showDialog('الإجراءات', content);
    var copyBtn = document.querySelector('[data-asm-copy]');
    var editBtn = document.querySelector('[data-asm-edit]');
    if (copyBtn) copyBtn.addEventListener('click', function() { _closeDialog(); _copyDetails(shipment); });
    if (editBtn) editBtn.addEventListener('click', function() { _showAdminEditDialog(shipment); });
  }

  /* Unified status list (internal DB keys, displayed via getStatusLabel) */
  var _ASM_STATUS_LIST = ['تم', 'تعديل سعر', 'شحن', 'مؤجل', 'الغاء', 'قيد التوصيل'];
  function _asmWithCurrent(list, cur) {
    var out = list.slice();
    if (cur && out.indexOf(cur) === -1) out.unshift(cur);
    return out;
  }
  function _asmGetRepAccountNames() {
    var names = [];
    (D.usersList || []).forEach(function(u) {
      if (u && u.role === 'rep' && u.username) {
        var nm = String(u.username).trim();
        if (nm && names.indexOf(nm) === -1) names.push(nm);
      }
    });
    names.sort(function(a, b) { return a.localeCompare(b, 'ar'); });
    return names;
  }
  var _ASM_SELECT_OPTIONS = {
    'الحالة': function(cur) {
      return _asmWithCurrent(_ASM_STATUS_LIST, cur).map(function(v) { return { value: v, label: getStatusLabel(v) }; });
    },
    'المندوب': function(cur) {
      var names = _asmGetRepAccountNames();
      return [{ value: '', label: '— بدون مندوب —' }].concat(_asmWithCurrent(names, cur).map(function(v) { return { value: v, label: v }; }));
    }
  };

  function _showAdminEditDialog(shipment, draft) {
    if (!(Auth.user && _isAdm(Auth.user))) { Toast.error('التعديل للمدير فقط'); return; }
    if (_isArchived(shipment)) { Toast.error('لا يمكن تعديل شحنة مؤرشفة'); return; }

    var state = {
      rep: (draft && draft['المندوب'] !== undefined) ? String(draft['المندوب'] || '') : String(shipment['المندوب'] || '').trim(),
      status: normalizeStatusName((draft && draft['الحالة'] !== undefined) ? draft['الحالة'] : shipment['الحالة']),
      paid: (draft && draft['المدفوع'] !== undefined) ? String(draft['المدفوع'] == null ? '' : draft['المدفوع']) : (shipment['المدفوع'] == null ? '' : String(shipment['المدفوع'])),
      reason: (draft && draft['سبب الحالة'] !== undefined) ? String(draft['سبب الحالة'] || '') : String(shipment['سبب الحالة'] || '').trim(),
      priceConfirmed: !!(draft && draft._priceConfirmed)
    };

    var content = '<div class="space-y-2.5"><div style="max-height:58vh" class="overflow-y-auto overscroll-contain space-y-2.5 pl-1">';
    _ADMIN_EDIT_FIELDS.forEach(function(f) {
      var rawVal = (draft && draft[f.key] !== undefined) ? draft[f.key] : shipment[f.key];
      var val = rawVal == null ? '' : String(rawVal);
      if (f.key === 'الحالة') val = state.status;
      if (f.key === 'المندوب') val = state.rep;
      var cls = 'w-full p-2.5 rounded-xl border border-border-strong bg-bg-main text-text-main text-sm focus:outline-none focus:ring-2 focus:ring-primary' + (f.dir === 'ltr' ? ' text-right' : '');
      content += '<div class="text-right"><label class="text-xs font-bold text-text-muted mb-1 block">' + f.label + '</label>';
      if (f.type === 'select' && _ASM_SELECT_OPTIONS[f.key]) {
        var opts = _ASM_SELECT_OPTIONS[f.key](val);
        var csId = f.key === 'المندوب' ? 'asm-rep-select' : 'asm-status-select';
        content += _renderCustomSelect({
          id: csId,
          label: f.label,
          iconName: f.key === 'المندوب' ? 'user' : 'tag',
          value: val,
          variant: 'field',
          searchable: f.key === 'المندوب',
          searchPlaceholder: 'ابحث عن المندوب...',
          options: opts
        });
        if (f.key === 'الحالة' && needsPriceAndReason(state.status)) {
          content += '<div class="mt-2 p-2.5 rounded-xl border border-purple-400/30 bg-purple-500/5 flex items-center justify-between gap-2">';
          content += '<div class="min-w-0 text-right text-[11px] font-bold text-text-muted space-y-0.5">';
          content += '<div>السعر الجديد: <span class="text-text-main tabular-nums">' + (state.paid !== '' ? escHtml(enNum(state.paid)) : 'لم يُحدد') + '</span></div>';
          if (state.reason) content += '<div class="truncate">سبب الحالة: <span class="text-text-main">' + escHtml(state.reason) + '</span></div>';
          content += '</div>';
          content += '<button type="button" data-asm-edit-price class="shrink-0 px-2.5 py-1.5 rounded-lg border border-purple-400/40 bg-purple-500/10 text-purple-600 dark:text-purple-400 text-[11px] font-bold cursor-pointer hover:bg-purple-500/20 transition-colors">تعديل السعر/السبب</button>';
          content += '</div>';
        }
        content += '</div>';
      } else {
        var dirAttr = f.dir ? ' dir="' + f.dir + '"' : '';
        var modeAttr = f.type === 'number' ? ' inputmode="decimal"' : '';
        content += '<input type="' + f.type + '"' + dirAttr + modeAttr + ' data-asm-field="' + escHtml(f.key) + '" value="' + escHtml(val) + '" class="' + cls + '" /></div>';
      }
    });
    content += '</div>';
    content += '<div class="flex gap-2 mt-4">';
    content += '<button type="button" data-asm-cancel class="flex-1 bg-bg-main border border-border-strong text-text-muted font-bold py-2.5 rounded-xl text-sm cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors">الغاء</button>';
    content += '<button type="button" data-asm-save class="flex-1 bg-primary hover:opacity-90 text-white font-bold py-2.5 rounded-xl text-sm cursor-pointer transition-colors">حفظ</button>';
    content += '</div></div>';
    _showDialog('تعديل الشحنة', content);

    function readDraft() {
      var p = {};
      document.querySelectorAll('[data-asm-field]').forEach(function(el) {
        p[el.getAttribute('data-asm-field')] = el.value.trim();
      });
      p['المندوب'] = state.rep;
      p['الحالة'] = state.status;
      p['المدفوع'] = state.paid;
      p['سبب الحالة'] = state.reason;
      if (state.priceConfirmed) p._priceConfirmed = true;
      return p;
    }

    function openPriceModal(chosenStatus, onDoneCancel) {
      var curDraft = readDraft();
      var prevStatus = state.status;
      curDraft['الحالة'] = chosenStatus;
      _showPriceEditDialog(shipment, {
        initialMode: chosenStatus,
        initialPrice: curDraft['المدفوع'],
        initialReason: curDraft['سبب الحالة'],
        onConfirm: function(res) {
          curDraft['الحالة'] = res.status;
          curDraft['المدفوع'] = res.price;
          curDraft['سبب الحالة'] = res.reason;
          curDraft._priceConfirmed = true;
          if (typeof onDoneCancel === 'function') onDoneCancel(true, curDraft);
          else _showAdminEditDialog(shipment, curDraft);
        },
        onCancel: function() {
          curDraft['الحالة'] = prevStatus;
          if (typeof onDoneCancel === 'function') onDoneCancel(false, curDraft);
          else _showAdminEditDialog(shipment, curDraft);
        }
      });
    }

    _bindCustomSelects({
      'asm-rep-select': function(val) {
        state.rep = String(val || '');
        var curDraft = readDraft();
        _showAdminEditDialog(shipment, curDraft);
      },
      'asm-status-select': function(val) {
        var chosen = normalizeStatusName(val);
        if (needsPriceAndReason(chosen)) {
          openPriceModal(chosen);
          return;
        }
        state.status = chosen;
        state.priceConfirmed = false;
        var curDraft = readDraft();
        _showAdminEditDialog(shipment, curDraft);
      }
    });

    // If rep accounts aren't loaded yet, fetch them silently and refresh the dropdown options
    if (!_asmGetRepAccountNames().length && typeof _fetchUsers === 'function' && !(Auth.user && Auth.user.id === 'demo-rep')) {
      _fetchUsers(true).then(function() {
        var trigger = document.querySelector('[data-cs-trigger="asm-rep-select"]');
        if (trigger && _asmGetRepAccountNames().length) {
          _showAdminEditDialog(shipment, readDraft());
        }
      }).catch(function() {});
    }

    var editPriceBtn = document.querySelector('[data-asm-edit-price]');
    if (editPriceBtn) {
      editPriceBtn.addEventListener('click', function() {
        openPriceModal(state.status);
      });
    }

    async function persistAdminEdit(payload, saveBtn) {
      delete payload._priceConfirmed;
      if (payload['المدفوع'] === '') payload['المدفوع'] = null;
      if (saveBtn) saveBtn.disabled = true;
      try {
        if (Auth.user && Auth.user.id === 'demo-rep') {
          var list = JSON.parse(localStorage.getItem('demo_shipments') || '[]');
          var idx = list.findIndex(function(s) { return String(s.id || s.m) === String(shipment.id || shipment.m); });
          if (idx !== -1) { Object.assign(list[idx], payload); localStorage.setItem('demo_shipments', JSON.stringify(list)); }
        } else {
          var tables = getTableNames();
          var result = shipment.id
            ? await supabaseClient.from(tables.invoices).update(payload).eq('id', shipment.id)
            : await supabaseClient.from(tables.invoices).update(payload).eq('m', shipment.m);
          if (result.error) { if (window.QQQSessionExpired) QQQSessionExpired(result.error); throw result.error; }
        }
        Object.assign(shipment, payload);
        _closeDialog();
        Toast.success('تم حفظ تعديلات الشحنة');
        _rerenderDashboard();
      } catch (e) {
        if (saveBtn) saveBtn.disabled = false;
        Toast.error('فشل حفظ التعديل');
      }
    }

    var cancel = document.querySelector('[data-asm-cancel]');
    var save = document.querySelector('[data-asm-save]');
    if (cancel) cancel.addEventListener('click', _closeDialog);
    if (save) save.addEventListener('click', async function() {
      var draftData = readDraft();
      if (!draftData['اسم العميل']) { Toast.error('اسم العميل مطلوب'); return; }
      var payload = {
        'اسم العميل': draftData['اسم العميل'],
        'العنوان': draftData['العنوان'],
        'الزون': draftData['الزون'],
        'المنتج': draftData['المنتج'],
        'الهاتف': draftData['الهاتف'],
        'هاتف بديل': draftData['هاتف بديل'],
        'المبلغ': draftData['المبلغ'],
        'الراسل': draftData['الراسل'],
        'المندوب': draftData['المندوب'],
        'الحالة': normalizeStatusName(draftData['الحالة'])
      };
      var _oldSt = normalizeStatusName(shipment['الحالة']);
      var _newSt = payload['الحالة'];
      if (_newSt !== _oldSt || needsPriceAndReason(_newSt) || draftData._priceConfirmed) {
        var _origPaid = shipment['المدفوع'] == null ? '' : String(shipment['المدفوع']);
        var _typedPaid = draftData['المدفوع'] || '';
        var _keepPrev = (_oldSt === 'تعديل سعر' || _oldSt === 'شحن' || draftData._priceConfirmed);
        var _usable = _typedPaid !== '' && (_typedPaid !== _origPaid || _keepPrev);
        var _res = resolvePaidForStatus(_oldSt, _newSt, payload['المبلغ'], _origPaid, _usable ? _typedPaid : '');
        if (_res.needsPrice) {
          openPriceModal(_newSt, function(confirmed, nextDraft) {
            if (confirmed) {
              payload['الحالة'] = nextDraft['الحالة'];
              payload['المدفوع'] = nextDraft['المدفوع'];
              payload['سبب الحالة'] = nextDraft['سبب الحالة'];
              persistAdminEdit(payload, null);
            } else {
              _showAdminEditDialog(shipment, nextDraft);
            }
          });
          return;
        }
        if (_res.paid !== undefined) payload['المدفوع'] = _res.paid;
        if (draftData._priceConfirmed) payload['سبب الحالة'] = draftData['سبب الحالة'];
      }
      await persistAdminEdit(payload, this);
    });
  }
