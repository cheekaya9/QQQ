'use strict';

/* ================================================================
   SECTION 10d: ADMIN & SUPERVISOR — QR / BARCODE SHIPMENT SCANNER
   ================================================================ */

(function() {
  var _STORAGE_KEY = 'qqq_qr_scanner_prefs_v1';
  var _initSt = normalizeStatusName(_savedPrefsInit());
  function _savedPrefsInit() {
    try { return (JSON.parse(localStorage.getItem(_STORAGE_KEY) || '{}') || {}).targetStatus || ''; } catch (e) { return ''; }
  }

  var _savedPrefs = {};
  try { _savedPrefs = JSON.parse(localStorage.getItem(_STORAGE_KEY) || '{}') || {}; } catch (e) { _savedPrefs = {}; }

  var S = {
    mode: (_savedPrefs.mode === 'status' || _savedPrefs.mode === 'both' || _savedPrefs.mode === 'rep') ? _savedPrefs.mode : 'rep',
    targetRep: typeof _savedPrefs.targetRep === 'string' ? _savedPrefs.targetRep : '',
    targetStatus: UNIFIED_STATUSES.indexOf(_initSt) !== -1 ? _initSt : 'تم',
    autoApply: _savedPrefs.autoApply !== false,
    allowDuplicate: !!_savedPrefs.allowDuplicate,
    soundEnabled: _savedPrefs.soundEnabled !== false,
    facingMode: 'environment',
    cameraActive: false,
    cameraStarting: false,
    cameraError: '',
    detectorType: '',
    stream: null,
    rafId: 0,
    scanTimer: 0,
    detector: null,
    canvas: null,
    ctx: null,
    busy: false,
    lastRaw: '',
    lastRawAt: 0,
    scannedCount: 0,
    updatedCount: 0,
    issueCount: 0,
    updatedIds: {},
    history: [],
    pending: null,
    lastBanner: null,
    audioCtx: null
  };

  function _savePrefs() {
    try {
      localStorage.setItem(_STORAGE_KEY, JSON.stringify({
        mode: S.mode,
        targetRep: S.targetRep,
        targetStatus: S.targetStatus,
        autoApply: S.autoApply,
        allowDuplicate: S.allowDuplicate,
        soundEnabled: S.soundEnabled
      }));
    } catch (e) {}
  }

  function _statusList() {
    return UNIFIED_STATUSES.slice();
  }

  function _repList() {
    var names = [];
    (D.usersList || []).forEach(function(u) {
      if (u && u.role === 'rep' && u.username) {
        var nm = String(u.username).trim();
        if (nm && names.indexOf(nm) === -1) names.push(nm);
      }
    });
    if (!names.length) {
      (D.shipments || []).forEach(function(s) {
        var rn = String(s['المندوب'] || '').trim();
        if (rn && names.indexOf(rn) === -1) names.push(rn);
      });
    }
    names.sort(function(a, b) { return a.localeCompare(b, 'ar'); });
    return names;
  }

  function _needsPrice(st) {
    var target = st !== undefined ? st : S.targetStatus;
    return (S.mode === 'status' || S.mode === 'both') && needsPriceAndReason(target);
  }

  function _playBeep(kind) {
    if (!S.soundEnabled) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        if (!S.audioCtx) S.audioCtx = new AC();
        if (S.audioCtx.state === 'suspended') S.audioCtx.resume().catch(function() {});
        var now = S.audioCtx.currentTime;
        var freqs = kind === 'ok' ? [880] : (kind === 'warn' ? [440, 360] : [260, 200]);
        freqs.forEach(function(f, idx) {
          var osc = S.audioCtx.createOscillator();
          var gain = S.audioCtx.createGain();
          osc.type = kind === 'ok' ? 'sine' : 'triangle';
          osc.frequency.setValueAtTime(f, now + idx * 0.11);
          gain.gain.setValueAtTime(0.001, now + idx * 0.11);
          gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.11 + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.095);
          osc.connect(gain);
          gain.connect(S.audioCtx.destination);
          osc.start(now + idx * 0.11);
          osc.stop(now + idx * 0.11 + 0.105);
        });
      }
    } catch (e) {}
    try {
      if (navigator.vibrate) navigator.vibrate(kind === 'ok' ? 60 : [60, 40, 60]);
    } catch (e) {}
  }

  function _extractCode(raw) {
    var s = enNum(String(raw || '')).trim();
    if (!s) return '';
    // Try JSON payload e.g. {"code":"EL-9081"} or {"id":12}
    if (s.charAt(0) === '{' && s.charAt(s.length - 1) === '}') {
      try {
        var obj = JSON.parse(s);
        var jVal = obj.code || obj.shipment_code || obj.tracking || obj.id || obj.m || obj['كود الشحنة'];
        if (jVal != null && String(jVal).trim()) return enNum(String(jVal)).trim();
      } catch (e) {}
    }
    // Try URL with query param or last path segment
    if (/^https?:\/\//i.test(s)) {
      try {
        var u = new URL(s);
        var qp = u.searchParams.get('code') || u.searchParams.get('shipment') || u.searchParams.get('tracking') || u.searchParams.get('id');
        if (qp) return enNum(qp).trim();
        var parts = u.pathname.split('/').filter(Boolean);
        if (parts.length) return enNum(decodeURIComponent(parts[parts.length - 1])).trim();
      } catch (e) {}
    }
    // Single-line clean
    return s.replace(/[\r\n\t]+/g, ' ').trim();
  }

  function _shipmentKey(s) {
    return String((s && (s.id != null ? s.id : s.m)) || (s && s['كود الشحنة']) || '');
  }

  function _findLocalShipment(code) {
    var c = code.toLowerCase();
    var list = D.shipments || [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s) continue;
      var sc = enNum(String(s['كود الشحنة'] || '')).trim().toLowerCase();
      if (sc && sc === c) return s;
    }
    return null;
  }

  async function _findShipment(code) {
    var local = _findLocalShipment(code);
    if (local) return local;
    if (Auth.user && Auth.user.id === 'demo-rep') {
      try {
        var demoList = JSON.parse(localStorage.getItem('demo_shipments') || '[]');
        var lc = code.toLowerCase();
        var found = demoList.find(function(x) {
          return String(x['كود الشحنة'] || '').trim().toLowerCase() === lc ||
                 String(x.id || '').trim().toLowerCase() === lc ||
                 String(x.m || '').trim().toLowerCase() === lc;
        });
        return found || null;
      } catch (e) { return null; }
    }
    try {
      var tables = getTableNames();
      // Search by exact shipment code first
      var r = await supabaseClient.from(tables.invoices).select('*').eq('كود الشحنة', code).limit(1);
      if (r && !r.error && r.data && r.data.length) return r.data[0];
      // Case-insensitive code match (بدون رموز البحث العام)
      if (!/[%_*\\]/.test(code)) {
        var r2 = await supabaseClient.from(tables.invoices).select('*').ilike('كود الشحنة', code).limit(1);
        if (r2 && !r2.error && r2.data && r2.data.length) return r2.data[0];
      }
    } catch (e) {
      console.error('QR lookup failed', e);
    }
    return null;
  }

  function _timeNowStr() {
    try {
      return enNum(new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch (e) {
      var d = new Date();
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
    }
  }

  function _pushHistory(item) {
    item.time = _timeNowStr();
    S.history.unshift(item);
    if (S.history.length > 100) S.history.length = 100;
  }

  function _setBanner(kind, title, detail) {
    S.lastBanner = { kind: kind, title: title, detail: detail || '', time: _timeNowStr() };
  }

  function _updatePartialUi() {
    var stEl = document.getElementById('qr-stats-area');
    if (stEl) stEl.innerHTML = _renderStatsHtml();
    var bnEl = document.getElementById('qr-banner-area');
    if (bnEl) bnEl.innerHTML = _renderBannerHtml();
    var pdEl = document.getElementById('qr-pending-area');
    if (pdEl) {
      pdEl.innerHTML = _renderPendingHtml();
      _bindPendingEvents();
    }
    var hsEl = document.getElementById('qr-history-area');
    if (hsEl) {
      hsEl.innerHTML = _renderHistoryHtml();
      _bindHistoryEvents();
    }
    var camMsg = document.getElementById('qr-cam-status');
    if (camMsg) camMsg.textContent = S.cameraActive ? ('الكاميرا تعمل' + (S.detectorType ? ' (' + S.detectorType + ')' : '')) : (S.cameraStarting ? 'جاري تشغيل الكاميرا...' : 'الكاميرا متوقفة');
  }

  async function _applyUpdate(shipment, opts) {
    opts = opts || {};
    var code = String(shipment['كود الشحنة'] || shipment.m || shipment.id || '').trim();
    var customer = String(shipment['اسم العميل'] || 'بدون اسم').trim();
    var oldRep = String(shipment['المندوب'] || '').trim();
    var oldSt = String(shipment['الحالة'] || '').trim();
    var payload = {};
    var changes = [];

    if (_isArchived(shipment)) {
      S.issueCount++;
      _playBeep('warn');
      _pushHistory({ kind: 'warn', code: code, customer: customer, daily: shipment['اليومية'] || '', msg: 'شحنة مؤرشفة — لا يمكن التعديل', shipment: shipment });
      _setBanner('warn', 'شحنة مؤرشفة: ' + code, customer + ' — لا يمكن تعديل الشحنات المؤرشفة');
      Toast.error('لا يمكن تعديل شحنة مؤرشفة');
      _updatePartialUi();
      return false;
    }

    var doRep = S.mode === 'rep' || S.mode === 'both';
    var doSt = S.mode === 'status' || S.mode === 'both';

    if (doRep) {
      var nextRep = String(opts.rep !== undefined ? opts.rep : S.targetRep).trim();
      // لا نحذف المندوب بالمسح: لازم اختيار مندوب أولاً
      if (!nextRep) {
        _playBeep('warn');
        _setBanner('warn', 'اختر المندوب أولاً', 'لم يتم تعديل الشحنة ' + code);
        Toast.error('اختر المندوب أولاً');
        _updatePartialUi();
        return false;
      }
      payload['المندوب'] = nextRep;
      changes.push('المندوب: ' + (oldRep || 'بدون') + ' ← ' + (nextRep || 'بدون'));
    }

    if (doSt) {
      var nextSt = normalizeStatusName(opts.status !== undefined ? opts.status : S.targetStatus);
      if (!nextSt) {
        Toast.error('يرجى اختيار الحالة أولاً');
        return false;
      }
      var hasExplicitPrice = opts.price !== undefined && opts.price !== null && String(opts.price).trim() !== '';
      if (needsPriceAndReason(nextSt) && !hasExplicitPrice) {
        _openPriceReasonModal(shipment, nextSt, opts.rep);
        return false;
      }
      var res = resolvePaidForStatus(oldSt, nextSt, shipment['المبلغ'], shipment['المدفوع'], hasExplicitPrice ? String(opts.price) : '');
      if (res.needsPrice) {
        _openPriceReasonModal(shipment, nextSt, opts.rep);
        return false;
      }
      payload['الحالة'] = nextSt;
      if (res.paid !== undefined) payload['المدفوع'] = res.paid;
      if (opts.reason !== undefined) {
        var rTxt = String(opts.reason || '').trim();
        if (rTxt) payload['سبب الحالة'] = rTxt;
      }
      changes.push('الحالة: ' + (oldSt ? getStatusLabel(oldSt) : 'غير محدد') + ' ← ' + getStatusLabel(nextSt));
      if (res.paid !== undefined && res.paid !== null) changes.push('المدفوع: ' + enNum(res.paid));
      if (payload['سبب الحالة']) changes.push('السبب: ' + payload['سبب الحالة']);
    }

    if (!Object.keys(payload).length) {
      Toast.error('اختر مندوباً أو حالة للتحديث');
      return false;
    }

    try {
      if (Auth.user && Auth.user.id === 'demo-rep') {
        var dList = JSON.parse(localStorage.getItem('demo_shipments') || '[]');
        var idx = dList.findIndex(function(x) { return String(x.id || x.m) === String(shipment.id || shipment.m); });
        if (idx !== -1) {
          Object.assign(dList[idx], payload);
          localStorage.setItem('demo_shipments', JSON.stringify(dList));
        }
      } else {
        var tables = getTableNames();
        var result = shipment.id != null
          ? await supabaseClient.from(tables.invoices).update(payload).eq('id', shipment.id)
          : await supabaseClient.from(tables.invoices).update(payload).eq('m', shipment.m);
        if (result.error) {
          if (window.QQQSessionExpired) QQQSessionExpired(result.error);
          throw result.error;
        }
      }

      // Sync in-memory shipment and D.shipments array
      Object.assign(shipment, payload);
      var k = _shipmentKey(shipment);
      var foundLocal = false;
      (D.shipments || []).forEach(function(row) {
        if (_shipmentKey(row) === k) {
          Object.assign(row, payload);
          foundLocal = true;
        }
      });
      if (!foundLocal && Array.isArray(D.shipments)) {
        // Keep it available if the supervisor opens its details right away
        D.shipments.unshift(shipment);
      }

      S.updatedIds[k] = true;
      S.updatedCount++;
      S.pending = null;
      _playBeep('ok');
      var summary = changes.join(' • ');
      _pushHistory({ kind: 'ok', code: code, customer: customer, daily: shipment['اليومية'] || '', msg: summary, shipment: shipment });
      _setBanner('ok', 'تم التحديث: ' + code + ' — ' + customer, summary);
      Toast.success('تم تحديث الشحنة ' + code);
      _updatePartialUi();
      return true;
    } catch (e) {
      S.issueCount++;
      _playBeep('err');
      var errMsg = (e && e.message) ? String(e.message) : 'فشل حفظ التعديل في الخادم';
      _pushHistory({ kind: 'err', code: code, customer: customer, daily: shipment['اليومية'] || '', msg: errMsg, shipment: shipment });
      _setBanner('err', 'فشل تحديث الشحنة: ' + code, errMsg);
      Toast.error('فشل تحديث الشحنة: ' + errMsg);
      _updatePartialUi();
      return false;
    }
  }

  async function _handleCode(raw, source) {
    if (S.busy) return;
    var code = _extractCode(raw);
    if (!code) return;

    var now = Date.now();
    // Debounce accidental repeated camera reads of the same code within 2.5s
    if (source === 'camera' && code === S.lastRaw && (now - S.lastRawAt) < 2500) return;
    S.lastRaw = code;
    S.lastRawAt = now;

    S.busy = true;
    S.scannedCount++;
    S.lastShipment = null;
    _updatePartialUi();

    try {
      var shipment = await _findShipment(code);
      if (!shipment) {
        S.issueCount++;
        _playBeep('err');
        _pushHistory({ kind: 'err', code: code, customer: '', daily: '', msg: 'لم يتم العثور على شحنة بهذا الكود', shipment: null });
        _setBanner('err', 'غير موجودة: ' + code, 'لم يتم العثور على شحنة مطابقة لهذا الكود في النظام');
        Toast.error('الشحنة غير موجودة: ' + code);
        _updatePartialUi();
        return;
      }

      S.lastShipment = shipment;
      var k = _shipmentKey(shipment);
      var displayCode = String(shipment['كود الشحنة'] || code).trim();
      var customer = String(shipment['اسم العميل'] || 'بدون اسم').trim();

      if (_isArchived(shipment)) {
        S.issueCount++;
        _playBeep('warn');
        _pushHistory({ kind: 'warn', code: displayCode, customer: customer, daily: shipment['اليومية'] || '', msg: 'شحنة مؤرشفة — لا يمكن التعديل', shipment: shipment });
        _setBanner('warn', 'شحنة مؤرشفة: ' + displayCode, customer + ' — لا يمكن تعديل الشحنات المؤرشفة');
        Toast.error('لا يمكن تعديل شحنة مؤرشفة');
        _updatePartialUi();
        return;
      }

      if (!S.allowDuplicate && S.updatedIds[k]) {
        S.issueCount++;
        _playBeep('warn');
        _pushHistory({ kind: 'warn', code: displayCode, customer: customer, daily: shipment['اليومية'] || '', msg: 'تم مسح وتحديث هذه الشحنة مسبقاً في هذه الجلسة', shipment: shipment });
        _setBanner('warn', 'شحنة مكررة: ' + displayCode, customer + ' — تم تحديثها مسبقاً (فعّل "السماح بالتكرار" لإعادة التحديث)');
        Toast.info('الشحنة مكررة — تم تحديثها مسبقاً');
        _updatePartialUi();
        return;
      }

      // When autoApply is off, show confirmation card first
      if (!S.autoApply) {
        S.pending = {
          shipment: shipment,
          code: displayCode,
          rep: S.targetRep,
          status: S.targetStatus
        };
        _playBeep('ok');
        _setBanner('info', 'تم العثور على الشحنة: ' + displayCode, customer + ' — راجع الاختيار واضغط «حفظ التحديث»');
        _updatePartialUi();
        return;
      }

      // If status is تعديل سعر or شحن, open the unified modal requiring new price + optional reason
      if (_needsPrice()) {
        _playBeep('ok');
        _openPriceReasonModal(shipment, S.targetStatus, S.targetRep);
        return;
      }

      await _applyUpdate(shipment);
    } finally {
      S.busy = false;
    }
  }

  function _openPriceReasonModal(shipment, initialStatus, repValue) {
    var code = String(shipment['كود الشحنة'] || shipment.m || shipment.id || '').trim();
    if (typeof _showPriceEditDialog !== 'function') {
      Toast.error('تعذر فتح نافذة تعديل السعر');
      return;
    }
    _setBanner('info', 'أدخل السعر الجديد للشحنة: ' + code, 'الحالة «' + getStatusLabel(initialStatus) + '» تتطلب السعر الجديد (إجباري) وسبب الحالة (اختياري)');
    _updatePartialUi();
    _showPriceEditDialog(shipment, {
      initialMode: initialStatus,
      onConfirm: async function(res) {
        var opts = { status: res.status, price: res.price, reason: res.reason };
        if (S.mode === 'both') opts.rep = repValue !== undefined ? repValue : S.targetRep;
        await _applyUpdate(shipment, opts);
      },
      onCancel: function() {
        _setBanner('warn', 'تم إلغاء تحديث الشحنة: ' + code, 'لم يتم حفظ أي تغيير');
        _updatePartialUi();
      }
    });
  }

  function _ensureCanvas() {
    if (!S.canvas) {
      S.canvas = document.createElement('canvas');
      S.ctx = S.canvas.getContext('2d', { willReadFrequently: true });
    }
  }

  function _initDetector() {
    S.detector = null;
    S.detectorType = '';
    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        S.detector = new window.BarcodeDetector({
          formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'itf', 'codabar', 'upc_a', 'upc_e']
        });
        S.detectorType = 'BarcodeDetector';
        return;
      } catch (e) {
        try {
          S.detector = new window.BarcodeDetector({ formats: ['qr_code'] });
          S.detectorType = 'BarcodeDetector';
          return;
        } catch (e2) {}
      }
    }
    if (typeof window.jsQR === 'function') {
      S.detectorType = 'jsQR';
    }
  }

  async function _decodeSource(source, width, height) {
    if (!width || !height) return '';
    // 1) Native BarcodeDetector first
    if (S.detector) {
      try {
        var found = await S.detector.detect(source);
        if (found && found.length && found[0].rawValue) return String(found[0].rawValue);
      } catch (e) {}
    }
    // 2) Pure JS jsQR fallback
    if (typeof window.jsQR === 'function') {
      try {
        _ensureCanvas();
        var maxSide = 720;
        var scale = Math.min(1, maxSide / Math.max(width, height));
        var tw = Math.max(1, Math.round(width * scale));
        var th = Math.max(1, Math.round(height * scale));
        if (S.canvas.width !== tw) S.canvas.width = tw;
        if (S.canvas.height !== th) S.canvas.height = th;
        S.ctx.drawImage(source, 0, 0, tw, th);
        var imgData = S.ctx.getImageData(0, 0, tw, th);
        var qr = window.jsQR(imgData.data, tw, th, { inversionAttempts: 'dontInvert' });
        if (qr && qr.data) return String(qr.data);
      } catch (e) {}
    }
    return '';
  }

  function _scheduleNextFrame() {
    if (!S.cameraActive) return;
    clearTimeout(S.scanTimer);
    S.scanTimer = setTimeout(async function() {
      if (!S.cameraActive) return;
      var video = document.getElementById('qr-video');
      if (!video) { stopCamera(); return; }
      if (video.readyState >= 2 && video.videoWidth > 0 && !S.busy) {
        var code = await _decodeSource(video, video.videoWidth, video.videoHeight);
        if (code && S.cameraActive) {
          await _handleCode(code, 'camera');
        }
      }
      if (S.cameraActive) _scheduleNextFrame();
    }, 180);
  }

  async function startCamera() {
    if (S.cameraStarting || S.cameraActive) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      S.cameraError = 'المتصفح لا يدعم تشغيل الكاميرا مباشرة. يمكنك رفع صورة QR أو إدخال الكود يدوياً.';
      _refreshCameraControls();
      return;
    }
    S.cameraError = '';
    S.cameraStarting = true;
    _initDetector();
    if (!S.detector && typeof window.jsQR !== 'function') {
      S.cameraStarting = false;
      S.cameraError = 'تعذّر تحميل محرك قراءة QR. يمكنك إدخال الكود يدوياً.';
      _refreshCameraControls();
      return;
    }
    _refreshCameraControls();

    try {
      var constraints = {
        audio: false,
        video: {
          facingMode: { ideal: S.facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        }
      };
      var stream = await navigator.mediaDevices.getUserMedia(constraints);
      // User may have switched tabs while waiting for permission
      var video = document.getElementById('qr-video');
      var qrActive = (D.adminTab === 'qr') || (D.adminTab === 'shipments' && D.adminShipSubTab === 'qr');
      if (!video || !qrActive) {
        stream.getTracks().forEach(function(t) { try { t.stop(); } catch (e) {} });
        S.cameraStarting = false;
        return;
      }
      S.stream = stream;
      video.srcObject = stream;
      video.setAttribute('playsinline', 'true');
      await video.play();
      S.cameraActive = true;
      S.cameraStarting = false;
      S.cameraError = '';
      _refreshCameraControls();
      _scheduleNextFrame();
    } catch (e) {
      S.cameraStarting = false;
      S.cameraActive = false;
      var msg = (e && e.name === 'NotAllowedError')
        ? 'تم رفض إذن الكاميرا — فعّل الإذن من إعدادات المتصفح أو استخدم زر رفع صورة QR / الإدخال اليدوي.'
        : (e && e.name === 'NotFoundError')
          ? 'لم يتم العثور على كاميرا في هذا الجهاز. استخدم الإدخال اليدوي أو قارئ الباركود.'
          : 'تعذّر تشغيل الكاميرا. تأكد من عدم استخدامها في تطبيق آخر أو استخدم الإدخال اليدوي.';
      S.cameraError = msg;
      _refreshCameraControls();
      Toast.error(msg);
    }
  }

  function stopCamera() {
    S.cameraActive = false;
    S.cameraStarting = false;
    clearTimeout(S.scanTimer);
    S.scanTimer = 0;
    if (S.rafId) { try { cancelAnimationFrame(S.rafId); } catch (e) {} S.rafId = 0; }
    if (S.stream) {
      try { S.stream.getTracks().forEach(function(t) { t.stop(); }); } catch (e) {}
      S.stream = null;
    }
    var video = document.getElementById('qr-video');
    if (video) { try { video.srcObject = null; } catch (e) {} }
    _refreshCameraControls();
  }

  async function _handleImageFile(file) {
    if (!file) return;
    _initDetector();
    var reader = new FileReader();
    reader.onload = function() {
      var img = new Image();
      img.onload = async function() {
        var code = await _decodeSource(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
        if (code) {
          await _handleCode(code, 'image');
        } else {
          S.issueCount++;
          _playBeep('err');
          _setBanner('err', 'لم يُعثر على رمز QR في الصورة', 'تأكد من وضوح الكود وإضاءة الصورة ثم حاول مرة أخرى');
          Toast.error('لم يُعثر على رمز QR واضح في الصورة');
          _updatePartialUi();
        }
      };
      img.onerror = function() { Toast.error('تعذّر قراءة الصورة المختارة'); };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function _refreshCameraControls() {
    var toggleBtn = document.getElementById('qr-toggle-cam');
    if (toggleBtn) {
      toggleBtn.disabled = !!S.cameraStarting;
      toggleBtn.className = S.cameraActive
        ? 'flex-1 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm'
        : 'flex-1 py-2.5 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm disabled:opacity-60';
      toggleBtn.innerHTML = S.cameraActive
        ? (icon('camera-off', 'w-4 h-4 shrink-0') + '<span>إيقاف الكاميرا</span>')
        : S.cameraStarting
          ? '<span>جاري التشغيل...</span>'
          : (icon('camera', 'w-4 h-4 shrink-0') + '<span>تشغيل الكاميرا</span>');
    }
    var statusEl = document.getElementById('qr-cam-status');
    if (statusEl) {
      statusEl.textContent = S.cameraActive
        ? ('الكاميرا تعمل — وجّه الرمز داخل الإطار')
        : (S.cameraStarting ? 'جاري تشغيل الكاميرا...' : 'الكاميرا متوقفة');
    }
    var ph = document.getElementById('qr-cam-placeholder');
    if (ph) ph.style.display = S.cameraActive ? 'none' : 'flex';
    var frame = document.getElementById('qr-scan-frame');
    if (frame) frame.style.display = S.cameraActive ? 'block' : 'none';
    var errEl = document.getElementById('qr-cam-error');
    if (errEl) {
      errEl.style.display = S.cameraError ? 'block' : 'none';
      errEl.textContent = S.cameraError || '';
    }
    var flipBtn = document.getElementById('qr-flip-cam');
    if (flipBtn) flipBtn.style.display = S.cameraActive ? 'flex' : 'none';
  }

  function _renderStatsHtml() {
    var h = '<div class="grid grid-cols-3 gap-2">';
    h += '<div class="bg-bg-surface border border-primary/25 rounded-2xl p-3 text-center shadow-sm">';
    h += '<div class="text-[11px] font-bold text-text-muted">عدد المسح</div>';
    h += '<div class="text-2xl font-black text-primary tabular-nums mt-0.5">' + enNum(S.scannedCount) + '</div>';
    h += '</div>';
    h += '<div class="bg-bg-surface border border-emerald-500/25 rounded-2xl p-3 text-center shadow-sm">';
    h += '<div class="text-[11px] font-bold text-text-muted">تم التحديث</div>';
    h += '<div class="text-2xl font-black text-emerald-500 tabular-nums mt-0.5">' + enNum(S.updatedCount) + '</div>';
    h += '</div>';
    h += '<div class="bg-bg-surface border border-amber-500/25 rounded-2xl p-3 text-center shadow-sm">';
    h += '<div class="text-[11px] font-bold text-text-muted">مكرر / خطأ</div>';
    h += '<div class="text-2xl font-black text-amber-500 tabular-nums mt-0.5">' + enNum(S.issueCount) + '</div>';
    h += '</div>';
    h += '</div>';
    return h;
  }

  // بيانات آخر شحنة تم مسحها (تتحدّث بعد الحفظ لأن الكائن نفسه يُعدَّل)
  function _renderShipmentCardHtml() {
    var s = S.lastShipment;
    if (!s) return '';
    var row = function(label, value) {
      return '<div class="flex items-start justify-between gap-3 py-1.5 border-b last:border-0" style="border-color:rgba(128,128,128,.22)">' +
        '<span class="text-[11px] font-bold text-text-muted shrink-0">' + label + '</span>' +
        '<span class="text-xs sm:text-sm font-extrabold text-text-main text-left break-words min-w-0">' + escHtml(value) + '</span>' +
      '</div>';
    };
    var st = normalizeStatusName(String(s['الحالة'] || '').trim());
    var has = function(v) { return v !== undefined && v !== null && String(v).trim() !== ''; };
    var h = '<div id="qr-shipment-card" class="bg-bg-surface border rounded-2xl px-3.5 py-2 mt-2 shadow-sm" style="border-color:rgba(128,128,128,.28)">';
    h += row('كود الشحنة', String(s['كود الشحنة'] || s.m || s.id || '—'));
    h += row('اسم العميل', String(s['اسم العميل'] || '—'));
    h += row('المنتج', String(s['المنتج'] || '—'));
    h += row('المندوب', String(s['المندوب'] || 'بدون مندوب'));
    h += row('السعر', has(s['المبلغ']) ? String(enNum(s['المبلغ'])) : '—');
    if (has(s['المدفوع'])) h += row('المدفوع', String(enNum(s['المدفوع'])));
    h += row('حالة الشحنة', st ? getStatusLabel(st) : 'غير محدد');
    return h + '</div>';
  }

  function _renderBannerHtml() {
    if (!S.lastBanner) return '';
    var b = S.lastBanner;
    var cls = b.kind === 'ok'
      ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-600 dark:text-emerald-400'
      : b.kind === 'warn'
        ? 'bg-amber-500/10 border-amber-500/35 text-amber-600 dark:text-amber-400'
        : b.kind === 'err'
          ? 'bg-red-500/10 border-red-500/35 text-red-500'
          : 'bg-primary/10 border-primary/35 text-primary';
    return '<div class="border rounded-2xl px-3.5 py-2.5 ' + cls + ' animate-fadeIn">' +
      '<div class="flex items-center justify-between gap-2">' +
        '<div class="text-xs sm:text-sm font-extrabold truncate">' + escHtml(b.title) + '</div>' +
        '<span class="text-[10px] font-bold opacity-80 shrink-0 tabular-nums">' + escHtml(b.time) + '</span>' +
      '</div>' +
      (b.detail ? '<div class="text-[11px] font-bold opacity-90 mt-0.5 leading-relaxed">' + escHtml(b.detail) + '</div>' : '') +
    '</div>' + _renderShipmentCardHtml();
  }

  function _renderPendingHtml() {
    if (!S.pending || !S.pending.shipment) return '';
    var s = S.pending.shipment;
    var code = S.pending.code;
    var reps = _repList();
    var statuses = _statusList();
    var showRep = S.mode === 'rep' || S.mode === 'both';
    var showSt = S.mode === 'status' || S.mode === 'both';
    var selRep = S.pending.rep !== undefined ? S.pending.rep : S.targetRep;
    var selSt = S.pending.status !== undefined ? S.pending.status : S.targetStatus;
    var repOpts = [{ value: '', label: '— اختر المندوب —' }].concat(reps.map(function(r) { return { value: r, label: r }; }));
    if (selRep && reps.indexOf(selRep) === -1) repOpts.push({ value: selRep, label: selRep });
    var stOpts = statuses.map(function(st) { return { value: st, label: getStatusLabel(st) }; });

    var h = '<div class="bg-bg-surface border-2 border-primary rounded-2xl p-3.5 shadow-md space-y-3 animate-fadeIn">';
    h += '<div class="flex items-start justify-between gap-2">';
    h += '<div class="min-w-0">';
    h += '<div class="text-xs font-bold text-primary">تأكيد تحديث الشحنة</div>';
    h += '<div class="text-sm font-black text-text-main mt-0.5">' + escHtml(s['اسم العميل'] || 'بدون اسم') + '</div>';
    h += '<div class="text-[11px] text-text-muted mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">';
    h += '<span>الكود: <b class="text-text-main tabular-nums">' + escHtml(code) + '</b></span>';
    if (s['اليومية']) h += '<span>• اليومية: <b class="text-text-main">' + escHtml(s['اليومية']) + '</b></span>';
    if (s['المبلغ'] != null && s['المبلغ'] !== '') h += '<span>• المبلغ: <b class="text-text-main tabular-nums">' + enNum(s['المبلغ']) + '</b></span>';
    h += '</div>';
    h += '<div class="text-[11px] text-text-muted mt-0.5">الحالي — المندوب: <b class="text-text-main">' + escHtml(s['المندوب'] || 'بدون') + '</b> • الحالة: <b class="text-text-main">' + escHtml(s['الحالة'] ? getStatusLabel(s['الحالة']) : 'غير محدد') + '</b></div>';
    h += '</div>';
    h += '<button type="button" id="qr-pending-cancel" class="p-1.5 rounded-lg text-text-muted hover:text-red-500 cursor-pointer" title="إلغاء">' + icon('x', 'w-4 h-4') + '</button>';
    h += '</div>';

    h += '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">';
    if (showRep) {
      h += '<div><label class="block text-[11px] font-bold text-text-muted mb-1">المندوب الجديد</label>';
      h += _renderCustomSelect({
        id: 'qr-pending-rep',
        label: 'المندوب الجديد',
        iconName: 'user',
        value: selRep,
        variant: 'field',
        searchPlaceholder: 'ابحث عن المندوب...',
        options: repOpts
      });
      h += '</div>';
    }
    if (showSt) {
      h += '<div><label class="block text-[11px] font-bold text-text-muted mb-1">الحالة الجديدة</label>';
      h += _renderCustomSelect({
        id: 'qr-pending-status',
        label: 'الحالة الجديدة',
        iconName: 'tag',
        value: selSt,
        variant: 'field',
        searchable: false,
        options: stOpts
      });
      h += '</div>';
    }
    h += '</div>';

    if (showSt && needsPriceAndReason(selSt)) {
      h += '<div class="text-[11px] font-bold text-purple-600 dark:text-purple-400 bg-purple-500/10 border border-purple-500/25 rounded-xl px-3 py-2">عند الضغط على «حفظ التحديث» ستظهر نافذة كتابة السعر الجديد (إجباري) وسبب الحالة (اختياري).</div>';
    }

    h += '<div class="flex gap-2">';
    h += '<button type="button" id="qr-pending-dismiss" class="flex-1 py-2.5 px-3 rounded-xl border border-border-strong bg-bg-main text-text-muted font-bold text-xs cursor-pointer">تجاهل</button>';
    h += '<button type="button" id="qr-pending-save" class="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-sm">' + icon('check', 'w-4 h-4') + '<span>حفظ التحديث</span></button>';
    h += '</div>';
    h += '</div>';
    return h;
  }

  function _renderHistoryHtml() {
    var h = '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 shadow-sm">';
    h += '<div class="flex items-center justify-between gap-2 mb-2.5">';
    h += '<div class="text-xs font-extrabold text-text-main flex items-center gap-1.5">' + icon('history', 'w-4 h-4 text-primary') + '<span>سجل عمليات المسح</span><span class="px-1.5 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-black tabular-nums">' + enNum(S.history.length) + '</span></div>';
    if (S.history.length) {
      h += '<button type="button" id="qr-clear-history" class="text-[11px] font-bold text-text-muted hover:text-red-500 cursor-pointer">مسح السجل</button>';
    }
    h += '</div>';
    if (!S.history.length) {
      h += '<p class="text-xs text-text-muted text-center py-6 font-bold">لم يتم مسح أي شحنة بعد. شغّل الكاميرا أو اكتب كود الشحنة بالأعلى.</p>';
      h += '</div>';
      return h;
    }
    h += '<div class="space-y-2" style="max-height:360px;overflow-y:auto">';
    S.history.forEach(function(it, idx) {
      var badgeCls = it.kind === 'ok'
        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
        : it.kind === 'warn'
          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
          : 'bg-red-500/15 text-red-500 border-red-500/30';
      var badgeTxt = it.kind === 'ok' ? 'تم التحديث' : (it.kind === 'warn' ? 'تنبيه' : 'خطأ');
      h += '<div class="border border-border-subtle rounded-xl p-2.5 bg-bg-main flex items-start justify-between gap-2"' + (it.shipment ? (' data-qr-hist-idx="' + idx + '" style="cursor:pointer"') : '') + '>';
      h += '<div class="min-w-0 flex-1">';
      h += '<div class="flex flex-wrap items-center gap-1.5">';
      h += '<span class="text-xs font-black text-text-main tabular-nums">' + escHtml(it.code) + '</span>';
      if (it.customer) h += '<span class="text-xs font-bold text-text-main truncate">— ' + escHtml(it.customer) + '</span>';
      h += '</div>';
      h += '<div class="text-[11px] font-bold text-text-muted mt-0.5 leading-relaxed">' + escHtml(it.msg) + '</div>';
      h += '</div>';
      h += '<div class="text-left shrink-0 flex flex-col items-end gap-1">';
      h += '<span class="px-2 py-0.5 rounded-lg border text-[10px] font-extrabold ' + badgeCls + '">' + badgeTxt + '</span>';
      h += '<span class="text-[10px] text-text-muted tabular-nums">' + escHtml(it.time || '') + '</span>';
      h += '</div>';
      h += '</div>';
    });
    h += '</div></div>';
    return h;
  }

  function _renderSelectorsHtml() {
    var reps = _repList();
    var statuses = _statusList();
    var showRep = S.mode === 'rep' || S.mode === 'both';
    var showSt = S.mode === 'status' || S.mode === 'both';

    var repOpts = [{ value: '', label: '— اختر المندوب —' }].concat(reps.map(function(r) { return { value: r, label: r }; }));
    if (S.targetRep && reps.indexOf(S.targetRep) === -1) repOpts.push({ value: S.targetRep, label: S.targetRep });
    var stOpts = statuses.map(function(st) { return { value: st, label: getStatusLabel(st) }; });

    var h = '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">';
    if (showRep) {
      h += '<div>';
      h += '<label class="block text-[11px] font-bold text-text-muted mb-1">اختيار المندوب</label>';
      h += _renderCustomSelect({
        id: 'qr-target-rep',
        label: 'اختيار المندوب',
        iconName: 'user',
        value: S.targetRep,
        variant: 'field',
        searchPlaceholder: 'ابحث عن المندوب...',
        options: repOpts
      });
      if (!reps.length) h += '<p class="text-[10px] text-amber-500 font-bold mt-1">لا توجد حسابات مناديب محمّلة حالياً</p>';
      h += '</div>';
    }
    if (showSt) {
      h += '<div>';
      h += '<label class="block text-[11px] font-bold text-text-muted mb-1">اختيار الحالة</label>';
      h += _renderCustomSelect({
        id: 'qr-target-status',
        label: 'اختيار الحالة',
        iconName: 'tag',
        value: S.targetStatus,
        variant: 'field',
        searchable: false,
        options: stOpts
      });
      h += '</div>';
    }
    h += '</div>';

    if (_needsPrice()) {
      h += '<div class="mt-2.5 text-[11px] font-bold text-purple-600 dark:text-purple-400 bg-purple-500/10 border border-purple-500/25 rounded-xl px-3 py-2">عند مسح الشحنة ستظهر نافذة كتابة السعر الجديد (إجباري) وسبب الحالة (اختياري) وتُسجّل في عمود «سبب الحالة».</div>';
    }
    return h;
  }

  function renderView() {
    var h = '<div class="space-y-3">';

    // Header + Reset counter
    h += '<div class="flex items-center justify-between gap-2">';
    h += '<h2 class="text-base sm:text-lg font-extrabold text-text-main flex items-center gap-2">' + icon('qr-code', 'w-5 h-5 text-primary') + '<span>ماسح QR للشحنات</span></h2>';
    h += '<button type="button" id="qr-reset-counter" class="px-3 py-1.5 rounded-xl border border-border-strong bg-bg-surface hover:bg-black/5 dark:hover:bg-white/5 text-text-muted hover:text-text-main text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors">' + icon('refresh-cw', 'w-3.5 h-3.5') + '<span>تصفير العداد</span></button>';
    h += '</div>';

    // Counters
    h += '<div id="qr-stats-area">' + _renderStatsHtml() + '</div>';

    // Mode & Selectors card
    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 sm:p-4 shadow-sm space-y-3">';
    h += '<div class="grid grid-cols-3 gap-1 p-1 rounded-xl bg-bg-main border border-border-subtle">';
    [
      { id: 'rep', label: 'تغيير المندوب' },
      { id: 'status', label: 'تحديث الحالة' },
      { id: 'both', label: 'المندوب + الحالة' }
    ].forEach(function(m) {
      var active = S.mode === m.id;
      h += '<button type="button" data-qr-mode="' + m.id + '" class="py-2 px-2 rounded-lg text-[11px] sm:text-xs font-bold cursor-pointer transition-colors ' + (active ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main') + '">' + m.label + '</button>';
    });
    h += '</div>';

    h += '<div id="qr-selectors-area">' + _renderSelectorsHtml() + '</div>';

    h += '<div class="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 border-t border-border-subtle text-xs font-bold text-text-main">';
    h += '<label class="flex items-center gap-1.5 cursor-pointer select-none"><input type="checkbox" id="qr-opt-auto"' + (S.autoApply ? ' checked' : '') + ' class="w-4 h-4 rounded border-border-strong text-primary bg-bg-main" /><span>تطبيق تلقائي عند المسح</span></label>';
    h += '<label class="flex items-center gap-1.5 cursor-pointer select-none"><input type="checkbox" id="qr-opt-dup"' + (S.allowDuplicate ? ' checked' : '') + ' class="w-4 h-4 rounded border-border-strong text-primary bg-bg-main" /><span>السماح بالتكرار</span></label>';
    h += '<label class="flex items-center gap-1.5 cursor-pointer select-none"><input type="checkbox" id="qr-opt-sound"' + (S.soundEnabled ? ' checked' : '') + ' class="w-4 h-4 rounded border-border-strong text-primary bg-bg-main" /><span>صوت التنبيه</span></label>';
    h += '</div>';
    h += '</div>';

    // Last scan banner
    h += '<div id="qr-banner-area">' + _renderBannerHtml() + '</div>';

    // Pending confirmation card
    h += '<div id="qr-pending-area">' + _renderPendingHtml() + '</div>';

    // Camera scanner card
    h += '<div class="bg-bg-surface border border-border-subtle rounded-2xl p-3 sm:p-4 shadow-sm space-y-3">';
    h += '<div style="position:relative;width:100%;max-width:480px;margin:0 auto;aspect-ratio:4/3;border-radius:16px;overflow:hidden;background:#0b1220;border:1px solid var(--border-strong, rgba(148,163,184,0.25))">';
    h += '<video id="qr-video" autoplay muted playsinline style="width:100%;height:100%;object-fit:cover;display:block"></video>';
    // Viewfinder overlay when active
    h += '<div id="qr-scan-frame" style="display:' + (S.cameraActive ? 'block' : 'none') + ';position:absolute;inset:0;pointer-events:none">';
    h += '<div style="position:absolute;top:50%;left:50%;width:62%;height:62%;transform:translate(-50%,-50%);border:2px solid rgba(14,165,233,0.9);border-radius:16px;box-shadow:0 0 0 999px rgba(0,0,0,0.32)"></div>';
    h += '</div>';
    // Placeholder when camera is off
    h += '<div id="qr-cam-placeholder" style="display:' + (S.cameraActive ? 'none' : 'flex') + ';position:absolute;inset:0;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:16px;text-align:center;color:#94a3b8">';
    h += icon('qr-code', 'w-12 h-12 opacity-70');
    h += '<div class="text-xs font-bold">اضغط «تشغيل الكاميرا» لمسح باركود أو QR الشحنة</div>';
    h += '</div>';
    h += '</div>';

    h += '<div id="qr-cam-status" class="text-center text-[11px] font-bold text-text-muted">' + (S.cameraActive ? 'الكاميرا تعمل — وجّه الرمز داخل الإطار' : 'الكاميرا متوقفة') + '</div>';
    h += '<div id="qr-cam-error" style="display:' + (S.cameraError ? 'block' : 'none') + '" class="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs font-bold text-center leading-relaxed">' + escHtml(S.cameraError || '') + '</div>';

    h += '<div class="flex flex-wrap items-center gap-2">';
    h += '<button type="button" id="qr-toggle-cam" class="' + (S.cameraActive ? 'flex-1 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white' : 'flex-1 py-2.5 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white') + ' font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm">' + (S.cameraActive ? (icon('camera-off', 'w-4 h-4 shrink-0') + '<span>إيقاف الكاميرا</span>') : (icon('camera', 'w-4 h-4 shrink-0') + '<span>تشغيل الكاميرا</span>')) + '</button>';
    h += '<button type="button" id="qr-flip-cam" style="display:' + (S.cameraActive ? 'flex' : 'none') + '" class="py-2.5 px-3 rounded-xl border border-border-strong bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 text-text-main font-bold text-xs items-center justify-center gap-1.5 cursor-pointer" title="تبديل الكاميرا">' + icon('refresh-cw', 'w-4 h-4') + '<span>تبديل</span></button>';
    h += '<label class="py-2.5 px-3 rounded-xl border border-border-strong bg-bg-main hover:bg-black/5 dark:hover:bg-white/5 text-text-main font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer" title="مسح من صورة">' + icon('image', 'w-4 h-4') + '<span>صورة QR</span><input type="file" id="qr-file-input" accept="image/*" capture="environment" style="display:none" /></label>';
    h += '</div>';

    // Manual / USB barcode scanner input
    h += '<form id="qr-manual-form" class="flex gap-2 pt-2 border-t border-border-subtle">';
    h += '<input type="text" id="qr-manual-input" dir="ltr" autocomplete="off" placeholder="أدخل أو امسح كود الشحنة يدوياً..." class="flex-1 min-w-0 bg-bg-main text-text-main border border-border-strong rounded-xl px-3 py-2.5 text-xs sm:text-sm font-bold text-right focus:outline-none focus:ring-2 focus:ring-primary" />';
    h += '<button type="submit" class="px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold text-xs sm:text-sm cursor-pointer shrink-0 shadow-sm">تطبيق</button>';
    h += '</form>';
    h += '</div>';

    // Scan history
    h += '<div id="qr-history-area">' + _renderHistoryHtml() + '</div>';

    h += '</div>';
    return h;
  }

  function _bindSelectorsEvents() {
    _bindCustomSelects({
      'qr-target-rep': function(val) {
        S.targetRep = val == null ? '' : String(val);
        _savePrefs();
        var area = document.getElementById('qr-selectors-area');
        if (area) { area.innerHTML = _renderSelectorsHtml(); _bindSelectorsEvents(); }
      },
      'qr-target-status': function(val) {
        S.targetStatus = UNIFIED_STATUSES.indexOf(String(val)) !== -1 ? String(val) : 'تم';
        _savePrefs();
        var area = document.getElementById('qr-selectors-area');
        if (area) { area.innerHTML = _renderSelectorsHtml(); _bindSelectorsEvents(); }
      }
    });
  }

  function _bindPendingEvents() {
    var cancel = document.getElementById('qr-pending-cancel');
    var dismiss = document.getElementById('qr-pending-dismiss');
    var save = document.getElementById('qr-pending-save');

    var clearPending = function() { S.pending = null; _updatePartialUi(); };
    if (cancel) cancel.addEventListener('click', clearPending);
    if (dismiss) dismiss.addEventListener('click', clearPending);

    _bindCustomSelects({
      'qr-pending-rep': function(val) {
        if (!S.pending) return;
        S.pending.rep = val == null ? '' : String(val);
        var pd = document.getElementById('qr-pending-area');
        if (pd) { pd.innerHTML = _renderPendingHtml(); _bindPendingEvents(); }
      },
      'qr-pending-status': function(val) {
        if (!S.pending) return;
        S.pending.status = UNIFIED_STATUSES.indexOf(String(val)) !== -1 ? String(val) : 'تم';
        var pd = document.getElementById('qr-pending-area');
        if (pd) { pd.innerHTML = _renderPendingHtml(); _bindPendingEvents(); }
      }
    });

    if (save) {
      save.addEventListener('click', async function() {
        if (!S.pending || !S.pending.shipment) return;
        var sh = S.pending.shipment;
        var targetRep = S.pending.rep !== undefined ? S.pending.rep : S.targetRep;
        var targetSt = S.pending.status !== undefined ? S.pending.status : S.targetStatus;
        if ((S.mode === 'status' || S.mode === 'both') && needsPriceAndReason(targetSt)) {
          _openPriceReasonModal(sh, targetSt, targetRep);
          return;
        }
        this.disabled = true;
        var opts = {};
        if (S.mode === 'rep' || S.mode === 'both') opts.rep = targetRep;
        if (S.mode === 'status' || S.mode === 'both') opts.status = targetSt;
        var ok = await _applyUpdate(sh, opts);
        if (!ok && this) this.disabled = false;
      });
    }
  }

  function _bindHistoryEvents() {
    var clearBtn = document.getElementById('qr-clear-history');
    if (clearBtn) {
      clearBtn.addEventListener('click', function() {
        S.history = [];
        _updatePartialUi();
      });
    }
    document.querySelectorAll('[data-qr-hist-idx]').forEach(function(el) {
      el.addEventListener('click', function() {
        var idx = parseInt(this.getAttribute('data-qr-hist-idx'), 10);
        var item = S.history[idx];
        if (item && item.shipment && typeof _showAdminShipmentModal === 'function') {
          _showAdminShipmentModal(item.shipment);
        }
      });
    });
  }

  function bindEvents() {
    document.querySelectorAll('[data-qr-mode]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var next = this.getAttribute('data-qr-mode');
        if (!next || next === S.mode) return;
        S.mode = next;
        _savePrefs();
        document.querySelectorAll('[data-qr-mode]').forEach(function(b) {
          var active = b.getAttribute('data-qr-mode') === S.mode;
          b.className = 'py-2 px-2 rounded-lg text-[11px] sm:text-xs font-bold cursor-pointer transition-colors ' + (active ? 'bg-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main');
        });
        var area = document.getElementById('qr-selectors-area');
        if (area) { area.innerHTML = _renderSelectorsHtml(); _bindSelectorsEvents(); }
        var pd = document.getElementById('qr-pending-area');
        if (pd && S.pending) { pd.innerHTML = _renderPendingHtml(); _bindPendingEvents(); }
      });
    });

    _bindSelectorsEvents();
    _bindPendingEvents();
    _bindHistoryEvents();

    var optAuto = document.getElementById('qr-opt-auto');
    if (optAuto) optAuto.addEventListener('change', function() { S.autoApply = this.checked; _savePrefs(); });
    var optDup = document.getElementById('qr-opt-dup');
    if (optDup) optDup.addEventListener('change', function() { S.allowDuplicate = this.checked; _savePrefs(); });
    var optSound = document.getElementById('qr-opt-sound');
    if (optSound) optSound.addEventListener('change', function() { S.soundEnabled = this.checked; _savePrefs(); });

    var resetBtn = document.getElementById('qr-reset-counter');
    if (resetBtn) {
      resetBtn.addEventListener('click', function() {
        S.scannedCount = 0;
        S.updatedCount = 0;
        S.issueCount = 0;
        S.updatedIds = {};
        S.lastBanner = null;
        S.lastRaw = '';
        S.lastRawAt = 0;
        _updatePartialUi();
        Toast.info('تم تصفير عداد المسح');
      });
    }

    var toggleCam = document.getElementById('qr-toggle-cam');
    if (toggleCam) {
      toggleCam.addEventListener('click', function() {
        if (S.cameraActive) stopCamera();
        else startCamera();
      });
    }

    var flipCam = document.getElementById('qr-flip-cam');
    if (flipCam) {
      flipCam.addEventListener('click', async function() {
        S.facingMode = S.facingMode === 'environment' ? 'user' : 'environment';
        if (S.cameraActive) {
          stopCamera();
          await startCamera();
        }
      });
    }

    var fileInput = document.getElementById('qr-file-input');
    if (fileInput) {
      fileInput.addEventListener('change', function() {
        var f = this.files && this.files[0];
        this.value = '';
        if (f) _handleImageFile(f);
      });
    }

    var manualForm = document.getElementById('qr-manual-form');
    if (manualForm) {
      manualForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        var inp = document.getElementById('qr-manual-input');
        if (!inp) return;
        var val = inp.value.trim();
        if (!val) { Toast.error('اكتب أو امسح كود الشحنة أولاً'); inp.focus(); return; }
        inp.value = '';
        await _handleCode(val, 'manual');
        if (inp) inp.focus();
      });
    }

    // If user toggled theme/re-rendered while camera wasn't attached to this new DOM node
    if (S.cameraActive && S.stream) {
      var v = document.getElementById('qr-video');
      if (v && !v.srcObject) {
        v.srcObject = S.stream;
        v.play().catch(function() {});
        _refreshCameraControls();
      }
    }
  }

  window.QrScanner = {
    renderView: renderView,
    bindEvents: bindEvents,
    startCamera: startCamera,
    stopCamera: stopCamera
  };
})();

function _renderQrScannerView() {
  return window.QrScanner ? window.QrScanner.renderView() : '';
}
