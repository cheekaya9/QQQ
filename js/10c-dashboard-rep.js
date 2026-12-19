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
  // ---- Multi-daily selection (follower, rep, sender) ----
  function _isMultiDailyRole() {
    var r = Auth.user && Auth.user.role;
    return r === 'follower' || r === 'rep' || r === 'sender';
  }
  // Dailies currently selected in the shared bar (follower: its own loader; rep/sender: client-side filter).
  function _selectedDailyList() {
    if (Auth.user && Auth.user.role === 'follower') return _followerActiveDailies();
    if (D._repDailies && D._repDailies.length) return D._repDailies.slice();
    return D.filters.daily ? [D.filters.daily] : [];
  }
  // Counts per daily for rep/sender (RLS-scoped RPC, same shape as the follower summary).
  async function _fetchRepDailyCounts() {
    var user = Auth.user;
    if (!user || (user.role !== 'rep' && user.role !== 'sender') || user.id === 'demo-rep') return;
    try {
      var r = await supabaseClient.rpc('daily_shipment_counts');
      if (r.error || !Array.isArray(r.data)) return;
      var map = {};
      r.data.forEach(function(row) {
        var d = String(row.daily || '').trim();
        if (!d) return;
        map[d] = { active: Number(row.active) || 0, archived: Number(row.archived) || 0 };
      });
      D.repDailySummary = map;
    } catch(e) {}
  }

  function _globalDailyOptions(mode) {
    // المدير: كل اليوميات من ملخص الخادم (لا من الشحنات المحمّلة لليومية الواحدة فقط)
    if (Auth.user && Auth.user.role === 'admin') {
      var archA = D.archivedDailies || new Set();
      var wantArchA = (mode || D.repArchiveFilter) === 'مؤرشفة';
      return (D.dailyOptions || []).filter(function(d) { return archA.has(d) === wantArchA; })
        .sort(function(a, b) { return _dailyToSortVal(b) - _dailyToSortVal(a); })
        .map(function(d) { return { value: d, label: d, isArchived: archA.has(d), count: D.adminDailyCounts ? (D.adminDailyCounts[d] || 0) : null }; });
    }
    var arch = new Set(), all = new Set();
    (D.shipments || []).forEach(function(s) {
      var d = (s['اليومية'] || '').trim();
      if (!d) return;
      all.add(d);
      if (_isArchived(s)) arch.add(d);
    });
    var sum = Object.assign({}, D.repDailySummary || {}, D.followerSummary || {});
    Object.keys(sum).forEach(function(dn) {
      all.add(dn);
      if (sum[dn].active === 0 && sum[dn].archived > 0) arch.add(dn);
    });
    var countOf = function(dn) { return sum[dn] ? (Number(sum[dn].active || 0) + Number(sum[dn].archived || 0)) : null; };
    var wantArch = (mode || D.repArchiveFilter) === 'مؤرشفة';
    return Array.from(all).filter(function(d) { return arch.has(d) === wantArch; })
      .sort(function(a, b) { return _dailyToSortVal(b) - _dailyToSortVal(a); })
      .map(function(d) { return { value: d, label: d, isArchived: arch.has(d), count: countOf(d) }; });
  }

  function _globalBarHtml() {
    // The shared filter is the only source of truth: keep the per-tab copies equal to it.
    D.exportArchive = D.repArchiveFilter;
    D.callArchive = D.repArchiveFilter;
    D.callDaily = D.filters.daily || '';
    D.exportDaily = D.filters.daily || '';
    var isArch = D.repArchiveFilter === 'مؤرشفة';
    var nActive = _globalDailyOptions('نشطة').length, nArch = _globalDailyOptions('مؤرشفة').length;
    var segBase = 'flex-1 min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ';
    var h = '<div class="bg-bg-surface border border-border-subtle rounded-xl shadow-sm p-1.5 mb-2 flex gap-1.5 items-stretch" style="position:sticky;top:0;z-index:20">';
    h += '<div class="flex gap-1 p-0.5 bg-bg-main rounded-lg shrink-0">';
    h += '<button type="button" data-global-archive="نشطة" class="' + segBase + (!isArch ? 'bg-primary text-white shadow-sm' : 'text-text-muted') + '"> نشطة <span class="tabular-nums opacity-80">(' + enNum(nActive) + ')</span></button>';
    h += '<button type="button" data-global-archive="مؤرشفة" class="' + segBase + (isArch ? 'bg-red-500 text-white shadow-sm' : 'text-text-muted') + '"> مؤرشفة <span class="tabular-nums opacity-80">(' + enNum(nArch) + ')</span></button>';
    h += '</div>';
    h += '<div class="flex-1 min-w-0">' + _renderCustomSelect({
      id: 'global-daily',
      label: 'اليومية',
      placeholder: 'اختر اليومية',
      iconName: 'calendar',
      value: D.filters.daily || '',
      variant: 'filter',
      compact: true,
      blinkWhenEmpty: true,
      multi: _isMultiDailyRole(),
      multiValue: _isMultiDailyRole() ? _selectedDailyList() : [],
      emptyOption: _isMultiDailyRole() ? null : { value: '', label: 'كل اليوميات' },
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
    if (Array.isArray(day)) {
      var picked = day.filter(Boolean);
      if (Auth.user && Auth.user.role === 'follower') {
        D.filters.daily = picked.length === 1 ? picked[0] : '';
        D.callDaily = D.filters.daily; D.exportDaily = D.filters.daily;
        _saveFilters();
        if (!picked.length) { D._followerDailies = null; D._followerLoadedDaily = ''; D.shipments = []; _renderDashboardMain(); return; }
        _renderDashboardMain();
        _loadFollowerDaily(picked, false).then(function() { _renderDashboardMain(); });
        return;
      }
      if (_isMultiDailyRole() && Auth.user.role !== 'follower') {
        D._repDailies = picked.length > 1 ? picked : null;
        D.filters.daily = picked.length === 1 ? picked[0] : '';
        D.callDaily = D.filters.daily; D.exportDaily = D.filters.daily;
        _saveFilters();
        D._skipStatAnim = true;
        _renderDashboardMain();
        return;
      }
      day = picked[0] || '';
    }
    day = day || '';
    D._repDailies = null;
    D.filters.daily = day;
    D.callDaily = day;
    D.exportDaily = day;
    _saveFilters();
    var isFol = Auth.user && Auth.user.role === 'follower';
    if (isFol && day && D._followerLoadedDaily !== day) { _followerSelectDaily(day); return; }
    if (Auth.user && Auth.user.role === 'admin' && D.adminTab === 'shipments') {
      // المدير: يومية تبويب الشحنات تحمّل بياناتها بنفسها ولا تغيّر يومية الإحصائيات
      _fetchShipments(true, day).then(function() { _renderDashboardMain(); });
      return;
    }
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
    // Accepts "9-12-2026", "9/12/2026" and names with a prefix such as "الاربع 9-12-2026".
    var m = String(d || '').match(/(\d{1,2})\D+(\d{1,2})\D+(\d{4})/);
    if (!m) return 0;
    var day = parseInt(m[1], 10) || 0;
    var month = parseInt(m[2], 10) || 0;
    var year = parseInt(m[3], 10) || 0;
    return year * 10000 + month * 100 + day;
  }

  // Favorites are stored per account (role + id), so one account never sees or changes another's favorites.
  function _favStorageKey() {
    var u = Auth.user || {};
    return 'repFavorites_' + (u.role || 'x') + '_' + (u.id || 'x');
  }

  function _readFavs() {
    try { return JSON.parse(localStorage.getItem(_favStorageKey()) || '{}') || {}; } catch (e) { return {}; }
  }

  function _writeFavs(favs) {
    try { localStorage.setItem(_favStorageKey(), JSON.stringify(favs)); } catch (e) {}
  }

  function _isFav(id) {
    return !!_readFavs()[id];
  }

  function _toggleFav(id) {
    var favs = _readFavs();
    if (favs[id]) delete favs[id]; else favs[id] = true;
    _writeFavs(favs);
  }

  function _removeFav(id) {
    var favs = _readFavs();
    if (favs[id]) { delete favs[id]; _writeFavs(favs); }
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

  function _shipmentDetailsText(s) {
    return (
      '\uD83E\uDE99 كود الشحنة: ' + enNum(s['كود الشحنة']) + '\n' +
      '\uD83D\uDC64 العميل: ' + enNum(s['اسم العميل']) + '\n' +
      '\uD83D\uDCDE الهاتف: ' + enNum(s['الهاتف']) + (s['هاتف بديل'] ? ' / ' + enNum(s['هاتف بديل']) : '') + '\n' +
      '\uD83D\uDCCD العنوان: ' + enNum(s['العنوان']) + '\n' +
      '\uD83D\uDCE6 الزون: ' + enNum(s['الزون']) + '\n' +
      '\uD83D\uDCB0 المبلغ: ' + enNum(s['المبلغ']) + ' ج\n' +
      '\uD83D\uDCB5 المدفوع: ' + enNum(s['المدفوع']) + '\n' +
      '\uD83D\uDCCB الحالة: ' + enNum(s['الحالة']) + '\n' +
      (String(s['سبب الحالة'] || '').trim() ? '\u2757 سبب الحالة: ' + enNum(String(s['سبب الحالة']).trim()) + '\n' : '') +
      '\uD83C\uDFE2 الراسل: ' + enNum(s['الراسل']) + '\n' +
      '\uD83D\uDC64 المندوب: ' + enNum(s['المندوب'])
    );
  }

  function _copyDetails(s) {
    navigator.clipboard.writeText(_shipmentDetailsText(s)).then(function() { Toast.success('تم نسخ تفاصيل الشحنة'); }).catch(function() { Toast.error('فشل النسخ'); });
  }

  /* Copy text: Clipboard API first, then a synchronous textarea fallback (works where the Clipboard API is blocked). */
  function _copyTextSafe(text) {
    return navigator.clipboard.writeText(text).then(function() { return true; }, function() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return !!ok;
      } catch (e) { return false; }
    });
  }

  /* Admin shipments tab share: same logic as the sender export share.
     1) Native share sheet (navigator.share) so the admin picks WhatsApp and the chat.
     2) Otherwise open WhatsApp Web and copy the details to paste in the chosen chat. */
  async function _shareShipmentToWhatsApp(s) {
    var text = _shipmentDetailsText(s);
    if (navigator.share) {
      try {
        await navigator.share({ title: 'تفاصيل الشحنة ' + enNum(s['كود الشحنة']), text: text });
        Toast.success('تم فتح المشاركة، اختر واتساب ثم المحادثة');
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    var win = window.open('https://web.whatsapp.com/', '_blank');
    if (win) { try { win.opener = null; } catch (e) {} }
    var copied = await _copyTextSafe(text);
    if (copied) Toast.success('تم نسخ تفاصيل الشحنة — افتح المحادثة والصقها');
    else Toast.error('تعذر النسخ — انسخ التفاصيل يدوياً');
    if (!win) Toast.error('المتصفح منع فتح واتساب ويب');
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
    // المدير: يُعاد تحميل يومية تبويبه الحالية (بدونها تُفرَّغ القائمة)
    else if (Auth.user && Auth.user.role === 'admin') await _fetchShipments(true, _adminDailyForTab());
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
        if (user.role === 'follower') { var fdailies = _followerActiveDailies(); if (!fdailies.length) return; query = query.in('اليومية', fdailies); }
        var result = await query.order('id', { ascending: false }).limit(1000);
        if (result && result.data) {
          var removed = _hasRemovedShipments(result.data);
          var added = _checkNotifications(result.data, true);
          if (added > 0 || removed) {
            if (user.role === 'follower') await _loadFollowerDaily(_followerActiveDailies(), true);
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
