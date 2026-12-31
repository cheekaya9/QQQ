'use strict';

/* ================================================================
   SECTION 10c-4: FOLLOWER — SENDER EXCEL EXPORT & WHATSAPP DISPATCH
   ================================================================ */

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
      var st = normalizeStatusName(_normalizeStatus(s));
      if (PAID_STATUSES.indexOf(st) !== -1) done++;
      else if (st === 'قيد التوصيل') inTransit++;
      else if (st === 'مؤجل' || st === 'الغاء') delayedOrCancel++;
      totalAmount += Number(s['المبلغ'] || 0) || 0;
      totalPaid += Number(s['المدفوع'] || 0) || 0;
    });
    return (
      'مرفق كشف شحنات الإكسل (' + (dailyLabel || 'كل اليوميات') + ')\n' +
      'إجمالي الشحنات: ' + enNum(shipments.length) + '\n' +
      getStatusLabel('تم') + '/' + getStatusLabel('تعديل سعر') + '/' + getStatusLabel('شحن') + ': ' + enNum(done) + ' | ' + getStatusLabel('قيد التوصيل') + ': ' + enNum(inTransit) + (delayedOrCancel ? (' | ' + getStatusLabel('مؤجل') + '/' + getStatusLabel('الغاء') + ': ' + enNum(delayedOrCancel)) : '')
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
      var st = normalizeStatusName(_normalizeStatus(s));
      if (PAID_STATUSES.indexOf(st) !== -1) g.done++;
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
