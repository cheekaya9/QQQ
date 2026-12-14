'use strict';

/* ================================================================
   SECTION 10c: PAGE — DASHBOARD (REP / FOLLOWER)
   ================================================================ */

  function _normalizePhoneDigits(p) {
    var raw = _toWesternDigits(p).trim();
    if (!raw) return '';
    var hasExplicitPlus = raw.startsWith('+');
    var d = raw.replace(/[^0-9]/g, '');
    if (d.length < 7) return '';
    if (hasExplicitPlus) {
      if (d.startsWith('200') && d.length >= 12) d = '20' + d.slice(3);
      return d;
    }
    if (d.startsWith('0020')) {
      d = d.slice(2);
      if (d.startsWith('200') && d.length >= 12) d = '20' + d.slice(3);
      return d;
    }
    if (d.startsWith('00') && d.length > 10) return d.slice(2);
    if (d.startsWith('200') && d.length >= 12) return '20' + d.slice(3);
    if (d.startsWith('20') && d.length >= 11) return d;
    if (d.startsWith('0')) return '20' + d.slice(1);
    return '20' + d;
  }

  function _formatPhoneCall(p) {
    var d = _normalizePhoneDigits(p);
    return d ? '+' + d : '';
  }

  function _formatPhoneWA(p) {
    return _normalizePhoneDigits(p);
  }

  function _extractPhones(shipment) {
    if (!shipment) return [];
    var fields = [shipment['الهاتف'], shipment['هاتف بديل']];
    var seen = {};
    var out = [];
    fields.forEach(function(val) {
      var str = _toWesternDigits(val == null ? '' : val).trim();
      if (!str) return;
      var parts = str.split(/[\/\\|،,\n;]+/);
      var expanded = [];
      parts.forEach(function(part) {
        var sub = part.split(/\s*-\s*/);
        if (sub.length > 1 && sub.every(function(x) { return x.replace(/[^0-9]/g, '').length >= 7; })) {
          sub.forEach(function(x) { expanded.push(x); });
        } else {
          expanded.push(part);
        }
      });
      expanded.forEach(function(item) {
        var norm = _normalizePhoneDigits(item);
        if (!norm || seen[norm]) return;
        seen[norm] = true;
        out.push(item.trim());
      });
    });
    return out;
  }

  // ---- Shared top bar: one archive mode (نشطة/مؤرشفة) + one daily for the shipments, call-log and export tabs ----
  function _globalDailyOptions() {
    var arch = new Set(), all = new Set();
    (D.shipments || []).forEach(function(s) {
      var d = (s['اليومية'] || '').trim();
      if (!d) return;
      all.add(d);
      if (_isArchived(s)) arch.add(d);
    });
    var sum = D.followerSummary || {};
    Object.keys(sum).forEach(function(dn) {
      all.add(dn);
      if (sum[dn].active === 0 && sum[dn].archived > 0) arch.add(dn);
    });
    var wantArch = D.repArchiveFilter === 'مؤرشفة';
    return Array.from(all).filter(function(d) { return arch.has(d) === wantArch; })
      .sort(function(a, b) { return _dailyToSortVal(b) - _dailyToSortVal(a); })
      .map(function(d) { return { value: d, label: d }; });
  }

  function _globalBarHtml() {
    // The shared filter is the only source of truth: keep the per-tab copies equal to it.
    D.exportArchive = D.repArchiveFilter;
    D.callArchive = D.repArchiveFilter;
    D.callDaily = D.filters.daily || '';
    D.exportDaily = D.filters.daily || '';
    var isArch = D.repArchiveFilter === 'مؤرشفة';
    var segBase = 'flex-1 min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ';
    var h = '<div class="bg-bg-surface border border-border-subtle rounded-xl shadow-sm p-1.5 mb-2 flex gap-1.5 items-stretch" style="position:sticky;top:0;z-index:20">';
    h += '<div class="flex gap-1 p-0.5 bg-bg-main rounded-lg shrink-0">';
    h += '<button type="button" data-global-archive="نشطة" class="' + segBase + (!isArch ? 'bg-primary text-white shadow-sm' : 'text-text-muted') + '">نشطة</button>';
    h += '<button type="button" data-global-archive="مؤرشفة" class="' + segBase + (isArch ? 'bg-red-500 text-white shadow-sm' : 'text-text-muted') + '">مؤرشفة</button>';
    h += '</div>';
    h += '<div class="flex-1 min-w-0">' + _renderCustomSelect({
      id: 'global-daily',
      label: 'اليومية',
      placeholder: 'اختر اليومية',
      iconName: 'calendar',
      value: D.filters.daily || '',
      variant: 'filter',
      compact: true,
      emptyOption: { value: '', label: 'كل اليوميات' },
      options: _globalDailyOptions(),
      searchPlaceholder: 'ابحث عن اليومية...'
    }) + '</div>';
    h += '</div>';
    return h;
  }

  function _setGlobalArchive(mode) {
    if (mode !== 'نشطة' && mode !== 'مؤرشفة') return;
    if (mode === D.repArchiveFilter) return;
    D.repArchiveFilter = mode;
    localStorage.setItem('repArchiveFilter', mode);
    D.filters.daily = '';
    D.callDaily = '';
    D.exportDaily = '';
    D.exportArchive = mode;
    D.callArchive = mode;
    _saveFilters();
    D._skipStatAnim = true;
    _renderDashboardMain();
    if (mode === 'مؤرشفة' && Auth.user && Auth.user.role === 'follower' && !D._followerArchivedLoaded) {
      _ensureFollowerArchivedShipments().then(function() { D._skipStatAnim = true; _renderDashboardMain(); });
    }
  }

  function _setGlobalDaily(day) {
    day = day || '';
    D.filters.daily = day;
    D.callDaily = day;
    D.exportDaily = day;
    _saveFilters();
    var isFol = Auth.user && Auth.user.role === 'follower';
    if (isFol && day && D._followerLoadedDaily !== day) { _followerSelectDaily(day); return; }
    if (D.repSubTab === 'calls' && day && !D.callLogsLoaded && window.CallTracker) {
      D.callLogsLoading = true;
      _renderDashboardMain();
      var sName = (Auth.user && Auth.user.role === 'sender') ? (Auth.user.username || '') : '';
      CallTracker.fetchLogs({ senderName: sName }).then(function(logs) {
        D.callLogs = logs;
        D.callLogsLoaded = true;
        D.callLogsLoading = false;
        _renderDashboardMain();
      });
      return;
    }
    D._skipStatAnim = true;
    _renderDashboardMain();
  }

  function _dailyToSortVal(d) {
    var parts = d.split('/');
    if (parts.length !== 3) return 0;
    var day = parseInt(parts[0], 10) || 0;
    var month = parseInt(parts[1], 10) || 0;
    var year = parseInt(parts[2], 10) || 0;
    return year * 10000 + month * 100 + day;
  }

  function _isFav(id) {
    var raw = localStorage.getItem('repFavorites');
    var favs = raw ? JSON.parse(raw) : {};
    return !!favs[id];
  }

  function _toggleFav(id) {
    var raw = localStorage.getItem('repFavorites');
    var favs = raw ? JSON.parse(raw) : {};
    if (favs[id]) delete favs[id]; else favs[id] = true;
    localStorage.setItem('repFavorites', JSON.stringify(favs));
  }

  function _removeFav(id) {
    var raw = localStorage.getItem('repFavorites');
    if (!raw) return;
    var favs = JSON.parse(raw);
    if (favs[id]) { delete favs[id]; localStorage.setItem('repFavorites', JSON.stringify(favs)); }
  }

  function _getFollowerKey(suffix) {
    var u = typeof Auth !== 'undefined' ? Auth.user : null;
    if (!u) {
      try {
        var raw = localStorage.getItem('courier_user') || sessionStorage.getItem('courier_user') || localStorage.getItem('user');
        if (raw) u = JSON.parse(raw);
      } catch(e) {}
    }
    var username = (u && (u.username || u.id)) ? (u.username || u.id) : 'unknown';
    return 'follower_' + username + '_' + suffix;
  }

  function _buildWAMsgText(s) {
    var phoneStr = [s['الهاتف'] || '', s['هاتف بديل'] || ''].filter(Boolean).join(' / ');
    return (
      'مساء الخير يافندم حضرتك ليك معايا اوردر \n' +
      '\uD83E\uDE99 كود الشحنة: ' + (s['كود الشحنة'] || '-') + '\n' +
      '\uD83D\uDC64 اسم العميل: ' + (s['اسم العميل'] || '-') + '\n' +
      '\uD83D\uDCCD العنوان: ' + (s['العنوان'] || '-') + '\n' +
      '\uD83D\uDCE6 الزون: ' + (s['الزون'] || '-') + '\n' +
      '\uD83D\uDCE6 المنتج: ' + (s['المنتج'] || '-') + '\n' +
      '\uD83D\uDCDE الهاتف: ' + (phoneStr || '-') + '\n' +
      '\uD83D\uDCB0 المبلغ: ' + enNum(s['المبلغ']) + ' ج\n' +
      '\uD83C\uDFE2 الراسل: ' + (s['الراسل'] || '-') + '\n' +
      '\nبرجاء الاستعداد لاستلام الشحنة اليوم '
    );
  }

  function _buildWAMsg(s) {
    return encodeURIComponent(_buildWAMsgText(s));
  }

  function _buildWAUrl(phone, shipment) {
    var waNum = _formatPhoneWA(phone);
    if (!waNum) return '';
    return 'https://api.whatsapp.com/send?phone=' + encodeURIComponent(waNum) + '&text=' + _buildWAMsg(shipment);
  }

  function _copyDetails(s) {
    var details =
      '\uD83E\uDE99 كود الشحنة: ' + enNum(s['كود الشحنة']) + '\n' +
      '\uD83D\uDC64 العميل: ' + enNum(s['اسم العميل']) + '\n' +
      '\uD83D\uDCDE الهاتف: ' + enNum(s['الهاتف']) + (s['هاتف بديل'] ? ' / ' + enNum(s['هاتف بديل']) : '') + '\n' +
      '\uD83D\uDCCD العنوان: ' + enNum(s['العنوان']) + '\n' +
      '\uD83D\uDCE6 الزون: ' + enNum(s['الزون']) + '\n' +
      '\uD83D\uDCB0 المبلغ: ' + enNum(s['المبلغ']) + ' ج\n' +
      '\uD83D\uDCB5 المدفوع: ' + enNum(s['المدفوع']) + '\n' +
      '\uD83D\uDCCB الحالة: ' + enNum(s['الحالة']) + '\n' +
      '\uD83C\uDFE2 الراسل: ' + enNum(s['الراسل']) + '\n' +
      '\uD83D\uDC64 المندوب: ' + enNum(s['المندوب']);
    navigator.clipboard.writeText(details).then(function() { Toast.success('تم نسخ تفاصيل الشحنة'); }).catch(function() { Toast.error('فشل النسخ'); });
  }

  function _normalizeStatus(s) {
    var st = (s['الحالة'] || '').trim();
    if (st === 'الغاء') st = 'الغاء';
    return st;
  }

  function _toWesternDigits(str) {
    return String(str || '')
      .replace(/[٠-٩]/g, function(d) { return '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)]; })
      .replace(/[۰-۹]/g, function(d) { return '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)]; });
  }

  function _cleanAddressText(raw) {
    var s = _toWesternDigits(raw).trim();
    if (!s || s === '-' || s === '—' || s === 'غير محدد') return '';
    // Remove phone numbers (Egyptian mobile/landline patterns)
    s = s.replace(/(?:\+?20|0020)?\s*0?1[0125]\d[\s-]?\d{4}[\s-]?\d{4}/g, ' ');
    s = s.replace(/\b0?\d{9,12}\b/g, ' ');
    // Remove delivery notes and non-location suffixes
    s = s.replace(/(?:برجاء|يرجى|الرجاء|اتصل|الاتصال|ممنوع|سعر|المبلغ|ملاحظات)[^،,\n]*/g, ' ');
    // Remove floor / apartment / unit details that hinder geocoding
    s = s.replace(/(?:^|\s)(?:الدور|دور|طابق)\s*(?:ال)?(?:أرضي|ارضي|اول|أول|ثاني|تاني|ثالث|تالت|رابع|خامس|سادس|سابع|ثامن|تامن|تاسع|عاشر|\d+)(?=\s|$|[،,])/g, ' ');
    s = s.replace(/(?:^|\s)(?:شقة|شقه|محل|مكتب|بوابة|بوابه|مدخل|قطعة|قطعه|مجاورة|بلوك)\s*(?:رقم)?\s*(?:\d+|[\u0621-\u064Aa-zA-Z])?(?=\s|$|[،,])/g, ' ');
    s = s.replace(/(?:^|\s)(?:عمارة|عماره|عقار|منزل|بيت|فيلا|برج)\s*(?:رقم)?\s*\d+(?=\s|$|[،,])/g, ' ');
    // Expand common Egyptian street abbreviations
    s = s.replace(/(^|[\s،,\-/])ش\.?\s+/g, '$1شارع ');
    s = s.replace(/(^|[\s،,\-/])ش\//g, '$1شارع ');
    s = s.replace(/(^|[\s،,\-/])م\.?\s+(?=التحرير|الجيزة|رمسيس|لبنان|سفنكس|المساحة|فيني|الحجاز|روكسي|الجامع|الأوبرا|العتبة|عباس)/g, '$1ميدان ');
    // Clean punctuation and normalize whitespace
    s = s.replace(/[-_/\\*•|()\[\]{}«»"']+/g, ' ');
    s = s.replace(/[،؛,]+/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    return s;
  }

  function _parseEgyptianAddress(zone, address) {
    var rawAddr = String(address || '').trim();
    var rawZone = String(zone || '').trim();
    // 1. Direct Google Maps URL embedded in address
    var urlMatch = rawAddr.match(/https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.[a-z.]+\/maps)\S*/i);
    if (urlMatch) {
      return {
        isExact: true, core: rawAddr, landmark: '', cleanZone: rawZone,
        primaryQuery: rawAddr, searchBase: rawAddr, landmarkQuery: '', landmarkBase: '',
        zoneQuery: '', primaryUrl: urlMatch[0], dirUrl: urlMatch[0], rawAddr: rawAddr, rawZone: rawZone
      };
    }
    // 2. Direct GPS coordinates (lat, lng)
    var engAddr = _toWesternDigits(rawAddr);
    var coordMatch = engAddr.match(/(-?\d{1,2}\.\d{4,})\s*[,،\s]\s*(-?\d{1,2}\.\d{4,})/);
    if (coordMatch) {
      var coords = coordMatch[1] + ',' + coordMatch[2];
      var dirCoords = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(coords) + '&travelmode=driving';
      return {
        isExact: true, core: coords, landmark: '', cleanZone: rawZone,
        primaryQuery: coords, searchBase: coords, landmarkQuery: '', landmarkBase: '',
        zoneQuery: '', primaryUrl: dirCoords, dirUrl: dirCoords, rawAddr: rawAddr, rawZone: rawZone
      };
    }
    // 3. Separate core street from relational landmarks (أمام / خلف / بجوار / بالقرب من...)
    var cleanZone = _cleanAddressText(rawZone);
    var base = _cleanAddressText(rawAddr);
    var prepRe = /(?:^|\s)(بالقرب من|قريب من|متفرع من|في وش|بداخل|أمام|امام|خلف|وراء|ورا|بجوار|بجانب|جنب|قرب|مقابل|قصاد|فوق|تحت|عند|ناحية|ناصية|تقاطع|داخل)(?=\s|$)/;
    var core = base, landmark = '';
    var m = base.match(prepRe);
    if (m && m.index !== undefined) {
      var before = base.slice(0, m.index).trim();
      var after = base.slice(m.index + m[0].length).trim();
      var m2 = after.match(prepRe);
      var cleanAfter = (m2 && m2.index !== undefined) ? after.slice(0, m2.index).trim() : after;
      if (before) { core = before; landmark = cleanAfter; }
      else { core = cleanAfter; landmark = ''; }
    }
    function buildParts(txt, includeCountry) {
      if (!txt && !cleanZone) return '';
      var parts = [];
      if (txt) parts.push(txt);
      if (cleanZone && (!txt || txt.indexOf(cleanZone) === -1)) parts.push(cleanZone);
      var q = parts.join(', ');
      if (includeCountry && q && !/(?:مصر|egypt)/i.test(q)) q += ', مصر';
      return q;
    }
    var primaryBase = buildParts(core || base, false);
    var primaryQuery = buildParts(core || base, true);
    var landmarkBase = landmark ? buildParts(landmark, false) : '';
    var landmarkQuery = landmark ? buildParts(landmark, true) : '';
    var zoneQuery = cleanZone ? buildParts('', true) : '';
    var primaryUrl = primaryQuery ? ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(primaryQuery)) : '';
    var dirUrl = primaryQuery ? ('https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(primaryQuery) + '&travelmode=driving') : '';
    return {
      isExact: false, core: core || base, landmark: landmark, cleanZone: cleanZone,
      primaryQuery: primaryQuery, searchBase: primaryBase,
      landmarkQuery: landmarkQuery, landmarkBase: landmarkBase,
      zoneQuery: zoneQuery, primaryUrl: primaryUrl, dirUrl: dirUrl,
      rawAddr: rawAddr, rawZone: rawZone
    };
  }

  function _buildMapsUrl(zone, address) {
    return _parseEgyptianAddress(zone, address).primaryUrl;
  }

  // هل اختفت شحنات من الخادم (حُذفت) ما زالت معروضة محلياً؟ يقارن بنتيجة الاستعلام الخفيف.
  // إن كانت النتيجة ممتلئة (حد 1000) نقارن فقط الشحنات الأحدث من أقدم رقم عاد.
  function _hasRemovedShipments(rows) {
    if (!Array.isArray(rows) || !Array.isArray(D.shipments) || !D.shipments.length) return false;
    var ids = {};
    var minId = Infinity;
    rows.forEach(function(r) { ids[String(r.id)] = true; var n = Number(r.id); if (isFinite(n) && n < minId) minId = n; });
    var complete = rows.length < 1000;
    return D.shipments.some(function(s) {
      if (s.id === undefined || s.id === null) return false;
      if (ids[String(s.id)]) return false;
      return complete || Number(s.id) >= minId;
    });
  }

  function _notifSnapKey() {
    var u = Auth.user;
    var suffix = u ? (u.id || u.username || u.phone || '') : '';
    return suffix ? ('repNotifSnapshot_' + suffix) : 'repNotifSnapshot';
  }

  function _checkNotifications(newShipments, detectRemoved) {
    if (!Auth.user || Auth.user.role === 'admin' || !Array.isArray(newShipments)) return 0;
    var allIds = {};
    newShipments.forEach(function(s) { allIds[String(s.id || s.m)] = true; });
    var rowsComplete = newShipments.length < 1000;
    newShipments = newShipments.filter(function(s) { return !_isArchived(s); });
    var snapKey = _notifSnapKey();
    var saved = localStorage.getItem(snapKey);
    var snapshot = {};
    if (saved) { try { snapshot = JSON.parse(saved) || {}; } catch(e) { snapshot = {}; } }
    var haveSnap = !!saved && Object.keys(snapshot).length > 0;
    // شحنات كانت في قائمتي ولم تعد موجودة (حُذفت أو حُوّلت لمندوب آخر؛ المؤرشفة تبقى في النتيجة فلا تُحسب)
    var removedCount = 0;
    if (detectRemoved && haveSnap && rowsComplete) {
      Object.keys(snapshot).forEach(function(id) { if (id !== '__none' && !allIds[id]) removedCount++; });
    }
    if (!newShipments.length && !removedCount) return 0;
    var now = new Date();
    var timeStr = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    var newNotifs = [];
    var isFirstCheck = D.isInitialNotif;
    newShipments.forEach(function(s) {
      var id = String(s.id || s.m);
      var hasPrev = Object.prototype.hasOwnProperty.call(snapshot, id);
      var oldSt = hasPrev ? (snapshot[id] || '') : '';
      var newSt = s['الحالة'] || '';
      var cust = s['اسم العميل'] || s['كود الشحنة'] || id;
      if (hasPrev && oldSt !== newSt) {
        newNotifs.unshift({ title: 'تحديث حالة: ' + cust, desc: (oldSt || 'بدون حالة') + ' ← ' + (newSt || 'بدون حالة') + ' • ' + timeStr });
      } else if (haveSnap && !hasPrev) {
        newNotifs.unshift({ title: 'شحنة جديدة: ' + cust, desc: (newSt ? ('الحالة: ' + newSt) : 'تم تسكين شحنة جديدة لك') + ' • ' + timeStr });
      }
    });
    if (removedCount > 0) {
      newNotifs.unshift({ title: removedCount === 1 ? 'تم سحب شحنة من قائمتك' : ('تم سحب ' + removedCount + ' شحنات من قائمتك'), desc: 'حذف أو تحويل لمندوب آخر • ' + timeStr });
    }
    if (newNotifs.length) {
      D.notifications = newNotifs.concat(D.notifications).slice(0, 50);
      if (!isFirstCheck && window.PwaPushManager) {
        PwaPushManager.notifyOS(newNotifs[0].title, newNotifs[0].desc, 'ship-upd-' + Date.now());
      }
    }
    var newSnap = {};
    newShipments.forEach(function(s) { newSnap[String(s.id || s.m)] = s['الحالة'] || ''; });
    if (!Object.keys(newSnap).length) newSnap.__none = '';
    localStorage.setItem(snapKey, JSON.stringify(newSnap));
    D.isInitialNotif = false;
    _renderNotifPanel();
    return newNotifs.length;
  }

  async function _updateStatus(shipment, status, extra) {
    if (_isArchived(shipment)) { Toast.error('لا يمكن تعديل شحنة مؤرشفة'); return; }
    try {
      var sid = String(shipment.id || shipment.m || '');
      if (window.ShipmentAuditTracker && sid) ShipmentAuditTracker.markLocalRepChange(sid);
      var payload = Object.assign({ 'الحالة': status }, extra || {});
      if (status === 'تم' && !payload['المدفوع']) payload['المدفوع'] = shipment['المبلغ'] || '0';
      if (Auth.user && Auth.user.id === 'demo-rep') {
        var stored = localStorage.getItem('demo_shipments');
        var list = stored ? JSON.parse(stored) : [];
        var idx = list.findIndex(function(s) { return s.m === shipment.m; });
        if (idx !== -1) {
          Object.assign(list[idx], payload);
          list[idx]['تاريخ التحديث'] = formatDate(new Date());
          list[idx]['اسم الموظف'] = Auth.user.username;
          localStorage.setItem('demo_shipments', JSON.stringify(list));
        }
        Toast.success('تم تحديث الحالة');
        _removeFav(String(shipment.id || shipment.m));
        _refreshDashboard();
        return;
      }
      var tables = getTableNames();
      var result = shipment.id
        ? await supabaseClient.from(tables.invoices).update(payload).eq('id', shipment.id)
        : await supabaseClient.from(tables.invoices).update(payload).eq('m', shipment.m);
      if (result.error) throw result.error;
      Toast.success('تم تحديث الحالة');
      // تحديث حالة المندوب لشحنته لا يُعد إشعارًا له: نحدّث اللقطة المحلية مباشرة
      try {
        var snapK = _notifSnapKey();
        var snapObj = JSON.parse(localStorage.getItem(snapK) || '{}') || {};
        snapObj[String(shipment.id || shipment.m)] = status;
        localStorage.setItem(snapK, JSON.stringify(snapObj));
      } catch(e) {}
      _removeFav(String(shipment.id || shipment.m));
      _refreshDashboard();
    } catch(e) { Toast.error('حدث خطأ أثناء التحديث'); console.error(e); }
  }

  function _copyFollowupText(rawMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(rawMsg).then(function() {
        Toast.success('تم نسخ رسالة المتابعة');
      }).catch(function() {});
    }
  }

  function _markFollowupConfirmed(shipment) {
    var sid = String(shipment.id || shipment.m);
    var u = typeof Auth !== 'undefined' ? Auth.user : null;
    var isMonitor = !!(u && (u.role === 'follower' || u.role === 'sender'));
    var sent = _getFollowupsSent();
    sent[sid] = true;
    var key = isMonitor ? _getFollowerKey('sent') : 'repFollowupsSent';
    localStorage.setItem(key, JSON.stringify(sent));
    var dismissed = _getFollowupsDismissed();
    dismissed[sid] = true;
    var key2 = isMonitor ? _getFollowerKey('dismissed') : 'repFollowupsDismissed';
    localStorage.setItem(key2, JSON.stringify(dismissed));
  }

  function _showWAAppChoiceFollowup(shipment) {
    var phones = _extractPhones(shipment);
    var rawMsg = _buildWAMsgText(shipment);
    var encodedMsg = encodeURIComponent(rawMsg);
    var isAndroid = /android/i.test(navigator.userAgent);
    var sid = String(shipment.id || shipment.m);
    var alreadySent = !!_getFollowupsSent()[sid];

    var content = '<div class="text-right space-y-2.5 max-h-[75vh] overflow-y-auto pr-0.5 text-xs">';
    content += '<div class="p-2 rounded-xl bg-bg-main border border-border-subtle flex items-center justify-between gap-2">';
    content += '<div class="min-w-0"><span class="font-bold text-text-main block truncate">' + escHtml(shipment['اسم العميل'] || 'عميل') + '</span><span class="text-[10px] text-text-muted">الحالة: ' + escHtml(shipment['الحالة'] || '—') + '</span></div>';
    if (alreadySent) content += '<span class="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-500 text-[10px] font-bold shrink-0">تم التأكيد سابقاً ✓</span>';
    content += '</div>';

    content += '<div>';
    content += '<label class="text-[11px] font-bold text-text-muted block mb-1">نص رسالة المتابعة (يمكنك تعديلها قبل الإرسال)</label>';
    content += '<textarea data-followup-msg rows="4" class="w-full bg-bg-main text-text-main border border-border-strong rounded-xl p-2 text-[11px] leading-relaxed focus:outline-none focus:ring-1 focus:ring-primary">' + escHtml(rawMsg) + '</textarea>';
    content += '</div>';

    content += '<div class="space-y-1.5">';
    content += '<span class="text-[11px] font-bold text-text-muted block">1) اختر الرقم لفتح المحادثة في واتساب:</span>';
    phones.forEach(function(p, i) {
      var waNum = _formatPhoneWA(p);
      var waHref = 'https://api.whatsapp.com/send?phone=' + encodeURIComponent(waNum) + '&text=' + encodedMsg;
      var cls = i === 0
        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
        : 'border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400 hover:bg-sky-500/20';
      content += '<a href="' + escHtml(waHref) + '" target="_blank" rel="noopener noreferrer" data-wa-followup-link data-phone="' + escHtml(p) + '" class="w-full py-2.5 px-3 rounded-xl border-2 font-bold text-xs flex items-center justify-between gap-2 no-underline cursor-pointer transition-colors ' + cls + '"><span class="flex items-center gap-1.5">' + icon('message-circle', 'w-4 h-4 shrink-0') + '<span>فتح واتساب</span></span><span dir="ltr" class="font-mono">' + escHtml(p) + '</span></a>';
    });
    if (isAndroid && phones.length > 0) {
      var primaryWA = _formatPhoneWA(phones[0]);
      var webUrl = 'https://api.whatsapp.com/send?phone=' + encodeURIComponent(primaryWA) + '&text=' + encodedMsg;
      var businessIntent = 'intent://send?phone=' + encodeURIComponent(primaryWA) + '&text=' + encodedMsg + '#Intent;package=com.whatsapp.w4b;scheme=whatsapp;S.browser_fallback_url=' + encodeURIComponent(webUrl) + ';end';
      content += '<a href="' + escHtml(businessIntent) + '" data-wa-followup-link data-wa-business data-phone="' + escHtml(phones[0]) + '" class="w-full py-2 px-3 rounded-xl border border-purple-400/40 bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-500/20 font-bold text-[11px] flex items-center justify-center gap-1.5 no-underline cursor-pointer transition-colors">' + icon('message-circle', 'w-3.5 h-3.5') + '<span>أو فتح في واتساب أعمال (Business)</span></a>';
    }
    content += '</div>';

    content += '<div id="followup-opened-note" class="hidden p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-300 text-[11px] font-bold flex items-center gap-1.5">' + icon('check-circle', 'w-4 h-4 shrink-0') + '<span>تم فتح واتساب — بعد إرسال الرسالة هناك، اضغط زر التأكيد بالأسفل لحفظ المتابعة.</span></div>';

    content += '<div class="pt-2 border-t border-border-subtle space-y-1.5">';
    content += '<span class="text-[11px] font-bold text-text-muted block">2) تأكيد الإرسال:</span>';
    content += '<button type="button" data-followup-confirm-sent class="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-colors">' + icon('check-circle', 'w-4 h-4') + '<span>تأكيد: تم إرسال رسالة المتابعة بنجاح</span></button>';
    content += '</div>';
    content += '</div>';

    _showDialog('متابعة عبر واتساب', content);

    var msgBox = document.querySelector('[data-followup-msg]');
    function syncMsgLinks() {
      var curTxt = msgBox ? msgBox.value : rawMsg;
      var enc = encodeURIComponent(curTxt);
      document.querySelectorAll('[data-wa-followup-link]').forEach(function(link) {
        var ph = link.getAttribute('data-phone') || phones[0] || '';
        var waNum = _formatPhoneWA(ph);
        var wUrl = 'https://api.whatsapp.com/send?phone=' + encodeURIComponent(waNum) + '&text=' + enc;
        if (link.hasAttribute('data-wa-business')) {
          link.href = 'intent://send?phone=' + encodeURIComponent(waNum) + '&text=' + enc + '#Intent;package=com.whatsapp.w4b;scheme=whatsapp;S.browser_fallback_url=' + encodeURIComponent(wUrl) + ';end';
        } else {
          link.href = wUrl;
        }
      });
    }
    if (msgBox) msgBox.addEventListener('input', syncMsgLinks);

    document.querySelectorAll('[data-wa-followup-link]').forEach(function(link) {
      link.addEventListener('click', function() {
        var ph = this.getAttribute('data-phone') || phones[0] || '';
        var curTxt = msgBox ? msgBox.value : rawMsg;
        if (window.CallTracker) CallTracker.logAttempt(shipment, ph, 'whatsapp');
        _copyFollowupText(curTxt);
        var noteEl = document.getElementById('followup-opened-note');
        if (noteEl) noteEl.classList.remove('hidden');
      });
    });

    var confirmBtn = document.querySelector('[data-followup-confirm-sent]');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', function() {
        _markFollowupConfirmed(shipment);
        _closeDialog();
        _rerenderDashboard();
        Toast.success('تم تأكيد إرسال رسالة المتابعة بنجاح');
      });
    }
  }

  function _doFollowup(shipment) {
    var phones = _extractPhones(shipment);
    if (!phones.length) { Toast.error('لا يوجد رقم هاتف للمتابعة'); return; }
    _showWAAppChoiceFollowup(shipment);
  }

  function _dismissFollowup(shipment) {
    var sid = String(shipment.id || shipment.m);
    var dismissed = _getFollowupsDismissed();
    dismissed[sid] = true;
    var key = (Auth.user && Auth.user.role === 'follower') ? _getFollowerKey('dismissed') : 'repFollowupsDismissed';
    localStorage.setItem(key, JSON.stringify(dismissed));
    _rerenderDashboard();
  }

  async function _refreshDashboard() {
    if (Auth.user && Auth.user.role === 'follower') await _followerRefresh(true);
    else await _fetchShipments(true);
    _checkNotifications(D.shipments);
    _renderDashboardMain();
  }

  function _rerenderDashboard() {
    _renderDashboardMain();
  }

  function _startPolling() {
    if (D.pollInterval) clearInterval(D.pollInterval);
    if (D.notifPollInterval) clearInterval(D.notifPollInterval);
    var user = Auth.user;
    if (!user || user.id === 'demo-rep') return;
    if (user.role === 'admin') {
      // Admin: re-check pending account-activation requests (small table).
      D.pollInterval = setInterval(async function() {
        try {
          var prevSig = JSON.stringify((D.usersList || []).map(function(u) { return [u.id, u.approved, u.role, u.tracking_enabled]; }));
          await _fetchUsers(true);
          var nextSig = JSON.stringify((D.usersList || []).map(function(u) { return [u.id, u.approved, u.role, u.tracking_enabled]; }));
          if (nextSig !== prevSig && D.adminTab === 'users' && !D.showUserForm && !D.editingUser) {
            _renderAdminTabPanel();
          }
        } catch(e) {}
      }, 60000);
      return;
    }
    if (window.NativePush) NativePush.ensure();
    D.pollInterval = setInterval(async function() {
      try {
        var tables = getTableNames();
        // Light query: only the columns needed to detect new/changed shipments.
        var query = supabaseClient.from(tables.invoices).select('id,"الحالة","اسم العميل","كود الشحنة",ارشيف');
        if (user.role === 'sender') {
          var sOrs = [];
          if (user.username) sOrs.push('الراسل.eq."' + user.username.trim() + '"');
          if (user.phone) sOrs.push('الراسل.eq."' + user.phone.trim() + '"');
          if (!sOrs.length) return;
          query = query.or(sOrs.join(','));
        } else if (user.role !== 'follower') {
          var ors = [];
          if (user.username) ors.push('المندوب.eq."' + user.username.trim() + '"');
          if (user.phone) ors.push('المندوب.eq."' + user.phone.trim() + '"');
          if (user.email) ors.push('المندوب.eq."' + user.email.trim() + '"');
          if (!ors.length) return;
          query = query.or(ors.join(','));
        }
        if (user.role === 'follower') { var fdaily = _followerActiveDaily(); if (!fdaily) return; query = query.eq('اليومية', fdaily); }
        var result = await query.order('id', { ascending: false }).limit(1000);
        if (result && result.data) {
          var removed = _hasRemovedShipments(result.data);
          var added = _checkNotifications(result.data, true);
          if (added > 0 || removed) {
            if (user.role === 'follower') await _loadFollowerDaily(_followerActiveDaily(), true);
            else await _fetchShipments(true);
            var activeEl = document.activeElement;
            var typing = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
            if (!typing && !D._csActiveId && !D.showEditAccount) {
              _renderDashboardMain();
            }
          }
        }
      } catch(e) {}
    }, 60000);
  }

  function _renderShipmentCard(s, opts) {
    opts = opts || {};
    var _favs = opts.favs || {};
    var _followupsSent = opts.followupsSent || {};
    var _repFilters = opts.repFilters || {};
    var sid = String(s.id || s.m);
    var st = _normalizeStatus(s);
    var bdrColor = STATUS_COLORS[st] || '';
    var txtColor = STATUS_TEXT_COLORS[st] || 'text-text-muted';
    var isArch = _isArchived(s);
    var isMonitorRole = !!(Auth.user && (Auth.user.role === 'follower' || Auth.user.role === 'sender'));
    var hideActs = HIDE_ACTION_STATUSES.includes(st) || isArch || isMonitorRole;
    var canFav = !isArch && ['قيد التوصيل', 'مؤجل'].includes(st);
    var isFollowupFilter = _repFilters.status === 'بحاجة لمتابعة';
    var needsFollowup = !isArch && FOLLOWUP_STATUSES.includes(st);
    var followupSent = !!_followupsSent[sid];
    var phones = _extractPhones(s);
    var hasMulti = phones.length > 1;
    var showAmt = ['تم', 'تم التسليم', 'تعديل سعر', 'شحن', 'استلم جزئي'].includes(st) && s['المدفوع'] != null && s['المدفوع'] !== '';
    var dispAmt = showAmt ? s['المدفوع'] : (s['المبلغ'] || '0');
    var borderStyle = bdrColor ? 'border-t-2 ' + bdrColor : '';
    var statusStyle = '';
    if (st === 'تم') statusStyle = 'color:#22c55e';
    else if (st === 'قيد التوصيل') statusStyle = 'color:#f59e0b';
    else if (st === 'مؤجل') statusStyle = 'color:#f97316';
    else if (st === 'الغاء') statusStyle = 'color:#ef4444';
    else if (st === 'تعديل سعر' || st === 'شحن') statusStyle = 'color:#3b82f6';

    var html = '<div class="bg-bg-surface rounded-xl p-2.5 sm:p-3 border border-border-subtle shadow-sm flex flex-col gap-1.5 relative overflow-hidden transition-all hover:border-border-strong duration-200 ' + borderStyle + '" data-shipment-id="' + sid + '">';

    html += '<div class="flex justify-between items-center gap-2"><div class="flex items-center gap-1 min-w-0">';
    html += '<span class="flex items-center gap-0.5 shrink-0">';
    html += '<button data-action="copy" class="text-text-muted hover:text-text-main transition-colors p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer" title="نسخ التفاصيل">' + icon('copy', 'w-4 h-4') + '</button>';
    if (canFav) {
      var fav = !!_favs[sid];
      html += '<button data-action="fav" class="transition-colors p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer ' + (fav ? 'text-red-500' : 'text-text-muted hover:text-red-400') + '" title="' + (fav ? 'إزالة من المفضلة' : 'إضافة للمفضلة') + '">' + icon('heart', 'w-4 h-4') + '</button>';
    }
    html += '</span>';
    if (needsFollowup && !followupSent) {
      html += '<button type="button" data-action="followup" class="bg-red-500/10 hover:bg-red-500/20 text-red-500 text-[11px] font-bold px-2 py-1 rounded-lg border border-red-500/25 cursor-pointer transition-colors">متابعة</button>';
    } else if (needsFollowup && followupSent) {
      html += '<button type="button" data-action="' + (isFollowupFilter ? 'dismiss-followup' : 'followup') + '" class="bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 text-[11px] font-bold px-2 py-1 rounded-lg border border-emerald-500/25 cursor-pointer transition-colors flex items-center gap-1" title="تم تأكيد إرسال رسالة المتابعة">' + icon('check', 'w-3 h-3') + ' تمت المتابعة</button>';
    }
    html += '</div>';
    html += '<div class="text-left shrink-0 flex items-center gap-1.5"><span class="text-xs font-extrabold ' + txtColor + '" style="' + statusStyle + '">' + enNum(s['الحالة'] || '-') + '</span></div></div>';

    html += '<div class="space-y-1.5">';
    html += '<div class="flex items-center justify-between gap-2">';
    html += '<div class="flex items-center gap-1.5 min-w-0 flex-1"><div class="bg-black/5 dark:bg-white/5 p-1 rounded-md text-text-muted shrink-0">' + icon('user', 'w-3.5 h-3.5') + '</div><span class="font-bold text-xs sm:text-sm text-text-main truncate">' + enNum(s['اسم العميل'] || '-') + '</span></div>';
    html += '<span class="font-black text-primary text-sm tabular-nums shrink-0">' + enNum(dispAmt) + '</span>';
    html += '</div>';

    var parsedMap = _parseEgyptianAddress(s['الزون'], s['العنوان']);
    if (parsedMap.primaryUrl) {
      html += '<div class="flex items-stretch gap-1">';
      html += '<a href="' + escHtml(parsedMap.primaryUrl) + '" target="_blank" rel="noopener noreferrer" data-action="map" class="flex-1 min-w-0 group flex items-center justify-between gap-1.5 p-1.5 rounded-lg border border-border-subtle bg-bg-main/60 hover:border-primary/40 hover:bg-primary/5 active:bg-primary/10 transition-all cursor-pointer" title="فتح العنوان في خرائط جوجل">';
      html += '<div class="flex items-start gap-1.5 min-w-0 flex-1"><div class="bg-primary/10 text-primary p-1 rounded-md shrink-0 mt-0.5">' + icon('map-pin', 'w-3 h-3') + '</div><span class="text-[11px] font-medium text-text-main leading-snug break-words"><span class="text-primary font-bold">' + enNum(s['الزون']) + '</span>' + (s['العنوان'] ? ' - ' + enNum(s['العنوان']) : '') + '</span></div>';
      html += '<span class="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-1 rounded-md bg-primary/10 text-primary text-[10px] font-bold group-hover:bg-primary group-hover:text-white transition-colors">' + icon('navigation', 'w-3 h-3') + '<span>خريطة</span></span>';
      html += '</a>';
      html += '<button type="button" data-action="map-options" class="shrink-0 px-2 rounded-lg border border-border-subtle bg-bg-main/60 hover:border-primary/40 hover:bg-primary/5 text-text-muted hover:text-primary flex items-center justify-center gap-0.5 text-[10px] font-bold transition-all cursor-pointer" title="بدائل الخريطة وتحويل العنوان إلى إحداثيات">' + icon('sliders', 'w-3 h-3') + '</button>';
      html += '</div>';
    } else {
      html += '<div class="flex items-center gap-1.5 text-[11px] text-text-muted">' + icon('map-pin', 'w-3 h-3 shrink-0') + '<span>-</span></div>';
    }

    if (isMonitorRole) {
      html += '<div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1.5 border-t border-border-subtle text-[11px]">';
      html += '<div class="min-w-0"><span class="text-[9px] text-text-muted flex items-center gap-0.5">' + icon('box', 'w-2.5 h-2.5') + ' المنتج</span><span class="font-bold text-text-main line-clamp-1">' + enNum(s['المنتج'] || '-') + '</span></div>';
      html += '<div class="min-w-0"><span class="text-[9px] text-text-muted flex items-center gap-0.5">' + icon('file-text', 'w-2.5 h-2.5') + ' الراسل</span><span class="font-medium text-text-main line-clamp-1">' + enNum(s['الراسل'] || 'غير محدد') + '</span></div>';
      html += '<div class="min-w-0"><span class="text-[9px] text-text-muted flex items-center gap-0.5">' + icon('user', 'w-2.5 h-2.5') + ' المندوب</span><span class="font-medium text-text-main line-clamp-1">' + enNum((s['المندوب'] || '').trim() || 'غير محدد') + '</span></div>';
      html += '<div class="min-w-0"><span class="text-[9px] text-text-muted flex items-center gap-0.5">' + icon('message-square', 'w-2.5 h-2.5') + ' ملاحظات</span><span class="font-medium line-clamp-1 ' + (s['ملاحظات'] ? 'text-amber-500 dark:text-amber-400' : 'text-text-muted opacity-50') + '">' + (s['ملاحظات'] || '—') + '</span></div>';
      html += '</div></div>';
    } else {
      html += '<div class="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-border-subtle text-[11px]">';
      html += '<div class="min-w-0"><span class="text-[9px] text-text-muted flex items-center gap-0.5">' + icon('box', 'w-2.5 h-2.5') + ' المنتج</span><span class="font-bold text-text-main line-clamp-1">' + enNum(s['المنتج'] || '-') + '</span></div>';
      html += '<div class="min-w-0"><span class="text-[9px] text-text-muted flex items-center gap-0.5">' + icon('file-text', 'w-2.5 h-2.5') + ' الراسل</span><span class="font-medium text-text-main line-clamp-1">' + enNum(s['الراسل'] || 'غير محدد') + '</span></div>';
      html += '<div class="min-w-0"><span class="text-[9px] text-text-muted flex items-center gap-0.5">' + icon('message-square', 'w-2.5 h-2.5') + ' ملاحظات</span><span class="font-medium line-clamp-1 ' + (s['ملاحظات'] ? 'text-amber-500 dark:text-amber-400' : 'text-text-muted opacity-50') + '">' + (s['ملاحظات'] || '—') + '</span></div>';
      html += '</div></div>';
    }

    if (!hideActs) {
      html += '<div class="action-btns grid grid-cols-2 gap-1 pt-0.5">';
      html += '<button data-action="done" class="min-h-[34px] bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-lg py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors active:scale-95 cursor-pointer">' + icon('check', 'w-3.5 h-3.5') + ' تم</button>';
      html += '<button data-action="price-edit" class="min-h-[34px] bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 text-purple-600 dark:text-purple-400 rounded-lg py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors active:scale-95 cursor-pointer">' + icon('tag', 'w-3.5 h-3.5') + ' تعديل سعر</button>';
      html += '<button data-action="postpone" class="min-h-[34px] bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/20 text-orange-600 dark:text-orange-400 rounded-lg py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors active:scale-95 cursor-pointer">' + icon('clock', 'w-3.5 h-3.5') + ' مؤجل</button>';
      html += '<button data-action="reject" class="min-h-[34px] bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-600 dark:text-red-400 rounded-lg py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors active:scale-95 cursor-pointer">' + icon('x-circle', 'w-3.5 h-3.5') + ' الغاء</button>';
      html += '</div>';
    }

    html += '<div class="action-btns mt-0.5' + (D.actionsHidden ? ' hidden-actions' : '') + '">';
    html += '<div class="grid grid-cols-2 gap-1">';
    var callCls = 'min-h-[34px] bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 text-blue-600 dark:text-blue-400 rounded-lg py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors active:scale-95 cursor-pointer relative no-underline';
    var waCls = 'min-h-[34px] bg-green-600/10 hover:bg-green-600/20 border border-green-500/20 text-green-600 dark:text-green-400 rounded-lg py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors active:scale-95 cursor-pointer relative no-underline';
    if (phones.length === 1) {
      var callHref = 'tel:' + _formatPhoneCall(phones[0]);
      var waHref = _buildWAUrl(phones[0], s);
      html += '<a href="' + escHtml(callHref) + '" data-action="call-direct" class="' + callCls + '">' + icon('phone', 'w-3.5 h-3.5') + ' اتصال</a>';
      html += '<a href="' + escHtml(waHref) + '" target="_blank" rel="noopener noreferrer" data-action="wa-direct" class="' + waCls + '">' + icon('message-circle', 'w-3.5 h-3.5') + ' واتساب</a>';
    } else {
      var noPhoneCls = phones.length === 0 ? ' opacity-55' : '';
      html += '<button type="button" data-action="call" class="' + callCls + noPhoneCls + '">' + icon('phone', 'w-3.5 h-3.5') + ' اتصال' + (hasMulti ? '<span class="absolute -top-1 -right-1 bg-red-500 text-white text-[9px] font-bold w-3.5 h-3.5 rounded-full flex items-center justify-center">' + phones.length + '</span>' : '') + '</button>';
      html += '<button type="button" data-action="whatsapp" class="' + waCls + noPhoneCls + '">' + icon('message-circle', 'w-3.5 h-3.5') + ' واتساب' + (hasMulti ? '<span class="absolute -top-1 -right-1 bg-red-500 text-white text-[9px] font-bold w-3.5 h-3.5 rounded-full flex items-center justify-center">' + phones.length + '</span>' : '') + '</button>';
    }
    html += '</div></div></div>';
    return html;
  }

  function _renderRepFollowerView() {
    var user = Auth.user;
    var isFollower = user && user.role === 'follower';
    var isSender = user && user.role === 'sender';
    var isMonitorRole = isFollower || isSender;

    var h = '';
    if (!isMonitorRole && user && user.role === 'rep') {
      if (window.GpsTracker && GpsTracker.shouldBlockDashboard()) {
        h += '<div class="max-w-md mx-auto my-6 bg-bg-surface border border-amber-500/40 rounded-2xl p-5 shadow-lg text-center space-y-4 animate-fadeIn">';
        h += '<div class="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">' + icon('compass', 'w-8 h-8') + '</div>';
        var gateVerifying = !GpsTracker.lastError && (GpsTracker.checkingGate || (!GpsTracker.gateAttempted && (Date.now() - (GpsTracker.createdAt || 0)) < 20000));
        h += gateVerifying
          ? '<p class="text-sm font-bold text-text-main leading-relaxed">جاري التحقق من الموقع...</p>'
          : '<p class="text-sm font-bold text-text-main leading-relaxed">يرجى تفعيل الخرائط حتى تتمكن من عرض عناوين الشحنات بدقة</p>';
        if (GpsTracker.lastError) {
          h += '<div class="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs font-bold leading-relaxed">' + escHtml(GpsTracker.lastError) + '</div>';
        } else if (gateVerifying) {
          h += '<div class="p-2.5 rounded-xl bg-primary/10 border border-primary/25 text-primary text-xs font-bold flex items-center justify-center gap-2"><span class="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-primary"></span><span>جاري التحقق من إشارة GPS...</span></div>';
        }
        h += '<button type="button" data-gps-gate-enable class="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-colors">' + icon('navigation', 'w-4 h-4') + '<span>تفعيل GPS وفتح الشحنات</span></button>';
        h += '<button type="button" data-gps-gate-logout class="text-xs font-bold text-text-muted hover:text-red-500 cursor-pointer transition-colors">تسجيل الخروج</button>';
        h += '</div>';
        return h;
      }

      var todayAuditCnt = window.ShipmentAuditTracker ? ShipmentAuditTracker.getTodayCount(D.shipments) : 0;
      h += _globalBarHtml();
      h += '<div class="flex border border-border-subtle p-1 bg-bg-surface rounded-xl shadow-sm gap-1 mb-2">';
      h += '<button type="button" data-rep-subtab="shipments" class="flex-1 min-h-[34px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ' + (D.repSubTab !== 'updates' ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">' + icon('package', 'w-3.5 h-3.5') + '<span>الشحنات</span></button>';
      h += '<button type="button" data-rep-subtab="updates" class="flex-1 min-h-[34px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ' + (D.repSubTab === 'updates' ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">' + icon('history', 'w-3.5 h-3.5') + '<span>سجل التحديثات</span>' + (todayAuditCnt > 0 ? '<span class="px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ' + (D.repSubTab === 'updates' ? 'bg-white/25 text-white' : 'bg-primary/15 text-primary') + '">' + enNum(todayAuditCnt) + '</span>' : '') + '</button>';
      h += '</div>';

      if (D.repSubTab === 'updates') {
        if (D.shipmentLogsLoading) {
          h += '<div class="text-center py-8"><div class="animate-spin rounded-full h-7 w-7 border-b-2 border-primary mx-auto mb-2"></div><p class="text-xs text-text-muted">جاري تحميل سجل إضافات وتعديلات الشحنات...</p></div>';
          return h;
        }
        var repDailyCounts = {};
        (D.shipments || []).forEach(function(s) { var dn = String(s['اليومية'] || '').trim(); if (dn) repDailyCounts[dn] = (repDailyCounts[dn] || 0) + 1; });
        h += window.ShipmentAuditTracker ? ShipmentAuditTracker.renderLogsHtml(D.shipmentLogs, repDailyCounts) : '';
        return h;
      }
    }

    if (isMonitorRole) {
      h += _globalBarHtml();
      h += '<div class="flex border border-border-subtle p-1 bg-bg-surface rounded-xl shadow-sm gap-1 mb-2">';
      h += '<button type="button" data-rep-subtab="shipments" class="flex-1 min-h-[34px] flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ' + ((D.repSubTab !== 'calls' && !(isFollower && D.repSubTab === 'export')) ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">' + icon('package', 'w-3.5 h-3.5 shrink-0') + '<span>الشحنات</span></button>';
      h += '<button type="button" data-rep-subtab="calls" class="flex-1 min-h-[34px] flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ' + (D.repSubTab === 'calls' ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">' + icon('phone-call', 'w-3.5 h-3.5 shrink-0') + '<span>سجل المكالمات</span></button>';
      if (isFollower) {
        h += '<button type="button" data-rep-subtab="export" class="flex-1 min-h-[34px] flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ' + (D.repSubTab === 'export' ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">' + icon('file-text', 'w-3.5 h-3.5 shrink-0') + '<span>تصدير للراسل</span></button>';
      }
      h += '</div>';

      if (D.repSubTab === 'calls') {
        var callDailies = {};
        var codeToDaily = {};
        var codeToStatus = {};
        var callWantArch = D.callArchive === 'مؤرشفة';
        (D.shipments || []).forEach(function(s) {
          var dn = String(s['اليومية'] || '').trim();
          var cc = String(s['كود الشحنة'] || '').trim();
          if (dn && cc) codeToDaily[cc] = dn;
          if (cc) codeToStatus[cc] = String(s['الحالة'] || '').trim();
          if (dn && !!_isArchived(s) === callWantArch) callDailies[dn] = true;
        });
        if (isFollower) Object.keys(D.followerSummary || {}).forEach(function(dn) { var sm = D.followerSummary[dn]; if (callWantArch ? sm.archived > 0 : sm.active > 0) callDailies[dn] = true; });
        var callDailyList = Object.keys(callDailies).sort(function(a, b) { return _dailyToSortVal(b) - _dailyToSortVal(a); });
        if (D.callDaily && !callDailies[D.callDaily]) D.callDaily = '';
        var callArchLabel = callWantArch ? 'المؤرشفة' : 'النشطة';
        var callArchBtnCls = callWantArch ? 'bg-red-500/10 border-red-500/40 text-red-500' : 'bg-primary/10 border-primary text-primary';
        h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 sm:p-4 shadow-sm mb-2.5">';
        h += '<div class="grid grid-cols-3 gap-1.5">';
        h += _msHtml({ id: 'call-status-multi', icon: 'filter', allLabel: 'كل الحالات', plural: 'حالة', selected: _getCallStatuses(), options: ['قيد التوصيل', 'تم', 'تعديل سعر', 'شحن', 'مؤجل', 'الغاء', 'بحاجة لمتابعة'].map(function(v) { return { value: v, label: v }; }) });
        h += '</div></div>';
        if (!D.callDaily) {
          h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-8 text-center text-xs text-text-muted font-bold shadow-sm">اختر اليومية لعرض سجل المكالمات</div>';
          return h;
        }
        if (D.callLogsLoading) {
          h += '<div class="text-center py-8"><div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div><p class="text-xs text-text-muted">جاري تحميل سجل المكالمات...</p></div>';
          return h;
        }
        var callsOfDaily = (D.callLogs || []).filter(function(l) {
          var code = String(l.shipment_code || '').trim();
          if ((String(l.daily || '').trim() || codeToDaily[code]) !== D.callDaily) return false;
          var _cs = _getCallStatuses();
          if (_cs.length && _cs.indexOf(codeToStatus[code]) === -1) return false;
          return true;
        });
        h += window.CallTracker ? CallTracker.renderLogsPanelHtml(callsOfDaily) : '';
        return h;
      }

      if (isFollower && D.repSubTab === 'export') {
        h += _renderFollowerExportTab();
        return h;
      }
    }

    var archivedDailiesSet = new Set();
    D.shipments.forEach(function(s) { var v = s['ارشيف']; var isArch = v === true || v === 'true' || v === '1' || (String(v).trim() !== '' && String(v).trim() !== 'false' && String(v).trim() !== '0'); if (isArch && (s['اليومية'] || '').trim()) archivedDailiesSet.add(s['اليومية'].trim()); });

    if (isFollower) Object.keys(D.followerSummary || {}).forEach(function(dn) { var sm = D.followerSummary[dn]; if (sm.active === 0 && sm.archived > 0) archivedDailiesSet.add(dn); });
    var allowedStatuses = new Set(['قيد التوصيل', 'تم', 'تعديل سعر', 'شحن', 'الغاء', 'مؤجل']);
    var allDailySet = new Set();
    D.shipments.forEach(function(s) { var d = (s['اليومية'] || '').trim(); if (d) allDailySet.add(d); });
    if (isFollower) Object.keys(D.followerSummary || {}).forEach(function(dn) { allDailySet.add(dn); });
    var dailyWithAllowed = new Set();
    D.shipments.filter(function(s) { return allowedStatuses.has((s['الحالة'] || '').trim()); }).forEach(function(s) { var d = (s['اليومية'] || '').trim(); if (d) dailyWithAllowed.add(d); });
    var dailies = Array.from(allDailySet).filter(function(d) { return ((D.repArchiveFilter === 'نشطة' && !archivedDailiesSet.has(d)) || (D.repArchiveFilter === 'مؤرشفة' && archivedDailiesSet.has(d))); }).sort(function(a, b) { return _dailyToSortVal(b) - _dailyToSortVal(a); });

    var dailyBase = [];
    if (D.filters.daily) dailyBase = D.shipments.filter(function(s) { return (s['اليومية'] || '').trim() === D.filters.daily; });

    var favsRaw = localStorage.getItem('repFavorites');
    var favs = favsRaw ? JSON.parse(favsRaw) : {};
    var dismissedKey = isMonitorRole ? _getFollowerKey('dismissed') : 'repFollowupsDismissed';
    var dismissed = JSON.parse(localStorage.getItem(dismissedKey) || '{}');
    var sentKey = isMonitorRole ? _getFollowerKey('sent') : 'repFollowupsSent';
    var followupsSent = JSON.parse(localStorage.getItem(sentKey) || '{}');

    var statusCounts = { 'الكل': dailyBase.length, 'بدون مندوب': 0 };
    dailyBase.forEach(function(s) { var st = (s['الحالة'] || '').trim(); if (st) statusCounts[st] = (statusCounts[st] || 0) + 1; if (!(s['المندوب'] || '').trim()) statusCounts['بدون مندوب'] = (statusCounts['بدون مندوب'] || 0) + 1; });
    statusCounts['المفضلة'] = dailyBase.filter(function(s) { return favs[String(s.id || s.m)]; }).length;
    statusCounts['بحاجة لمتابعة'] = dailyBase.filter(function(s) { return FOLLOWUP_STATUSES.includes((s['الحالة'] || '').trim()) && !dismissed[String(s.id || s.m)]; }).length;

    var followupCount = (statusCounts['تعديل سعر'] || 0) + (statusCounts['شحن'] || 0) + (statusCounts['مؤجل'] || 0) + (statusCounts['الغاء'] || 0) + (statusCounts['قيد التوصيل'] || 0);
    var repPaid = 0, repComm = 0, repDoneCount = 0;
    dailyBase.forEach(function(s) { var st = (s['الحالة'] || '').trim(); if (_isEligible(st)) { repPaid += Number(s['المدفوع'] || 0); repComm += Number(s['عمولة المندوب'] || 0); repDoneCount++; } });
    var repRemittance = repPaid - repComm;
    // مجموع عمود المدفوع لكل حالة (يظهر داخل بطاقات تم وتعديل سعر وشحن)
    var paidByStatus = {};
    dailyBase.forEach(function(s) { var st = (s['الحالة'] || '').trim(); if (st) paidByStatus[st] = (paidByStatus[st] || 0) + Number(s['المدفوع'] || 0); });

    var totalDone = dailyBase.filter(function(s) { return _isEligible(s['الحالة']); }).length;
    var progressPct = dailyBase.length ? Math.round((totalDone / dailyBase.length) * 100) : 0;

    var followerTotal = dailyBase.length;
    var followerNeedsFollowup = dailyBase.filter(function(s) { return FOLLOWUP_STATUSES.includes((s['الحالة'] || '').trim()) && !dismissed[String(s.id || s.m)]; }).length;

    var filterOpts = { daily: dailies, zone: [], sender: [], rep: [] };
    var baseForOpts = D.filters.daily ? dailyBase : D.shipments.filter(function(s) { return !_isArchived(s); });
    filterOpts.zone = Array.from(new Set(baseForOpts.map(function(s) { return (s['الزون'] || '').trim(); }).filter(Boolean))).sort();
    filterOpts.sender = Array.from(new Set(baseForOpts.map(function(s) { return (s['الراسل'] || '').trim(); }).filter(Boolean))).sort();
    filterOpts.rep = Array.from(new Set(baseForOpts.map(function(s) { return (s['المندوب'] || '').trim(); }).filter(Boolean))).sort();
    // قبل اختيار اليومية لا تُعرض أسماء الراسلين والمندوبين والزون ولا أعدادها
    if (!D.filters.daily) { filterOpts.zone = []; filterOpts.sender = []; filterOpts.rep = []; }

    var filterCounts = {};
    var dailyC = {};
    D.shipments.forEach(function(s) { var d = (s['اليومية'] || '').trim(); if (!d) return; var isA = archivedDailiesSet.has(d); if (D.repArchiveFilter === 'نشطة' && isA) return; if (D.repArchiveFilter === 'مؤرشفة' && !isA) return; dailyC[d] = (dailyC[d] || 0) + 1; });
    if (isFollower) Object.keys(D.followerSummary || {}).forEach(function(dn) { var sm = D.followerSummary[dn]; var c = D.repArchiveFilter === 'مؤرشفة' ? sm.archived : sm.active; if (c) dailyC[dn] = c; });
    filterCounts.daily = dailyC;
    if (D.filters.daily) {
      var sc2 = {}, zc = {}, sc3 = {}, rc = {};
      dailyBase.forEach(function(s) { var st = (s['الحالة'] || '').trim(); if (st) sc2[st] = (sc2[st] || 0) + 1; var z = (s['الزون'] || '').trim(); if (z) zc[z] = (zc[z] || 0) + 1; var se = (s['الراسل'] || '').trim(); if (se) sc3[se] = (sc3[se] || 0) + 1; var r = (s['المندوب'] || '').trim(); if (r) rc[r] = (rc[r] || 0) + 1; });
      sc2['الكل'] = dailyBase.length;
      sc2['بدون مندوب'] = dailyBase.filter(function(s) { return !(s['المندوب'] || '').trim(); }).length;
      sc2['المفضلة'] = dailyBase.filter(function(s) { return favs[String(s.id || s.m)]; }).length;
      sc2['بحاجة لمتابعة'] = dailyBase.filter(function(s) { return FOLLOWUP_STATUSES.includes((s['الحالة'] || '').trim()) && !dismissed[String(s.id || s.m)]; }).length;
      filterCounts.status = sc2; filterCounts.zone = zc; filterCounts.sender = sc3; filterCounts.rep = rc;
    } else {
      filterCounts.status = {}; filterCounts.zone = {}; filterCounts.sender = {}; filterCounts.rep = {};
    }

    var archiveActive = 0, archiveArchived = 0;
    allDailySet.forEach(function(d) { if (archivedDailiesSet.has(d)) archiveArchived++; else archiveActive++; });

    var filteredShipments = dailyBase.filter(function(s) {
      if (D.filters.status !== 'المفضلة') { if (favs[String(s.id || s.m)]) return false; }
      if (D.filters.status) {
        if (D.filters.status === 'المفضلة') { if (!favs[String(s.id || s.m)]) return false; }
        else if (D.filters.status === 'بحاجة لمتابعة') { if (!FOLLOWUP_STATUSES.includes((s['الحالة'] || '').trim()) || dismissed[String(s.id || s.m)]) return false; }
        else { var ns = (s['الحالة'] || '').trim(); if (ns === 'الغاء') ns = 'الغاء'; if (ns !== D.filters.status) return false; }
      }
      var _zs = _getSelectedZones();
      if (_zs.length && _zs.indexOf((s['الزون'] || '').trim()) === -1) return false;
      var _selSenders = _getSelectedSenders();
      if (_selSenders.length && _selSenders.indexOf((s['الراسل'] || '').trim()) === -1) return false;
      var _rs = _getSelectedReps();
      if (isFollower && _rs.length && _rs.indexOf((s['المندوب'] || '').trim()) === -1) return false;
      if (D.filterNoRep && (s['المندوب'] || '').trim()) return false;
      if (D.filters.search.trim()) {
        var q = D.filters.search.toLowerCase();
        var ok = (s['اسم العميل'] || '').toLowerCase().includes(q) || (s['الهاتف'] || '').includes(q) || (s['هاتف بديل'] || '').includes(q) || (s['كود الشحنة'] || '').toLowerCase().includes(q) || (s['المندوب'] || '').toLowerCase().includes(q);
        if (!ok) return false;
      }
      return true;
    });
    var displayed = filteredShipments.slice(0, D.displayLimit);

    var animCls = D._skipStatAnim ? '' : ' stat-card-enter';
    if (isMonitorRole) {
      h += '<div class="grid grid-cols-2 gap-1 sm:gap-1.5 mb-1.5">';
      var fsActive1 = (!D.filters.status && !D.filterNoRep);
      h += '<div data-follower-stat="total" class="stat-card' + animCls + ' bg-bg-surface border rounded-xl px-2 py-1.5 shadow-sm cursor-pointer transition-all ' + (fsActive1 ? 'border-blue-500/70 bg-blue-500/5' : 'border-border-subtle hover:border-blue-500/40') + '" style="animation-delay:0ms">';
      h += '<div class="flex items-center justify-between gap-1"><span class="text-[10px] font-bold text-text-muted truncate">إجمالي</span><span class="text-sm font-black text-blue-600 dark:text-blue-400 tabular-nums">' + enNum(followerTotal) + '</span></div></div>';

      var fsActive2 = D.filters.status === 'بحاجة لمتابعة';
      h += '<div data-follower-stat="followup" class="stat-card' + (fsActive2 ? ' stat-filter-active' : (animCls + ' border-border-subtle hover:border-amber-500/40')) + ' bg-bg-surface border rounded-xl px-2 py-1.5 shadow-sm cursor-pointer transition-all" style="' + (fsActive2 ? '--pulse-rgb:245,158,11;' : 'animation-delay:30ms;') + '">';
      h += '<div class="flex items-center justify-between gap-1"><span class="text-[10px] font-bold text-text-muted truncate">متابعة</span><span class="text-sm font-black text-amber-600 dark:text-amber-400 tabular-nums">' + enNum(followerNeedsFollowup) + '</span></div></div>';
      h += '</div>';

      var gridStatuses = [
        { key: 'قيد التوصيل', iconName: 'truck', tc: 'text-amber-600 dark:text-amber-400', ibg: 'bg-amber-500/10', active: '245,158,11' },
        { key: 'بدون مندوب', iconName: 'alert-triangle', tc: 'text-slate-600 dark:text-slate-400', ibg: 'bg-slate-500/10', active: '148,163,184', noRep: true },
        { key: 'تم', iconName: 'check-circle', tc: 'text-emerald-600 dark:text-emerald-400', ibg: 'bg-emerald-500/10', active: '16,185,129' },
        { key: 'تعديل سعر', iconName: 'tag', tc: 'text-blue-600 dark:text-blue-400', ibg: 'bg-blue-500/10', active: '59,130,246' },
        { key: 'شحن', iconName: 'send', tc: 'text-cyan-600 dark:text-cyan-400', ibg: 'bg-cyan-500/10', active: '6,182,212' },
        { key: 'الغاء', iconName: 'x-circle', tc: 'text-red-600 dark:text-red-400', ibg: 'bg-red-500/10', active: '239,68,68' },
        { key: 'مؤجل', iconName: 'clock', tc: 'text-orange-600 dark:text-orange-400', ibg: 'bg-orange-500/10', active: '249,115,22' },
      ];
      h += '<div class="grid grid-cols-4 sm:grid-cols-7 gap-1 mb-2">';
      gridStatuses.forEach(function(gs, gsIdx) {
        var isAct = gs.noRep ? D.filterNoRep : (D.filters.status === gs.key);
        var activeInline = isAct ? ('--pulse-rgb:' + gs.active + ';') : ('animation-delay:' + Math.min(75 + gsIdx * 15, 160) + 'ms;');
        var gsCls = 'stat-card' + (isAct ? ' stat-filter-active' : (animCls + ' hover:border-border-strong'));
        h += '<div data-grid-status="' + (gs.noRep ? 'noRep' : gs.key) + '" class="' + gsCls + ' bg-bg-surface border border-border-subtle rounded-lg px-1.5 py-1 text-center shadow-sm cursor-pointer transition-all" style="' + activeInline + '">';
        h += '<div class="flex items-center justify-center gap-1"><span class="stat-icon ' + gs.tc + '">' + icon(gs.iconName, 'w-3 h-3') + '</span><span class="text-xs font-black tabular-nums ' + gs.tc + '">' + (statusCounts[gs.key] || 0) + '</span></div>';
        h += '<div class="text-[9px] font-bold text-text-muted truncate">' + gs.key + '</div></div>';
      });
      h += '</div>';
    } else {
      h += '<div class="grid grid-cols-4 gap-1 sm:gap-1.5 mb-1.5">';
      var statsItems = [
        { label: 'المدفوع', iconName: 'banknote', value: enNum(repPaid), tc: 'text-emerald-600 dark:text-emerald-400', ibg: 'bg-emerald-500/15' },
        { label: 'العمولة', iconName: 'coins', value: enNum(repComm), sub: enNum((statusCounts['تم'] || 0) + (statusCounts['تعديل سعر'] || 0) + (statusCounts['شحن'] || 0)), tc: 'text-amber-600 dark:text-amber-400', ibg: 'bg-amber-500/15' },
        { label: 'التوريد', iconName: 'landmark', value: enNum(repRemittance), sub: enNum((statusCounts['قيد التوصيل'] || 0) + (statusCounts['الغاء'] || 0) + (statusCounts['مؤجل'] || 0) + (statusCounts['تعديل سعر'] || 0) + (statusCounts['شحن'] || 0)), subTitle: 'قيد التوصيل + الغاء + مؤجل + تعديل سعر + شحن', tc: 'text-sky-600 dark:text-sky-400', ibg: 'bg-sky-500/15' },
        { label: 'الشحنات', iconName: 'package', value: enNum(dailyBase.length), tc: 'text-primary', ibg: 'bg-primary/15' },
      ];
      statsItems.forEach(function(item, stIdx) {
        h += '<div class="stat-card' + animCls + ' bg-bg-surface border border-border-subtle rounded-xl px-1.5 sm:px-2 py-1.5 shadow-sm hover:border-border-strong flex flex-col justify-between gap-0.5" style="animation-delay:' + (stIdx * 20) + 'ms">';
        h += '<div class="flex items-center justify-between gap-1"><span class="text-[10px] font-bold text-text-muted truncate">' + item.label + '</span><span class="w-5 h-5 rounded-md ' + item.ibg + ' flex items-center justify-center shrink-0"><span class="stat-icon ' + item.tc + '">' + icon(item.iconName, 'w-3 h-3') + '</span></span></div>';
        h += '<div class="text-xs sm:text-sm font-black tracking-tight tabular-nums leading-tight ' + item.tc + '">' + item.value + '</div>';
        if (item.sub) h += '<div class="text-[10px] font-extrabold tabular-nums leading-tight ' + (item.subCls || 'text-emerald-600 dark:text-emerald-400') + '" title="' + (item.subTitle || 'تم + تعديل سعر + شحن') + '">' + item.sub + '</div>';
        h += '</div>';
      });
      h += '</div>';

      var allStatusCards = [
        { key: 'قيد التوصيل', iconName: 'truck', tc: 'text-amber-600 dark:text-amber-400', ibg: 'bg-amber-500/15', active: '245,158,11' },
        { key: 'بحاجة لمتابعة', iconName: 'phone-call', tc: 'text-orange-600 dark:text-orange-400', ibg: 'bg-orange-500/15', active: '249,115,22' },
        { key: 'المفضلة', iconName: 'heart', tc: 'text-rose-600 dark:text-rose-400', ibg: 'bg-rose-500/15', active: '244,63,94' },
        { key: 'مؤجل', iconName: 'clock', tc: 'text-yellow-600 dark:text-yellow-400', ibg: 'bg-yellow-500/15', active: '234,179,8' },
        { key: 'تم', iconName: 'check-circle', tc: 'text-emerald-600 dark:text-emerald-400', ibg: 'bg-emerald-500/15', active: '16,185,129' },
        { key: 'تعديل سعر', iconName: 'tag', tc: 'text-blue-600 dark:text-blue-400', ibg: 'bg-blue-500/15', active: '59,130,246' },
        { key: 'شحن', iconName: 'send', tc: 'text-sky-600 dark:text-sky-400', ibg: 'bg-sky-500/15', active: '14,165,233' },
        { key: 'الغاء', iconName: 'x-circle', tc: 'text-red-600 dark:text-red-400', ibg: 'bg-red-500/15', active: '239,68,68' },
      ];
      h += '<div class="grid grid-cols-4 gap-1 sm:gap-1.5 mb-1.5">';
      allStatusCards.forEach(function(sc, scIdx) {
        var isAct = D.filters.status === sc.key;
        var actStyle = isAct ? ('--pulse-rgb:' + sc.active + ';') : ('animation-delay:' + (60 + scIdx * 15) + 'ms;');
        var scCls = 'stat-card' + (isAct ? ' stat-filter-active' : (animCls + ' hover:border-border-strong'));
        h += '<div data-grid-status="' + sc.key + '" class="' + scCls + ' bg-bg-surface border border-border-subtle rounded-xl px-1.5 sm:px-2 py-1.5 shadow-sm cursor-pointer flex flex-col justify-between gap-0.5 transition-all" style="' + actStyle + '">';
        h += '<div class="flex items-center justify-between gap-1"><span class="text-[10px] font-bold text-text-muted truncate">' + sc.key + '</span><span class="w-5 h-5 rounded-md ' + sc.ibg + ' flex items-center justify-center shrink-0"><span class="stat-icon ' + sc.tc + '">' + icon(sc.iconName, 'w-3 h-3') + '</span></span></div>';
        h += '<div class="text-xs sm:text-sm font-black tracking-tight tabular-nums leading-tight ' + sc.tc + '">' + (statusCounts[sc.key] || 0) + '</div>';
        if (['تم', 'تعديل سعر', 'شحن'].indexOf(sc.key) >= 0) h += '<div class="text-[10px] font-extrabold tabular-nums leading-tight ' + sc.tc + '">' + enNum(paidByStatus[sc.key] || 0) + '</div>';
        h += '</div>';
      });
      h += '</div>';

      h += '<div class="stat-card' + animCls + ' bg-bg-surface border border-border-subtle rounded-xl px-2.5 py-1.5 mb-1.5 shadow-sm flex items-center gap-2" style="animation-delay:140ms">';
      h += '<span class="text-[10px] font-bold text-text-main flex items-center gap-1 shrink-0"><span class="stat-icon text-primary">' + icon('target', 'w-3 h-3') + '</span> الإنجاز</span>';
      h += '<div class="flex-1 bg-black/10 dark:bg-white/10 rounded-full h-1.5 overflow-hidden"><div class="bg-primary h-1.5 rounded-full transition-all duration-500" style="width:' + progressPct + '%"></div></div>';
      h += '<span class="text-[11px] font-black text-primary tabular-nums shrink-0">' + progressPct + '% <span class="text-[9px] text-text-muted font-semibold">(' + totalDone + '/' + dailyBase.length + ')</span></span>';
      h += '</div>';

      if (window.GpsTracker) {
        var gpsOn = GpsTracker.isActive;
        var gpsMand = GpsTracker.isMandatory();
        var gpsText = GpsTracker.lastLat != null ? (GpsTracker.lastLat.toFixed(5) + ', ' + GpsTracker.lastLng.toFixed(5)) : (GpsTracker.lastError || (gpsOn ? 'جاري تحديد الموقع...' : 'متوقف — اضغط لتفعيل التتبع'));
        h += '<div class="hidden" aria-hidden="true">';
        h += '<div class="bg-bg-surface border ' + (gpsOn ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-border-subtle') + ' rounded-xl px-2.5 py-1.5 mb-2 shadow-sm flex items-center justify-between gap-2">';
        h += '<div class="flex items-center gap-1.5 min-w-0">';
        h += '<span class="w-6 h-6 rounded-md ' + (gpsOn ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-500/10 text-text-muted') + ' flex items-center justify-center shrink-0">' + icon('compass', 'w-3.5 h-3.5') + '</span>';
        h += '<div class="min-w-0"><div class="text-[10px] font-bold text-text-main flex items-center gap-1">' + (gpsOn ? '<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span><span>GPS نشط</span>' : '<span>مشاركة GPS</span>') + (gpsMand ? '<span class="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-500 text-[9px] font-bold">إلزامي من الإدارة</span>' : '') + '</div>';
        h += '<div id="rep-gps-coords" class="text-[9px] text-text-muted truncate tabular-nums" dir="ltr">' + escHtml(gpsText) + '</div></div></div>';
        h += '<div class="flex items-center gap-1 shrink-0">';
        h += '</div></div></div>';
      }
    }

    h += '<div id="rep-sticky-toolbar" class="sticky top-12 sm:top-14 z-30 bg-bg-main/95 backdrop-blur-md py-1.5 -mx-2 px-2 sm:mx-0 sm:px-0 mb-2 border-b border-border-subtle/70 shadow-sm">';
    h += '<div class="bg-bg-surface border border-border-subtle rounded-xl p-1.5 sm:p-2 space-y-1.5">';
    h += '<div class="flex gap-1.5 items-center">';
    h += '<div class="relative flex-1"><div class="absolute inset-y-0 right-0 flex items-center pr-2.5 pointer-events-none">' + icon('search', 'w-3.5 h-3.5 text-text-muted') + '</div>';
    h += '<input type="text" data-filter-search value="' + escHtml(D.filters.search) + '" class="w-full bg-bg-main text-text-main border border-border-strong rounded-lg pr-8 pl-2.5 py-1.5 text-xs focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors text-right" placeholder="بحث بالاسم، الهاتف، الكود..." />';
    h += '</div>';
    h += '<button type="button" data-toggle-actions class="w-8 h-8 shrink-0 bg-bg-main border border-border-strong rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-text-main flex items-center justify-center transition-colors cursor-pointer" title="' + (D.actionsHidden ? 'إظهار الأزرار' : 'إخفاء الأزرار') + '">' + (D.actionsHidden ? icon('eye', 'w-4 h-4') : icon('eye-off', 'w-4 h-4')) + '</button>';
    h += '</div>';

    h += '<div class="grid ' + (isFollower ? 'grid-cols-3 sm:grid-cols-5' : 'grid-cols-4') + ' gap-1 sm:gap-1.5">';
    var archActive = D.repArchiveFilter === 'نشطة';
    var archLabel = archActive ? 'نشطة' : 'مؤرشفة';
    var archCount = archActive ? archiveActive : archiveArchived;
    var archColor = archActive ? 'bg-primary/10 border-primary text-primary' : 'bg-red-500/10 border-red-500/40 text-red-500';

    var dailyOptsList = filterOpts.daily.map(function(opt) {
      return {
        value: opt,
        label: opt,
        count: (filterCounts.daily || {})[opt],
        isArchived: archivedDailiesSet.has(opt)
      };
    });

    var zoneOptsList = filterOpts.zone.map(function(opt) {
      return { value: opt, label: opt, count: (filterCounts.zone || {})[opt] };
    });
    h += _msHtml({ id: 'rep-zone-multi', icon: 'map-pin', allLabel: 'كل الزون', plural: 'زون', selected: _getSelectedZones(), options: zoneOptsList });

    var senderOptsList = filterOpts.sender.map(function(opt) {
      return { value: opt, label: opt, count: (filterCounts.sender || {})[opt] };
    });
    var selSenders = _getSelectedSenders().filter(function(x) { return senderOptsList.some(function(o) { return o.value === x; }); });
    var sLabel = !selSenders.length ? 'كل الراسلين' : (selSenders.length === 1 ? selSenders[0] : (enNum(selSenders.length) + ' راسلين'));
    h += _msHtml({ id: 'rep-sender-multi', icon: 'building', allLabel: 'كل الراسلين', plural: 'راسلين', selected: selSenders, options: senderOptsList });
    if (isFollower) {
      var repOptsList = filterOpts.rep.map(function(opt) {
        return { value: opt, label: opt, count: (filterCounts.rep || {})[opt] };
      });
      h += _msHtml({ id: 'rep-rep-multi', icon: 'user', allLabel: 'كل المناديب', plural: 'مندوب', selected: _getSelectedReps(), options: repOptsList });
    }
    h += '</div></div></div>';

    var hasAnySubFilter = !!(D.filters.status || _getSelectedZones().length || _getSelectedSenders().length || (isFollower && _getSelectedReps().length) || D.filters.search.trim() || D.filterNoRep);
    h += '<div class="flex flex-wrap items-center justify-between gap-2 mb-2">';
    h += '<div class="flex items-center gap-1.5 text-xs text-text-muted font-medium"><span>النتائج: <span class="text-text-main font-extrabold tabular-nums">' + filteredShipments.length + '</span> شحنة</span>';
    if (D.filters.status || D.filterNoRep) {
      h += '<span aria-hidden="true">·</span><span class="text-[11px] font-bold text-primary">' + escHtml(D.filterNoRep ? 'بدون مندوب' : D.filters.status) + '</span>';
    }
    h += '</div>';
    if (hasAnySubFilter) {
      h += '<button type="button" data-clear-rep-filters class="text-[11px] font-bold text-red-500 hover:text-red-400 flex items-center gap-1 px-2 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/15 transition-colors cursor-pointer">' + icon('x', 'w-3 h-3') + ' مسح الفلاتر</button>';
    }
    h += '</div>';

    h += '<div class="flex flex-col gap-2" id="cards-container">';
    if (displayed.length > 0) {
      displayed.forEach(function(s) { h += _renderShipmentCard(s, { favs: favs, followupsSent: followupsSent, repFilters: D.filters }); });
    } else {
      h += '<div class="bg-bg-surface rounded-xl p-6 sm:p-8 border border-border-subtle text-center flex flex-col items-center shadow-sm"><div class="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-2.5">' + icon('box', 'w-6 h-6 text-primary') + '</div><p class="text-text-main font-bold text-sm">' + (!D.filters.daily ? 'اختر اليومية لعرض الشحنات' : 'لا توجد شحنات مطابقة') + '</p><p class="text-text-muted text-xs mt-1">' + (!D.filters.daily ? 'يمكنك اختيار اليومية من القائمة أعلاه للبدء' : 'حاول تغيير معايير البحث أو مسح الفلاتر') + '</p></div>';
    }
    h += '</div>';
    if (filteredShipments.length > D.displayLimit) {
      h += '<div class="mt-4 flex justify-center"><button type="button" data-show-more class="bg-bg-surface hover:bg-black/5 dark:hover:bg-white/5 border border-border-strong text-text-main px-5 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-sm">عرض المزيد...</button></div>';
    }
    return h;
  }

  function _renderNotifPanel() {
    var panel = document.getElementById('notif-panel');
    var badge = document.getElementById('notif-badge');
    if (!panel) return;
    var permOk = ('Notification' in window) && Notification.permission === 'granted';
    var topBar = !permOk
      ? '<div class="px-3 py-2 bg-primary/10 border-b border-border-subtle flex items-center justify-between gap-2"><span class="text-[11px] font-bold text-text-main">إشعارات خارج التطبيق</span><button type="button" id="notif-enable-os" class="px-2.5 py-1 rounded-lg bg-primary text-white text-[11px] font-bold cursor-pointer">تفعيل</button></div>'
      : '';
    if (!D.notifSeen) D.notifSeen = {};
    var _nKey = function(n) { return n ? String(n.id || ((n.title || '') + '|' + (n.desc || ''))) : ''; };
    if (D.notifications.length === 0) {
      panel.innerHTML = topBar + '<div class="text-center py-6 text-text-muted text-sm">لا توجد إشعارات</div>';
    } else {
      var h = topBar;
      D.notifications.forEach(function(n) {
        var clickable = n && n.adminTab;
        var isUnread = !D.notifSeen[_nKey(n)];
        var stateCls = isUnread
          ? ' bg-primary/10 dark:bg-primary/20 border-s-4 border-s-primary'
          : ' bg-white dark:bg-bg-surface border-s-4 border-s-transparent';
        var dot = isUnread ? '<span class="inline-block w-2 h-2 rounded-full bg-primary align-middle ms-1.5"></span>' : '';
        var titleCls = isUnread ? 'text-sm font-bold text-text-main' : 'text-sm font-semibold text-text-main opacity-80';
        h += '<div' + (clickable ? ' data-notif-admin-tab="' + escHtml(n.adminTab) + '"' : '') + ' class="px-4 py-3 border-b border-border-subtle last:border-b-0 transition-colors' + stateCls + (clickable ? ' cursor-pointer hover:brightness-95 dark:hover:brightness-110' : '') + '"><div class="' + titleCls + ' break-words">' + escHtml(n.title) + dot + '</div><div class="text-xs text-text-muted mt-0.5 break-words">' + escHtml(n.desc) + '</div></div>';
      });
      panel.innerHTML = h;
    }
    panel.querySelectorAll('[data-notif-admin-tab]').forEach(function(el) {
      el.addEventListener('click', function(e) {
        e.stopPropagation();
        var tab = this.getAttribute('data-notif-admin-tab');
        if (!tab) return;
        D.adminTab = tab;
        localStorage.setItem('adminActiveTab', tab);
        D.notifOpen = false;
        _renderNotifPanel();
        _renderDashboardMain();
      });
    });
    var osBtn = document.getElementById('notif-enable-os');
    if (osBtn && window.PwaPushManager) {
      osBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        PwaPushManager.requestNotificationsAndPush().then(function() { _renderNotifPanel(); });
      });
    }
    panel.classList.toggle('hidden', !D.notifOpen);
    if (D.notifOpen) D.notifications.forEach(function(n) { D.notifSeen[_nKey(n)] = true; });
    var unread = D.notifications.filter(function(n) { return !D.notifSeen[_nKey(n)]; }).length;
    if (badge) {
      if (unread > 0) {
        badge.textContent = unread > 99 ? '99+' : unread;
        badge.classList.remove('hidden');
        badge.classList.add('flex');
      } else {
        badge.classList.add('hidden');
        badge.classList.remove('flex');
      }
    }
  }

  function _bindCardEvents() {
    document.querySelectorAll('[data-shipment-id]').forEach(function(card) {
      var sid = card.getAttribute('data-shipment-id');
      var shipment = D.shipments.find(function(s) { return String(s.id || s.m) === sid; });
      if (!shipment) return;
      var cardPhones = _extractPhones(shipment);

      card.querySelectorAll('[data-action]').forEach(function(btn) {
        btn.addEventListener('click', function(e) {
          var action = this.getAttribute('data-action');
          if (action === 'call-direct') {
            if (window.CallTracker) CallTracker.logAttempt(shipment, cardPhones[0] || shipment['الهاتف'] || '', 'call');
            return;
          }
          if (action === 'wa-direct') {
            if (window.CallTracker) CallTracker.logAttempt(shipment, cardPhones[0] || shipment['الهاتف'] || '', 'whatsapp');
            return;
          }
          e.stopPropagation();
          if (action === 'copy') _copyDetails(shipment);
          else if (action === 'fav') { _toggleFav(sid); _rerenderDashboard(); }
          else if (action === 'done') _updateStatus(shipment, 'تم');
          else if (action === 'followup') _doFollowup(shipment);
          else if (action === 'dismiss-followup') _dismissFollowup(shipment);
          else if (action === 'postpone') _showPostponeDialog(shipment);
          else if (action === 'reject') _showRejectDialog(shipment);
          else if (action === 'price-edit') _showPriceEditDialog(shipment);
          else if (action === 'call') _handleCall(shipment);
          else if (action === 'whatsapp') _handleWA(shipment);
          else if (action === 'map-options') _showMapOptionsDialog(shipment);
        });
      });
    });
  }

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

  function _showPriceEditDialog(shipment) {
    if (_isArchived(shipment)) { Toast.error('لا يمكن تعديل شحنة مؤرشفة'); return; }
    _peMode = 'تعديل سعر';
    var content = '';
    content += '<div class="flex gap-2 mb-3">';
    content += '<button data-pe-mode="تعديل سعر" class="flex-1 p-3 rounded-xl border-2 cursor-pointer text-center font-bold text-sm transition-colors border-purple-400 bg-purple-500/20 text-purple-600 dark:text-purple-400">💰 تعديل سعر</button>';
    content += '<button data-pe-mode="شحن" class="flex-1 p-3 rounded-xl border-2 cursor-pointer text-center font-bold text-sm transition-colors border-purple-400/30 bg-purple-500/5 text-purple-500/70">🚚 شحن</button>';
    content += '</div>';
    content += '<div class="text-right"><label class="text-sm font-bold text-text-muted mb-1 block">السعر الجديد <span class="text-red-500">*</span></label>';
    content += '<input type="number" data-pe-price class="w-full p-2.5 rounded-xl border border-border-strong bg-bg-main text-text-main text-sm font-bold focus:outline-none focus:ring-2 focus:ring-purple-400" placeholder="أدخل السعر الجديد" inputMode="decimal" /></div>';
    content += '<div class="flex gap-2 mt-4">';
    content += '<button data-pe-cancel class="flex-1 bg-bg-main border border-border-strong text-text-muted font-bold py-2.5 rounded-xl text-sm cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors">الغاء</button>';
    content += '<button data-pe-confirm class="flex-1 bg-purple-600 hover:bg-purple-700 text-white font-bold py-2.5 rounded-xl text-sm cursor-pointer transition-colors">تحديث</button>';
    content += '</div>';
    _showDialog('تحديث الحالة', content);

    document.querySelectorAll('[data-pe-mode]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        _peMode = this.getAttribute('data-pe-mode');
        document.querySelectorAll('[data-pe-mode]').forEach(function(b) {
          var isActive = b.getAttribute('data-pe-mode') === _peMode;
          b.className = 'flex-1 p-3 rounded-xl border-2 cursor-pointer text-center font-bold text-sm transition-colors ' + (isActive
            ? (_peMode === 'تعديل سعر' ? 'border-purple-400 bg-purple-500/20 text-purple-600 dark:text-purple-400' : 'border-sky-400 bg-sky-500/20 text-sky-600 dark:text-sky-400')
            : (_peMode === 'تعديل سعر' ? 'border-purple-400/30 bg-purple-500/5 text-purple-500/70' : 'border-sky-400/30 bg-sky-500/5 text-sky-500/70'));
        });
      });
    });
    document.querySelector('[data-pe-cancel]') && document.querySelector('[data-pe-cancel]').addEventListener('click', _closeDialog);
    document.querySelector('[data-pe-confirm]') && document.querySelector('[data-pe-confirm]').addEventListener('click', function() {
      var priceEl = document.querySelector('[data-pe-price]');
      var price = priceEl ? priceEl.value : '';
      if (!price || price === '0' || isNaN(parseFloat(price))) { Toast.error('يرجى إدخال سعر صحيح'); return; }
      _closeDialog();
      _updateStatus(shipment, _peMode, { 'المدفوع': price });
    });
  }

  /* ================================================================
     FOLLOWER: SENDER EXCEL (.XLSX) EXPORT & WHATSAPP DISPATCH
     ================================================================ */

  function _normSenderKey(str) {
    return String(str || '')
      .replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\uFEFF]/g, '')
      .replace(/\u00A0/g, ' ')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }

  function _isSenderUserRow(u) {
    if (!u || u.approved === false) return false;
    var r = String(u.role || '').trim().toLowerCase();
    return r === 'sender' || r === 'راسل';
  }

  function _extractPhoneFromUserRow(u) {
    if (!u) return '';
    var direct = _toWesternDigits(u.phone || '').trim();
    if (direct && _formatPhoneWA(direct)) return direct;
    var email = String(u.email || '').trim();
    var m = email.match(/^([^@]+)@qqq\.app$/i);
    if (m && m[1]) {
      var fromEmail = _toWesternDigits(m[1]).trim();
      if (fromEmail && _formatPhoneWA(fromEmail)) return fromEmail;
    }
    return direct;
  }

  async function _fetchSenderPhones(force) {
    if (D.senderPhonesLoaded && !force) return;
    try {
      var tables = getTableNames();
      var rows = null;
      var hadPermErr = false;

      try {
        var rpcRes = await supabaseClient.rpc('get_registered_senders');
        if (!rpcRes.error && Array.isArray(rpcRes.data)) {
          rows = rpcRes.data;
        }
      } catch(e) {}

      if (!Array.isArray(rows)) {
        var res = await supabaseClient.from(tables.users).select('id,username,phone,email,role,approved');
        if (res.error && res.error.code !== '42501') {
          res = await supabaseClient.from(tables.users).select('id,username,phone,role');
        }
        if (!res.error && Array.isArray(res.data)) {
          rows = res.data;
        } else if (res.error) {
          hadPermErr = true;
        }
      }

      if (Array.isArray(rows)) {
        var map = {};
        var registered = [];
        var seenReg = {};
        rows.forEach(function(u) {
          var name = String(u.username || '').trim();
          var ph = _extractPhoneFromUserRow(u);
          var isSender = _isSenderUserRow(u);
          if (isSender && name) {
            var nkReg = _normSenderKey(name);
            if (!seenReg[nkReg]) {
              seenReg[nkReg] = true;
              registered.push({ id: u.id, username: name, phone: ph });
            }
          }
          if (name && ph && isSender) {
            map[name] = ph;
            map[_normSenderKey(name)] = ph;
          }
        });
        rows.forEach(function(u) {
          var name = String(u.username || '').trim();
          var ph = _extractPhoneFromUserRow(u);
          if (name && ph) {
            if (!map[name]) map[name] = ph;
            var nk = _normSenderKey(name);
            if (!map[nk]) map[nk] = ph;
          }
        });
        registered.sort(function(a, b) { return a.username.localeCompare(b.username, 'ar'); });
        D.registeredSenders = registered;
        D.senderPhonesMap = map;
        D.senderPhonesLoaded = true;
        var isFol = typeof Auth !== 'undefined' && Auth.user && Auth.user.role === 'follower';
        D.senderPhonesRestricted = !!(isFol && registered.length === 0 && (hadPermErr || rows.length <= 1));
      } else {
        var isFolOnly = typeof Auth !== 'undefined' && Auth.user && Auth.user.role === 'follower';
        D.senderPhonesRestricted = !!(isFolOnly && hadPermErr);
      }
    } catch(e) {}
  }

  function _getSavedSenderPhones() {
    try {
      var raw = localStorage.getItem(_getFollowerKey('sender_phones'));
      return raw ? JSON.parse(raw) : {};
    } catch(e) { return {}; }
  }

  function _saveSenderPhone(senderName, phone) {
    var name = (senderName || '').trim();
    if (!name) return;
    var map = _getSavedSenderPhones();
    var clean = _toWesternDigits(phone || '').trim();
    if (clean) map[name] = clean;
    else delete map[name];
    localStorage.setItem(_getFollowerKey('sender_phones'), JSON.stringify(map));
  }

  function _getSenderPhone(senderName, registeredPhone) {
    var name = (senderName || '').trim();
    var regPh = String(registeredPhone || '').trim();
    if (!name) return regPh;
    var saved = _getSavedSenderPhones();
    var savedVal = '';
    if (Object.prototype.hasOwnProperty.call(saved, name) && saved[name]) {
      savedVal = String(saved[name]).trim();
    } else {
      var nk = _normSenderKey(name);
      var savedMatchKey = Object.keys(saved).find(function(k) { return _normSenderKey(k) === nk && saved[k]; });
      if (savedMatchKey) savedVal = String(saved[savedMatchKey]).trim();
    }
    if (savedVal && _formatPhoneWA(savedVal)) return savedVal;
    if (regPh) return regPh;
    var nkLookup = _normSenderKey(name);
    var mapVal = String((D.senderPhonesMap && (D.senderPhonesMap[name] || D.senderPhonesMap[nkLookup])) || '').trim();
    return mapVal || savedVal;
  }

  var _crcTable = null;
  function _xlsxCrc32(bytes) {
    if (!_crcTable) {
      _crcTable = new Uint32Array(256);
      for (var i = 0; i < 256; i++) {
        var c = i;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        _crcTable[i] = c >>> 0;
      }
    }
    var crc = 0xFFFFFFFF;
    for (var j = 0; j < bytes.length; j++) {
      crc = _crcTable[(crc ^ bytes[j]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function _buildZipStore(entries) {
    var enc = new TextEncoder();
    var parts = [];
    var cdParts = [];
    var offset = 0;
    entries.forEach(function(ent) {
      var nameBytes = enc.encode(ent.name);
      var dataBytes = ent.bytes instanceof Uint8Array ? ent.bytes : enc.encode(String(ent.bytes || ''));
      var crc = _xlsxCrc32(dataBytes);
      var lf = new Uint8Array(30 + nameBytes.length);
      var ldv = new DataView(lf.buffer);
      ldv.setUint32(0, 0x04034b50, true);
      ldv.setUint16(4, 20, true);
      ldv.setUint16(6, 0x0800, true);
      ldv.setUint16(8, 0, true);
      ldv.setUint16(10, 0, true);
      ldv.setUint16(12, 0x5421, true);
      ldv.setUint32(14, crc, true);
      ldv.setUint32(18, dataBytes.length, true);
      ldv.setUint32(22, dataBytes.length, true);
      ldv.setUint16(26, nameBytes.length, true);
      ldv.setUint16(28, 0, true);
      lf.set(nameBytes, 30);
      parts.push(lf, dataBytes);

      var cf = new Uint8Array(46 + nameBytes.length);
      var cdv = new DataView(cf.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true);
      cdv.setUint16(6, 20, true);
      cdv.setUint16(8, 0x0800, true);
      cdv.setUint16(10, 0, true);
      cdv.setUint16(12, 0, true);
      cdv.setUint16(14, 0x5421, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, dataBytes.length, true);
      cdv.setUint32(24, dataBytes.length, true);
      cdv.setUint16(28, nameBytes.length, true);
      cdv.setUint16(30, 0, true);
      cdv.setUint16(32, 0, true);
      cdv.setUint16(34, 0, true);
      cdv.setUint16(36, 0, true);
      cdv.setUint32(38, 0, true);
      cdv.setUint32(42, offset, true);
      cf.set(nameBytes, 46);
      cdParts.push(cf);

      offset += lf.length + dataBytes.length;
    });
    var cdSize = cdParts.reduce(function(a, b) { return a + b.length; }, 0);
    var eocd = new Uint8Array(22);
    var edv = new DataView(eocd.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(4, 0, true);
    edv.setUint16(6, 0, true);
    edv.setUint16(8, entries.length, true);
    edv.setUint16(10, entries.length, true);
    edv.setUint32(12, cdSize, true);
    edv.setUint32(16, offset, true);
    edv.setUint16(20, 0, true);

    var totalLen = offset + cdSize + eocd.length;
    var out = new Uint8Array(totalLen);
    var pos = 0;
    parts.forEach(function(p) { out.set(p, pos); pos += p.length; });
    cdParts.forEach(function(p) { out.set(p, pos); pos += p.length; });
    out.set(eocd, pos);
    return out;
  }

  function _xmlEsc(val) {
    return String(val == null ? '' : val)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function _xlsxColLetter(idx) {
    var s = '';
    var n = idx + 1;
    while (n > 0) {
      var r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function _buildSenderXlsxBlob(senderName, shipments) {
    // الأعمدة بالترتيب المطلوب من الراسل
    var SPEC = [
      { h: 'اسم العميل', w: 22, k: 'اسم العميل' },
      { h: 'العنوان', w: 32, k: 'العنوان' },
      { h: 'الزون', w: 16, k: 'الزون' },
      { h: 'المنتج', w: 22, k: 'المنتج' },
      { h: 'الهاتف', w: 16, k: 'الهاتف', en: true },
      { h: 'هاتف بديل', w: 16, k: 'هاتف بديل', en: true },
      { h: 'المبلغ', w: 12, k: 'المبلغ', num: true, sum: true },
      { h: 'الراسل', w: 18, k: 'الراسل' },
      { h: 'كود الشحنة', w: 16, k: 'كود الشحنة', en: true },
      { h: 'المندوب', w: 18, k: 'المندوب' },
      { h: 'الحالة', w: 16, k: 'الحالة' },
      { h: 'سبب الحالة', w: 22, k: 'سبب الحالة' },
      { h: 'ملاحظات', w: 24, k: 'ملاحظات' },
      { h: 'المدفوع', w: 12, k: 'المدفوع', num: true, sum: true },
      { h: 'الصافي', w: 12, k: 'الصافي', num: true, sum: true },
      { h: 'الشحن', w: 12, k: 'الشحن', num: true, sum: true },
      { h: 'عدد', w: 10, k: 'عدد', num: true },
      { h: 'اليومية', w: 14, k: 'اليومية', en: true },
      { h: 'تاريخ التحديث', w: 16, k: 'تاريخ التحديث', en: true }
    ];
    var cols = SPEC.map(function(c) { return { header: c.h, width: c.w }; });

    function cellXml(rIdx, cIdx, val, styleIdx, isNum) {
      var ref = _xlsxColLetter(cIdx) + rIdx;
      var sAttr = styleIdx ? (' s="' + styleIdx + '"') : '';
      if (isNum) {
        var num = Number(val);
        if (!isFinite(num)) num = 0;
        return '<c r="' + ref + '"' + sAttr + '><v>' + num + '</v></c>';
      }
      return '<c r="' + ref + '"' + sAttr + ' t="inlineStr"><is><t xml:space="preserve">' + _xmlEsc(val) + '</t></is></c>';
    }

    var rowsXml = [];
    var headerCells = cols.map(function(col, ci) { return cellXml(1, ci, col.header, 1, false); }).join('');
    rowsXml.push('<row r="1" ht="24" customHeight="1">' + headerCells + '</row>');

    var sums = SPEC.map(function() { return 0; });
    shipments.forEach(function(s, idx) {
      var rowNum = idx + 2;
      var vals = SPEC.map(function(c, ci) {
        var raw = s[c.k];
        if (c.num) {
          var n = Number(raw || 0) || 0;
          if (c.sum) sums[ci] += n;
          return { v: n, n: true };
        }
        var text = raw == null ? '' : String(raw);
        if (c.en) text = enNum(text);
        return { v: text, n: false };
      });
      var cXml = vals.map(function(item, ci) { return cellXml(rowNum, ci, item.v, 0, item.n); }).join('');
      rowsXml.push('<row r="' + rowNum + '">' + cXml + '</row>');
    });

    var totRowNum = shipments.length + 2;
    var totVals = SPEC.map(function(c, ci) {
      if (ci === 0) return { v: 'الإجمالي', n: false };
      if (ci === 1) return { v: shipments.length + ' شحنة', n: false };
      if (c.sum) return { v: sums[ci], n: true };
      return { v: '', n: false };
    });
    rowsXml.push('<row r="' + totRowNum + '" ht="22" customHeight="1">' + totVals.map(function(item, ci) { return cellXml(totRowNum, ci, item.v, 2, item.n); }).join('') + '</row>');

    var colsXml = '<cols>' + cols.map(function(c, ci) {
      return '<col min="' + (ci + 1) + '" max="' + (ci + 1) + '" width="' + c.width + '" customWidth="1"/>';
    }).join('') + '</cols>';

    var sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="19"/>' +
      colsXml +
      '<sheetData>' + rowsXml.join('') + '</sheetData>' +
      '</worksheet>';

    var safeSheetTitle = String(senderName || 'الشحنات').replace(/[\[\]:*?/\\]/g, '').trim().slice(0, 31) || 'الشحنات';
    var workbookXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="' + _xmlEsc(safeSheetTitle) + '" sheetId="1" r:id="rId1"/></sheets>' +
      '</workbook>';

    var stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="3">' +
        '<font><sz val="11"/><name val="Arial"/></font>' +
        '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>' +
        '<font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Arial"/></font>' +
      '</fonts>' +
      '<fills count="4">' +
        '<fill><patternFill patternType="none"/></fill>' +
        '<fill><patternFill patternType="gray125"/></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FF0EA5E9"/></patternFill></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>' +
      '</fills>' +
      '<borders count="2">' +
        '<border><left/><right/><top/><bottom/><diagonal/></border>' +
        '<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>' +
      '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="3">' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1" applyBorder="1"><alignment horizontal="right" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyAlignment="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyAlignment="1" applyBorder="1"><alignment horizontal="right" vertical="center"/></xf>' +
      '</cellXfs>' +
      '</styleSheet>';

    var contentTypesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '</Types>';

    var rootRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>';

    var wbRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>';

    var zipBytes = _buildZipStore([
      { name: '[Content_Types].xml', bytes: contentTypesXml },
      { name: '_rels/.rels', bytes: rootRelsXml },
      { name: 'xl/workbook.xml', bytes: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', bytes: wbRelsXml },
      { name: 'xl/styles.xml', bytes: stylesXml },
      { name: 'xl/worksheets/sheet1.xml', bytes: sheetXml }
    ]);

    return new Blob([zipBytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  function _downloadBlobFile(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function() { URL.revokeObjectURL(url); }, 1500);
  }

  function _blobToBase64(blob) {
    return new Promise(function(resolve, reject) {
      var fr = new FileReader();
      fr.onload = function() { var r = String(fr.result || ''); resolve(r.indexOf(',') >= 0 ? r.split(',')[1] : r); };
      fr.onerror = function() { reject(fr.error); };
      fr.readAsDataURL(blob);
    });
  }

  function _openWhatsAppUrl(url) {
    var a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function _canShareXlsxFiles() {
    try {
      return typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        typeof File === 'function' &&
        navigator.canShare({ files: [new File(['x'], 'test.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })] });
    } catch(e) { return false; }
  }

  function _buildSenderWhatsAppSummary(senderName, shipments, dailyLabel) {
    var done = 0, inTransit = 0, delayedOrCancel = 0, totalAmount = 0, totalPaid = 0;
    shipments.forEach(function(s) {
      var st = _normalizeStatus(s);
      if (st === 'تم' || st === 'تم التسليم' || st === 'شحن' || st === 'تعديل سعر' || st === 'استلم جزئي') done++;
      else if (st === 'قيد التوصيل') inTransit++;
      else if (st === 'مؤجل' || st === 'الغاء') delayedOrCancel++;
      totalAmount += Number(s['المبلغ'] || 0) || 0;
      totalPaid += Number(s['المدفوع'] || 0) || 0;
    });
    return (
      'مرفق كشف شحنات الإكسل (' + (dailyLabel || 'كل اليوميات') + ')\n' +
      'إجمالي الشحنات: ' + enNum(shipments.length) + '\n' +
      'تم/تعديل/شحن: ' + enNum(done) + ' | قيد التوصيل: ' + enNum(inTransit) + (delayedOrCancel ? (' | مؤجل/الغاء: ' + enNum(delayedOrCancel)) : '')
    );
  }

  async function _handleSenderExportAction(senderName, shipments, mode, rawPhoneOverride, registeredPhone) {
    if (!shipments || !shipments.length) {
      Toast.error('لا توجد شحنات لتصديرها لهذا الراسل');
      return;
    }
    var safeSender = String(senderName || 'الراسل').replace(/[\\/:*?"<>|]/g, '_').trim() || 'الراسل';
    var dailyPart = D.exportDaily ? String(D.exportDaily).replace(/[\\/:*?"<>|]/g, '-') : 'الكل';
    var fileName = 'شحنات_' + safeSender + '_' + dailyPart + '.xlsx';
    var blob = _buildSenderXlsxBlob(senderName, shipments);
    var dailyLabel = D.exportDaily || (D.exportArchive === 'نشطة' ? 'اليوميات النشطة' : (D.exportArchive === 'مؤرشفة' ? 'اليوميات المؤرشفة' : 'كل اليوميات'));
    var msgText = _buildSenderWhatsAppSummary(senderName, shipments, dailyLabel);

    if (mode === 'download') {
      _downloadBlobFile(blob, fileName);
      Toast.success('تم تصدير ملف الإكسل: ' + fileName);
      return;
    }

    if (mode === 'share' && _canShareXlsxFiles()) {
      try {
        var xlsxFile = new File([blob], fileName, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        await navigator.share({ files: [xlsxFile], title: 'كشف شحنات - ' + senderName, text: msgText });
        Toast.success('تم فتح مشاركة ملف الإكسل');
        return;
      } catch(e) {
        if (e && e.name === 'AbortError') return;
      }
    }

    if (mode === 'share-wa') {
      // لا يوجد رقم واتساب للراسل: مشاركة ملف الإكسل إلى واتساب ليختار المستخدم الرقم هناك
      if (_canShareXlsxFiles()) {
        try {
          var shareFile = new File([blob], fileName, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
          await navigator.share({ files: [shareFile], title: 'كشف شحنات - ' + senderName, text: msgText });
          Toast.success('تم فتح مشاركة الملف، اختر واتساب ثم الرقم');
          return;
        } catch(e) {
          if (e && e.name === 'AbortError') return;
        }
      }
      // تطبيق أندرويد: مشاركة الملف الفعلي إلى واتساب عبر الجسر الأصلي
      if (window.QQQ && typeof window.QQQ.shareXlsx === 'function') {
        try {
          var b64 = await _blobToBase64(blob);
          if (window.QQQ.shareXlsx(b64, fileName, msgText) === true) {
            Toast.success('تم فتح واتساب لمشاركة الملف، اختر المحادثة');
            return;
          }
        } catch(e) {}
      }
      // لا توجد مشاركة للملف هنا: تنزيل الملف فقط (بدون نص يدّعي أنه مرفق)
      _downloadBlobFile(blob, fileName);
      Toast.error('المشاركة المباشرة غير متاحة في هذا الجهاز، تم تنزيل الملف');
      return;
    }

    var typedPhone = rawPhoneOverride != null ? String(rawPhoneOverride).trim() : '';
    var phoneVal = typedPhone || _getSenderPhone(senderName, registeredPhone);
    var waNum = _formatPhoneWA(phoneVal);
    if (!waNum) {
      Toast.error('يرجى إدخال رقم واتساب الراسل أولاً');
      var inp = Array.from(document.querySelectorAll('[data-export-phone]')).find(function(el) {
        return el.getAttribute('data-sender-key') === senderName;
      });
      if (inp) inp.focus();
      return;
    }
    _saveSenderPhone(senderName, phoneVal);
    _downloadBlobFile(blob, fileName);
    var waUrl = 'https://api.whatsapp.com/send?phone=' + encodeURIComponent(waNum) + '&text=' + encodeURIComponent(msgText);
    _openWhatsAppUrl(waUrl);
    Toast.success('تم تنزيل ملف الإكسل وفتح واتساب الراسل — أرفق الملف في المحادثة');
  }

  function _getExportFilteredShipments() {
    var archMode = D.exportArchive || 'نشطة';
    var base = D.shipments.filter(function(s) {
      var arch = _isArchived(s);
      if (archMode === 'نشطة' && arch) return false;
      if (archMode === 'مؤرشفة' && !arch) return false;
      if (D.exportDaily && (s['اليومية'] || '').trim() !== D.exportDaily) return false;
      var _es = _getExportStatuses();
      if (_es.length) {
        var st = _normalizeStatus(s);
        var okE = _es.some(function(v) { return v === 'بحاجة لمتابعة' ? FOLLOWUP_STATUSES.includes(st) : st === v; });
        if (!okE) return false;
      }
      return true;
    });
    return base;
  }

  function _groupShipmentsBySender(list) {
    var groupsMap = {};
    var byPhoneDigits = {};
    (D.registeredSenders || []).forEach(function(reg) {
      var nk = _normSenderKey(reg.username);
      if (!nk) return;
      if (!groupsMap[nk]) {
        groupsMap[nk] = {
          sender: reg.username,
          isRegistered: true,
          registeredPhone: reg.phone || '',
          shipments: [],
          totalAmount: 0,
          totalPaid: 0,
          done: 0,
          inTransit: 0,
          other: 0
        };
      }
      var phDigits = _normalizePhoneDigits(reg.phone || '');
      if (phDigits) byPhoneDigits[phDigits] = nk;
    });

    list.forEach(function(s) {
      var rawName = (s['الراسل'] || '').trim() || 'غير محدد';
      var nk = _normSenderKey(rawName);
      if (!groupsMap[nk]) {
        var phMatch = _normalizePhoneDigits(rawName);
        if (phMatch && byPhoneDigits[phMatch]) {
          nk = byPhoneDigits[phMatch];
        } else {
          var rawWestern = _toWesternDigits(rawName);
          var phoneTokens = rawWestern.match(/(?:\+?20|0020)?\s*0?1[0125]\d[\s-]?\d{4}[\s-]?\d{4}/g) || [];
          for (var ti = 0; ti < phoneTokens.length; ti++) {
            var tokDigits = _normalizePhoneDigits(phoneTokens[ti]);
            if (tokDigits && byPhoneDigits[tokDigits]) {
              nk = byPhoneDigits[tokDigits];
              break;
            }
          }
        }
      }
      if (!groupsMap[nk]) {
        var fallbackPh = (D.senderPhonesMap && (D.senderPhonesMap[rawName] || D.senderPhonesMap[nk])) || '';
        groupsMap[nk] = {
          sender: rawName,
          isRegistered: !!fallbackPh,
          registeredPhone: fallbackPh,
          shipments: [],
          totalAmount: 0,
          totalPaid: 0,
          done: 0,
          inTransit: 0,
          other: 0
        };
      }
      var g = groupsMap[nk];
      g.shipments.push(s);
      g.totalAmount += Number(s['المبلغ'] || 0) || 0;
      g.totalPaid += Number(s['المدفوع'] || 0) || 0;
      var st = _normalizeStatus(s);
      if (st === 'تم' || st === 'تم التسليم' || st === 'شحن' || st === 'تعديل سعر' || st === 'استلم جزئي') g.done++;
      else if (st === 'قيد التوصيل') g.inTransit++;
      else g.other++;
    });

    var q = _normSenderKey(D.exportSearch || '');
    return Object.keys(groupsMap)
      .map(function(k) { return groupsMap[k]; })
      .filter(function(g) {
        if (!q) return true;
        return _normSenderKey(g.sender).includes(q) || _toWesternDigits(g.registeredPhone || '').toLowerCase().includes(q);
      })
      .sort(function(a, b) {
        if (a.isRegistered !== b.isRegistered) return a.isRegistered ? -1 : 1;
        if (a.isRegistered && b.isRegistered) {
          var aHas = a.shipments.length > 0 ? 1 : 0;
          var bHas = b.shipments.length > 0 ? 1 : 0;
          if (aHas !== bHas) return bHas - aHas;
        }
        return b.shipments.length - a.shipments.length || a.sender.localeCompare(b.sender, 'ar');
      });
  }

  // ===== اختيار متعدد لأي فلتر (قائمة بخانات) =====
  function _getSelectedZones() { if (Array.isArray(D.filters.zones) && D.filters.zones.length) return D.filters.zones; return D.filters.zone ? [D.filters.zone] : []; }
  function _getSelectedReps() { if (Array.isArray(D.filters.reps) && D.filters.reps.length) return D.filters.reps; return D.filters.rep ? [D.filters.rep] : []; }
  function _getExportStatuses() { if (Array.isArray(D.exportStatuses) && D.exportStatuses.length) return D.exportStatuses; return D.exportStatus ? [D.exportStatus] : []; }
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
        var isArch = D.archivedDailies && D.archivedDailies.has(dt);
        if (archMode === 'نشطة' && isArch) return;
        if (archMode === 'مؤرشفة' && !isArch) return;
        if (!dailyCounts[dt]) dailyCounts[dt] = (D.adminDailyCounts && D.adminDailyCounts[dt]) || 0;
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

    h += '</div><div class="grid grid-cols-3 gap-1.5">';
    var archCycleLabel = archMode === 'نشطة' ? 'النشطة' : (archMode === 'مؤرشفة' ? 'المؤرشفة' : 'الكل');
    var archBtnCls = archMode === 'نشطة' ? 'bg-primary/10 border-primary text-primary' : (archMode === 'مؤرشفة' ? 'bg-red-500/10 border-red-500/40 text-red-500' : 'bg-bg-main border-border-strong text-text-main');


    h += _msHtml({ id: 'export-status-multi', icon: 'filter', allLabel: 'كل الحالات', plural: 'حالة', selected: _getExportStatuses(), options: ['قيد التوصيل', 'تم', 'تعديل سعر', 'شحن', 'مؤجل', 'الغاء', 'بحاجة لمتابعة'].map(function(v) { return { value: v, label: v }; }) });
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

