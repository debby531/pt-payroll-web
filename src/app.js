/* ===== 畫面與檔案匯入 ===== */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ico(n) { return '<svg class="ico" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; }
  // ⓘ 說明：滑過或點一下才顯示（text 是程式內的固定文字，可含 <b>）
  function tip(text) { return '<button type="button" class="qtip" aria-label="說明">' + ico('help') + '<span class="qtip-box" role="tooltip">' + text + '</span></button>'; }
  function money(n) { return Math.round(n).toLocaleString('zh-TW'); }
  function h2(min) { var v = PT.hrs(min); return v ? v.toLocaleString('zh-TW', { maximumFractionDigits: 2 }) : '0'; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function monthLabel(m) { return +m.slice(0, 4) + ' 年 ' + (+m.slice(5)) + ' 月'; }
  // 把多個月份寫成一段文字：連續用「–」、中間有斷點用「、」，一律標西元年，跨年時標出各自的年份
  //   [2026-07, 2026-08, 2026-09] → 2026 年 7–9 月；[2026-07, 2026-09] → 2026 年 7、9 月
  //   [2025-11, 2025-12, 2026-01] → 2025 年 11 月–2026 年 1 月；[2025-11, 2025-12, 2026-02] → 2025 年 11–12 月、2026 年 2 月
  function monthRuns(ms) {
    var n = function (m) { return +m.slice(0, 4) * 12 + (+m.slice(5)) - 1; }, runs = [];
    ms.slice().sort().forEach(function (m) { var r = runs[runs.length - 1]; if (r && n(m) === n(r[1]) + 1) r[1] = m; else runs.push([m, m]); });
    return runs;
  }
  function monthsText(ms) {
    var out = '', curY = null, open = false;
    monthRuns(ms).forEach(function (r) {
      var y1 = +r[0].slice(0, 4), y2 = +r[1].slice(0, 4), m1 = +r[0].slice(5), m2 = +r[1].slice(5);
      if (y1 === y2 && open && curY === y1) { out += '、' + (m1 === m2 ? m1 : m1 + '–' + m2); return; }
      out += open ? ' 月、' : out ? '、' : '';
      if (y1 === y2) { out += (curY === y1 ? '' : y1 + ' 年 ') + (m1 === m2 ? m1 : m1 + '–' + m2); open = true; }
      else { out += (curY === y1 ? '' : y1 + ' 年 ') + m1 + ' 月–' + y2 + ' 年 ' + m2 + ' 月'; open = false; }
      curY = y2;
    });
    return out + (open ? ' 月' : '');
  }
  // 檔名用：202607-202609、202607、202609
  function monthsFileText(ms) { return monthRuns(ms).map(function (r) { var f = function (m) { return m.replace('-', ''); }; return r[0] === r[1] ? f(r[0]) : f(r[0]) + '-' + f(r[1]); }).join('、'); }
  function shortDate(iso) { return (+iso.slice(5, 7)) + '/' + (+iso.slice(8)); }

  /* ---------- 狀態（只存在記憶體，關閉或重新整理即清空） ---------- */
  var DB = { sched: {}, punch: {}, imports: [], extras: [] }, extrasSeq = 0;
  var R = null; // 計算結果
  var UI = { tab: 'home', month: null, proj: '全部', q: '', showNames: false, pendMonth: '全部', filter: 'all', sort: { key: 'eid', dir: 1 }, notified: {}, bossMonth: null };
  var S = loadSettings();

  function migrateSettings(o) {
    if (!o) return o;
    if (o.rateNight != null && !o.rateBands) o.rateBands = [{ from: 1260, to: 0, rate: o.rateNight }];
    if (Array.isArray(o.allow) && !o.allowBands) o.allowBands = [{ from: 1140, to: 1320, amt: o.allow[0] }, { from: 1320, to: 120, amt: o.allow[1] }, { from: 120, to: 480, amt: o.allow[2] }];
    if (o.supportRates) Object.keys(o.supportRates).forEach(function (L) { var r = o.supportRates[L]; if (Array.isArray(r)) o.supportRates[L] = { base: r[0], bands: [{ from: 1140, to: 1260, rate: r[1] }, { from: 1260, to: 1320, rate: r[2] }, { from: 1320, to: 480, rate: r[3] }] }; });
    if (Array.isArray(o.minWage)) o.minWage.forEach(function (m) { if (m.note === '勞動部 2026 年 9 月決定，待行政院核定') m.note = ''; }); // 205 元已核定公告
    if (Array.isArray(o.ignoreNotes) && !o.noteRules) o.noteRules = o.ignoreNotes.map(function (n) { return { text: n, type: 'ignore' }; });
    return o;
  }
  function loadSettings() {
    var s = JSON.parse(JSON.stringify(PT.DEFAULTS));
    try { var t = localStorage.getItem('pt-rule-settings'); if (t) { var o = migrateSettings(JSON.parse(t)); Object.keys(o).forEach(function (k) { if (k in s) s[k] = o[k]; }); } } catch (e) { /* 無法讀取就用預設 */ }
    return s;
  }
  function saveSettings() { try { localStorage.setItem('pt-rule-settings', JSON.stringify(settingsForSave())); } catch (e) { /* 忽略 */ } }

  function mask(name) {
    if (UI.showNames || !name) return name || '';
    if (name.length === 1) return name;
    if (name.length === 2) return name[0] + '○';
    return name[0] + '○'.repeat(name.length - 2) + name[name.length - 1];
  }

  /* ---------- Excel 日期處理（不依賴時區） ---------- */
  var EPOCH = Date.UTC(1899, 11, 30);
  function serialToParts(v) {
    var days = Math.floor(v), secs = Math.round((v - days) * 86400);
    if (secs >= 86400) { days++; secs -= 86400; }
    var dt = new Date(EPOCH + days * 86400000);
    return { iso: dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate()), secs: secs, day: days };
  }
  function isoToDay(iso) { var p = iso.split('-'); return Math.round((Date.UTC(+p[0], +p[1] - 1, +p[2]) - EPOCH) / 86400000); }
  function validIso(y, m, d) { var dt = new Date(Date.UTC(y, m - 1, d)); return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d; }
  function parseDateCell(v, yearHint) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') { if (v < 20000 || v > 80000) return null; return serialToParts(v).iso; }
    var s = String(v).trim(), x;
    if ((x = /^(\d{4})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})/.exec(s))) { if (validIso(+x[1], +x[2], +x[3])) return x[1] + '-' + pad(+x[2]) + '-' + pad(+x[3]); return null; }
    if (yearHint && (x = /^(\d{1,2})\s*[\/月]\s*(\d{1,2})\s*日?$/.exec(s))) { if (validIso(yearHint, +x[1], +x[2])) return yearHint + '-' + pad(+x[1]) + '-' + pad(+x[2]); }
    return null;
  }
  // 打卡時間 -> 相對於「日期」當天 00:00 的秒數
  function parsePunchCell(v, rowIso) {
    if (v == null || v === '') return { sec: null };
    if (typeof v === 'number') {
      if (v < 1) return { sec: Math.round(v * 86400), timeOnly: true };
      var p = serialToParts(v); return { sec: (p.day - isoToDay(rowIso)) * 86400 + p.secs };
    }
    var s = String(v).trim(), x;
    if ((x = /^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s))) {
      var iso = x[1] + '-' + pad(+x[2]) + '-' + pad(+x[3]);
      return { sec: (isoToDay(iso) - isoToDay(rowIso)) * 86400 + (+x[4]) * 3600 + (+x[5]) * 60 + (+(x[6] || 0)) };
    }
    if ((x = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s))) return { sec: (+x[1]) * 3600 + (+x[2]) * 60 + (+(x[3] || 0)), timeOnly: true };
    return { sec: null, bad: s };
  }
  function projLetter(s) {
    if (s == null) return '';
    var x = /([A-Za-z])\s*專案/.exec(String(s)); if (x) return x[1].toUpperCase();
    x = /^\s*([A-Za-z])\s*$/.exec(String(s)); return x ? x[1].toUpperCase() : '';
  }

  /* ---------- 讀檔 ---------- */
  function readFile(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () {
        try {
          var buf = new Uint8Array(fr.result), wb;
          if (/\.(csv|txt)$/i.test(file.name)) {
            var txt = new TextDecoder('utf-8').decode(buf);
            if (txt.indexOf('�') >= 0) { try { txt = new TextDecoder('big5').decode(buf); } catch (e) { /* 保持 utf-8 */ } }
            wb = XLSX.read(txt.replace(/^﻿/, ''), { type: 'string', raw: true });
          } else wb = XLSX.read(buf, { type: 'array', cellDates: false });
          resolve(wb);
        } catch (e) { reject(e); }
      };
      fr.onerror = function () { reject(fr.error); };
      fr.readAsArrayBuffer(file);
    });
  }

  function findHeader(rows, need) {
    for (var i = 0; i < Math.min(rows.length, 8); i++) {
      var r = (rows[i] || []).map(function (c) { return c == null ? '' : String(c).trim(); });
      if (need.every(function (n) { return r.some(function (c) { return c.indexOf(n) >= 0; }); })) return i;
    }
    return -1;
  }
  function colOf(hdr, names) {
    for (var i = 0; i < hdr.length; i++) { var c = hdr[i] == null ? '' : String(hdr[i]).replace(/\s/g, ''); if (names.indexOf(c) >= 0) return i; }
    for (i = 0; i < hdr.length; i++) { c = hdr[i] == null ? '' : String(hdr[i]); if (names.some(function (n) { return c.indexOf(n) >= 0; })) return i; }
    return -1;
  }

  function ingest(file, wb) {
    var rep = { name: file.name, kinds: {}, rows: 0, months: {}, warns: [], sched: {}, punch: {}, shiftKeys: {}, peopleSet: {}, punchRows: 0 };
    if (wb.SheetNames.indexOf('其他加扣項') >= 0) { // 系統匯出的結果檔：只還原手動輸入的加扣項
      var xr = XLSX.utils.sheet_to_json(wb.Sheets['其他加扣項'], { header: 1, raw: true, defval: null, blankrows: false }), hd = xr[0] || [];
      var c = { m: colOf(hd, ['月份']), e: colOf(hd, ['員工編號']), n: colOf(hd, ['姓名']), t: colOf(hd, ['類別']), i: colOf(hd, ['項目']), a: colOf(hd, ['金額']), r: colOf(hd, ['備註']) };
      rep.extras = [];
      xr.slice(1).forEach(function (r) {
        var amt = Math.round(+r[c.a]), m = String(r[c.m] == null ? '' : r[c.m]).trim();
        if (!r[c.e] || !(amt > 0) || !/^\d{4}-\d{2}$/.test(m)) return;
        rep.extras.push({ id: 'x' + (++extrasSeq), month: m, eid: String(r[c.e]).trim(), name: r[c.n] == null ? '' : String(r[c.n]), type: String(r[c.t]).indexOf('扣') >= 0 ? 'ded' : 'add', name2: String(r[c.i] || ''), amount: amt, note: r[c.r] == null ? '' : String(r[c.r]), src: rep.name });
        rep.months[m] = 1;
      });
      rep.kinds['其他加扣項'] = 1; rep.rows += rep.extras.length;
      rep.warns.push('這是系統匯出的結果檔，只讀取「其他加扣項」；薪資仍以班表與打卡檔計算。');
      return rep;
    }
    wb.SheetNames.forEach(function (sn) {
      var ws = wb.Sheets[sn];
      var rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
      if (!rows.length) return;
      var yh = (/(20\d{2})(\d{2})/.exec(sn) || /(20\d{2})(\d{2})/.exec(file.name) || [])[1];
      yh = yh ? +yh : null;
      var hp = findHeader(rows, ['員工編號', '上班']);
      if (hp >= 0 && colOf(rows[hp], ['上班打卡', '上班']) >= 0 && colOf(rows[hp], ['日期']) >= 0) { ingestPunch(rows, hp, sn, rep); return; }
      var hs = findHeader(rows, ['員工編號', '姓名']);
      if (hs >= 0) { ingestSched(rows, hs, sn, rep, yh, file.name); return; }
      if (/說明/.test(sn)) return;
      rep.warns.push('工作表「' + sn + '」找不到「員工編號、姓名」或「上班打卡」標題列，已略過。');
    });
    return rep;
  }

  function ingestSched(rows, hi, sn, rep, yh, fname) {
    var hdr = rows[hi], ci = colOf(hdr, ['員工編號']), cn = colOf(hdr, ['姓名']), cp = colOf(hdr, ['專案']);
    var dcols = [];
    hdr.forEach(function (v, i) { var d = parseDateCell(v, yh); if (d) dcols.push({ i: i, d: d }); });
    if (dcols.length < 1) { rep.warns.push('班表「' + sn + '」標題列無日期，已略過。'); return; }
    var sheetProj = projLetter(sn) || projLetter(fname);
    var n = 0;
    for (var r = hi + 1; r < rows.length; r++) {
      var row = rows[r] || [], eid = row[ci] == null ? '' : String(row[ci]).trim();
      if (!eid) continue;
      var proj = cp >= 0 ? projLetter(row[cp]) || sheetProj : sheetProj;
      if (!proj) { rep.warns.push('班表「' + sn + '」看不出是哪個專案（工作表或檔名請包含「A專案」這類字樣），已略過。'); return; }
      n++;
      dcols.forEach(function (dc) {
        var raw = row[dc.i];
        var key = eid + '|' + dc.d;
        var rec = { eid: eid, name: row[cn] == null ? '' : String(row[cn]).trim(), home: proj, date: dc.d, raw: raw == null ? '' : String(raw), parsed: PT.parseShift(raw), src: rep.name + '／' + sn };
        var prev = rep.sched[key];
        if (prev && !prev.parsed.off && !prev.parsed.blank && !rec.parsed.off && !rec.parsed.blank) rec.dup = prev.src + ' 與 ' + rec.src;
        if (!prev || !(rec.parsed.off || rec.parsed.blank) || rec.dup) rep.sched[key] = rec;
        if (!rec.parsed.off && !rec.parsed.blank) rep.shiftKeys[key] = 1;
        rep.peopleSet[eid] = 1;
        rep.months[dc.d.slice(0, 7)] = 1;
      });
    }
    rep.kinds['班表'] = 1; rep.rows += n;
  }

  function ingestPunch(rows, hi, sn, rep) {
    var hdr = rows[hi];
    var c = { p: colOf(hdr, ['專案']), e: colOf(hdr, ['員工編號']), n: colOf(hdr, ['姓名']), d: colOf(hdr, ['日期']), i: colOf(hdr, ['上班打卡', '上班']), o: colOf(hdr, ['下班打卡', '下班']) };
    var n = 0;
    for (var r = hi + 1; r < rows.length; r++) {
      var row = rows[r] || [], eid = row[c.e] == null ? '' : String(row[c.e]).trim();
      if (!eid) continue;
      var iso = parseDateCell(row[c.d], null);
      if (!iso) { rep.warns.push('打卡「' + sn + '」第 ' + (r + 1) + ' 列的日期無法判讀（' + row[c.d] + '），已略過，請檢查。'); continue; }
      var a = parsePunchCell(row[c.i], iso), b = parsePunchCell(row[c.o], iso);
      if (a.bad || b.bad) rep.warns.push('打卡「' + sn + '」第 ' + (r + 1) + ' 列的時間無法判讀，視為未打卡。');
      if (b.timeOnly && a.sec != null && b.sec != null && b.sec <= a.sec) b.sec += 86400; // 只有時間時，下班早於上班視為隔天
      n++;
      rep.punch[eid + '|' + iso] = { eid: eid, name: row[c.n] == null ? '' : String(row[c.n]).trim(), proj: projLetter(row[c.p]), date: iso, inSec: a.sec, outSec: b.sec, src: rep.name + '／' + sn };
      rep.months[iso.slice(0, 7)] = 1;
    }
    rep.kinds['打卡紀錄'] = 1; rep.rows += n; rep.punchRows += n;
  }

  function addFiles(files) {
    if (!need('edit', '匯入或更新資料')) return;
    files = Array.prototype.slice.call(files).filter(function (f) { return /\.(xlsx|xlsm|xls|csv|txt)$/i.test(f.name); });
    if (!files.length) { toast('請選擇 Excel（.xlsx / .xls）或 CSV 檔'); return; }
    showBusy(true);
    var before = daySnapshot();
    Promise.all(files.map(function (f) {
      return readFile(f).then(function (wb) { return ingest(f, wb); }, function (e) { return { name: f.name, error: '檔案無法開啟（' + (e && e.message || e) + '）' }; });
    })).then(function (reps) {
      reps.forEach(function (rep) {
        if (rep.error) { DB.imports.push(rep); return; }
        var old = DB.imports.findIndex(function (x) { return x.name === rep.name; });
        if (old >= 0) {
          DB.imports.splice(old, 1);
          if (rep.kinds['班表']) {
            Object.keys(DB.sched).forEach(function (k) {
              if (DB.sched[k].src.indexOf(rep.name + '／') === 0) delete DB.sched[k];
            });
          }
          if (rep.extras) DB.extras = DB.extras.filter(function (x) { return x.src !== rep.name; });
          rep.replaced = true;
        }
        Object.keys(rep.sched).forEach(function (k) {
          var rec = rep.sched[k], prev = DB.sched[k];
          if (prev && rec.parsed.off && !prev.parsed.off) { /* 較新的檔案寫休，仍以較新的為準 */ }
          DB.sched[k] = rec;
        });
        // 補登檔可只包含少數員工與日期。同檔名也只更新檔內的打卡紀錄。
        var fixKept = 0, fixReplaced = 0;
        Object.keys(rep.punch).forEach(function (k) {
          var cur = DB.punch[k], nw = rep.punch[k];
          if (isFix(cur)) { if (nw.inSec == null || nw.outSec == null) { fixKept++; return; } fixReplaced++; }
          DB.punch[k] = nw;
        });
        if (fixReplaced) rep.warns.push(fixReplaced + ' 筆手動補登，這個檔案已有當天上下班打卡，改用打卡檔的時間。');
        if (fixKept) rep.warns.push(fixKept + ' 筆手動補登，這個檔案當天仍缺卡，保留手動補登。');
        (rep.extras || []).forEach(function (x) {
          if (!DB.extras.some(function (y) { return y.month === x.month && y.eid === x.eid && y.type === x.type && y.name2 === x.name2 && y.amount === x.amount && y.note === x.note; })) DB.extras.push(x);
        });
        var parts = [];
        if (rep.kinds['班表']) parts.push(Object.keys(rep.peopleSet).length + ' 人、' + Object.keys(rep.shiftKeys).length.toLocaleString('zh-TW') + ' 個班');
        if (rep.kinds['打卡紀錄']) parts.push(rep.punchRows.toLocaleString('zh-TW') + ' 筆打卡');
        if (rep.extras) parts.push(rep.extras.length + ' 筆其他加扣項');
        DB.imports.push({ name: rep.name, kinds: Object.keys(rep.kinds).join('、') || '（無可用資料）', summary: parts.join('；') || '—', rows: rep.rows, months: Object.keys(rep.months).sort(), warns: rep.warns, replaced: rep.replaced, time: new Date() });
      });
      var okNames = reps.filter(function (r) { return !r.error; }).map(function (r) { return r.name; });
      if (okNames.length) commit('匯入檔案', okNames.join('、')); else recalc();
      showBusy(false);
      var errs = reps.filter(function (r) { return r.error; });
      toast(errs.length ? errs.map(function (r) { return r.name + '：' + r.error; }).join('；') : '匯入完成，已重新計算');
      if (R && R.days.length) go(UI.tab === 'home' || UI.tab === 'help' ? 'home' : UI.tab);
      else render();
      if (!errs.length) importSummary(before);
    });
  }

  /* 匯入前後比較：讓承辦知道這次匯入讓哪幾天改變了狀態 */
  function daySnapshot() {
    var m = {}; if (R) R.days.forEach(function (d) { m[d.eid + '|' + d.date] = { st: d.status, amt: d.status === 'ok' ? d.wage + d.allowance + d.otPay : 0 }; });
    return m;
  }
  function importSummary(before) {
    if (!Object.keys(before).length || !R) return; // 第一次匯入不需要比較
    var toOk = [], toHold = [], added = 0, holdBefore = 0, holdAfter = 0;
    Object.keys(before).forEach(function (k) { if (before[k].st !== 'ok' && PT.STATUS[before[k].st].kind === 'hold') holdBefore++; });
    R.days.forEach(function (d) {
      var k = d.eid + '|' + d.date, b = before[k], hold = PT.STATUS[d.status].kind === 'hold';
      if (hold) holdAfter++;
      if (!b) { added++; return; }
      if (b.st !== 'ok' && d.status === 'ok') toOk.push(d);
      else if (b.st === 'ok' && hold) toHold.push(d);
    });
    if (!toOk.length && !toHold.length) return;
    var line = function (d) { return '<li>' + shortDate(d.date) + '（' + d.wk + '）' + esc(d.eid) + ' ' + esc(mask(d.name)) + '　' + esc(shiftText(d.raw)) + (d.status === 'ok' ? '　當天 ' + money(d.wage + d.allowance + d.otPay) + ' 元' : '　' + esc(d.reason)) + '</li>'; };
    // 一次匯入整個月時可能有上百天，只列前 20 天
    var lines = function (arr) { return '<ul class="exlist">' + arr.slice(0, 20).map(line).join('') + (arr.length > 20 ? '<li class="muted">…還有 ' + (arr.length - 20) + ' 天，詳見每日明細總表</li>' : '') + '</ul>'; };
    openModal('<div class="confirm wide"><h2>匯入結果</h2><p>待處理：<b>' + holdBefore + ' 筆 → ' + holdAfter + ' 筆</b>' + (added ? '；新增 ' + added + ' 個班' : '') + '</p>' +
      (toOk.length ? '<h3>改為計薪（' + toOk.length + ' 天）</h3>' + lines(toOk) : '') +
      (toHold.length ? '<h3>改為暫不計薪（' + toHold.length + ' 天）</h3>' + lines(toHold) : '') +
      '<p class="muted small">加班費時薪依當月工時與津貼重算，合計可能與單日金額不同。</p>' +
      '<div class="row"><button class="btn" id="isOk">確定</button>' + (holdAfter ? '<button class="btn ghost" id="isPend">查看待處理</button>' : '') + '</div></div>');
    $('#isOk').onclick = closeModal;
    var ip = $('#isPend'); if (ip) ip.onclick = function () { closeModal(); go('pending'); };
  }

  function recalc() {
    R = PT.computeAll(DB.sched, DB.punch, S);
    var ms = monthsList();
    if (!UI.month || (UI.month !== '全部' && ms.indexOf(UI.month) < 0)) UI.month = ms[ms.length - 1] || null;
    window.__ptResults = R; // 驗證用
  }
  function monthsList() {
    if (!R) return [];
    var m = {}; R.days.forEach(function (d) { m[d.date.slice(0, 7)] = 1; });
    return Object.keys(m).sort();
  }
  function projList() {
    var p = {}; if (R) { R.days.forEach(function (d) { if (d.home) p[d.home] = 1; }); }
    return Object.keys(p).sort();
  }
  function costProjList() {
    var p = {}; projList().forEach(function (x) { p[x] = 1; });
    if (R) Object.keys(R.cost).forEach(function (k) { p[R.cost[k].proj] = 1; });
    var home = projList();
    return Object.keys(p).sort(function (a, b) { var ia = home.indexOf(a) < 0, ib = home.indexOf(b) < 0; return ia !== ib ? (ia ? 1 : -1) : (a < b ? -1 : 1); });
  }
  function pending() { return R ? R.days.filter(function (d) { return d.status !== 'ok'; }) : []; }
  /* 全系統共用一個月份：UI.month＝'YYYY-MM' 或 '全部' */
  function curMonth() { var ms = monthsList(); return UI.month && UI.month !== '全部' && ms.indexOf(UI.month) >= 0 ? UI.month : ms[ms.length - 1]; }
  function inMonth(d) { return !UI.month || UI.month === '全部' || d.date.slice(0, 7) === UI.month; }
  function holdCount(scope) { return pending().filter(function (d) { return PT.STATUS[d.status].kind === 'hold' && (scope === 'all' || inMonth(d)); }).length; }

  /* ---------- 第4版：薪資資料檔（加密、自動存檔）、變更紀錄、月份關帳 ---------- */
  var APP_VERSION = '第12版';
  var PROG = {};     // 每月工作進度：{ '2026-09': { slips: 時間, report: 時間 } }
  var FILE = { handle: null, name: '', key: null, salt: null, lastSaved: null, dirty: false, canAuto: false, saving: false };
  var LOG = [];      // 變更紀錄（新的在前）
  var CLOSED = {};   // 關帳：{ '2026-09': { at, snap: { eid: {name, home, total, add, ded, net} } } }
  var FS_OK = typeof window.showSaveFilePicker === 'function' && typeof window.showOpenFilePicker === 'function';
  var CRYPTO_OK = !!(window.crypto && crypto.subtle);

  /* 加密：PBKDF2-SHA256（31 萬次）衍生金鑰 + AES-256-GCM */
  function b64e(u8) { var s = '', n = 0x8000; for (var i = 0; i < u8.length; i += n) s += String.fromCharCode.apply(null, u8.subarray(i, i + n)); return btoa(s); }
  function b64d(str) { var s = atob(str), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function deriveKey(pw, salt) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: 310000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  function encryptText(text, opt) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, FILE.key, new TextEncoder().encode(text)).then(function (ct) {
      if (FILE.keys) return headerV2(iv, ct, opt);
      return JSON.stringify({ 格式: 'PT兼職薪資資料檔', 版本: 1, 說明: '本檔已加密，只能用 PT 薪資核算系統並輸入密碼開啟。', 加密: 'AES-256-GCM / PBKDF2-SHA256 310000', 提示: FILE.hint || '', salt: b64e(FILE.salt), iv: b64e(iv), data: b64e(new Uint8Array(ct)) });
    });
  }
  function decryptFileText(text, pw) {
    var o; try { o = JSON.parse(text); } catch (e) { return Promise.reject(new Error('這不是薪資資料檔')); }
    if (!o || o['格式'] !== 'PT兼職薪資資料檔') return Promise.reject(new Error('這不是薪資資料檔'));
    var salt = b64d(o.salt);
    return deriveKey(pw, salt).then(function (key) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(o.iv) }, key, b64d(o.data)).then(function (pt) {
        return { key: key, salt: salt, data: JSON.parse(new TextDecoder().decode(pt)) };
      }, function () { throw new Error('密碼不正確'); });
    });
  }

  /* 資料打包與還原（原始資料原樣保存，班表格子重新解析） */
  function serialize() {
    return JSON.stringify({
      savedAt: new Date().toISOString(), appVersion: APP_VERSION,
      sched: Object.keys(DB.sched).map(function (k) { var r = DB.sched[k]; return [r.eid, r.name, r.home, r.date, r.raw, r.src, r.dup || '']; }),
      punch: Object.keys(DB.punch).map(function (k) { var r = DB.punch[k]; return r.fix ? [r.eid, r.name, r.proj, r.date, r.inSec, r.outSec, r.src, r.fix] : [r.eid, r.name, r.proj, r.date, r.inSec, r.outSec, r.src]; }),
      imports: DB.imports, extras: DB.extras, settings: settingsForSave(), log: LOG, closed: CLOSED, notified: UI.notified, progress: PROG, users: USERS, approvals: APPROVALS
    });
  }
  function loadData(o) {
    DB = { sched: {}, punch: {}, imports: o.imports || [], extras: o.extras || [] };
    (o.sched || []).forEach(function (a) { DB.sched[a[0] + '|' + a[3]] = { eid: a[0], name: a[1], home: a[2], date: a[3], raw: a[4], src: a[5], dup: a[6] || undefined, parsed: PT.parseShift(a[4] === '' ? null : a[4]) }; });
    (o.punch || []).forEach(function (a) { DB.punch[a[0] + '|' + a[3]] = { eid: a[0], name: a[1], proj: a[2], date: a[3], inSec: a[4], outSec: a[5], src: a[6], fix: a[7] || undefined }; });
    var s = JSON.parse(JSON.stringify(PT.DEFAULTS));
    if (o.settings) { migrateSettings(o.settings); Object.keys(o.settings).forEach(function (k) { if (k in s) s[k] = o.settings[k]; }); }
    S = s; saveSettings();
    LOG = o.log || []; CLOSED = o.closed || {}; UI.notified = o.notified || {}; PROG = o.progress || {}; USERS = o.users || []; APPROVALS = o.approvals || [];
    extrasSeq = DB.extras.reduce(function (m, x) { var n = parseInt(String(x.id).replace(/\D/g, ''), 10) || 0; return Math.max(m, n); }, 0);
    UI.month = null;
    recalc();
  }

  /* 存檔 */
  function markDirty() { FILE.dirty = true; renderChip(); if (FILE.key && FILE.canAuto) { clearTimeout(markDirty._t); markDirty._t = setTimeout(saveNow, 1200); } }
  function saveNow(opt) {
    if (!FILE.key || FILE.readonly) return Promise.resolve(false);
    if (!FILE.canAuto) { renderChip(); return Promise.resolve(false); }
    var file = FILE;
    if (file.releaseTask && !opt?.release) return file.releaseTask;
    if (file.saveTask) return file.saveTask.then(function () { return file === FILE && saveNow(opt); });
    FILE.saving = true; renderChip();
    FILE.saveTask = lockStillMine().then(function (mine) {
      if (!mine) { FILE.saving = false; goReadonly(FILE.dirty ? '此資料檔已在其他視窗編輯，最近的修改未儲存。' : '此資料檔已在其他視窗編輯。'); return Promise.reject({ quiet: true }); }
      return encryptText(serialize(), opt);
    }).then(function (txt) {
      return FILE.handle.createWritable().then(function (w) { return w.write(txt).then(function () { return w.close(); }, function (e) { return w.abort().then(function () { throw e; }, function () { throw e; }); }); });
    }).then(function () { FILE.saveTask = null; FILE.saving = false; FILE.dirty = false; FILE.takeFrom = null; FILE.lastSaved = new Date(); renderChip(); return true; }, function (e) {
      FILE.saveTask = null; FILE.saving = false; if (e && e.quiet) return false; FILE.canAuto = false; renderChip(); toast('自動存檔失敗（' + (e && e.message || e) + '），請按「下載資料檔」手動保存'); return false;
    });
    return FILE.saveTask;
  }
  function downloadDataFile() {
    if (!FILE.key) return;
    encryptText(serialize(), { release: true }).then(function (txt) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' }));
      a.download = (FILE.name || 'PT薪資資料.ptdata').replace(/(\.ptdata)?$/, '.ptdata'); document.body.appendChild(a); a.click(); a.remove();
      if (!FILE.canAuto) { FILE.dirty = false; FILE.lastSaved = new Date(); }
      renderChip(); toast('已下載資料檔（已加密）');
    });
  }
  function renderChip() {
    var c = $('#fileChip'); if (!c) return;
    if (FILE.key) c.title = '資料檔：' + FILE.name;
    var t, cls, has = DB.imports.length;
    if (!FILE.key) { t = has ? '未存檔' : '未連結資料檔'; cls = has ? 'warn' : 'off'; }
    else if (FILE.saving) { t = '存檔中…'; cls = 'busy'; }
    else if (FILE.dirty) { t = FILE.canAuto ? '有變更，稍後自動存檔' : '有變更未存檔'; cls = 'warn'; }
    else if (FILE.readonly) { t = '唯讀開啟'; cls = 'warn'; }
    else { t = '已存檔 ' + (FILE.lastSaved ? FILE.lastSaved.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false }) : ''); cls = 'ok'; }
    if (typeof renderSide === 'function' && R !== undefined) renderSide();
    // 資料檔的狀態與操作只放在這裡（右上角）：點開是選單
    var menu, tm = FILE.lastSaved ? FILE.lastSaved.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false }) : '—';
    if (!CRYPTO_OK) menu = '<p class="small">此瀏覽器不支援加密，請改用 Chrome 或 Edge。</p>';
    else if (!FILE.key) menu = '<p class="small muted">' + (has ? '這次匯入的資料還沒存成資料檔，關閉網頁後會清除。' : '開啟以前存的資料檔；第一次使用請先匯入班表與打卡，再建立資料檔。') + '</p><div class="fm-btns col">' +
      (has ? '<button class="btn sm" data-fm="new">建立新資料檔（保存目前資料）</button><button class="btn ghost sm" data-fm="open">開啟其他資料檔</button>'
        : '<button class="btn sm" data-fm="open">開啟資料檔</button><button class="btn ghost sm" data-fm="new">建立新資料檔</button>') + '</div>' +
      (has ? '<div class="fm-danger"><button class="link bad" data-fm="discard">放棄目前匯入的資料</button></div>' : '');
    else menu = '<div class="fm-info"><b>' + esc(FILE.name) + '</b><span>最後存檔 ' + tm + '</span></div>' +
      '<div class="fm-btns col">' + (!FILE.canAuto && !FILE.readonly ? '<button class="btn sm" data-fm="down">下載資料檔（存檔）</button>' : '<button class="btn ghost sm" data-fm="down">' + ico('download') + ' 下載備份</button>') +
      (FILE.keys ? '' : '<button class="btn ghost sm" data-fm="pw">變更密碼</button>') + '</div>' +
      (can('admin') && !FILE.readonly ? '<div class="fm-danger"><button class="link bad" data-fm="wipe">清空資料檔內容…</button></div>' : '');
    var exitAction = FILE.key ? '<button type="button" id="exitBtn" class="btn sm exit-btn" title="關閉資料檔">' + ico('logout') + ' 退出檔案</button>' : '';
    // 舊版資料檔沒有登入帳號，從資料檔選單退出。
    if (!ME && exitAction) menu += '<div class="fm-btns col">' + exitAction + '</div>';

    // 使用者選單：跟「我」有關的事
    var uc = $('#userChip');
    if (uc) {
      uc.hidden = !ME;
      if (ME) {
        var uold = uc.querySelector('details'), uopen = uold && uold.open;
        var editAction = FILE.key && FILE.keys && FILE.handle && hasEditRole(ME) ?
          '<button type="button" id="editBtn" class="btn sm' + (FILE.readonly ? '' : ' ghost') + '" data-um="edit">' + (FILE.readonly ? '開始編輯' : '結束編輯') + '</button>' : '';
        uc.innerHTML = '<details class="filemenu"' + (uopen ? ' open' : '') + '><summary class="chip user-chip">' + ico('user') + ' ' + esc(ME.name) + '<span class="uc-role">' + esc(roleName(ME.role)) + (FILE.readonly ? '・唯讀' : '') + '</span> ▾</summary><div class="fm-panel">' +
          '<div class="fm-info"><b>' + esc(ME.name) + '</b><span>帳號 ' + esc(ME.acct) + '・' + esc(roleName(ME.role)) + '</span></div><div class="fm-btns col">' +
          '<button class="btn ghost sm" data-um="pw">變更密碼</button><button class="btn ghost sm" data-um="lock">' + ico('lock') + ' 鎖定畫面</button>' +
          editAction + exitAction + '</div></div></details>';
        var uacts = { pw: changeMyPw, lock: function () { lockApp(); }, edit: FILE.readonly ? startEdit : endEdit };
        uc.querySelectorAll('[data-um]').forEach(function (b) { b.onclick = function () { uc.querySelector('details').open = false; uacts[b.dataset.um](); }; });
      } else {
        uc.innerHTML = '';
      }
    }
    renderReadonlyStatus();
    var old = c.querySelector('details'), wasOpen = old && old.open;
    c.className = 'filechip';
    c.innerHTML = '<details class="filemenu"' + (wasOpen ? ' open' : '') + '><summary class="chip ' + cls + '">' + (cls === 'ok' ? ico('save') + ' ' : cls === 'off' ? '' : ico('alert') + ' ') + esc(t) + ' ▾</summary><div class="fm-panel">' + menu + '</div></details>';
    var xb = $('#exitBtn');
    if (xb) xb.onclick = function () { xb.closest('details').open = false; unlinkDataFile(); };
    var acts = { new: createDataFile, open: openDataFile, down: downloadDataFile, pw: changePassword, wipe: wipeFile, discard: discardImports };
    $$('[data-fm]', c).forEach(function (b) { b.onclick = function () { c.querySelector('details').open = false; acts[b.dataset.fm](); }; });
    if (!renderChip.bound) { renderChip.bound = true;
      // 說明提示：手機沒有滑鼠，點一下開／關；點別處關閉
      document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('.qtip'); $$('.qtip.on').forEach(function (x) { if (x !== b) x.classList.toggle('on', false); }); if (b) { e.preventDefault(); e.stopPropagation(); b.classList.toggle('on'); } }, true);
      document.addEventListener('click', function (e) { document.querySelectorAll('.filemenu[open]').forEach(function (d) { if (!d.contains(e.target)) d.open = false; }); }); }
  }

  /* 密碼視窗 */
  function askPassword(title, msg, needConfirm, opt) {
    opt = opt || {};
    return new Promise(function (resolve) {
      var eye = function (id) { return '<button type="button" class="eye" data-eye="' + id + '" aria-label="顯示或隱藏密碼">' + ico('eye') + '</button>'; };
      openModal('<div class="confirm pwbox"><h2>' + esc(title) + '</h2><p>' + msg + '</p>' + (opt.hint ? '<p class="alert warn-bg">密碼提示：' + esc(opt.hint) + '</p>' : '') +
        '<div class="form col"><label>密碼 <span class="pwrow"><input type="password" id="pw1" autocomplete="' + (needConfirm ? 'new-password' : 'current-password') + '">' + eye('pw1') + '</span></label>' +
        (needConfirm ? '<ul class="pwrules"><li id="r1">至少 8 個字元</li><li id="r2">有英文字母</li><li id="r3">有數字</li></ul><div class="meter"><b id="pwMeter"></b></div><span class="small" id="pwLevel"></span>' +
          '<label>再輸入一次 <span class="pwrow"><input type="password" id="pw2" autocomplete="new-password">' + eye('pw2') + '</span></label><span class="small" id="pwMatch"></span>' +
          (opt.noHint ? '' : '<label>密碼提示（選填）<input type="text" id="pwHint" maxlength="40" placeholder="例如：人資室保管的那組" value="' + esc(opt.hintValue || '') + '"><span class="muted small">提示不會加密，請勿寫出密碼本身。</span></label>') : '') +
        '</div><p class="bad" id="pwErr"></p><div class="row"><button class="btn" id="pwOk">確定</button><button class="btn ghost" id="pwNo">取消</button></div></div>');
      var check = function () {
        var a = $('#pw1').value, r = [a.length >= 8, /[A-Za-z]/.test(a), /\d/.test(a)];
        ['r1', 'r2', 'r3'].forEach(function (id, i) { $('#' + id).className = r[i] ? 'ok' : ''; });
        var score = r.filter(Boolean).length + (a.length >= 12 ? 1 : 0) + (/[^A-Za-z0-9]/.test(a) ? 1 : 0);
        $('#pwMeter').style.width = Math.min(100, score * 20) + '%'; $('#pwMeter').className = score >= 4 ? 'strong' : score >= 3 ? 'mid' : 'weak';
        $('#pwLevel').textContent = a ? '強度：' + (score >= 4 ? '強' : score >= 3 ? '中' : '弱') : '';
        var b = $('#pw2').value; $('#pwMatch').textContent = b ? (a === b ? '✓ 兩次輸入相同' : '✕ 兩次輸入不一樣') : ''; $('#pwMatch').className = 'small ' + (b && a === b ? 'good-t' : 'bad');
        return r.every(Boolean);
      };
      var ok = function () {
        var a = $('#pw1').value;
        if (!a) { $('#pwErr').textContent = '請輸入密碼'; return; }
        if (needConfirm) {
          if (!check()) { $('#pwErr').textContent = '密碼需至少 8 個字元，並包含英文字母和數字'; return; }
          if (a !== $('#pw2').value) { $('#pwErr').textContent = '兩次輸入的密碼不一樣'; return; }
        }
        var hint = needConfirm && $('#pwHint') ? $('#pwHint').value.trim() : '';
        if (hint && a && hint.indexOf(a) >= 0) { $('#pwErr').textContent = '提示裡不能包含密碼本身'; return; }
        closeModal(); resolve(needConfirm ? { pw: a, hint: hint } : a);
      };
      $$('#modal [data-eye]').forEach(function (b) { b.onclick = function () { var i = $('#' + b.dataset.eye); i.type = i.type === 'password' ? 'text' : 'password'; }; });
      $$('#modal #pw1, #modal #pw2').forEach(function (i) {
        i.oninput = function () { $('#pwErr').textContent = ''; if (needConfirm) check(); };
        i.onkeyup = function (e) { if (needConfirm) check(); $('#pwErr').textContent = e.getModifierState && e.getModifierState('CapsLock') ? '注意：大寫鎖定（Caps Lock）已開啟' : ''; };
        i.onkeydown = function (e) { if (e.key === 'Enter') ok(); };
      });
      $('#pwOk').onclick = ok; $('#pwNo').onclick = function () { closeModal(); resolve(null); };
      setTimeout(function () { $('#pw1').focus(); }, 30);
    });
  }
  /* 驗證碼：用來確認密碼（變更密碼、解除鎖定），不必重新讀檔 */
  function setKey(key, salt) {
    FILE.key = key; FILE.salt = salt;
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode('PT-OK')).then(function (ct) { FILE.verifier = { iv: iv, ct: new Uint8Array(ct) }; });
  }
  function verifyPassword(pw) {
    if (FILE.keys && ME) return keyOf(ME.acct).then(function (k) { return k && k.pw ? unwrapDK(pw, k.pw).then(function () { return true; }, function () { return false; }) : false; });
    return deriveKey(pw, FILE.salt).then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: FILE.verifier.iv }, k, FILE.verifier.ct).then(function () { return true; }, function () { return false; }); });
  }
  /* ---------- 帳號與身分（資料檔第 2 版：每人一組帳號密碼） ----------
     資料用一把隨機產生的「資料金鑰」加密；每位使用者的密碼、復原碼，各自把資料金鑰再加密一份放在檔頭。
     檔頭只存帳號的雜湊值，看不出是誰；姓名與身分放在加密的內容裡。
     同一時間只能一個人修改：開著的人每分鐘在檔頭留下「使用中」，超過 3 分鐘沒更新就視為已離開。 */
  var ROLES = {
    admin: { name: '審核主管', note: '全部功能，含帳號管理', tabs: null, perms: ['edit', 'rules', 'export', 'pay', 'admin'] },
    clerk: { name: '薪資承辦', note: '匯入、待處理、補登、薪資單、加扣項；規則修改與關帳需審核主管核准', tabs: null, perms: ['edit', 'rules', 'export', 'pay'] },
    pm: { name: '專案主管', note: '檢視總覽、待處理、人力成本、變更紀錄，不含個人薪資', tabs: ['home', 'pending', 'boss', 'log', 'help'], perms: [] },
    viewer: { name: '檢視者', note: '檢視總覽與人力成本，不含個人薪資與姓名', tabs: ['home', 'boss', 'help'], perms: [] }
  };
  var ROLE_ORDER = ['clerk', 'admin', 'pm', 'viewer'];
  var USERS = [], ME = null, LOCK_STALE = 3 * 60000, HB_MS = 60000, hbTimer = null;
  function roleName(r) { return (ROLES[r] || {}).name || r; }
  function maskName(n) { n = String(n || ''); return n.length <= 1 ? n : n.length === 2 ? n[0] + '○' : n[0] + '○'.repeat(n.length - 2) + n[n.length - 1]; }
  function meText() { return ME ? ME.name + '（' + roleName(ME.role) + '）' : ''; }
  function v2() { return !!(FILE.key && FILE.keys); }
  function hasEditRole(user) {
    return Boolean(user && !user.disabled && (ROLES[user.role] || ROLES.viewer).perms.includes('edit'));
  }
  function can(p) {
    if (!v2() || !ME) return true; // 沒有開個人帳號的資料檔時，不分身分（資料只在這次畫面）
    if (FILE.readonly && ['edit', 'rules', 'admin'].indexOf(p) >= 0) return false;
    return (ROLES[ME.role] || ROLES.viewer).perms.indexOf(p) >= 0;
  }
  function tabOK(t) { if (!v2() || !ME) return true; var tb = (ROLES[ME.role] || ROLES.viewer).tabs; return !tb || tb.indexOf(t) >= 0; }
  function need(p, what) {
    if (can(p)) return true;
    toast((FILE.readonly && ['edit', 'rules', 'admin'].indexOf(p) >= 0 ? '唯讀狀態無法' : roleName(ME.role) + '無權限') + (what || '使用此功能'));
    return false;
  }
  function normAcct(a) { return String(a || '').trim().toLowerCase(); }
  function acctHash(a) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode('PT帳號|' + normAcct(a))).then(function (b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); });
  }
  function wrapDK(secret, raw) {
    var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    return deriveKey(secret, salt).then(function (k) { return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, raw); }).then(function (ct) { return { s: b64e(salt), i: b64e(iv), k: b64e(new Uint8Array(ct)) }; });
  }
  function unwrapDK(secret, w) {
    return deriveKey(secret, b64d(w.s)).then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(w.i) }, k, b64d(w.k)); }).then(function (r) { return new Uint8Array(r); });
  }
  function importDK(raw) { return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']); }
  var RC_CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  function newRecoveryCode() { var r = crypto.getRandomValues(new Uint8Array(16)), s = ''; for (var i = 0; i < 16; i++) { s += RC_CH[r[i] % RC_CH.length]; if (i % 4 === 3 && i < 15) s += '-'; } return s; }
  function normRC(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function keyOf(a) { return acctHash(a).then(function (h) { return (FILE.keys || []).find(function (k) { return k.a === h; }) || null; }); }
  function userOf(a) { var n = normAcct(a); return USERS.find(function (u) { return normAcct(u.acct) === n; }) || null; }
  function activeAdmins() { return USERS.filter(function (u) { return u.role === 'admin' && !u.disabled; }); }
  function pwOK(a) { return a.length >= 8 && /[A-Za-z]/.test(a) && /\d/.test(a); }

  /* 檔頭（第 2 版） */
  function headerV2(iv, ct, opt) {
    var busy = FILE.lockId && !FILE.readonly && !(opt && opt.release) ? { 誰: ME ? ME.name + '（' + roleName(ME.role) + '）' : '', 時間: new Date().toISOString(), id: FILE.lockId, a: FILE.meA || '' } : null;
    return JSON.stringify({ 格式: 'PT兼職薪資資料檔', 版本: 2, 說明: '本檔已加密，只能用 PT 薪資核算系統，以個人帳號密碼開啟。', 加密: 'AES-256-GCM；每人密碼與復原碼以 PBKDF2-SHA256 310000 保護資料金鑰', 使用中: busy, keys: FILE.keys, iv: b64e(iv), data: b64e(new Uint8Array(ct)) });
  }
  function lockInfo(o) { var l = o && o['使用中']; if (!l || !l.id) return null; var age = Date.now() - Date.parse(l['時間']); return age < LOCK_STALE ? { who: l['誰'], at: new Date(l['時間']), id: l.id, a: l.a || '' } : null; }
  /* 存檔前確認：檔案沒有被別人接手 */
  function lockStillMine() {
    if (!FILE.lockId || !FILE.handle) return Promise.resolve(true);
    return FILE.handle.getFile().then(function (f) { return f.text(); }).then(function (t) {
      var o; try { o = JSON.parse(t); } catch (e) { return true; }
      var l = lockInfo(o); return !l || l.id === FILE.lockId || (!!FILE.takeFrom && l.id === FILE.takeFrom);
    }, function () { return true; });
  }
  function goReadonly(msg) {
    FILE.roWho = ''; FILE.roPrompt = false; FILE.roIv = null; FILE.readonly = true; FILE.canAuto = false; FILE.lockId = null; stopHB(); renderChip(); startROWatch();
    openModal('<div class="confirm"><h2>已改為唯讀</h2><p>' + esc(msg) + '</p><div class="row"><button class="btn" id="roOk">確定</button></div></div>');
    $('#roOk').onclick = function () { closeModal(); render(); };
  }
  /* 同一台電腦的其他分頁開始編輯同一個資料檔時，立即通知這個分頁改為唯讀 */
  var lockBC = window.BroadcastChannel ? new BroadcastChannel('pt-lock') : null;
  function fileTag() { return (FILE.name || '') + '|' + ((FILE.keys && FILE.keys[0] && FILE.keys[0].a) || ''); }
  function notifyLockChanged(tag, saved) {
    if (saved && lockBC) try { lockBC.postMessage({ t: 'changed', f: tag }); } catch (e) { }
    return saved;
  }
  if (lockBC) lockBC.onmessage = function (e) {
    var m = e.data || {};
    if (!FILE.key || m.f !== fileTag()) return;
    if (m.t === 'take' && FILE.lockId && !FILE.readonly && m.id !== FILE.lockId) {
      goReadonly(FILE.dirty ? '此資料檔已在其他視窗編輯，最近的修改未儲存。' : '此資料檔已在其他視窗編輯。');
    } else if (m.t === 'changed' && FILE.readonly) {
      roTick();
    }
  };

  function startHB() { stopHB(); hbTimer = setInterval(function () { if (FILE.lockId && FILE.canAuto && !FILE.readonly && !document.body.classList.contains('locked')) saveNow(); }, HB_MS); }
  function stopHB() { clearInterval(hbTimer); hbTimer = null; }
  var roTimer = null, roRead = 0;
  function renderReadonlyStatus() {
    var bar = $('#roBar');
    if (!bar) return;
    bar.hidden = !FILE.readonly;
    if (bar.hidden) return;
    var message = ico('lock') + ' <b>唯讀</b>' +
      (FILE.roWho ? '・' + esc(FILE.roWho) + ' 編輯中' : '') +
      (FILE.handle ? '<span class="muted">・自動更新</span>' : '');
    if (bar.dataset.message !== message) {
      bar.dataset.message = message;
      bar.innerHTML = message;
    }
  }
  /* 跨裝置仍由唯讀分頁讀取共享資料檔來確認目前的編輯權。 */
  function startROWatch() {
    clearInterval(roTimer);
    if (!FILE.handle || !FILE.readonly) return;
    roTimer = setInterval(roTick, 15000);
    roTick();
  }
  function roTick() {
    if (!FILE.readonly || !FILE.handle || !FILE.key) { clearInterval(roTimer); return; }
    if (document.body.classList.contains('locked')) return;
    var file = FILE, read = ++roRead;
    return file.handle.getFile().then(function (f) { return f.text(); }).then(function (text) {
      if (file !== FILE || !file.readonly || read !== roRead) return;
      var o = JSON.parse(text), lk = lockInfo(o);
      var previousEditor = file.roWho;
      file.roWho = lk ? lk.who || '另一位使用者' : '';
      if (lk) {
        file.roPrompt = false;
        if (!$('#modal').hidden && $('#editAvailableDialog')) closeModal();
      } else if (previousEditor) {
        file.roPrompt = true;
      }
      renderReadonlyStatus();
      var refresh = $('#modal').hidden && o.iv !== file.roIv ? roRefresh(o, file, read) : Promise.resolve();
      return refresh.then(function () {
        if (file === FILE && read === roRead) offerEditing();
      });
    }).catch(function () { /* 檔案同步中暫時無法讀取，下次再確認。 */ });
  }
  function offerEditing() {
    if (!FILE.readonly || !FILE.roPrompt || !hasEditRole(ME) || !$('#modal').hidden || document.body.classList.contains('locked')) return;
    FILE.roPrompt = false;
    openModal('<div class="confirm" id="editAvailableDialog"><h2>可以開始編輯</h2><p>編輯權已釋放。</p>' +
      '<div class="row"><button class="btn ghost" id="roStay">繼續唯讀</button><button class="btn" id="roEdit">開始編輯</button></div></div>');
    $('#roStay').onclick = closeModal;
    $('#roEdit').onclick = function () { closeModal(); startEdit(); };
  }
  function roRefresh(o, file, read) {
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(o.iv) }, FILE.key, b64d(o.data)).then(function (pt) {
      if (file !== FILE || !file.readonly || read !== roRead || !$('#modal').hidden) return;
      var d = JSON.parse(new TextDecoder().decode(pt)), m = UI.month, prev = FILE.lastSaved ? FILE.lastSaved.getTime() : 0;
      loadData(d); FILE.keys = o.keys || FILE.keys; FILE.roIv = o.iv; FILE.lastSaved = new Date(d.savedAt);
      if (m && monthsList().indexOf(m) >= 0) UI.month = m;
      if (ME) ME = userOf(ME.acct) || ME;
      renderChip(); render();
      if (FILE.lastSaved.getTime() > prev) toast('已更新為最新資料');
    }, function () { });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && FILE.readonly && FILE.handle) roTick(); });
  /* 從唯讀改成可以修改：重新讀檔（拿最新資料）→ 取得寫入權限 → 接手使用中 */
  /* 開始編輯：沒有人在編輯時才可以（同一個帳號的其他分頁除外） */
  function startEdit() {
    var h = FILE.handle; if (!h || !hasEditRole(ME)) return Promise.resolve();
    return h.getFile().then(function (f) { return f.text(); }).then(function (txt) {
      var lk = lockInfo(JSON.parse(txt));
      if (lk && !(lk.a && lk.a === FILE.meA)) { FILE.roWho = lk.who || '另一位使用者'; FILE.roPrompt = false; renderChip(); toast(FILE.roWho + ' 編輯中，結束編輯後即可編輯'); return; }
      return switchToEdit();
    }, function () { toast('無法讀取資料檔'); });
  }
  /* 結束編輯：存檔並讓出編輯權，繼續以唯讀檢視 */
  function endEdit() {
    if (FILE.readonly || !FILE.key) return;
    if (holdForApproval()) return;
    releaseLock().then(function (released) {
      if (!released) {
        if (!FILE.readonly) toast('尚未釋放編輯權，請先確認資料已存檔。');
        return;
      }
      FILE.readonly = true; FILE.canAuto = false; FILE.lockId = null; FILE.roWho = ''; FILE.roIv = null;
      startROWatch(); renderChip(); render(); toast('已結束編輯');
    });
  }
  function switchToEdit() {
    var h = FILE.handle; if (!h) return Promise.resolve();
    var perm = h.requestPermission ? h.requestPermission({ mode: 'readwrite' }) : Promise.resolve('granted');
    return perm.then(function (pm) {
      if (pm !== 'granted') { toast('未取得存檔權限，維持唯讀'); return; }
      return h.getFile().then(function (f) { return f.text(); }).then(function (t) {
        var o = JSON.parse(t), existingLock = lockInfo(o);
        if (existingLock && !(existingLock.a && existingLock.a === FILE.meA)) { toast('對方仍在編輯，維持唯讀'); roTick(); return; }
        return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(o.iv) }, FILE.key, b64d(o.data)).then(function (pt) {
          var d = JSON.parse(new TextDecoder().decode(pt)), acct = ME && ME.acct;
          loadData(d); FILE.keys = o.keys || FILE.keys; FILE.lastSaved = new Date(d.savedAt);
          var u = userOf(acct);
          if (!u || u.disabled) { unlinkDataFileNow(); toast('帳號已停用，請洽審核主管'); return; }
          if (!hasEditRole(u)) { ME = u; renderChip(); render(); toast('此身分只能檢視資料'); return; }
          ME = u; FILE.readonly = false; FILE.roPrompt = false; FILE.canAuto = true; FILE.lockId = null; FILE.takeFrom = existingLock ? existingLock.id : null; clearInterval(roTimer);
          FILE.roWho = '';
          return takeLock().then(function () { if (!FILE.readonly) logOnly('開始編輯', ''); renderChip(); render(); toast(FILE.readonly ? '無法開始編輯' : '已開始編輯'); });
        });
      });
    }).then(null, function (e) { toast('無法切換：' + (e && e.message || e)); });
  }
  function releaseLock() {
    stopHB();
    if (!FILE.lockId || !FILE.canAuto || FILE.readonly) return Promise.resolve(false);
    var file = FILE, tag = fileTag();
    if (file.releaseTask) return file.releaseTask;
    logOnly('結束編輯', ''); clearTimeout(markDirty._t);
    file.releaseTask = saveNow({ release: true }).then(function (saved) {
      file.releaseTask = null;
      return notifyLockChanged(tag, saved);
    });
    return file.releaseTask;
  }
  function takeLock() {
    if (!v2() || !FILE.handle || !FILE.canAuto || FILE.readonly || !hasEditRole(ME)) return Promise.resolve(false);
    return lockStillMine().then(function (mine) {
      if (!mine) { goReadonly('此資料檔已在其他視窗編輯。'); return false; }
      FILE.lockId = FILE.lockId || b64e(crypto.getRandomValues(new Uint8Array(9)));
      if (lockBC) try { lockBC.postMessage({ t: 'take', f: fileTag(), id: FILE.lockId }); } catch (e) { }
      var tag = fileTag();
      return (ME ? acctHash(ME.acct).then(function (h) { FILE.meA = h; }) : Promise.resolve()).then(function () {
        startHB();
        return saveNow();
      }).then(function (saved) { return notifyLockChanged(tag, saved); });
    });
  }

  /* 建立帳號（第一位審核主管、或審核主管新增人員） */
  function accountDialog(title, msg, opt) {
    opt = opt || {};
    return new Promise(function (resolve) {
      var sb = /^<ol class="stepbar">.*?<\/ol>/.exec(msg), sbh = sb ? sb[0] : ''; if (sb) msg = msg.slice(sbh.length);
      openModal('<div class="confirm pwbox">' + sbh + '<h2>' + esc(title) + '</h2><p>' + msg + '</p><div class="form col">' +
        '<label>帳號<input type="text" id="acAcct" autocomplete="off" maxlength="30"></label>' +
        '<label>姓名<input type="text" id="acName" maxlength="20"></label>' +
        (opt.role ? '<label>身分<select id="acRole">' + ROLE_ORDER.map(function (r) { return '<option value="' + r + '"' + (r === 'clerk' ? ' selected' : '') + '>' + roleName(r) + '</option>'; }).join('') + '</select><span class="muted small" id="acRoleNote"></span></label>' : '') +
        '<label>' + (opt.temp ? '臨時密碼' : '密碼') + '<input type="password" id="acPw1" autocomplete="new-password"></label>' +
        '<label>再輸入一次<input type="password" id="acPw2" autocomplete="new-password"></label>' +
        '<span class="muted small">至少 8 碼，含英文與數字</span></div>' +
        '<p class="bad" id="acErr"></p><div class="row"><button class="btn" id="acOk">確定</button><button class="btn ghost" id="acNo">取消</button></div></div>');
      var rs = $('#acRole'), rn = function () { if (rs) $('#acRoleNote').textContent = ROLES[rs.value].note; };
      if (rs) { rs.onchange = rn; rn(); }
      $('#acNo').onclick = function () { closeModal(); resolve(null); };
      $('#acOk').onclick = function () {
        var a = $('#acAcct').value.trim(), n = $('#acName').value.trim(), p1 = $('#acPw1').value, p2 = $('#acPw2').value, e = $('#acErr');
        if (!a || !n) { e.textContent = '請填帳號和姓名'; return; }
        if (userOf(a)) { e.textContent = '帳號已存在'; return; }
        if (!pwOK(p1)) { e.textContent = '密碼需至少 8 個字元，並包含英文字母和數字'; return; }
        if (p1 !== p2) { e.textContent = '兩次輸入的密碼不一樣'; return; }
        closeModal(); resolve({ acct: a, name: n, role: rs ? rs.value : 'admin', pw: p1 });
      };
      setTimeout(function () { $('#acAcct').focus(); }, 30);
    });
  }
  /* 顯示復原碼：只出現這一次 */
  function showRecoveryCode(rc, who, step) {
    return new Promise(function (resolve) {
      openModal('<div class="confirm">' + (step ? stepBar(step) : '') + '<h2>復原碼</h2><p>' + esc(who) + ' 的復原碼（只會顯示這一次）：</p><p class="rcode">' + rc + '</p>' +
        '<ul><li>忘記密碼時，用帳號與復原碼重設。</li><li>請抄下並妥善保管，不要存在電腦中。</li><li>使用一次後失效，系統會產生新的一組。</li></ul>' +
        '<label class="chk"><input type="checkbox" id="rcChk"> 我已經列印或抄下復原碼</label>' +
        '<div class="row"><button class="btn ghost" id="rcPrint">列印復原碼</button><button class="btn" id="rcOk" disabled>完成</button></div></div>');
      $('#rcChk').onchange = function () { $('#rcOk').disabled = !this.checked; };
      $('#rcPrint').onclick = function () { printHTML('<section class="rc-print"><h2>PT 兼職薪資核算　復原碼</h2><p>帳號：' + esc(who) + '</p><p class="rcode">' + rc + '</p><p>忘記密碼時使用。請彌封保管，勿外流。用過一次即失效。</p><p>產生時間：' + new Date().toLocaleString('zh-TW') + '</p></section>'); };
      $('#rcOk').onclick = function () { closeModal(); resolve(); };
    });
  }
  /* 新資料檔：第一位審核主管 */
  function setupV2(u) {
    var raw = crypto.getRandomValues(new Uint8Array(32)), rc = newRecoveryCode();
    return Promise.all([importDK(raw), acctHash(u.acct), wrapDK(u.pw, raw), wrapDK(normRC(rc), raw)]).then(function (a) {
      FILE.key = a[0]; FILE.dk = raw; FILE.keys = [{ a: a[1], pw: a[2], rc: a[3] }]; FILE.salt = null; FILE.hint = '';
      USERS = [{ id: 'u' + Date.now(), acct: u.acct, name: u.name, role: 'admin', created: Date.now() }];
      ME = USERS[0];
      return rc;
    });
  }
  function firstAdminDialog(why, step) {
    return accountDialog('建立第一位審核主管帳號', (step ? stepBar(step) : '') + why + '<br>第一位帳號為審核主管，其他人員可在「帳號管理」新增。');
  }
  // 建立資料檔的步驟列
  var SETUP_STEPS = ['選存放位置', '建立你的帳號', '保存復原碼', '匯入班表與打卡'];
  function stepBar(n) {
    return '<ol class="stepbar">' + SETUP_STEPS.map(function (t, i) { return '<li class="' + (i + 1 < n ? 'done' : i + 1 === n ? 'cur' : '') + '"><span>' + (i + 1 < n ? '✓' : i + 1) + '</span>' + t + '</li>'; }).join('') + '</ol>';
  }

  /* 登入（第 2 版資料檔） */
  function loginDialog(o, ro, name) {
    return new Promise(function (resolve) {
      var lk = lockInfo(o);
      openModal('<div class="confirm pwbox"><h2>登入</h2><p>開啟「' + esc(name) + '」' + '' + '</p><div class="form col">' +
        '<label>帳號<input type="text" id="lgAcct" autocomplete="username"></label><label>密碼<input type="password" id="lgPw" autocomplete="current-password"></label></div>' +
        '<p class="bad" id="lgErr"></p><div class="row"><button class="btn" id="lgOk">登入</button><button class="btn ghost" id="lgNo">取消</button><button class="link" id="lgForgot">忘記密碼？</button></div></div>');
      var ok = function () {
        var a = $('#lgAcct').value, p = $('#lgPw').value; if (!a || !p) { $('#lgErr').textContent = '請輸入帳號和密碼'; return; }
        $('#lgErr').textContent = '確認中…';
        acctHash(a).then(function (h) {
          var k = (o.keys || []).find(function (x) { return x.a === h; });
          if (!k || !k.pw) throw new Error('x');
          return unwrapDK(p, k.pw).then(function (raw) { return { raw: raw, entry: k, acct: a }; });
        }).then(function (r) { closeModal(); resolve(r); }, function () { $('#lgErr').textContent = '帳號或密碼不正確（帳號被停用時也無法登入，請洽審核主管）'; });
      };
      $('#lgOk').onclick = ok; $('#lgPw').onkeydown = function (e) { if (e.key === 'Enter') ok(); };
      $('#lgNo').onclick = function () { closeModal(); resolve(null); };
      $('#lgForgot').onclick = function () {
        if (ro) { $('#lgErr').textContent = '資料檔編輯中，暫時無法重設密碼。'; return; }
        closeModal(); recoverDialog(o).then(resolve);
      };
      setTimeout(function () { $('#lgAcct').focus(); }, 30);
    });
  }
  function recoverDialog(o) {
    return new Promise(function (resolve) {
      openModal('<div class="confirm pwbox"><h2>以復原碼重設密碼</h2><p>輸入帳號與復原碼。沒有復原碼請洽審核主管重設。</p><div class="form col">' +
        '<label>帳號<input type="text" id="rvAcct" autocomplete="username"></label><label>復原碼<input type="text" id="rvCode" placeholder="XXXX-XXXX-XXXX-XXXX" autocomplete="off"></label></div>' +
        '<p class="bad" id="rvErr"></p><div class="row"><button class="btn" id="rvOk">下一步</button><button class="btn ghost" id="rvNo">取消</button></div></div>');
      $('#rvNo').onclick = function () { closeModal(); resolve(null); };
      $('#rvOk').onclick = function () {
        var a = $('#rvAcct').value, c = normRC($('#rvCode').value);
        $('#rvErr').textContent = '確認中…';
        acctHash(a).then(function (h) {
          var k = (o.keys || []).find(function (x) { return x.a === h; });
          if (!k || !k.rc) throw new Error('x');
          return unwrapDK(c, k.rc).then(function (raw) { return { raw: raw, entry: k, acct: a, recovered: true }; });
        }).then(function (r) { closeModal(); resolve(r); }, function () { $('#rvErr').textContent = '帳號或復原碼不正確'; });
      };
    });
  }
  /* 改成自己的新密碼，並重新產生復原碼 */
  function setOwnPassword(title, msg) {
    return askPassword(title, msg, true, { noHint: true }).then(function (r) {
      if (!r) return false;
      var rc = newRecoveryCode();
      return Promise.all([acctHash(ME.acct), wrapDK(r.pw, FILE.dk), wrapDK(normRC(rc), FILE.dk)]).then(function (a) {
        var k = FILE.keys.find(function (x) { return x.a === a[0]; });
        if (!k) { k = { a: a[0] }; FILE.keys.push(k); }
        k.pw = a[1]; k.rc = a[2];
        var u = userOf(ME.acct); if (u) { u.mustChange = false; ME = u; }
        logOnly('變更個人密碼', meText() + '設定新密碼，並產生新的復原碼');
        return showRecoveryCode(rc, ME.acct).then(function () { if (!FILE.canAuto) downloadDataFile(); return true; });
      });
    });
  }
  function changeMyPw() {
    if (!ME) return;
    var flow = function () {
      return askPassword('先輸入目前的密碼', '為了安全，請先輸入<b>目前</b>的密碼。變更後會一併產生新的復原碼。', false).then(function (cur) {
        if (!cur) return false;
        return verifyPassword(cur).then(function (ok) {
          if (!ok) { toast('目前的密碼不正確，無法變更'); return false; }
          return setOwnPassword('設定新密碼', '請輸入新的密碼。').then(function (d) { if (d) toast('密碼已變更'); return d; });
        });
      });
    };
    if (FILE.readonly && !hasEditRole(ME)) { accountWrite(flow); return; }
    if (FILE.readonly) { toast('唯讀狀態無法變更密碼'); return; }
    flow();
  }
  /* 只能檢視的身分（專案主管、檢視者）變更自己的密碼：
     資料檔沒有人編輯時，讀入最新資料、短暫標記使用中，存檔後立即釋放；有人編輯時請對方結束後再試。 */
  function accountWrite(fn) {
    var h = FILE.handle; if (!h || !FILE.key || !ME) return Promise.resolve(false);
    var perm = h.requestPermission ? h.requestPermission({ mode: 'readwrite' }) : Promise.resolve('granted');
    var back = function (r) { FILE.readonly = true; FILE.canAuto = false; FILE.lockId = null; FILE.roIv = null; FILE.roWho = ''; startROWatch(); renderChip(); render(); return r; };
    return perm.then(function (pm) {
      if (pm !== 'granted') { toast('未取得存檔權限'); return false; }
      return h.getFile().then(function (f) { return f.text(); }).then(function (t) {
        var o = JSON.parse(t), lk = lockInfo(o);
        if (lk) { toast((lk.who || '其他使用者') + ' 編輯中，結束編輯後再設定密碼'); return 'busy'; }
        return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(o.iv) }, FILE.key, b64d(o.data)).then(function (pt) {
          var d = JSON.parse(new TextDecoder().decode(pt));
          loadData(d); FILE.keys = o.keys || FILE.keys; FILE.lastSaved = new Date(d.savedAt);
          ME = userOf(ME.acct) || ME;
          clearInterval(roTimer);
          FILE.readonly = false; FILE.canAuto = true; FILE.takeFrom = null; FILE.lockId = b64e(crypto.getRandomValues(new Uint8Array(9)));
          return acctHash(ME.acct).then(function (a) { FILE.meA = a; return saveNow(); }).then(function (ok) {
            if (!ok) return false;
            return Promise.resolve(fn()).then(null, function () { return false; });
          }).then(function (r) {
            clearTimeout(markDirty._t);
            return saveNow({ release: true }).then(function () { return r; });
          }).then(back, function () { return back(false); });
        });
      });
    }).then(null, function (e) { toast('無法存檔：' + (e && e.message || e)); return false; });
  }
  function myAccountDialog() {
    if (!ME) return;
    openModal('<div class="confirm"><h2>我的帳號</h2><p>' + esc(ME.acct) + '　' + esc(meText()) + '</p><p class="muted small">' + esc(ROLES[ME.role].note) + '</p>' +
      '<div class="row"><button class="btn ghost" id="maPw">變更密碼</button><button class="btn ghost" id="maOut">換人登入</button><button class="btn ghost" id="maNo">關閉</button></div></div>');
    $('#maNo').onclick = closeModal;
    $('#maOut').onclick = function () { closeModal(); lockApp(true); };
    $('#maPw').onclick = function () {
      closeModal();
      if (FILE.readonly) { toast('唯讀狀態無法變更密碼'); return; }
      askPassword('先輸入目前的密碼', '為了安全，請先輸入<b>目前</b>的密碼。', false).then(function (cur) {
        if (!cur) return;
        verifyPassword(cur).then(function (ok) {
          if (!ok) { toast('目前的密碼不正確，無法變更'); return; }
          setOwnPassword('設定新密碼', '請輸入新的密碼。').then(function (d) { if (d) toast('密碼已變更'); });
        });
      });
    };
  }

  /* 帳號管理（只有審核主管） */
  function accountsDialog() { if (!need('admin', '管理帳號')) return; go('users'); }
  var TAB_NAMES = { home: '總覽', import: '匯入資料', pending: '待處理', pay: '薪資明細', boss: '人力成本', log: '變更紀錄', rules: '規則設定', help: '使用說明' };
  function viewUsers() {
    if (!(v2() && can('admin'))) return pageHead('帳號管理', '', '') + box('帳號管理', '', '<p class="muted" style="margin:0">開啟個人帳號的資料檔，並以審核主管登入後，才能管理帳號。</p>');
    var adm = activeAdmins().length, act = USERS.filter(function (u) { return !u.disabled; }).length;
    var h = pageHead('帳號管理', USERS.length + ' 人・使用中 ' + act + '・審核主管 ' + adm + ' 位',
      '<button class="btn" id="uAdd">＋ 新增人員</button>' + tip('新增人員時設定臨時密碼，首次登入須改為個人密碼。停用後該帳號無法登入。'));
    if (adm < 2) h += '<p class="alert warn-bg">目前只有 ' + adm + ' 位審核主管，建議至少 2 位。</p>';
    var rows = USERS.map(function (u, i) {
      var st = u.disabled ? '<span class="tag">已停用</span>' : u.mustChange ? '<span class="tag warn">等本人改密碼</span>' : '<span class="tag good">使用中</span>';
      var self = ME && normAcct(u.acct) === normAcct(ME.acct);
      return '<tr' + (u.disabled ? ' class="off"' : '') + '>' + td('帳號', esc(u.acct)) + td('姓名', esc(u.name) + (self ? ' <span class="tag">本人</span>' : '')) +
        td('身分', '<select data-urole="' + i + '"' + (u.disabled ? ' disabled' : '') + '>' + ROLE_ORDER.map(function (r) { return '<option value="' + r + '"' + (u.role === r ? ' selected' : '') + '>' + roleName(r) + '</option>'; }).join('') + '</select>') +
        td('狀態', st) + td('建立', u.created ? new Date(u.created).toLocaleDateString('zh-TW') : '—', 'nowrap muted') +
        td('操作', '<button class="btn ghost sm" data-ureset="' + i + '">' + (u.disabled ? '重新啟用' : '重設密碼') + '</button>' + (u.disabled || self ? '' : ' <button class="btn ghost sm" data-uoff="' + i + '">停用</button>'), 'nowrap') + '</tr>';
    }).join('');
    h += box('人員', USERS.length + ' 人', '<div class="tbl-wrap"><table class="rtable"><thead><tr><th>帳號</th><th>姓名</th><th>身分</th><th>狀態</th><th>建立</th><th>操作</th></tr></thead><tbody>' + rows + '</tbody></table></div>');
    var rt = '<table class="rtbl"><thead><tr><th>身分</th><th>權限</th><th>可用頁面</th></tr></thead><tbody>' + ['admin', 'clerk', 'pm', 'viewer'].map(function (r) {
      var tb = ROLES[r].tabs; return '<tr><th scope="row">' + roleName(r) + '</th><td>' + esc(ROLES[r].note) + '</td><td>' + (tb ? tb.map(function (x) { return TAB_NAMES[x] || x; }).join('、') : '全部') + '</td></tr>';
    }).join('') + '</tbody></table>';
    h += box('身分與可用功能', '依身分區分操作權限', rt);
    return h;
  }
  function bindUsers() {
    if (!(v2() && can('admin'))) return;
    var save = function (label, extra) { logOnly(label, extra); if (!FILE.canAuto) downloadDataFile(); renderChip(); render(); toast('已更新：' + label); };
    var ua = $('#uAdd'); if (ua) ua.onclick = function () {
      accountDialog('新增人員', '首次登入時須改為個人密碼。', { role: true, temp: true }).then(function (u) {
        if (!u) return;
        Promise.all([acctHash(u.acct), wrapDK(u.pw, FILE.dk)]).then(function (a) {
          FILE.keys.push({ a: a[0], pw: a[1], rc: null });
          USERS.push({ id: 'u' + Date.now(), acct: u.acct, name: u.name, role: u.role, mustChange: true, created: Date.now(), by: ME.acct });
          save('新增帳號', u.acct + ' ' + u.name + '（' + roleName(u.role) + '）');
        });
      });
    };
    $$('#view [data-urole]').forEach(function (s) { s.onchange = function () {
      var u = USERS[+s.dataset.urole], to = s.value;
      if (u.role === 'admin' && to !== 'admin' && activeAdmins().length <= 1) { toast('至少要保留 1 位審核主管'); s.value = u.role; return; }
      var from = u.role; u.role = to; if (ME && normAcct(ME.acct) === normAcct(u.acct)) ME = u;
      save('變更身分', u.acct + ' ' + u.name + '：' + roleName(from) + ' → ' + roleName(to));
    }; });
    $$('#view [data-ureset]').forEach(function (b) { b.onclick = function () {
      var u = USERS[+b.dataset.ureset];
      askPassword('設定 ' + u.name + ' 的臨時密碼', '請將臨時密碼交給本人，下次登入時須改為個人密碼。', true, { noHint: true }).then(function (r) {
        if (!r) return;
        Promise.all([acctHash(u.acct), wrapDK(r.pw, FILE.dk)]).then(function (a) {
          var k = FILE.keys.find(function (x) { return x.a === a[0]; }); if (!k) { k = { a: a[0], rc: null }; FILE.keys.push(k); }
          k.pw = a[1]; var was = u.disabled; u.disabled = false; u.mustChange = true;
          save(was ? '重新啟用帳號' : '重設密碼', u.acct + ' ' + u.name + '（設定臨時密碼，本人登入後須改密碼）');
        });
      });
    }; });
    $$('#view [data-uoff]').forEach(function (b) { b.onclick = function () {
      var u = USERS[+b.dataset.uoff];
      if (u.role === 'admin' && activeAdmins().length <= 1) { toast('至少要保留 1 位審核主管'); return; }
      confirmBox('停用 ' + u.name + ' 的帳號？', '停用後無法登入，可再重新啟用。', '停用', function () {
        acctHash(u.acct).then(function (h) { FILE.keys = FILE.keys.filter(function (x) { return x.a !== h; }); u.disabled = true; save('停用帳號', u.acct + ' ' + u.name); });
      });
    }; });
  }


  /* 開啟第 2 版資料檔：檢查使用中 → 登入 → 載入 */
  function openV2(text, handle, name) {
    var o = JSON.parse(text), lk = lockInfo(o);
    var proceed = function (ro) {
      loginDialog(o, ro, name).then(function (r) {
        if (!r) return;
        var self = ro && lk && lk.a && r.entry && r.entry.a === lk.a;
        if (self) ro = false;
        showBusy(true);
        importDK(r.raw).then(function (key) {
          return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(o.iv) }, key, b64d(o.data)).then(function (pt) { return { key: key, data: JSON.parse(new TextDecoder().decode(pt)) }; });
        }).then(function (d) {
          loadData(d.data);
          var u = userOf(r.acct);
          if (!u || u.disabled) { showBusy(false); unlinkDataFileNow(); toast('帳號已停用，請洽審核主管'); return; }
          FILE.key = d.key; FILE.dk = r.raw; FILE.keys = o.keys || []; FILE.salt = null; FILE.hint = '';
          ro = ro || !hasEditRole(u);
          FILE.handle = handle; FILE.name = name; FILE.dirty = false; FILE.lastSaved = new Date(d.data.savedAt); FILE.readonly = !!ro; FILE.roPrompt = false; FILE.canAuto = false; FILE.lockId = null; FILE.roIv = o.iv; FILE.roWho = ro && lk ? lk.who || '另一位使用者' : ''; FILE.takeFrom = self ? lk.id : null; FILE.meA = r.entry && r.entry.a || '';
          ME = u;
          var after = function () {
            showBusy(false);
            var next = Promise.resolve();
            if (!FILE.readonly) {
              logOnly('開始編輯', r.recovered ? '用復原碼登入' : '');
              if (r.recovered || u.mustChange) next = setOwnPassword(r.recovered ? '請設定新密碼' : '首次登入：請設定個人密碼', r.recovered ? '復原碼已使用，系統將產生新的復原碼。' : '目前為臨時密碼。');
            } else if ((u.mustChange || r.recovered) && !hasEditRole(u)) next = accountWrite(function () { return setOwnPassword(r.recovered ? '請設定新密碼' : '首次登入：請設定個人密碼', r.recovered ? '復原碼已使用，系統將產生新的復原碼。' : '目前為臨時密碼。'); });
            else if (u.mustChange || r.recovered) toast('目前為唯讀，無法變更密碼');
            next.then(function (res) { renderChip(); go(tabOK('home') ? 'home' : 'boss'); if (res !== 'busy') toast(FILE.readonly && lk ? (lk.who || '另一位使用者') + ' 編輯中，目前為唯讀' : '歡迎，' + meText()); if (FILE.readonly) startROWatch(); });
          };
          if (handle && handle.requestPermission && !ro) return handle.requestPermission({ mode: 'readwrite' }).then(function (p) { FILE.canAuto = p === 'granted'; return takeLock(); }).then(after, after);
          after();
        }).then(null, function (e) { showBusy(false); toast('無法開啟：' + (e && e.message || e)); });
      });
    };
    proceed(!!lk);
  }
  /* 第 1 版（共用密碼）資料檔：開啟後改成個人帳號 */
  function migrateToV2() {
    return firstAdminDialog('此資料檔為舊格式（共用密碼）。').then(function (u) {
      if (!u) { toast('未建立帳號，本次以舊格式開啟'); return false; }
      var oldLog = LOG.slice();
      return setupV2(u).then(function (rc) {
        LOG = oldLog; logOnly('資料檔改為個人帳號', '建立第一位審核主管 ' + u.acct + ' ' + u.name + '；舊的共用密碼不能再使用');
        return showRecoveryCode(rc, u.acct).then(function () {
          if (FILE.handle && FILE.canAuto) { FILE.lockId = null; return takeLock().then(function () { toast('已改為個人帳號登入'); return true; }); }
          downloadDataFile(); toast('已改為個人帳號，請保存剛下載的新資料檔'); return true;
        });
      });
    });
  }

  /* ---------- 主管審核：影響金額的規則、關帳、解除關帳 ----------
     只在用個人帳號開啟資料檔時啟用（沒開資料檔時，照原本直接生效）。
     只有審核主管能核准，而且不能核准自己提出的；同時只能有一份規則修改在等審核。 */
  var APPROVE_KEYS = ['rateNormal', 'rateBands', 'supportRates', 'allowBands', 'restTiers', 'restBefore19', 'restFrom19', 'restNight', 'otThreshold', 'ot1Minutes', 'ot1', 'ot2', 'holidayMult', 'otHolidayMult', 'earlyLeave', 'minWage'];
  var AP_LABEL = { rateNormal: '基本時薪', rateBands: '時薪時段', supportRates: '支援專案時薪', allowBands: '晚班津貼', restTiers: '休息時數', restBefore19: '休息位置（19 點前上班）', restFrom19: '休息位置（19 點後上班）', restNight: '大夜休息位置', otThreshold: '加班起算時數', ot1Minutes: '加班第一段長度', ot1: '加班倍率（前 2 小時）', ot2: '加班倍率（第 3 小時起）', holidayMult: '國定假日薪資倍數', otHolidayMult: '國定假日加班倍數', earlyLeave: '早退處理', minWage: '最低工資表' };
  var APPROVALS = [];
  function approvalOn() { return v2() && !!ME; }
  function pendingAp(type, month) { return APPROVALS.filter(function (a) { return a.status === 'pending' && (!type || a.type === type) && (!month || a.month === month); }); }
  function canDecide(a) { return can('admin') && ME && normAcct(a.byAcct) !== normAcct(ME.acct); }
  function mayDecide(a) { return !!ME && !ME.disabled && ME.role === 'admin' && normAcct(a.byAcct) !== normAcct(ME.acct); } // 審核主管身分（唯讀時需先開始編輯）
  /* 變更紀錄用：規則改了什麼（時段逐筆比對，只列有變的） */
  function apChangeText(keys, before, after) {
    return keys.map(function (k) {
      var b = before[k], a = after[k], lab = AP_LABEL[k] || k;
      if (k === 'rateBands' || k === 'allowBands') {
        var f = k === 'allowBands' ? 'amt' : 'rate', bb = b || [], aa = a || [], out = [];
        var one = function (x) { return PT.bandLabel(x) + ' ' + x[f] + ' 元'; };
        for (var i = 0; i < Math.max(bb.length, aa.length); i++) {
          var x = bb[i], y = aa[i];
          if (!x) out.push('新增 ' + one(y));
          else if (!y) out.push('刪除 ' + one(x));
          else if (JSON.stringify(x) !== JSON.stringify(y)) out.push(x.from === y.from && x.to === y.to ? PT.bandLabel(y) + ' ' + x[f] + ' → ' + y[f] + ' 元' : one(x) + ' → ' + one(y));
        }
        return lab + '：' + (out.join('、') || '調整');
      }
      return lab + '：' + apDesc(k, b) + ' → ' + apDesc(k, a);
    }).join('；');
  }
  function apLogText(a) { return a.type === 'rules' && a.before ? apChangeText(a.keys, a.before, a.after) : apTitle(a); }
  function apTitle(a) { return a.type === 'rules' ? '規則修改：' + a.keys.map(function (k) { return AP_LABEL[k] || k; }).join('、') : (a.type === 'close' ? '關帳 ' : '解除關帳 ') + monthLabel(a.month); }
  function apDesc(k, v) {
    if (v == null) return '（無）';
    var band = function (b) { return PT.bandLabel(b) + ' ' + (b.rate != null ? b.rate : b.amt) + ' 元'; };
    if (k === 'rateBands' || k === 'allowBands') return (v || []).map(band).join('；') || '（無）';
    if (k === 'supportRates') return Object.keys(v).sort().map(function (L) { return L + ' 專案：基本 ' + v[L].base + ' 元' + ((v[L].bands || []).length ? '，' + v[L].bands.map(band).join('、') : ''); }).join('；');
    if (k === 'restTiers') return (v || []).slice().sort(function (a, b) { return a.over - b.over; }).map(function (t) { return '超過 ' + (t.over / 60) + ' 小時休 ' + t.rest + ' 分'; }).join('；');
    if (k === 'minWage') return (v || []).slice().sort(function (a, b) { return a.from < b.from ? -1 : 1; }).map(function (m) { return m.from + ' 起每小時 ' + m.hourly + ' 元'; }).join('；');
    if (k === 'ot1' || k === 'ot2' || k === 'holidayMult' || k === 'otHolidayMult') return '×' + v;
    if (k === 'rateNormal') return v + ' 元';
    if (k === 'otThreshold' || k === 'ot1Minutes') return (v / 60) + ' 小時';
    if (k === 'earlyLeave') return v === 'hold' ? '比照缺卡，當日不計薪' : '扣早退分鐘數';
    if (k === 'restBefore19') return v === 'before19' ? '緊貼 19:00 之前' : '一上班就扣';
    if (k === 'restFrom19') return v === 'afterStart' ? '一上班就扣' : '緊貼 21:00 之前';
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
  }
  /* 試算：套用這份規則後，各月人力成本變多少 */
  function apImpact(after) {
    var S2 = JSON.parse(JSON.stringify(S)); Object.keys(after).forEach(function (k) { S2[k] = after[k]; });
    var R2 = PT.computeAll(DB.sched, DB.punch, S2), by = {};
    var add = function (RR, i) { Object.keys(RR.cost).forEach(function (k) { var c = RR.cost[k]; by[c.month] = by[c.month] || [0, 0]; by[c.month][i] += c.total; }); };
    add(R, 0); add(R2, 1);
    return Object.keys(by).sort().map(function (m) { return { month: m, before: by[m][0], after: by[m][1] }; });
  }
  /* 需審核的人（承辦）編輯規則時：影響金額的修改只在畫面試算，未送審核前不存入資料檔 */
  function rulesPendingApproval() {
    if (!UI.rulesEdit || !UI.rulesSnap || !approvalOn() || can('admin')) return false;
    var old = JSON.parse(UI.rulesSnap);
    return APPROVE_KEYS.some(function (k) { return JSON.stringify(S[k]) !== JSON.stringify(old[k]); });
  }
  function settingsForSave() {
    if (!rulesPendingApproval()) return S;
    var old = JSON.parse(UI.rulesSnap), o = JSON.parse(JSON.stringify(S));
    APPROVE_KEYS.forEach(function (k) { if (k in old) o[k] = old[k]; else delete o[k]; });
    return o;
  }
  /* 離開規則頁、結束編輯或退出檔案前：有待送審核的修改就先處理 */
  function holdForApproval() {
    if (!rulesPendingApproval()) return false;
    if (UI.tab !== 'rules') { UI.tab = 'rules'; render(); }
    rulesDoneApproval(JSON.parse(UI.rulesSnap), rulesChangedSince(UI.rulesSnap));
    return true;
  }
  function apRequest(a, more) {
    a.id = 'ap' + Date.now(); a.status = 'pending'; a.at = Date.now(); a.by = meText(); a.byAcct = ME.acct;
    APPROVALS.unshift(a); logOnly(a.type === 'rules' ? '送出審核：規則修改' : '送出審核', apLogText(a) + (more || '')); render();
  }
  /* 規則：完成編輯時，影響金額的部分改成「待審核」，其他部分照常生效 */
  function rulesDoneApproval(old, labels) {
    if (can('admin')) return false; // 審核主管自己改的規則直接生效（變更紀錄會記下是誰）
    var keys = APPROVE_KEYS.filter(function (k) { return JSON.stringify(S[k]) !== JSON.stringify(old[k]); });
    if (!keys.length) return false;
    var other = labels.filter(function (l) { return !keys.some(function (k) { return AP_LABEL[k] === l; }); });
    openModal('<div class="confirm wide ap-dlg"><h2>需主管核准</h2><p>以下修改核准後生效，核准前依原規則計算。' + (pendingAp('rules').length ? '審核中的申請將合併為一份。' : '') + '</p>' + apChgTable(keys, old, S) +
      (other.length ? '<p class="muted small">其他修改已生效：' + esc(other.join('、')) + '</p>' : '') +
      '<div class="row"><button class="btn" id="apSend">送出審核</button><button class="btn ghost" id="apUndo">取消修改</button></div></div>');
    $('#apSend').onclick = function () {
      var before = {}, after = {};
      keys.forEach(function (k) { before[k] = old[k]; after[k] = S[k]; S[k] = JSON.parse(JSON.stringify(old[k])); });
      var ks = keys.slice();
      pendingAp('rules').forEach(function (a) { // 審核中的申請併入這一份，舊的那份撤回
        a.keys.forEach(function (k) { if (ks.indexOf(k) < 0) { ks.push(k); before[k] = a.before[k]; after[k] = a.after[k]; } });
        a.status = 'cancelled'; a.decidedBy = meText(); a.decidedAt = Date.now(); a.note = '併入新申請';
      });
      saveSettings(); UI.rulesEdit = false; closeModal();
      recalc(); markDirty();
      apRequest({ type: 'rules', keys: ks, before: before, after: after }, other.length ? '（另已生效：' + other.join('、') + '）' : '');
      toast('已送出審核');
    };
    $('#apUndo').onclick = function () { S = JSON.parse(JSON.stringify(old)); saveSettings(); UI.rulesEdit = false; closeModal(); recalc(); markDirty(); render(); toast('已取消修改'); }; // 試算中的修改未存檔，不需記錄
    return true;
  }
  function apChgTable(keys, before, after) {
    var lines = function (k, v) { return apDesc(k, v).split('；'); };
    return '<table class="rtbl ap-chg"><thead><tr><th>項目</th><th>目前</th><th>修改後</th></tr></thead><tbody>' + keys.map(function (k) {
      var b4 = lines(k, before[k]), af = lines(k, after[k]);
      return '<tr><th scope="row">' + esc(AP_LABEL[k] || k) + '</th><td>' + b4.map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('') + '</td><td>' + af.map(function (x) { return '<div' + (b4.indexOf(x) < 0 ? ' class="ap-new"' : '') + '>' + esc(x) + '</div>'; }).join('') + '</td></tr>';
    }).join('') + '</tbody></table>';
  }
  function apDecideDialog(id) {
    var a = APPROVALS.find(function (x) { return x.id === id; }); if (!a || a.status !== 'pending') return;
    var body = '<p class="muted small">' + esc(a.by) + '・' + new Date(a.at).toLocaleString('zh-TW', { hour12: false }) + '</p>';
    if (a.type === 'rules') {
      body += apChgTable(a.keys, a.before, a.after);
      var im = apImpact(a.after), tb = 0, ta = 0; im.forEach(function (x) { tb += x.before; ta += x.after; });
      body += '<h3>人力成本試算</h3><table class="rtbl"><thead><tr><th>月份</th><th class="num">目前</th><th class="num">核准後</th><th class="num">差額</th></tr></thead><tbody>' +
        im.map(function (x) { return '<tr><td>' + monthLabel(x.month) + '</td><td class="num">' + money(x.before) + '</td><td class="num">' + money(x.after) + '</td><td class="num">' + signed(x.after - x.before) + '</td></tr>'; }).join('') +
        '<tr class="ap-sum"><td>合計</td><td class="num">' + money(tb) + '</td><td class="num">' + money(ta) + '</td><td class="num">' + signed(ta - tb) + '</td></tr></tbody></table>' +
        (Object.keys(CLOSED).length ? '<p class="alert warn-bg">已關帳月份（' + Object.keys(CLOSED).sort().map(monthLabel).join('、') + '）的差額將列為補發／扣回。</p>' : '');
    } else if (a.type === 'close') {
      var n = Object.keys(monthNets(a.month)).length, hold = pending().filter(function (d) { return d.date.slice(0, 7) === a.month && PT.STATUS[d.status].kind === 'hold'; }).length;
      body += '<p>記錄本月 ' + n + ' 人的實發金額。' + (hold ? '<b class="bad">本月尚有 ' + hold + ' 天待處理。</b>' : '') + '</p>';
      var rp = pendingAp('rules')[0];
      if (rp) body += '<p class="alert warn-bg">' + ico('alert') + ' 還有一件<b>規則修改</b>在等待審核（' + esc(apTitle(rp).replace('規則修改：', '')) + '）。先核准關帳的話，規則核准後的差額會變成<b>補發／扣回</b>。建議先審核規則修改。<button class="link" id="apRulesFirst">先看規則修改</button></p>';
    } else body += '<p>刪除關帳時記錄的實發金額。</p>';
    var mine = !canDecide(a), roAdmin = mine && mayDecide(a) && FILE.readonly;
    openModal('<div class="confirm wide ap-dlg"><h2>' + esc(apTitle(a)) + '</h2>' + body +
      (roAdmin ? '<p class="alert warn-bg">' + (FILE.roWho ? esc(FILE.roWho) + ' 編輯中，結束編輯後即可審核。' : '目前為唯讀，開始編輯後即可審核。') + '</p>' : mine ? '<p class="alert warn-bg">' + (ME && ME.role === 'admin' ? '不能核准自己的申請。' : '需由審核主管核准。') + '</p>' : '<textarea id="apNote" class="ap-note" rows="2" maxlength="200" placeholder="備註（選填）" aria-label="備註"></textarea>') +
      '<div class="row">' + (roAdmin && !FILE.roWho ? '<button class="btn" id="apEdit">開始編輯</button>' : '') + (mine ? '' : '<button class="btn" id="apOk">核准</button><button class="btn ghost" id="apNo">退回</button>') +
      (normAcct(a.byAcct) === normAcct(ME.acct) ? '<button class="btn ghost" id="apCancel">撤回申請</button>' : '') + '<button class="btn ghost" id="apClose">關閉</button></div></div>');
    $('#apClose').onclick = closeModal;
    var rf = $('#apRulesFirst'); if (rf) rf.onclick = function () { apDecideDialog(pendingAp('rules')[0].id); };
    var ae = $('#apEdit'); if (ae) ae.onclick = function () { closeModal(); startEdit().then(function () { if (!FILE.readonly) apDecideDialog(id); }); };
    var fin = function (st, note) { a.status = st; a.decidedBy = meText(); a.decidedAt = Date.now(); a.note = note || ''; };
    var ac = $('#apCancel'); if (ac) ac.onclick = function () { fin('cancelled'); closeModal(); logOnly('撤回審核申請', apLogText(a)); render(); toast('已撤回'); };
    if (mine) return;
    $('#apNo').onclick = function () {
      var note = $('#apNote').value.trim();
      fin('rejected', note); closeModal(); logOnly(a.type === 'rules' ? '退回規則修改' : '退回審核', apLogText(a) + '（申請：' + a.by + '）' + (note ? '：' + note : '')); render(); toast('已退回');
    };
    $('#apOk').onclick = function () {
      var note = $('#apNote').value.trim(); closeModal();
      if (a.type === 'rules') {
        var changed = a.keys.filter(function (k) { return JSON.stringify(S[k]) !== JSON.stringify(a.before[k]); });
        if (changed.length) { toast('規則已在申請後變更（' + changed.map(function (k) { return AP_LABEL[k] || k; }).join('、') + '），請退回'); return; }
        a.keys.forEach(function (k) { S[k] = JSON.parse(JSON.stringify(a.after[k])); }); saveSettings(); fin('approved', note);
        commit('核准規則修改', apLogText(a) + '（申請：' + a.by + '）' + (note ? '：' + note : ''));
      } else if (a.type === 'close') {
        fin('approved', note); CLOSED[a.month] = { at: Date.now(), snap: monthNets(a.month), by: a.by, approvedBy: meText() };
        logOnly('核准關帳 ' + monthLabel(a.month), '記錄 ' + Object.keys(CLOSED[a.month].snap).length + ' 人的實發金額（申請：' + a.by + '）' + (note ? '：' + note : ''));
      } else { fin('approved', note); delete CLOSED[a.month]; logOnly('核准解除關帳 ' + monthLabel(a.month), '（申請：' + a.by + '）' + (note ? '：' + note : '')); }
      render(); toast(a.type === 'rules' ? '已核准，規則已生效' : '已核准');
    };
  }
  /* 各頁上方：有待審核時顯示 */
  function approvalBanner(tab) {
    if (!approvalOn() || !tabOK('rules')) return '';
    var list = pendingAp().slice().sort(function (a, b) { return a.at - b.at; }); // 先送的排上面，照順序審核
    if (tab === 'rules') list = list.filter(function (a) { return a.type === 'rules'; });
    else if (tab === 'pay') list = list.filter(function (a) { return a.type !== 'rules'; });
    else if (tab !== 'home') return '';
    if (!list.length) return '';
    return box('待審核', list.length + ' 件等待審核主管核准', '<table class="rtbl"><thead><tr><th>申請</th><th>提出</th><th>時間</th><th></th></tr></thead><tbody>' + list.map(function (a) {
      return '<tr><td>' + esc(apTitle(a)) + '</td><td>' + esc(a.by) + '</td><td class="nowrap">' + new Date(a.at).toLocaleString('zh-TW') + '</td><td class="nowrap"><button class="btn ' + (mayDecide(a) ? '' : 'ghost ') + 'sm" data-apopen="' + a.id + '">' + (mayDecide(a) ? '審核' : '查看') + '</button></td></tr>';
    }).join('') + '</tbody></table>', '', 'ap-box');
  }
  function bindApprovals() { $$('[data-apopen]').forEach(function (b) { b.onclick = function () { apDecideDialog(b.dataset.apopen); }; }); }

  /* 閒置自動鎖定 */
  var LOCK_MIN = 15, lockTimer = null;
  function resetLockTimer() { clearTimeout(lockTimer); if (FILE.key && !document.body.classList.contains('locked')) lockTimer = setTimeout(lockApp, LOCK_MIN * 60000); }
  function lockApp(switchUser) {
    if (!FILE.key) return;
    if (FILE.keys && ME) return lockAppV2(switchUser);
    closeModal(); document.body.classList.add('locked');
    var L = $('#lockScreen');
    L.innerHTML = '<div class="lockbox"><h2>' + ico('lock') + ' 已鎖定</h2><p>為保護個資，閒置 ' + LOCK_MIN + ' 分鐘或按「鎖定畫面」後會鎖住畫面。資料仍在，' + (FILE.dirty ? '<b>有變更尚未存檔</b>，' : '') + '請輸入資料檔密碼繼續。</p>' + (FILE.hint ? '<p class="muted">密碼提示：' + esc(FILE.hint) + '</p>' : '') +
      '<div class="pwrow"><input type="password" id="unlockPw" autocomplete="current-password" aria-label="密碼"><button type="button" class="eye" id="unlockEye" aria-label="顯示密碼">' + ico('eye') + '</button></div><p class="bad" id="unlockErr"></p><button class="btn" id="unlockBtn">解除鎖定</button></div>';
    L.hidden = false;
    var go3 = function () { var pw = $('#unlockPw').value; if (!pw) return; verifyPassword(pw).then(function (ok) { if (ok) { L.hidden = true; L.innerHTML = ''; document.body.classList.remove('locked'); resetLockTimer(); } else $('#unlockErr').textContent = '密碼不正確'; }); };
    $('#unlockBtn').onclick = go3; $('#unlockPw').onkeydown = function (e) { if (e.key === 'Enter') go3(); };
    $('#unlockEye').onclick = function () { var i = $('#unlockPw'); i.type = i.type === 'password' ? 'text' : 'password'; };
    setTimeout(function () { $('#unlockPw').focus(); }, 30);
  }
  function lockAppV2(switchUser) {
    closeModal(); clearTimeout(lockTimer); document.body.classList.add('locked');
    var wasRO = FILE.readonly, dirty = FILE.dirty;
    (FILE.readonly ? Promise.resolve() : saveNow().then(releaseLock)).then(function () {
      var L = $('#lockScreen');
      L.innerHTML = '<div class="lockbox"><h2>' + ico('lock') + ' 已鎖定</h2><p>為保護個資，閒置 ' + LOCK_MIN + ' 分鐘或按「鎖定畫面」後會鎖住畫面。' + (FILE.canAuto && !wasRO ? '資料已存檔。' : dirty ? '<b>有變更尚未存檔</b>。' : '') + '</p>' +
        '<label class="lk-acct"' + (switchUser ? '' : ' hidden') + '>帳號 <input type="text" id="unlockAcct" autocomplete="username"></label>' +
        '<p id="unlockWho"' + (switchUser ? ' hidden' : '') + '>' + esc(meText()) + ' 請輸入密碼繼續。</p>' +
        '<div class="pwrow"><input type="password" id="unlockPw" autocomplete="current-password" aria-label="密碼"><button type="button" class="eye" id="unlockEye" aria-label="顯示密碼">' + ico('eye') + '</button></div><p class="bad" id="unlockErr"></p>' +
        '<div class="row"><button class="btn" id="unlockBtn">' + (switchUser ? '登入' : '解除鎖定') + '</button><button class="link" id="unlockSwitch"' + (switchUser ? ' hidden' : '') + '>換人登入</button></div></div>';
      L.hidden = false;
      $('#unlockSwitch').onclick = function () { L.querySelector('.lk-acct').hidden = false; $('#unlockWho').hidden = true; this.hidden = true; $('#unlockBtn').textContent = '登入'; $('#unlockAcct').focus(); };
      var done = function () {
        L.hidden = true; L.innerHTML = ''; document.body.classList.remove('locked'); resetLockTimer();
        if (!hasEditRole(ME)) { FILE.readonly = true; FILE.canAuto = false; FILE.lockId = null; }
        if (FILE.readonly) startROWatch();
        (wasRO ? Promise.resolve() : takeLock()).then(function () { renderChip(); if (!tabOK(UI.tab)) UI.tab = 'home'; render(); });
      };
      var go3 = function () {
        var pw = $('#unlockPw').value, ab = L.querySelector('.lk-acct'), acct = ab.hidden ? ME.acct : $('#unlockAcct').value;
        if (!pw || !acct) return;
        var u = userOf(acct);
        keyOf(acct).then(function (k) {
          if (!u || u.disabled || !k || !k.pw) throw new Error('x');
          return unwrapDK(pw, k.pw);
        }).then(function () {
          var changed = normAcct(u.acct) !== normAcct(ME.acct); ME = u;
          if (changed) logOnly('換人登入', meText());
          done();
        }, function () { $('#unlockErr').textContent = '帳號或密碼不正確'; });
      };
      $('#unlockBtn').onclick = go3; $('#unlockPw').onkeydown = function (e) { if (e.key === 'Enter') go3(); };
      $('#unlockEye').onclick = function () { var i = $('#unlockPw'); i.type = i.type === 'password' ? 'text' : 'password'; };
      setTimeout(function () { (switchUser ? $('#unlockAcct') : $('#unlockPw')).focus(); }, 30);
    });
  }
  // 關閉分頁或視窗：有還沒存的修改時，瀏覽器會先問「確定離開？」。
  // 關閉時不另外寫檔（瀏覽器常來不及寫完，會留下 .crswap 暫存檔）；留下的「使用中」由同帳號重開或 3 分鐘逾時處理
  window.addEventListener('beforeunload', function (e) { if (FILE.key && (FILE.dirty || FILE.saving || rulesPendingApproval()) && !FILE.readonly) { e.preventDefault(); e.returnValue = ''; } });
  ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'].forEach(function (ev) { document.addEventListener(ev, function () { if (!document.body.classList.contains('locked')) resetLockTimer(); }, { passive: true }); });
  function createWizard() { // 歡迎畫面「第一次使用」：先說明，再一步一步建立
    if (!CRYPTO_OK) { toast('此瀏覽器不支援加密，請改用 Chrome 或 Edge'); return; }
    openModal('<div class="confirm">' + stepBar(1) + '<h2>建立資料檔</h2>' +
      '<p><b>資料檔</b>（.ptdata）就像一個上鎖的保險箱檔案：所有月份的班表、打卡、補登、加扣項和設定都存在裡面，<b>只有輸入帳號密碼才打得開</b>，資料不會上傳到任何地方。</p>' +
      '<p>接下來會依序：</p><ol><li><b>選存放位置</b>：建議公司指定、有權限控管的資料夾。</li><li><b>建立你的帳號</b>：之後用這組帳號密碼登入。</li><li><b>保存復原碼</b>：忘記密碼時用，請印出或抄下。</li><li><b>匯入班表與打卡</b>。</li></ol>' +
      (FS_OK ? '' : '<p class="muted small">這個瀏覽器不能自動存檔，建立後會下載資料檔，之後每次修改請按「下載資料檔」。建議改用 Chrome 或 Edge。</p>') +
      '<div class="row"><button class="btn" id="wzGo">' + (FS_OK ? '選擇存放位置' : '開始') + '</button><button class="btn ghost" id="wzNo">取消</button></div></div>');
    $('#wzNo').onclick = closeModal;
    $('#wzGo').onclick = function () { closeModal(); createDataFile(true); };
  }
  function createDataFile(wizard) {
    if (!CRYPTO_OK) { toast('此瀏覽器不支援加密，請改用 Chrome 或 Edge'); return; }
    wizard = wizard === true;
    var pick = FS_OK ? window.showSaveFilePicker({ suggestedName: 'PT薪資資料.ptdata', types: [{ description: 'PT 薪資資料檔', accept: { 'application/json': ['.ptdata'] } }] }) : Promise.resolve(null);
    pick.then(function (handle) {
      return firstAdminDialog('之後以個人帳號密碼登入。', wizard ? 2 : 0).then(function (u) {
        if (!u) return;
        return releaseLock().then(function () { return setupV2(u); }).then(function (rc) {
          FILE.handle = handle; FILE.canAuto = !!handle; FILE.name = handle ? handle.name : 'PT薪資資料.ptdata'; FILE.readonly = false; FILE.lockId = null;
          LOG.unshift({ t: Date.now(), label: '建立薪資資料檔', extra: '第一位審核主管：' + u.acct + ' ' + u.name, by: meText(), added: 0, removed: 0, changes: [], delta: 0 });
          return showRecoveryCode(rc, u.acct, wizard ? 3 : 0).then(function () {
            if (handle) return takeLock().then(function () { toast('已建立資料檔'); if (wizard) go('home'); else render(); });
            downloadDataFile(); if (wizard) go('home'); else render();
          });
        });
      });
    }, function (e) { if (e && e.name !== 'AbortError') toast('無法建立檔案：' + e.message); });
  }
  function openDataFile() {
    if (!CRYPTO_OK) { toast('此瀏覽器不支援解密，請改用 Chrome 或 Edge'); return; }
    var go2 = function (text, handle, name) {
      var ver = 0; try { var oo = JSON.parse(text); if (oo['格式'] === 'PT兼職薪資資料檔') ver = oo['版本'] || 1; } catch (e) { /* 不是資料檔 */ }
      if (ver >= 2) return releaseLock().then(function () { ME = null; FILE = { handle: null, name: '', key: null, salt: null, lastSaved: null, dirty: false, canAuto: false, saving: false }; openV2(text, handle, name); });
      var hint = ''; try { hint = JSON.parse(text)['提示'] || ''; } catch (e) { /* 不是資料檔，稍後會提示 */ }
      return askPassword('輸入資料檔密碼', '開啟「' + esc(name) + '」。', false, { hint: hint }).then(function (pw) {
        if (!pw) return;
        showBusy(true);
        return decryptFileText(text, pw).then(function (r) {
          loadData(r.data);
          FILE.hint = hint; setKey(r.key, r.salt); FILE.handle = handle; FILE.name = name; FILE.dirty = false; FILE.lastSaved = new Date(r.data.savedAt);
          FILE.canAuto = false;
          FILE.keys = null; FILE.readonly = false; FILE.lockId = null; ME = null; USERS = [];
          var finish = function () { showBusy(false); renderChip(); go('home'); toast('已開啟資料檔（最後存檔：' + FILE.lastSaved.toLocaleString('zh-TW') + '）'); migrateToV2().then(function () { renderChip(); render(); }); };
          if (handle && handle.requestPermission) return handle.requestPermission({ mode: 'readwrite' }).then(function (p) { FILE.canAuto = p === 'granted'; finish(); }, finish);
          finish();
        }, function (e) { showBusy(false); toast(e.message || '無法開啟'); });
      });
    };
    var start = function () {
      if (FS_OK) {
        window.showOpenFilePicker({ types: [{ description: 'PT 薪資資料檔', accept: { 'application/json': ['.ptdata'] } }] }).then(function (hs) {
          var h = hs[0]; return h.getFile().then(function (f) { return f.text(); }).then(function (t) { return go2(t, h, h.name); });
        }, function (e) { if (e && e.name !== 'AbortError') toast('無法開啟：' + e.message); });
      } else {
        var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.ptdata,application/json';
        inp.onchange = function () { var f = inp.files[0]; if (f) f.text().then(function (t) { go2(t, null, f.name); }); };
        inp.click();
      }
    };
    if (DB.imports.length && (!FILE.key || FILE.dirty)) confirmBox('開啟其他資料檔？', '目前畫面上的資料<b>尚未存檔</b>，開啟後會被取代。', '仍要開啟', start); else start();
  }
  // 歡迎畫面：一打開網站先選要做什麼
  function welcomeHTML() {
    var card = function (act, icon, title, desc, primary) {
      return '<button class="wel-card' + (primary ? ' primary' : '') + '" data-wel="' + act + '"><span class="wel-ico">' + ico(icon) + '</span><b>' + title + '</b><span>' + desc + '</span></button>';
    };
    return '<section class="welcome"><div class="wel-panel"><h1>PT 兼職薪資核算</h1>' +
      '<div class="wel-grid">' +
      card('open', 'lock', '開啟資料檔', '選擇資料檔（.ptdata），使用帳號密碼登入。', true) +
      card('new', 'save', '建立資料檔', '首次使用時，建立帳號與資料檔，以便保存每月薪資資料。') +
      card('trial', 'upload', '僅試算（不存檔）', '免登入，匯入 Excel 即可試算。<br>關閉頁面後，試算資料會清除。') +
      '</div></div>' +
      '<p class="muted small wel-note">' + ico('lock') + '<span>所有計算在電腦的瀏覽器裡完成，資料不會上傳。資料檔案經過加密，輸入帳號密碼才能開啟。</span></p></section>';
  }
  function changePassword() {
    askPassword('變更資料檔密碼：先輸入目前的密碼', '為了安全，請先輸入<b>目前</b>的密碼。', false, { hint: FILE.hint }).then(function (cur) {
      if (!cur) return;
      verifyPassword(cur).then(function (ok) {
        if (!ok) { toast('目前的密碼不正確，無法變更'); return; }
        askPassword('設定新密碼', '請輸入新的密碼。', true, { hintValue: FILE.hint }).then(function (r) {
          if (!r) return;
          var salt = crypto.getRandomValues(new Uint8Array(16)); FILE.hint = r.hint;
          deriveKey(r.pw, salt).then(function (k) { return setKey(k, salt); }).then(function () { logOnly('變更資料檔密碼'); if (!FILE.canAuto) downloadDataFile(); toast('密碼已變更'); });
        });
      });
    });
  }
  function unlinkDataFile() {
    if (!FILE.readonly && holdForApproval()) return;
    var doit = function () { releaseLock().then(function () { ME = null; USERS = []; clearTimeout(lockTimer); FILE = { handle: null, name: '', key: null, salt: null, lastSaved: null, dirty: false, canAuto: false, saving: false }; DB = { sched: {}, punch: {}, imports: [], extras: [] }; LOG = []; CLOSED = {}; PROG = {}; UI.notified = {}; R = null; UI.month = null; renderChip(); go('home'); }); };
    confirmBox('退出檔案？', (FILE.readonly ? '關閉檢視，資料檔不受影響。' : '存檔後退出，其他人即可編輯。') + (FILE.dirty && !FILE.canAuto ? '<br><b class="bad">有變更未存檔，請先下載資料檔。</b>' : ''), '退出檔案', doit);
  }
  function bundleDialog() {
    if (!need('export', '產出含個資的報表')) return;
    var m = curMonth(), allM = UI.month === '全部', ms = monthsList(), list = R.people.filter(function (p) { return p.month === m; }).sort(function (a, b) { return a.eid < b.eid ? -1 : 1; });
    // 選「全部月份」：主管報表＝總表＋各月月報；薪資單是每月發給同仁的，要先選單一月份
    openModal('<div class="confirm"><h2>一鍵產出 ' + (allM ? monthsText(ms) : monthLabel(m)) + ' 報表</h2>' +
      '<label class="chk"><input type="checkbox" id="bxXlsx" checked> 完整 Excel 報表（下載）</label>' +
      '<label class="chk"><input type="checkbox" id="bxBoss" checked> ' + (allM ? '主管報表：第 1 頁總表＋各月份月報' : '主管月報') + '（列印／存成 PDF）</label>' +
      (allM ? '<label class="chk"><input type="checkbox" id="bxSlip" disabled> 全部同仁薪資單：請先在上方選單一月份</label>' : '<label class="chk"><input type="checkbox" id="bxSlip" checked> 全部同仁薪資單（' + list.length + ' 人）</label>') +
      '<p class="muted small">列印目的地選「另存為 PDF」可存成一個檔案。</p>' +
      '<div class="row"><button class="btn" id="bxOk">產出</button><button class="btn ghost" id="bxNo">取消</button></div></div>');
    $('#bxNo').onclick = closeModal;
    $('#bxOk').onclick = function () {
      var x = $('#bxXlsx').checked, b = $('#bxBoss').checked, s = !allM && $('#bxSlip').checked;
      closeModal();
      if (s) withFixCheck(m, null, function () { run(x, b, s); }); else run(x, b, s);
    };
    var run = function (x, b, s) {
      PROG[m] = PROG[m] || {};
      if (x) doExport();
      var html = '';
      if (b) { html += bossPrintHTML(); (allM ? ms : [m]).forEach(function (x) { PROG[x] = PROG[x] || {}; PROG[x].report = Date.now(); }); }
      if (s) { html += list.map(simpleSlipHTML).join(''); PROG[m].slips = Date.now(); }
      markDirty(); render();
      if (html) setTimeout(function () { printHTML(html); }, x ? 400 : 0);
    };
  }
  function progressCard() {
    var ms = monthsList(); if (!ms.length) return '';
    var m = curMonth();
    var days = R.days.filter(function (d) { return d.date.slice(0, 7) === m; });
    var hasSched = days.some(function (d) { return d.raw; }), hasPunch = days.some(function (d) { return d.hasPunchRow; });
    var hold = days.filter(function (d) { return PT.STATUS[d.status].kind === 'hold'; });
    var unNotified = hold.filter(function (d) { return d.status === 'missing' && !UI.notified[d.eid + '|' + d.date]; }).length;
    var pg = PROG[m] || {}, tm = function (t) { return new Date(t).toLocaleDateString('zh-TW'); };
    var steps = [
      ['import', '匯入班表與打卡', hasSched && hasPunch, hasSched && hasPunch ? '已匯入' : (hasSched ? '還缺打卡紀錄' : '還缺班表'), 'import'],
      ['pending', '待處理事項', !hold.length, (hold.length ? hold.length + ' 天待處理' + (unNotified ? '，' + unNotified + ' 天還沒通知' : '，都已通知') : '無待處理') + (function () { var pi = payInfo(m); return pi ? '｜發薪日 ' + payDateText(pi) : ''; })(), 'pending'],
      ['pay', '列印薪資單', !!pg.slips, pg.slips ? tm(pg.slips) + ' 已列印' : '尚未列印', 'pay'],
      ['boss', '匯出月報', !!pg.report, pg.report ? tm(pg.report) + ' 已列印' : '尚未列印', 'boss'],
      ['close', '關帳', !!CLOSED[m], CLOSED[m] ? tm(CLOSED[m].at) + ' 已關帳' : (approvalOn() && pendingAp('close', m).length ? '已申請，等待審核主管核准' : '發薪後再關帳'), 'pay']
    ];
    var h = '<ol class="progress">' + steps.map(function (s, i) {
      var cur = !s[2] && steps.slice(0, i).every(function (x) { return x[2]; });
      return '<li class="' + (s[2] ? 'done' : cur ? 'cur' : '') + '"><span class="pg-dot">' + (s[2] ? '✓' : i + 1) + '</span><div><b>' + s[1] + '</b><small>' + s[3] + '</small></div>' + (cur ? '<button class="btn sm" data-step="' + s[4] + '" data-m="' + m + '">處理</button>' : '') + '</li>';
    }).join('') + '</ol>';
    var nd = steps.filter(function (s) { return s[2]; }).length;
    return box('工作進度', monthLabel(m) + '・完成 ' + nd + '／' + steps.length, h, '', 'progcard');
  }
  function dataFileCard() {
    var h;
    if (!CRYPTO_OK) return card('薪資資料檔', '<p class="alert warn-bg">此瀏覽器不支援加密，請改用 Chrome 或 Edge。</p>');
    if (!FILE.key && DB.imports.length) {
      return '<section class="card datafile slimfile"><div class="row"><b>' + ico('alert') + ' 資料未存檔</b><span class="muted small">關閉網頁後將清除</span><button class="btn sm" id="dfNew">建立新資料檔（保存目前資料）</button><button class="btn ghost sm" id="dfOpen">開啟其他資料檔</button><button class="btn ghost sm" data-clear="1">' + ico('trash') + ' 清除目前資料</button></div></section>';
    }
    if (!FILE.key) {
      h = '<p>把所有月份的班表、打卡、加扣項、規則、變更紀錄與關帳資料，<b>加密存成一個檔案</b>（.ptdata）。建議存在公司指定、有權限控管的資料夾。' + (FS_OK ? '建立後，每次匯入或修改都會<b>自動存檔</b>。' : '此瀏覽器不支援自動存檔，修改後請下載資料檔。') + '</p>' +
        '<div class="row"><button class="btn" id="dfOpen">開啟資料檔</button><button class="btn ghost" id="dfNew">建立新資料檔' + (DB.imports.length ? '（保存目前資料）' : '') + '</button></div>' +
        '<p class="muted small">第一次：匯入後按「建立新資料檔」。之後：開啟資料檔，再匯入新月份。</p>';
    } else {
      // 已開啟資料檔：只顯示檔名與存檔狀態；備份、密碼、退出等操作在右上角選單
      return '<p class="muted small home-file">' + ico('save') + ' ' + esc(FILE.name) + '・' + (FILE.readonly ? '唯讀' : FILE.canAuto ? '自動存檔' : '手動下載存檔') + '・最後存檔 ' + (FILE.lastSaved ? FILE.lastSaved.toLocaleString('zh-TW', { hour12: false }) : '—') + '</p>';
    }
    return card('薪資資料檔', h, 'datafile');
  }
  function dfDetail() {
    var h;
    {
      h = '<div class="att"><div><span>資料檔</span><b>' + esc(FILE.name) + '</b></div><div><span>存檔方式</span><b>' + (FILE.canAuto ? '自動存檔' : '手動下載') + '</b></div><div><span>最後存檔</span><b>' + (FILE.lastSaved ? FILE.lastSaved.toLocaleString('zh-TW') : '—') + '</b></div><div><span>變更紀錄</span><b>' + LOG.length + ' 筆</b></div><div><span>已關帳月份</span><b>' + (Object.keys(CLOSED).sort().map(function (m) { return (+m.slice(5)) + '月'; }).join('、') || '無') + '</b></div></div>' +
        '<div class="row">' + (FILE.canAuto ? '<button class="btn sm" data-fm="save">立即存檔</button>' : '') + '<button class="btn ' + (FILE.canAuto ? 'ghost ' : '') + 'sm" data-fm="down">下載資料檔' + (FILE.canAuto ? '（另存備份）' : '') + '</button>' + (FILE.keys ? '' : '<button class="btn ghost sm" data-fm="pw">變更密碼</button>') + '<button class="btn ghost sm" data-fm="close">關閉資料檔</button></div>';
    }
    return h;
  }

  /* 變更紀錄：每次變更前後比對每一天的原始資料與金額 */
  function snapshot() {
    var m = {};
    if (R) R.days.forEach(function (d) { m[d.eid + '|' + d.date] = { n: d.name, st: d.status, amt: d.status === 'ok' ? d.wage + d.allowance + d.otPay : 0, raw: d.raw || '', pin: d.punchIn, pout: d.punchOut }; });
    return m;
  }
  function commit(label, extra) {
    if (rulesPendingApproval()) { recalc(); markDirty(); return; } // 承辦試算中：送出審核時一次記錄
    var before = snapshot(); recalc(); var after = snapshot();
    var ch = [], added = 0, removed = 0, delta = 0, keys = {};
    Object.keys(before).forEach(function (k) { keys[k] = 1; }); Object.keys(after).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      var b = before[k], a = after[k];
      if (!b) { added++; delta += a.amt; return; }
      if (!a) { removed++; delta -= b.amt; return; }
      if (b.st !== a.st || b.amt !== a.amt || b.raw !== a.raw || b.pin !== a.pin || b.pout !== a.pout) { ch.push([k, a.n || b.n, b, a]); delta += a.amt - b.amt; }
    });
    LOG.unshift({ t: Date.now(), label: label, extra: extra || '', by: meText(), added: added, removed: removed, changes: ch.slice(0, 3000), more: Math.max(0, ch.length - 3000), delta: delta });
    if (LOG.length > 500) LOG.length = 500;
    markDirty();
  }
  /* ---------- 手動補登：缺卡直接在網頁上補，原始打卡檔不動 ---------- */
  var FIX_SRC = '手動補登';
  function isFix(r) { return !!r && r.src === FIX_SRC; }
  function fixList(m) {
    return Object.keys(DB.punch).map(function (k) { return DB.punch[k]; }).filter(function (r) { return isFix(r) && (!m || m === '全部' || r.date.slice(0, 7) === m); })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.eid < b.eid ? -1 : 1; });
  }
  function fixT(sec) {
    if (sec == null) return '—';
    var day = Math.floor(sec / 86400), time = sec - day * 86400;
    var offset = day === 1 ? '（隔天）' : day > 1 ? '（+' + day + ' 天）' : day < 0 ? '（前 ' + (-day) + ' 天）' : '';
    return pad(Math.floor(time / 3600)) + ':' + pad(Math.floor(time % 3600 / 60)) + offset;
  }
  function fixDate(date, sec) { return serialToParts(isoToDay(date) + Math.floor(sec / 86400)).iso; }
  function fixLine(r) { return shortDate(r.date) + ' ' + esc(r.eid) + ' ' + esc(mask(r.name)) + '：上班 ' + fixT(r.inSec) + '、下班 ' + fixT(r.outSec) + (r.fix && r.fix.note ? '（' + esc(r.fix.note) + '）' : ''); }
  function fixDialog(eid, date, draft) {
    if (!need('edit', '補登打卡')) return;
    var k = eid + '|' + date, d = R.days.find(function (x) { return x.eid === eid && x.date === date; }); if (!d) return;
    var old = DB.punch[k], tIn = d.punchIn != null ? fixT(d.punchIn % 86400).slice(0, 5) : '', tOut = d.punchOut != null ? fixT(d.punchOut % 86400).slice(0, 5) : '';
    draft = draft || { inDate: fixDate(date, d.punchIn ?? 0), outDate: fixDate(date, d.punchOut ?? (d.shiftEnd || 0) * 60), inTime: tIn, outTime: tOut, note: '' };
    openModal('<div class="confirm fixbox"><h2>補登打卡</h2><p><b>' + esc(mask(d.name)) + '</b> ' + esc(d.eid) + '・' + shortDate(d.date) + '（' + d.wk + '）・班表 ' + esc(shiftText(d.raw)) + '</p>' +
      '<p class="muted small">目前打卡：上班 ' + (d.punchIn != null ? PT.secText(d.punchIn, d.date) : '—') + '、下班 ' + (d.punchOut != null ? PT.secText(d.punchOut, d.date) : '—') + '</p>' +
      '<div class="fixrow"><label>上班日期<input type="date" id="fxInDate" value="' + esc(draft.inDate) + '"></label><label>上班打卡<input type="time" id="fxIn" value="' + esc(draft.inTime) + '"></label>' +
      '<label>下班日期<input type="date" id="fxOutDate" value="' + esc(draft.outDate) + '"></label><label>下班打卡<input type="time" id="fxOut" value="' + esc(draft.outTime) + '"></label></div>' +
      '<label class="fixnote">補登依據（選填）<input type="text" id="fxNote" maxlength="60" value="' + esc(draft.note) + '" placeholder="例如：同仁 LINE 回覆、主管確認"></label>' +
      '<p class="muted small">補登會記入變更紀錄；原始打卡檔不會被修改。</p><p class="bad small" id="fxErr" role="alert"></p>' +
      '<div class="row"><button class="btn" id="fxNext">下一步</button><button class="btn ghost" id="fxNo">取消</button></div></div>');
    $('#fxNo').onclick = closeModal;
    var toSec = function (day, time, originalTime, originalSec) {
      var offset = (isoToDay(day) - isoToDay(date)) * 86400;
      if (time === originalTime && originalSec != null) return offset + originalSec - Math.floor(originalSec / 86400) * 86400;
      var parts = time.split(':');
      return offset + (+parts[0]) * 3600 + (+parts[1]) * 60;
    };
    $('#fxNext').onclick = function () {
      var next = { inDate: $('#fxInDate').value, outDate: $('#fxOutDate').value, inTime: $('#fxIn').value, outTime: $('#fxOut').value, note: $('#fxNote').value.trim() };
      if (!next.inDate || !next.outDate || !next.inTime || !next.outTime) { $('#fxErr').textContent = '請填上班和下班的日期與時間。'; return; }
      var inSec = toSec(next.inDate, next.inTime, tIn, d.punchIn), outSec = toSec(next.outDate, next.outTime, tOut, d.punchOut), note = next.note;
      if (!Number.isFinite(inSec) || !Number.isFinite(outSec)) { $('#fxErr').textContent = '請確認上班和下班的日期與時間。'; return; }
      if (outSec <= inSec) { $('#fxErr').textContent = '下班的日期與時間必須晚於上班。'; return; }
      var rec = { eid: eid, name: (old && old.name) || d.name, proj: (old && old.proj) || d.home, date: date, inSec: inSec, outSec: outSec, src: FIX_SRC,
        fix: { at: Date.now(), by: meText(), note: note, prevIn: old ? old.inSec : null, prevOut: old ? old.outSec : null, prevSrc: old ? old.src : '' } };
      var p2 = Object.assign({}, DB.punch); p2[k] = rec;
      var d2 = PT.computeAll(DB.sched, p2, S).days.find(function (x) { return x.eid === eid && x.date === date; });
      var res = d2 && d2.status === 'ok' ? '這天會改為<b>計薪 ' + money(d2.wage + d2.allowance + d2.otPay) + ' 元</b>（薪資＋津貼＋加班費）。' : '補登後這天仍是「' + esc(d2 ? PT.STATUS[d2.status].label : '待處理') + '」' + (d2 && d2.reason ? '：' + esc(d2.reason) : '') + '，不會計薪。';
      openModal('<div class="confirm fixbox"><h2>確認補卡時間</h2><p class="fixconfirm">上班 <b>' + esc(next.inDate) + ' ' + fixT(inSec) + '</b><br>下班 <b>' + esc(next.outDate) + ' ' + fixT(outSec) + '</b></p>' +
        '<p>' + esc(mask(d.name)) + ' ' + esc(d.eid) + '・' + shortDate(d.date) + '（' + d.wk + '）・班表 ' + esc(shiftText(d.raw)) + (note ? '<br>補登依據：' + esc(note) : '') + '</p><p>' + res + '</p>' +
        '<div class="row"><button class="btn" id="fxOk">確定補登</button><button class="btn ghost" id="fxBack">返回修改</button><button class="btn ghost" id="fxNo2">取消</button></div></div>');
      $('#fxNo2').onclick = closeModal;
      $('#fxBack').onclick = function () { fixDialog(eid, date, next); };
      $('#fxOk').onclick = function () {
        DB.punch[k] = rec;
        commit('手動補登', eid + ' ' + rec.name + ' ' + shortDate(date) + '：上班 ' + fixT(inSec) + '、下班 ' + fixT(outSec) + (note ? '（' + note + '）' : ''));
        closeModal(); render(); toast('已補登，已重新計算');
      };
    };
  }
  function undoFix(k) {
    if (!need('edit', '取消補登')) return;
    var r = DB.punch[k]; if (!isFix(r)) return;
    confirmBox('取消這筆補登？', fixLine(r) + '<br>會還原成補登前的打卡紀錄，這天會回到待處理。', '取消補登', function () {
      var f = r.fix || {};
      if (f.prevSrc) DB.punch[k] = { eid: r.eid, name: r.name, proj: r.proj, date: r.date, inSec: f.prevIn, outSec: f.prevOut, src: f.prevSrc }; else delete DB.punch[k];
      commit('取消手動補登', r.eid + ' ' + r.name + ' ' + shortDate(r.date));
      render(); toast('已取消補登');
    });
  }
  function fixExcel(m) { // 格式和打卡檔相同，只放手動補登的那幾筆；交給打卡系統更新，或下次一起匯入
    var dt = function (r, sec) { var day = Math.floor(sec / 86400), x = new Date(Date.parse(r.date + 'T00:00:00Z') + day * 86400000); return x.getUTCFullYear() + '/' + pad(x.getUTCMonth() + 1) + '/' + pad(x.getUTCDate()) + ' ' + fixT(sec - day * 86400); };
    var rows = [['專案', '員工編號', '姓名', '日期', '上班打卡', '下班打卡', '補登依據']].concat(fixList(m).map(function (r) {
      return [r.proj ? r.proj + '專案' : '', r.eid, r.name, r.date.replace(/-/g, '/'), dt(r, r.inSec), dt(r, r.outSec), r.fix && r.fix.note || ''];
    }));
    var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), '打卡紀錄');
    XLSX.writeFile(wb, '補登打卡紀錄_' + (!m || m === '全部' ? '全部月份' : m.replace('-', '')) + '.xlsx');
    logOnly('下載補登打卡紀錄', (!m || m === '全部' ? '全部月份' : monthLabel(m)) + '：' + (rows.length - 1) + ' 筆');
  }
  function fixBox(m) {
    var fs = fixList(m); if (!fs.length) return '';
    var editable = can('edit');
    var body = '<p class="muted small box-desc">在網頁上補登的打卡會直接計薪，原始打卡檔不會被修改。之後匯入的打卡檔若有這天的上下班打卡，以打卡檔為準。可下載補登紀錄 Excel（格式和打卡檔相同），交給打卡系統更新。</p>' +
      '<div class="tbl-wrap"><table class="rtable"><thead><tr><th>日期</th><th>員工</th><th>補登時間</th><th>補登依據</th><th>補登紀錄</th>' + (editable ? '<th>操作</th>' : '') + '</tr></thead><tbody>' +
      fs.map(function (r) {
        var f = r.fix || {};
        return '<tr>' + td('日期', shortDate(r.date), 'nowrap') + td('員工', '<div><b>' + esc(mask(r.name)) + '</b><small>' + esc(r.eid) + '</small></div>', 'nowrap') + td('補登時間', '上班 ' + fixT(r.inSec) + '<br>下班 ' + fixT(r.outSec), 'nowrap') +
          td('補登依據', esc(f.note || '—')) + td('補登紀錄', '<small>' + esc(f.by || '') + (f.at ? ' ' + new Date(f.at).toLocaleString('zh-TW') : '') + '</small>') +
          (editable ? td('操作', '<button class="btn ghost sm" data-fixundo="' + esc(r.eid + '|' + r.date) + '">取消補登</button>') : '') + '</tr>';
      }).join('') + '</tbody></table></div>';
    return box('手動補登紀錄', fs.length + ' 筆', body, can('export') ? '<button class="btn ghost sm" data-fixxls="' + esc(m || '全部') + '">' + ico('download') + ' 下載補登紀錄 Excel</button>' : '');
  }
  // 列印薪資單、關帳前再確認一次手動補登
  function withFixCheck(m, eids, go) {
    var fs = fixList(m).filter(function (r) { return !eids || eids.indexOf(r.eid) >= 0; });
    if (!fs.length) { go(); return; }
    openModal('<div class="confirm"><h2>請先核對手動補登</h2><p>' + (m && m !== '全部' ? monthLabel(m) : '') + '有 <b>' + fs.length + ' 筆</b>手動補登，會計入薪資。請確認時間正確：</p>' +
      '<ul class="fixlist">' + fs.map(function (r) { return '<li>' + fixLine(r) + '</li>'; }).join('') + '</ul>' +
      '<div class="row"><button class="btn" id="fcOk">確認無誤，繼續</button>' + (can('export') ? '<button class="btn ghost" id="fcXls">' + ico('download') + ' 下載補登紀錄 Excel</button>' : '') + '<button class="btn ghost" id="fcNo">取消</button></div></div>');
    $('#fcNo').onclick = closeModal;
    var xb = $('#fcXls'); if (xb) xb.onclick = function () { fixExcel(m); };
    $('#fcOk').onclick = function () { closeModal(); go(); };
  }
  function logOnly(label, extra, net) { LOG.unshift({ t: Date.now(), label: label, extra: extra || '', by: meText(), added: 0, removed: 0, changes: [], delta: 0, net: net || 0 }); markDirty(); }
  function stText(x, date) {
    var p = function (s) { return s == null ? '無' : PT.secText(s, date); };
    return PT.STATUS[x.st].label + (x.st === 'ok' ? ' ' + money(x.amt) + ' 元' : '') + '｜打卡 ' + p(x.pin) + '–' + p(x.pout) + (x.raw ? '｜班表 ' + shiftText(x.raw) : '');
  }
  function viewLog() {
    var h = pageHead('變更紀錄', '', '');
    if (!LOG.length) return h + card('', '<p class="muted">無紀錄。</p>');
    var kinds = [['', '業務變更'], ['匯入', '匯入檔案'], ['加扣項', '加扣項'], ['規則', '規則'], ['關帳', '關帳'], ['資料檔', '資料檔與密碼'], ['編輯', '編輯權交接'], ['帳號', '帳號與密碼'], ['審核', '審核']];
    var canSeePay = can('pay');
    if (!canSeePay) kinds = kinds.filter(function (kind) { return ['', '匯入', '編輯'].includes(kind[0]); });
    var lq = (UI.logQ || '').trim().toUpperCase();
    var lk = kinds.some(function (kind) { return kind[0] === UI.logKind; }) ? UI.logKind : '';
    var list = LOG.filter(function (e) {
      var handover = /^(開始編輯|結束編輯|編輯結束)$/.test(e.label);
      if ((lk === '編輯') !== handover) return false;
      if (!canSeePay && !handover && !e.label.includes('匯入')) return false;
      if (lk === '帳號' && !/帳號|登入|身分|密碼/.test(e.label)) return false;
      if (lk && lk !== '編輯' && lk !== '帳號' && !e.label.includes(lk) && !(lk === '資料檔' && e.label.includes('密碼'))) return false;
      if (!lq) return true;
      if ((e.label + ' ' + (e.extra || '') + ' ' + (e.by || '')).toUpperCase().includes(lq)) return true;
      return canSeePay && (e.changes || []).some(function (c) { return c[0].toUpperCase().includes(lq) || (c[1] || '').toUpperCase().includes(lq); });
    });
    h += card('', '<div class="row filters"><input type="search" id="lq" data-search="logQ" placeholder="搜尋內容、員編或姓名" value="' + esc(lq) + '" aria-label="搜尋紀錄"><select data-filtersel="logKind" aria-label="類別">' + kinds.map(function (k) { return '<option value="' + k[0] + '"' + (lk === k[0] ? ' selected' : '') + '>' + k[1] + '</option>'; }).join('') + '</select><span class="muted">共 ' + list.length + ' 筆</span></div>', 'slim');
    if (!list.length) return h + card('', '<p class="muted">無符合條件的紀錄。</p>');
    var rows = list.slice(0, 300).map(function (e) {
      var sum = [];
      if (e.added) sum.push('新增 ' + e.added.toLocaleString('zh-TW') + ' 天');
      if (e.removed) sum.push('移除 ' + e.removed + ' 天');
      if (e.delta) sum.push('金額 ' + signed(e.delta) + ' 元');
      if (canSeePay && e.net) sum.push('實發 ' + signed(e.net) + ' 元');
      var body = esc(e.extra || '') + (sum.length ? ' <span class="muted">' + sum.join('；') + '</span>' : '');
      if (canSeePay && e.changes && e.changes.length) {
        body += '<details class="log-d"><summary>明細（' + e.changes.length + (e.more ? '+' : '') + ' 天）</summary><table class="rtbl"><thead><tr><th>日期</th><th>員編</th><th>姓名</th><th>變更前</th><th>變更後</th><th class="num">金額</th></tr></thead><tbody>' +
          e.changes.slice(0, 300).map(function (c) { var k = c[0].split('|'); return '<tr><td class="nowrap">' + shortDate(k[1]) + '</td><td>' + esc(k[0]) + '</td><td>' + esc(mask(c[1])) + '</td><td>' + esc(stText(c[2], k[1])) + '</td><td>' + esc(stText(c[3], k[1])) + '</td><td class="num">' + signed(c[3].amt - c[2].amt) + '</td></tr>'; }).join('') +
          '</tbody></table></details>';
      }
      return '<tr><td class="nowrap">' + new Date(e.t).toLocaleString('zh-TW', { hour12: false }) + '</td><td class="nowrap">' + esc(e.by || '') + '</td><td class="nowrap">' + esc(e.label) + '</td><td>' + body + '</td></tr>';
    }).join('');
    h += card('', '<table class="rtbl log-tbl"><thead><tr><th>時間</th><th>人員</th><th>項目</th><th>內容</th></tr></thead><tbody>' + rows + '</tbody></table>' + (list.length > 300 ? '<p class="muted small">只顯示最近 300 筆。</p>' : ''));
    return h;
  }

  /* 月份關帳 */
  function monthNets(m) {
    var out = {};
    R.people.forEach(function (p) { if (p.month !== m) return; var ex = extrasFor(p.eid, m); out[p.eid] = { name: p.name, home: p.home, total: p.t.total, add: ex.add, ded: ex.ded, net: p.t.total + ex.add - ex.ded }; });
    DB.extras.forEach(function (x) { if (x.month === m && !out[x.eid]) { var ex = extrasFor(x.eid, m); out[x.eid] = { name: x.name, home: '', total: 0, add: ex.add, ded: ex.ded, net: ex.add - ex.ded }; } });
    return out;
  }
  function closedDiff(m) {
    var c = CLOSED[m]; if (!c) return [];
    var now = monthNets(m), keys = {}; Object.keys(c.snap).forEach(function (k) { keys[k] = 1; }); Object.keys(now).forEach(function (k) { keys[k] = 1; });
    return Object.keys(keys).sort().map(function (k) { var a = c.snap[k] || { net: 0, name: (now[k] || {}).name }, b = now[k] || { net: 0, name: a.name }; return { eid: k, name: b.name || a.name, paid: a.net, now: b.net, diff: b.net - a.net }; }).filter(function (x) { return x.diff; });
  }
  function closeMonth(m) {
    if (!need('edit', '關帳')) return;
    if (approvalOn() && !can('admin')) {
      if (pendingAp(null, m).length) { toast(monthLabel(m) + ' 已經有申請在等主管審核'); return; }
      var hold0 = pending().filter(function (d) { return d.date.slice(0, 7) === m && PT.STATUS[d.status].kind === 'hold'; }).length;
      confirmBox('申請關帳 ' + monthLabel(m) + '？', '送出後由審核主管核准。' + (hold0 ? '<br><b class="bad">本月尚有 ' + hold0 + ' 天待處理，這些天目前不計薪。</b>建議補登完再申請。' : '') +
        (pendingAp('rules').length ? '<br><b class="bad">還有規則修改在等待審核。</b>關帳後才核准的話，差額會列為補發／扣回。' : ''), '送出申請', function () { apRequest({ type: 'close', month: m }); toast('已送出關帳申請'); });
      return;
    }
    var hold = pending().filter(function (d) { return d.date.slice(0, 7) === m && PT.STATUS[d.status].kind === 'hold'; }).length;
    confirmBox('關帳 ' + monthLabel(m) + '？', '記錄本月 ' + Object.keys(monthNets(m)).length + ' 人的實發金額，之後的修正列為補發／扣回。' + (hold ? '<br><b class="bad">本月尚有 ' + hold + ' 天待處理。</b>' : ''), '確定關帳', function () {
      CLOSED[m] = { at: Date.now(), snap: monthNets(m) }; logOnly('關帳 ' + monthLabel(m), '記錄 ' + Object.keys(CLOSED[m].snap).length + ' 人的實發金額'); render(); toast(monthLabel(m) + ' 已關帳');
    });
  }
  function reopenMonth(m) {
    if (!need('edit', '解除關帳')) return;
    if (approvalOn() && !can('admin')) {
      if (pendingAp(null, m).length) { toast(monthLabel(m) + ' 已經有申請在等主管審核'); return; }
      confirmBox('申請解除 ' + monthLabel(m) + ' 關帳？', '送出後由<b>審核主管核准</b>才會解除。解除後會刪除關帳時記下的已發金額。', '送出申請', function () { apRequest({ type: 'reopen', month: m }); toast('已送出解除關帳申請'); });
      return;
    }
    confirmBox('解除 ' + monthLabel(m) + ' 關帳？', '將刪除關帳時記錄的實發金額。', '解除關帳', function () { delete CLOSED[m]; logOnly('解除關帳 ' + monthLabel(m)); render(); });
  }
  function closedCard(m) {
    var c = CLOSED[m]; if (!c) return '';
    var diffs = closedDiff(m), sum = diffs.reduce(function (a, x) { return a + x.diff; }, 0);
    var h = '<p class="alert good-bg">' + ico('lock') + ' ' + monthLabel(m) + ' 已於 ' + new Date(c.at).toLocaleString('zh-TW') + ' 關帳。下方「實發」為目前資料重算的金額。</p>';
    if (!diffs.length) h += '<p class="muted">關帳後無金額變動。</p>';
    else h += '<p>關帳後有 <b>' + diffs.length + '</b> 人金額變動，合計 <b>' + signed(sum) + ' 元</b>。補發或扣回的期別，請依公司規定（已列入企業確認問題清單）。</p>' +
      '<div class="tbl-wrap"><table class="rtable"><thead><tr><th>員編</th><th>姓名</th><th class="num">關帳時實發</th><th class="num">目前重算</th><th class="num">差額</th><th>處理</th></tr></thead><tbody>' +
      diffs.map(function (x) { return '<tr>' + td('員編', esc(x.eid)) + td('姓名', esc(mask(x.name))) + td('關帳時實發', money(x.paid), 'num') + td('目前重算', money(x.now), 'num') + td('差額', signed(x.diff), 'num strong') + td('處理', x.diff > 0 ? '<span class="tag good">應補發</span>' : '<span class="tag warn">應扣回</span>') + '</tr>'; }).join('') + '</tbody></table></div>';
    return card('關帳狀態與補發差額', h);
  }
  function closedNote(p) {
    var c = CLOSED[p.month]; if (!c) return '';
    var d = closedDiff(p.month).find(function (x) { return x.eid === p.eid; });
    return d ? '<p class="alert warn-bg">本月已關帳。關帳時實發 ' + money(d.paid) + ' 元，補登或修正後重算為 ' + money(d.now) + ' 元，' + (d.diff > 0 ? '應補發 ' : '應扣回 ') + money(Math.abs(d.diff)) + ' 元（依公司規定期別處理）。</p>' : '';
  }

  /* ---------- 共用 UI ---------- */
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 5000);
  }
  function showBusy(b) { $('#busy').hidden = !b; }
  function go(tab) { if (!tabOK(tab)) { need('__', '開啟這一頁'); return; } if (tab !== 'rules' && holdForApproval()) return; UI.tab = tab; render(); window.scrollTo(0, 0); }
  function hm(min) { return PT.hm(min); }
  function pct(a, b) { return b ? (a / b * 100) : 0; }
  function chg(cur, prev) {
    if (!prev) return '';
    var pc = (cur - prev) / prev * 100;
    return '<span class="chg ' + (pc >= 0 ? 'up' : 'down') + '">' + (pc >= 0 ? '▲ ' : '▼ ') + Math.abs(pc).toFixed(1) + '%</span>';
  }
  function signed(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + money(Math.abs(n)); }

  function rulesDiff() {
    var D = PT.DEFAULTS, out = [];
    var names = { holidays: '國定假日', holidayMult: '國定假日薪資倍數', rateNormal: '基本時薪', rateBands: '時薪時段', supportRates: '支援專案時薪', allowBands: '晚班津貼時段', restTiers: '休息時數', ot1: '加班倍率(前2小時)', ot2: '加班倍率(第3小時起)', otHolidayMult: '國定假日加班倍數', restBefore19: '休息位置(19點前上班)', restFrom19: '休息位置(19點後上班)', earlyLeave: '早退處理', backpayNote: '補發說明', minWage: '最低工資表', noteRules: '班表備註規則' };
    Object.keys(names).forEach(function (k) { if (JSON.stringify(S[k]) !== JSON.stringify(D[k])) out.push(names[k]); });
    return out;
  }

  function render() {
    if (UI.tab === 'daily') { UI.tab = 'pay'; UI.payTab = 'daily'; }
    var has = R && R.days.length;
    $$('#nav button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.tab === UI.tab);
      b.disabled = !has && ['pending', 'pay', 'boss', 'daily'].indexOf(b.dataset.tab) >= 0;
      b.hidden = !tabOK(b.dataset.tab) || (b.dataset.tab === 'users' && !(v2() && can('admin')));
    });
    if (!tabOK(UI.tab)) UI.tab = 'home';
    var hc = holdCount();
    $('#navPend').textContent = hc ? hc : '';
    $('#navPend').hidden = !hc;
    renderSide(); renderKpi(); renderSearch();
    var diff = rulesDiff(), rb = $('#rulesBar');
    rb.hidden = true;
    if (false) rb.innerHTML = '' + ico('alert') + ' 規則與預設值不同：' + esc(diff.join('、')) + ' <button class="link" data-goto="rules">查看</button>';
    var v = $('#view');
    renderChip();
    var mbt = $('#moreBtn'); if (mbt) mbt.classList.toggle('on', ['log', 'rules', 'help'].indexOf(UI.tab) >= 0);
    if (UI.tab === 'cost') UI.tab = 'boss';
    var f = { home: viewHome, import: viewImport, pending: viewPending, pay: viewPay, boss: viewBoss, daily: viewDaily, log: viewLog, rules: viewRules, help: viewHelp, users: viewUsers }[UI.tab] || viewHome;
    var html = f(), apb = approvalBanner(UI.tab);
    v.innerHTML = html.indexOf('<!--apb-->') >= 0 ? html.replace('<!--apb-->', apb) : apb + html;
    bindView();
  }

  function monthButtons(cur, withAll, attr) {
    attr = attr || 'data-month';
    var ms = monthsList(), multiY = ms.length && ms[0].slice(0, 4) !== ms[ms.length - 1].slice(0, 4);
    var lab = function (m) { return multiY ? (+m.slice(2, 4)) + '/' + (+m.slice(5)) + ' 月' : (+m.slice(5)) + ' 月'; };
    if (ms.length <= 1 && !withAll) {
      var out = '<div class="seg" role="group" aria-label="選擇月份">';
      if (withAll) out += '<button ' + attr + '="全部" class="' + (cur === '全部' ? 'on' : '') + '">全部月份</button>';
      ms.forEach(function (m) { out += '<button ' + attr + '="' + m + '" class="' + (cur === m ? 'on' : '') + '">' + lab(m) + '</button>'; });
      return out + '</div>';
    }
    var i = ms.indexOf(cur);
    return '<div class="mpick" role="group" aria-label="選擇月份"><button class="btn ghost sm" ' + attr + '="' + (i > 0 ? ms[i - 1] : cur) + '"' + (i > 0 ? '' : ' disabled') + ' title="上一個月">◀</button>' +
      '<select data-msel="' + attr + '" aria-label="選擇月份">' + (withAll ? '<option value="全部"' + (cur === '全部' ? ' selected' : '') + '>全部月份</option>' : '') +
      ms.slice().reverse().map(function (m) { return '<option value="' + m + '"' + (m === cur ? ' selected' : '') + '>' + monthLabel(m) + '</option>'; }).join('') + '</select>' +
      '<button class="btn ghost sm" ' + attr + '="' + (i >= 0 && i < ms.length - 1 ? ms[i + 1] : cur) + '"' + (i >= 0 && i < ms.length - 1 ? '' : ' disabled') + ' title="下一個月">▶</button></div>';
  }
  function td(label, html, cls) { return '<td data-label="' + label + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + html + '</td>'; }

  /* ---------- 首頁 ---------- */
  // 每頁固定結構：標題列（頁名＋一行摘要）→ 頁面工具列（篩選＋按鈕，第一顆實心是主要動作）→ 內容
  function pageHead(title, summary, tools) {
    return '<div class="page-head"><div class="ph-title"><h1>' + title + '</h1>' + (summary ? '<span class="ph-sum">' + summary + '</span>' : '') + '</div>' + (tools ? '<div class="ph-tools">' + tools + '</div>' : '') + '</div><!--apb-->';
  }
  // 區塊框：每個內容區塊一個框，標題列放「名稱＋摘要＋這個區塊的按鈕」，框裡不再套框
  function box(title, sum, body, tools, cls) {
    return '<section class="box' + (cls ? ' ' + cls : '') + '"><div class="box-head"><h2>' + title + '</h2>' + (sum ? '<span class="box-sum">' + sum + '</span>' : '') + (tools ? '<div class="box-tools">' + tools + '</div>' : '') + '</div><div class="box-body">' + body + '</div></section>';
  }
  function panel(body, cls) { return '<section class="panel' + (cls ? ' ' + cls : '') + '">' + body + '</section>'; }
  function dropZone(big) {
    return '<label class="drop' + (big ? ' big' : '') + '" id="drop" tabindex="0">' +
      '<input type="file" id="fileIn" multiple accept=".xlsx,.xls,.xlsm,.csv">' +
      '<span class="drop-ico" aria-hidden="true">' + ico('upload') + '</span>' +
      '<strong>' + (big ? '拖曳班表與打卡紀錄至此' : '拖曳檔案至此') + '</strong>' +
      '<span>或點選選擇檔案（可多選）</span></label>';
  }
  function monthTotals() {
    var byM = {}; Object.keys(R.cost).forEach(function (k) { var c = R.cost[k]; byM[c.month] = (byM[c.month] || 0) + c.total; }); return byM;
  }
  function viewHome() {
    var has = R && R.days.length;
    var h = '';
    if (!has) {
      if (!can('edit')) return pageHead('總覽', '', '') + '<p class="muted">無可檢視的薪資資料。</p>';
      if (!FILE.key && !UI.trial && !DB.imports.length) return welcomeHTML();
      h = (FILE.key ? '<div class="setup-last">' + stepBar(4) + '<p>資料檔已建立，最後一步：把班表和打卡紀錄拖進下面的框。之後每次修改都會' + (FILE.canAuto ? '自動存檔' : '需要按「下載資料檔」保存') + '。</p></div>' : '') +
        (UI.trial ? '<p class="alert warn-bg">' + ico('alert') + ' 試算模式：沒有建立資料檔，關閉或重新整理網頁後資料會清除。要保存請按右上角「建立新資料檔」。<button class="link" data-wel="back">回到開始畫面</button></p>' : '') +
        '<section class="home-start"><h1>總覽</h1><p class="lead">匯入班表與打卡紀錄（原始 Excel 不需修改）。</p>' +
        dropZone(true) + '<p class="muted small">範本請至<button class="link" data-goto="import">匯入資料</button>下載。</p></section>';
      h += homeCostRow({ total: 0, wage: 0, allowance: 0, otPay: 0 }, []) + dataFileCard();
      if (!FILE.key) h += '<p class="home-privacy muted small">' + ico('lock') + ' 資料只在本機計算，未建立資料檔時關閉頁面會清除。</p>';
      return h;
    }
    if (!tabOK('pay')) {
      var month = curMonth(), totals = monthTotals(), months = monthsList();
      var all = UI.month === '全部';
      var cost = all ? Object.values(totals).reduce(function (sum, value) { return sum + value; }, 0) : totals[month] || 0;
      var previous = months[months.indexOf(month) - 1];
      var summary = '<dl class="overview-metrics"><div><dt>人力成本</dt><dd>' + money(cost) + ' 元</dd></div>' +
        (!all && previous ? '<div><dt>較 ' + monthLabel(previous) + '</dt><dd>' + signed(cost - (totals[previous] || 0)) + ' 元</dd></div>' : '') +
        (tabOK('pending') ? '<div><dt>待處理</dt><dd><button class="link" data-goto="pending">' + holdCount() + ' 筆</button></dd></div>' : '') + '</dl>';
      return pageHead('總覽', '', '<button class="btn" data-goto="boss">查看人力成本</button>') + summary;
    }
    var ms = monthsList(), total = 0, byM = monthTotals();
    ms.forEach(function (m) { total += byM[m] || 0; });
    var hc = holdCount(), ppl = {};
    R.people.forEach(function (p) { ppl[p.eid] = 1; });
    var blocks = {
      progress: function () { return progressCard(); },
      tiles: function () {
        return '<section class="tiles">' +
          tile('人力成本合計', money(total) + ' 元', monthsText(ms) + '，不含待處理的天數', 'boss') +
          tile('待處理', hc + ' 筆', hc ? '缺卡、早退等，這些天先不計薪' : '無待處理資料', 'pending', hc ? 'warn' : 'good') +
          tile('兼職人數', Object.keys(ppl).length + ' 人', projList().map(function (p) { return p + '專案'; }).join('、'), 'pay') + '</section>';
      },
      minwage: function () { return minWageCard(); },
      months: function () {
        var showMs = ms.slice(-4), x = '<section class="card"><h2>各月份人力成本' + (ms.length > 4 ? '（最近 4 個月）' : '') + '</h2><div class="months">';
        showMs.forEach(function (m) { var i = ms.indexOf(m); x += '<button class="mcard" data-goto="pay" data-month="' + m + '"><span>' + monthLabel(m) + '</span><b>' + money(byM[m] || 0) + ' 元</b>' + (i ? chg(byM[m] || 0, byM[ms[i - 1]]) : '') + '<small>薪資明細 →</small></button>'; });
        return x + '</div><p class="row" style="margin-top:12px"><button class="btn ghost" data-goto="boss">人力成本' + (ms.length > 4 ? '（全部月份）' : '') + '</button></p></section>';
      },
      pending: function () {
        var list = pending().filter(function (d) { return PT.STATUS[d.status].kind === 'hold' && inMonth(d); }).slice(0, 5);
        if (!list.length) return card('待處理（前 5 筆）', '<p class="good-box">✓ 無待處理資料</p>');
        return card('待處理（前 5 筆）', '<ul class="exlist">' + list.map(function (d) { return '<li><b>' + shortDate(d.date) + '</b> ' + esc(d.eid) + ' ' + esc(mask(d.name)) + '：' + esc(PT.STATUS[d.status].label) + (d.missType ? '（' + esc(d.missType) + '）' : '') + '</li>'; }).join('') + '</ul><p><button class="btn ghost sm" data-goto="pending">全部待處理 →</button></p>');
      },
      log: function () {
        return card('最近變更（前 3 筆）', LOG.length ? '<ul class="exlist">' + LOG.slice(0, 3).map(function (e) { return '<li><span class="muted small">' + new Date(e.t).toLocaleString('zh-TW') + '</span> <b>' + esc(e.label) + '</b> ' + esc(e.extra || '') + '</li>'; }).join('') + '</ul><p><button class="btn ghost sm" data-goto="log">全部變更紀錄 →</button></p>' : '<p class="muted">無紀錄。</p>');
      }
    };
    var allM = UI.month === '全部', mt = monthTotals();
    var costs = homeCostTotals(allM);
    var figures = statsRow(costs.total, mt) + homeCostRow(costs, allM ? ms : [UI.month]);
    h = pageHead('總覽', '', '<button class="btn" id="bundleBtn">' + ico('download') + (allM ? ' 一鍵產出報表（全部月份）' : ' 一鍵產出本月報表') + '</button>' + tip(allM ? '產出完整 Excel 和主管報表（總表＋各月月報）；薪資單請選單一月份。' : '產出完整 Excel、主管月報與全部薪資單。')) +
      (ME?.role === 'clerk' ? reminderCard() + figures : figures + reminderCard()) + blocks.progress();
    return h;
  }
  function homeCostTotals(all) {
    var totals = { total: 0, wage: 0, allowance: 0, otPay: 0 };
    Object.values(R.cost).forEach(function (cost) {
      if (!all && cost.month !== UI.month) return;
      totals.total += cost.total;
      totals.wage += cost.wage;
      totals.allowance += cost.allowance;
      totals.otPay += cost.otPay;
    });
    return totals;
  }
  function homeCostBreakdown(costs) {
    var difference = costs.wage + costs.allowance + costs.otPay - costs.total;
    if (difference) {
      return card('金額組成', '<p class="alert warn-bg" role="status">三項加總與人力成本相差 ' + money(Math.abs(difference)) + ' 元，暫不顯示比例。</p>', 'home-cost');
    }
    if (!costs.total) return card('金額組成', '<p class="muted">尚無資料</p>', 'home-cost');

    var parts = [
      { name: '薪資', amount: costs.wage },
      { name: '津貼', amount: costs.allowance },
      { name: '加班費', amount: costs.otPay },
    ];
    var offset = 0;
    var segments = parts.map(function (part) {
      var share = pct(part.amount, costs.total);
      var segment = '<circle cx="90" cy="90" r="79" pathLength="100" stroke-dasharray="' + share + ' 100" stroke-dashoffset="' + (-offset) + '"/>';
      offset += share;
      return segment;
    }).join('');
    var ring = '<div class="home-cost-ring"><svg viewBox="0 0 180 180" aria-hidden="true">' + segments + '</svg>' +
      '<div class="home-cost-total"><span>人力成本</span><strong>' + money(costs.total) + ' 元</strong></div></div>';
    var details = '<dl class="home-cost-details">' + parts.map(function (part) {
      return '<div><dt>' + part.name + '</dt><dd>' + money(part.amount) + ' 元</dd><dd>' + pct(part.amount, costs.total).toFixed(1) + '%</dd></div>';
    }).join('') + '</dl>';
    return card('金額組成', '<div class="home-cost-layout">' + ring + details + '</div>', 'home-cost');
  }
  function homeCostRow(costs, months) {
    return '<div class="home-cost-row">' + homeCostBreakdown(costs) + homeProjectCosts(months) + '</div>';
  }
  function homeProjectCosts(months) {
    var projects = (months.length ? costProjList() : []).map(function (name, i) {
      var total = months.reduce(function (sum, month) {
        return sum + (getCost(month, name)?.total || 0);
      }, 0);
      return { name: name, total: total, color: COLORS[i % COLORS.length] };
    }).filter(function (project) { return project.total > 0; });
    projects.sort(function (a, b) { return b.total - a.total; });
    if (!projects.length) return card('各專案成本', '<p class="muted">尚無資料</p>', 'home-project-cost');

    var max = projects[0].total;
    var rows = projects.slice(0, 5).map(function (project) {
      return '<li><span>' + esc(project.name) + '專案</span><span class="home-project-track" aria-hidden="true">' +
        '<span style="width:' + pct(project.total, max) + '%;background:' + project.color + '"></span></span>' +
        '<span class="home-project-amount">' + money(project.total) + ' 元</span></li>';
    }).join('');
    var more = projects.length > 5 ? '<button type="button" class="link home-project-more" data-goto="boss">查看全部</button>' : '';
    return card('各專案成本', '<ol class="home-project-ranking">' + rows + '</ol>' + more, 'home-project-cost');
  }
  var HOME_BLOCKS = [
    { id: 'progress', name: '工作進度', desc: '匯入 → 待處理 → 薪資單 → 月報 → 關帳', show: true },
    { id: 'minwage', name: '最低時薪檢查', desc: '時薪是否符合最低工資、即將調整的提醒', show: true },
    { id: 'months', name: '各月份人力成本', desc: '最近 4 個月的成本與變化', show: true },
    { id: 'pending', name: '待處理（前 5 筆）', desc: '最近的待處理資料', show: false },
    { id: 'log', name: '最近變更（前 3 筆）', desc: '最近的匯入或規則修改', show: false }
  ];
  function homeLayout() {
    var saved = null; try { saved = JSON.parse(localStorage.getItem('pt-home-layout') || 'null'); } catch (e) { /* 用預設 */ }
    var base = HOME_BLOCKS.map(function (b) { return { id: b.id, show: b.show }; });
    if (!Array.isArray(saved)) return base;
    var out = saved.filter(function (x) { return HOME_BLOCKS.some(function (b) { return b.id === x.id; }); });
    base.forEach(function (b) { if (!out.some(function (x) { return x.id === b.id; })) out.push(b); });
    return out;
  }
  function homeCfgDialog() {
    var lay = homeLayout(), meta = {}; HOME_BLOCKS.forEach(function (b) { meta[b.id] = b; });
    var draw = function () {
      $('#hcList').innerHTML = lay.map(function (b, i) { var m = meta[b.id]; return '<li><label class="chk"><input type="checkbox" data-hcs="' + i + '"' + (b.show ? ' checked' : '') + '> <b>' + m.name + '</b></label><span class="muted small">' + m.desc + '</span><span class="hc-move"><button class="btn ghost sm" data-hcu="' + i + '"' + (i ? '' : ' disabled') + ' aria-label="往上">↑</button><button class="btn ghost sm" data-hcd="' + i + '"' + (i < lay.length - 1 ? '' : ' disabled') + ' aria-label="往下">↓</button></span></li>'; }).join('');
      $$('[data-hcs]').forEach(function (c) { c.onchange = function () { lay[+c.dataset.hcs].show = c.checked; }; });
      $$('[data-hcu]').forEach(function (b) { b.onclick = function () { var i = +b.dataset.hcu, x = lay[i]; lay[i] = lay[i - 1]; lay[i - 1] = x; draw(); }; });
      $$('[data-hcd]').forEach(function (b) { b.onclick = function () { var i = +b.dataset.hcd, x = lay[i]; lay[i] = lay[i + 1]; lay[i + 1] = x; draw(); }; });
    };
    openModal('<div class="confirm wide"><h2>自訂首頁</h2><p>勾選顯示的區塊，用 ↑ ↓ 調整順序。</p><ul class="hc-list" id="hcList"></ul>' +
      '<div class="row"><button class="btn" id="hcOk">儲存</button><button class="btn ghost" id="hcReset">恢復預設</button><button class="btn ghost" id="hcNo">取消</button></div></div>');
    draw();
    $('#hcNo').onclick = closeModal;
    $('#hcReset').onclick = function () { lay = HOME_BLOCKS.map(function (b) { return { id: b.id, show: b.show }; }); draw(); };
    $('#hcOk').onclick = function () { try { localStorage.setItem('pt-home-layout', JSON.stringify(lay)); } catch (e) { /* 無法保存時只套用這次 */ } closeModal(); render(); toast('首頁已更新'); };
  }
  function tile(label, val, sub, goto, tone) {
    return '<button class="tile ' + (tone || '') + '" data-goto="' + goto + '"><span class="t-label">' + label + '</span><span class="t-val">' + val + '</span><span class="t-sub">' + esc(sub) + '</span></button>';
  }
  function viewImport() {
    var n = DB.imports.length;
    var h = pageHead('匯入資料', n ? '已匯入 ' + n + ' 個檔案' : '尚未匯入', '<button class="btn" id="pickFiles">' + ico('upload') + ' 選擇檔案</button>' +
      tip('可一次選多個檔案。打卡依員編與日期逐筆更新，未列出的紀錄會保留。重新匯入同名班表仍會取代原班表。'));
    h += dropZone(!n);
    if (R && R.days.length) {
      var rows = monthsList().map(function (m) {
        var ds = R.days.filter(function (d) { return d.date.slice(0, 7) === m; });
        var sch = ds.filter(function (d) { return d.raw; }).length, pun = ds.filter(function (d) { return d.hasPunchRow; }).length;
        var ok = ds.filter(function (d) { return d.status === 'ok'; }).length, hold = ds.filter(function (d) { return PT.STATUS[d.status].kind === 'hold'; }).length;
        return '<tr>' + td('月份', monthLabel(m), 'nowrap') + td('排班', sch, 'num') + td('打卡', pun, 'num') + td('已計薪', ok, 'num') + td('待處理', hold ? '<button type="button" class="link import-hold" data-goto="pending" data-month="' + m + '">' + hold + '</button>' : '0', 'num') + '</tr>';
      }).join('');
      h += box('各月份資料', '', '<div class="tbl-wrap"><table class="rtable"><thead><tr><th>月份</th><th class="num">排班</th><th class="num">打卡</th><th class="num">已計薪</th><th class="num">待處理</th></tr></thead><tbody>' + rows + '</tbody></table></div>', '', 'import-months');
    }
    if (n) {
      var ms = {}; DB.imports.forEach(function (x) { (x.months || []).forEach(function (m) { ms[m] = 1; }); });
      var tools = '<div class="row filters"><input type="search" id="fq" data-search="fileQ" placeholder="搜尋檔名" value="' + esc(UI.fileQ || '') + '" aria-label="搜尋檔名">' +
        '<select data-filtersel="fileMonth" aria-label="月份"><option value="">全部月份</option>' + Object.keys(ms).sort().reverse().map(function (m) { return '<option value="' + m + '"' + (UI.fileMonth === m ? ' selected' : '') + '>' + monthLabel(m) + '</option>'; }).join('') + '</select>' +
        '<select data-filtersel="fileKind" aria-label="種類"><option value="">全部種類</option>' + ['班表', '打卡紀錄', '其他加扣項'].map(function (k) { return '<option' + (UI.fileKind === k ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select>' +
        (can('edit') ? '<button type="button" class="btn ghost sm" id="editImports" aria-pressed="' + Boolean(UI.editImports) + '">' + (UI.editImports ? '完成編輯' : '編輯檔案') + '</button>' : '') + '</div>';
      h += fold('已匯入的檔案', '', tools + importsTable());
    }
    return h + templatesCard();
  }
  function importsTable() {
    if (!DB.imports.length) return '';
    var q = (UI.fileQ || '').trim().toLowerCase();
    var list = DB.imports.filter(function (x) { return (!q || x.name.toLowerCase().indexOf(q) >= 0) && (!UI.fileMonth || (x.months || []).indexOf(UI.fileMonth) >= 0) && (!UI.fileKind || (x.kinds || '').indexOf(UI.fileKind) >= 0); }).slice().reverse();
    if (!list.length) return '<p class="muted">無符合條件的檔案。</p>';
    var editing = UI.editImports && can('edit');
    return '<div class="tbl-wrap"><table class="rtable"><thead><tr><th>檔案（新的在上）</th><th>內容</th><th>月份</th><th>資料量</th>' + (editing ? '<th>操作</th>' : '') + '</tr></thead><tbody>' +
      list.map(function (x) {
        var notice = x.error ? '<br><span class="bad">' + esc(x.error) + '</span>' : x.warns && x.warns.length ?
          '<details><summary>' + x.warns.length + ' 則提醒</summary><ul>' + x.warns.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></details>' : '';
        return '<tr>' + td('檔案', esc(x.name) + (x.replaced ? ' <span class="tag">重新匯入</span>' : '') + notice) + td('內容', esc(x.kinds || ''), 'nowrap') + td('月份', esc((x.months || []).map(function (m) { return +m.slice(5) + '月'; }).join('、')), 'nowrap') + td('資料量', esc(x.summary || ''), 'nowrap') +
          (editing ? td('操作', '<button type="button" class="link bad" data-delete-import="' + DB.imports.indexOf(x) + '" aria-label="刪除檔案：' + esc(x.name) + '">刪除檔案</button>') : '') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }
  function deleteImport(file) {
    if (!file || !need('edit', '刪除匯入檔案') || holdForApproval()) return;
    var message = file.error ? '將移除這筆匯入失敗的紀錄。' :
      '將移除目前仍來自此檔案的資料，並重新計算薪資。先前被覆蓋的紀錄需要重新匯入才會恢復。';
    confirmBox('刪除「' + file.name + '」？', message + ' 電腦上的原始檔案會保留。', '刪除檔案', function () {
      var index = DB.imports.indexOf(file);
      if (index < 0 || !need('edit', '刪除匯入檔案')) return;
      if (!file.error) {
        var prefix = file.name + '／';
        // 舊資料檔已有來源欄位，以現行紀錄的來源辨識，不動其他檔案或手動補登。
        [DB.sched, DB.punch].forEach(function (records) {
          Object.keys(records).forEach(function (key) {
            var record = records[key];
            if (!isFix(record) && record.src?.startsWith(prefix)) delete records[key];
          });
        });
        DB.extras = DB.extras.filter(function (record) { return record.src !== file.name; });
      }
      DB.imports.splice(index, 1);
      if (UI.fileMonth && !DB.imports.some(function (item) { return (item.months || []).includes(UI.fileMonth); })) UI.fileMonth = '';
      if (!DB.imports.length) UI.editImports = false;
      commit('刪除匯入檔案', file.name);
      render();
      toast(file.error ? '已移除匯入失敗紀錄' : '已移除匯入資料並重新計算');
    });
  }
  function templatesCard() {
    return fold('空白範本', '', '' +
      '<div class="row"><label>月份 <input type="month" id="tplMonth" value="' + tplDefaultMonth() + '"></label>' +
      '<button class="btn" id="tplSched">下載空白班表範本</button><button class="btn" id="tplPunch">下載空白打卡範本</button></div>');
  }
  function tplDefaultMonth() {
    var ms = monthsList(); if (!ms.length) return '2026-10';
    var m = ms[ms.length - 1], y = +m.slice(0, 4), mm = +m.slice(5) + 1; if (mm > 12) { mm = 1; y++; }
    return y + '-' + pad(mm);
  }

  /* ---------- 待處理 ---------- */
  function viewPending() {
    var allPending = pending();
    var list = allPending.filter(function (d) { return inMonth(d) && matchesPendingFilters(d); });
    var editable = can('edit'), canOpenSlip = can('pay');
    var pq = (UI.pendQ || '').trim();
    var projects = [...new Set(allPending.map(function (d) { return d.home; }))].sort();
    var groups = [
      { st: ['missing'], title: '缺卡' },
      { st: ['early'], title: '早退', desc: '比照缺卡，確認前當日不計薪。' },
      { st: ['badcell', 'rule', 'badpunch', 'dup'], title: '資料需確認', desc: '班表或打卡無法判讀，確認前當日不計薪。' },
      { st: ['nosched'], title: '有打卡無排班', desc: '不影響薪資，僅供參考。' }
    ];
    var gs = groups.map(function (g) { return { g: g, items: list.filter(function (d) { return g.st.indexOf(d.status) >= 0; }) }; }).filter(function (x) { return x.items.length; });
    var cur = gs.filter(function (x) { return x.g.st[0] === UI.pendTab; })[0] || gs[0];
    var showNotice = cur && cur.g.st[0] === 'missing';
    var un = UI.pendStatus === 'sent' ? 0 : noticeList().length;
    var pin = showNotice && UI.month !== '全部' ? payInfo(UI.month) : null;
    var tools = '<input type="search" id="pq" data-search="pendQ" placeholder="搜尋員編、姓名或專案" value="' + esc(UI.pendQ || '') + '" aria-label="搜尋">' +
      '<select data-filtersel="pendProject" aria-label="專案"><option value="">所有專案</option>' + projects.map(function (project) {
        return '<option value="' + esc(project) + '"' + (UI.pendProject === project ? ' selected' : '') + '>' + esc(project) + ' 專案</option>';
      }).join('') + '</select>' +
      (showNotice ? '<select data-filtersel="pendStatus" aria-label="通知狀態"><option value="">所有通知狀態</option><option value="pending"' + (UI.pendStatus === 'pending' ? ' selected' : '') + '>待通知</option><option value="sent"' + (UI.pendStatus === 'sent' ? ' selected' : '') + '>已通知</option></select>' : '') +
      (showNotice && editable ? '<button class="btn" data-sendnotice="' + esc(UI.month) + '"' + (un ? '' : ' disabled') + '>' + ico('mail') + ' 查看補登通知' + (un ? '（' + un + ' 筆）' : '') + '</button>' +
        '<button class="btn ghost" id="copyNotice"' + (un ? '' : ' disabled') + '>' + ico('copy') + ' 複製整份名單</button>' : '') +
      (can('export') ? '<button class="btn ghost" data-export="1">匯出 Excel</button>' : '') +
      (showNotice ? (pin ? '<span class="muted small">發薪日 ' + payDateText(pin) + '</span>' : (can('rules') ? '<button class="btn ghost" data-goto="rules" data-rsec="發薪日與補登通知">設定發薪日</button>' : '')) : '') +
      (editable ? tip('同仁回覆後，按缺卡那一列的「補登」填上下班時間；也可以重新匯入更新後的打卡檔。通知傳送後標記已通知。') : '');
    var h = pageHead('待處理', '', tools);
    if (!gs.length) return '<section class="pending-page">' + h + '<p class="muted">無待處理資料。</p>' + fixBox(UI.month) + '</section>';
    if (gs.length > 1) h += '<div class="subtabs pending-tabs">' + gs.map(function (x) { return '<button data-ptab="' + x.g.st[0] + '" class="' + (x === cur ? 'on' : '') + '">' + x.g.title + ' <span class="count">' + x.items.length + '</span></button>'; }).join('') + '</div>';
    var g = cur.g, items = cur.items, isMiss = g.st[0] === 'missing';
    if (isMiss && UI.pendStatus) items = items.filter(function (d) {
      return Boolean(UI.notified[d.eid + '|' + d.date]) === (UI.pendStatus === 'sent');
    });
    var acts = items.map(function (d) { return d.action; }).filter(function (a, i, arr) { return arr.indexOf(a) === i; });
    var oneAct = acts.length === 1 && !items.some(function (d) { return d.unknownNotes && d.unknownNotes.length === 1; });
    var desc = isMiss ? (items.length ? '<b>處理方式：</b><b>手動輸入</b>補登資料或<b>重新匯入</b>補登打卡檔案' : '') :
      (oneAct ? g.desc + ' <b>處理方式：</b>' + esc(acts[0]) : g.desc);
    var bt = g.title, bs = !isMiss && items.length ? items.length + ' 筆' : '';
    var body = desc ? '<p class="muted small box-desc">' + desc + '</p>' : '';
    if (g.st[0] === 'badcell' && editable) body += '<p class="row"><button class="btn ghost sm" id="copyPM">' + ico('copy') + ' 複製「班表問題」給專案主管</button>' + tip('依專案整理，方便專案主管確認或修正班表。') + '</p>';
    if (!items.length) return '<section class="pending-page">' + h + box(bt, bs, body + '<p class="muted">無符合資料。</p>') + fixBox(UI.month) + '</section>';
    body += '<div class="tbl-wrap"><table class="pend rtable"><thead><tr><th>日期</th><th>員工</th><th>專案</th><th>班表</th><th>打卡紀錄</th><th>原因</th>' + (oneAct ? '' : '<th>處理方式</th>') + (isMiss ? '<th>通知狀態</th>' + (editable ? '<th>操作</th>' : '') : '') + '</tr></thead><tbody>' +
      items.map(function (d) {
        var k = d.eid + '|' + d.date;
        var done = Boolean(UI.notified[k]);
        return (canOpenSlip ? '<tr class="click" data-dday="' + esc(d.eid) + '|' + d.date.slice(0, 7) + '|' + d.date + '" tabindex="0" title="開啟薪資單">' : '<tr>') +
          td('日期', shortDate(d.date) + '（' + d.wk + '）', 'nowrap') +
          td('員工', '<div><b>' + esc(mask(d.name)) + '</b><small>' + esc(d.eid) + '</small></div>', 'nowrap') + td('專案', esc(d.home)) +
          td('班表', '<span title="班表原文：' + esc(String(d.raw == null ? '' : d.raw).replace(/\n/g, ' ')) + '">' + esc(shiftText(d.raw)) + '</span>', 'raw') +
          td('打卡紀錄', '<div>上班 ' + (d.punchIn != null ? PT.secText(d.punchIn, d.date) : '—') + '<small>下班 ' + (d.punchOut != null ? PT.secText(d.punchOut, d.date) : '—') + '</small></div>', 'nowrap') +
          td('原因', esc(d.reason), isMiss ? 'pending-reason' : '') + (oneAct ? '' : td('處理方式', esc(d.action) + (editable && d.unknownNotes && d.unknownNotes.length === 1 ? '<br><button class="btn ghost sm" data-ign="' + esc(d.unknownNotes[0]) + '">＋新增備註規則</button>' : ''))) +
          (isMiss ? td('通知狀態', done ? '已通知' : '待通知', done ? 'pending-sent' : 'pending-unread') +
            (editable ? td('操作', '<div class="pending-actions"><button class="btn sm" data-fixadd="' + esc(k) + '">補登</button><button class="btn ghost sm" data-pnotice="' + esc(k) + '">查看通知</button><button class="btn ghost sm" data-notify="' + esc(k) + '">' + (done ? '取消標記' : '標記已通知') + '</button></div>') : '') : '') + '</tr>';
      }).join('') + '</tbody></table></div>';
    return '<section class="pending-page">' + h + box(bt, bs, body) + fixBox(UI.month) + '</section>';
  }
  function pmText() {
    var by = {};
    pending().filter(function (d) { return ['badcell', 'rule', 'dup', 'nosched'].indexOf(d.status) >= 0 && inMonth(d); }).forEach(function (d) {
      (by[d.home] = by[d.home] || []).push('・' + shortDate(d.date) + ' ' + d.eid + ' ' + d.name + '：班表「' + shiftText(d.raw) + '」→ ' + d.reason.split('。')[0]);
    });
    return Object.keys(by).sort().map(function (p) { return '【' + p + '專案】以下班表需要確認：\n' + by[p].join('\n'); }).join('\n\n') || '無班表問題。';
  }
  function noticeMsg(name, list) {
    return name + ' 您好：系統比對班表與打卡紀錄，發現以下日期打卡不完整，該日薪資暫不計算，請盡快至打卡系統完成補登，謝謝。\n' +
      list.map(function (d) { return '・' + shortDate(d.date) + '（' + d.wk + '）班表 ' + shiftText(d.raw) + '：' + d.missType; }).join('\n');
  }
  function matchesPendingFilters(d) {
    var query = (UI.pendQ || '').trim().toUpperCase();
    return (!UI.pendProject || d.home === UI.pendProject) &&
      (!query || [d.eid.toUpperCase(), d.name || '', d.home + '專案'].some(function (value) { return value.indexOf(query) >= 0; }));
  }
  function noticeList() {
    return pending().filter(function (d) { return d.status === 'missing' && inMonth(d) && matchesPendingFilters(d) && !UI.notified[d.eid + '|' + d.date]; });
  }
  /* ---------- 發薪前提醒＋承辦確認後寄出補登通知（逐字稿 17:50） ----------
     系統不連網，不會自己寄出：系統找出要通知的人、寫好訊息、發薪前提醒；
     承辦逐則確認（可改內容、可取消勾選）後，用複製或下載清單的方式寄出。 */
  function ymd(dt) { return dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate()); }
  function dayDiff(a, b) { var p = function (s) { return Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)); }; return Math.round((p(b) - p(a)) / 86400000); }
  function payInfo(m) { // m：薪資月份 YYYY-MM → 該月薪資的發薪日
    var P = S.payday || {}; if (!(P.day > 0)) return null;
    var y = +m.slice(0, 4), mo = +m.slice(5) + (P.nextMonth ? 1 : 0); if (mo > 12) { mo -= 12; y++; }
    var last = new Date(Date.UTC(y, mo, 0)).getUTCDate(), date = y + '-' + pad(mo) + '-' + pad(Math.min(P.day, last));
    var left = dayDiff(ymd(new Date()), date);
    return { month: m, date: date, left: left, remind: left >= 0 && left <= (P.remindDays || 0) };
  }
  function unnotifiedMissing(m) {
    return pending().filter(function (d) { return d.status === 'missing' && (m === '全部' || d.date.slice(0, 7) === m) && !UI.notified[d.eid + '|' + d.date]; });
  }
  function payReminder() { // 最近一個還沒到的發薪日，且在提醒期內、還有人沒通知
    if (!R || !R.days.length) return null;
    var found = null;
    monthsList().forEach(function (m) { var pi = payInfo(m); if (pi && pi.remind && !found) { var l = unnotifiedMissing(m); if (l.length) { pi.list = l; found = pi; } } });
    return found;
  }
  function payDateText(pi) { return (+pi.date.slice(5, 7)) + '/' + (+pi.date.slice(8)) + (pi.left === 0 ? '（今天）' : pi.left > 0 ? '（還有 ' + pi.left + ' 天）' : '（已過）'); }
  function reminderCard() {
    var r = payReminder(); if (!r) return '';
    var ppl = {}; r.list.forEach(function (d) { ppl[d.eid] = 1; });
    return '<section class="card remind"><div class="row"><b>' + ico('alert') + ' ' + monthLabel(r.month) + '薪資 ' + payDateText(r) + ' 發放</b><span>還有 <b>' + Object.keys(ppl).length + ' 位</b>同仁（' + r.list.length + ' 天）缺卡、尚未通知補登。</span><button class="btn sm" data-sendnotice="' + r.month + '">準備補登通知</button></div></section>';
  }
  function sendNoticeDialog(m, usePendingFilters) {
    if (!need('edit', '寄出補登通知')) return;
    var list = usePendingFilters ? noticeList() : unnotifiedMissing(m);
    if (!list.length) { toast('無需通知的同仁'); return; }
    var by = {}, order = [];
    list.forEach(function (d) { if (!by[d.eid]) { by[d.eid] = []; order.push(d.eid); } by[d.eid].push(d); });
    order.sort();
    var pi = m !== '全部' ? payInfo(m) : null;
    openModal('<div class="confirm wide"><h2>確認補登通知</h2>' +
      '<p>' + (m === '全部' ? '全部月份' : monthLabel(m)) + (pi ? '（發薪日 ' + payDateText(pi) + '）' : '') + '：共 <b>' + order.length + ' 位</b>同仁、' + list.length + ' 天缺卡未通知。</p>' +
      '<div class="sn-list">' + order.map(function (eid) {
        var l = by[eid];
        return '<div class="notice"><label class="notice-top"><input type="checkbox" class="big-chk" data-snon="' + esc(eid) + '" checked> <b>' + esc(eid) + ' ' + esc(mask(l[0].name)) + '</b><span class="muted small">' + esc(l[0].home) + '專案・' + l.length + ' 天</span></label>' +
          '<textarea class="notice-msg" rows="4" data-snmsg="' + esc(eid) + '" aria-label="' + esc(eid) + ' 的通知內容">' + esc(noticeMsg(l[0].name, l)) + '</textarea></div>';
      }).join('') + '</div>' +
      '<h3>寄出方式</h3><label class="radio"><input type="radio" name="snway" value="copy" checked> <b>逐則複製</b>：下一步每位同仁一個「複製」按鈕，貼到 LINE、簡訊或 Email</label>' +
      '<label class="radio"><input type="radio" name="snway" value="xlsx"> <b>下載通知清單（Excel）</b>：員編、姓名、缺卡日期、訊息，可用 Outlook 合併列印一次寄出</label>' +
      '<p class="muted small">訊息含同仁完整姓名，請確認傳送對象。</p>' +
      '<div class="row"><button class="btn" id="snOk">確認，下一步</button><button class="btn ghost" id="snNo">取消</button></div></div>');
    var upd = function () { var n = $$('#modal [data-snon]').filter(function (c) { return c.checked; }).length; $('#snOk').textContent = n ? '準備通知（' + n + ' 人）' : '請至少勾選 1 位'; $('#snOk').disabled = !n; };
    $$('#modal [data-snon]').forEach(function (c) { c.onchange = upd; }); upd();
    $('#snNo').onclick = closeModal;
    $('#snOk').onclick = function () {
      var picked = $$('#modal [data-snon]').filter(function (c) { return c.checked; }).map(function (c) { var eid = c.dataset.snon; return { eid: eid, days: by[eid], msg: $('#modal [data-snmsg="' + eid + '"]').value }; });
      var way = (document.querySelector('#modal input[name=snway]:checked') || {}).value;
      var logIt = function (ps, how) { logOnly('準備補登通知', (m === '全部' ? '全部月份' : monthLabel(m)) + '：' + ps.length + ' 人（' + ps.map(function (p) { return p.eid; }).join('、') + '），方式：' + how); };
      if (way === 'xlsx') {
        var rows = [['員工編號', '姓名', '專案', '缺卡日期', '缺卡類型', '通知內容']];
        picked.forEach(function (p) { rows.push([p.eid, p.days[0].name, p.days[0].home + '專案', p.days.map(function (d) { return shortDate(d.date); }).join('、'), p.days.map(function (d) { return d.missType; }).join('、'), p.msg]); });
        var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), '補登通知');
        XLSX.writeFile(wb, '補登通知清單_' + (m === '全部' ? '全部月份' : m.replace('-', '')) + '.xlsx');
        logIt(picked, '下載通知清單'); closeModal(); render(); toast('已下載清單');
        return;
      }
      var sent = {};
      openModal('<div class="confirm wide"><h2>逐則複製補登通知</h2><p>按「複製」後貼到 LINE、簡訊或 Email 傳送。</p><div class="sn-list">' +
        picked.map(function (p, i) { return '<div class="notice" data-snrow="' + i + '"><div class="notice-top"><b>' + esc(p.eid) + ' ' + esc(mask(p.days[0].name)) + '</b><span class="muted small">' + p.days.length + ' 天</span><span class="tag good" hidden>已複製</span><button class="btn sm" data-sncopy="' + i + '">' + ico('copy') + ' 複製</button></div><pre class="notice-msg">' + esc(p.msg) + '</pre></div>'; }).join('') +
        '</div><p class="muted small" id="snProg">已複製 0／' + picked.length + ' 人</p><div class="row"><button class="btn" id="snDone">完成</button></div></div>');
      $$('#modal [data-sncopy]').forEach(function (b) { b.onclick = function () {
        var i = +b.dataset.sncopy, p = picked[i]; copyText(p.msg); sent[i] = 1;
        var row = document.querySelector('#modal [data-snrow="' + i + '"]'); row.classList.add('done'); row.querySelector('.tag').hidden = false; b.classList.add('ghost');
        $('#snProg').textContent = '已複製 ' + Object.keys(sent).length + '／' + picked.length + ' 人';
      }; });
      $('#snDone').onclick = function () { var ps = picked.filter(function (p, i) { return sent[i]; }); if (ps.length) logIt(ps, '逐則複製'); closeModal(); render(); if (ps.length < picked.length) toast('還有 ' + (picked.length - ps.length) + ' 人的通知尚未複製'); };
    };
  }

  function noticeText(list) {
    var by = {};
    list.forEach(function (d) { (by[d.eid] = by[d.eid] || { name: d.name, proj: d.home, items: [] }).items.push(shortDate(d.date) + '（' + d.missType + '）'); });
    return '以下同仁打卡紀錄不完整，請盡快補登（補登前當天薪資暫不計算）：\n' + Object.keys(by).sort().map(function (k) { var b = by[k]; return '・' + b.proj + '專案 ' + k + ' ' + b.name + '：' + b.items.join('、'); }).join('\n');
  }

  /* 班表時段：1800⏎2400 → 18-24（只改顯示，原始資料不變） */
  function shiftText(raw) {
    if (raw == null || raw === '') return '';
    var p = PT.parseShift(raw);
    if (p.off) return '休';
    if (p.blank) return '';
    if (p.start == null) return String(raw).replace(/\n/g, ' ');
    var f = function (m) { m = ((m % 1440) + 1440) % 1440; var hh = Math.floor(m / 60), mm = m % 60; return hh + (mm ? ':' + pad(mm) : ''); };
    var t = f(p.start) + '-' + (p.end === 1440 ? '24' : f(p.end)) + (p.end > 1440 ? '（跨日）' : '');
    return t + ((p.notes || []).length ? '（' + p.notes.join('、') + '）' : '');
  }

  /* ---------- 薪資明細 ---------- */
  function rateKeys() {
    var r = {}; R.people.forEach(function (p) { Object.keys(p.t.rateMin).forEach(function (k) { r[k] = 1; }); });
    if (!Object.keys(r).length) { r[S.rateNormal] = 1; (S.rateBands || []).forEach(function (b) { r[b.rate] = 1; }); }
    return Object.keys(r).map(Number).sort(function (a, b) { return a - b; });
  }
  function aggregateAll() { // 全部月份：每人合計
    var by = {};
    R.people.forEach(function (p) {
      var a = by[p.eid] || (by[p.eid] = { eid: p.eid, name: p.name, home: p.home, month: '全部', months: [], t: { paidDays: 0, holdDays: 0, wage: 0, allowance: 0, otPay: 0, total: 0, normalMin: 0, otMin: 0, lateMin: 0, restMin: 0, holidayMin: 0, supportMin: 0, rateMin: {} } });
      a.months.push(p);
      ['paidDays', 'holdDays', 'wage', 'allowance', 'otPay', 'total', 'normalMin', 'otMin', 'lateMin', 'restMin', 'holidayMin', 'supportMin'].forEach(function (k) { a.t[k] += p.t[k]; });
      Object.keys(p.t.rateMin).forEach(function (r) { a.t.rateMin[r] = (a.t.rateMin[r] || 0) + p.t.rateMin[r]; });
    });
    return Object.keys(by).map(function (k) { return by[k]; });
  }
  var SORTS = {
    eid: function (p) { return p.eid; }, name: function (p) { return p.name; }, home: function (p) { return p.home + p.eid; },
    days: function (p) { return p.t.paidDays; }, ot: function (p) { return p.t.otMin; }, late: function (p) { return p.t.lateMin; },
    wage: function (p) { return p.t.wage; }, allow: function (p) { return p.t.allowance; }, otpay: function (p) { return p.t.otPay; }, total: function (p) { return p.t.total; }, net: function (p) { var e = extrasFor(p.eid, p.month); return p.t.total + e.add - e.ded; }, hold: function (p) { return p.t.holdDays; }
  };
  function filteredPeople() {
    var q = UI.q.trim();
    var base = UI.month === '全部' ? aggregateAll() : R.people.filter(function (p) { return p.month === UI.month; });
    var list = base.filter(function (p) {
      if (UI.proj !== '全部' && p.home !== UI.proj) return false;
      if (q && p.eid.toUpperCase().indexOf(q.toUpperCase()) < 0 && (p.name || '').indexOf(q) < 0) return false;
      if (UI.filter === 'hold' && !p.t.holdDays) return false;
      if (UI.filter === 'ot' && !p.t.otMin) return false;
      if (UI.filter === 'late' && !p.t.lateMin) return false;
      return true;
    });
    var f = SORTS[UI.sort.key] || SORTS.eid, dir = UI.sort.dir;
    return list.sort(function (a, b) { var x = f(a), y = f(b); return (x < y ? -1 : x > y ? 1 : (a.eid < b.eid ? -1 : 1)) * dir; });
  }
  function th(label, key, cls) {
    if (!key) return '<th' + (cls ? ' class="' + cls + '"' : '') + '>' + label + '</th>';
    var on = UI.sort.key === key, arrow = on ? (UI.sort.dir > 0 ? ' ▲' : ' ▼') : '';
    return '<th class="sortable' + (cls ? ' ' + cls : '') + (on ? ' on' : '') + '" data-sort="' + key + '" tabindex="0" title="排序">' + label + arrow + '</th>';
  }
  function viewPay() {
    var all = UI.month === '全部', list = filteredPeople(), tab = UI.payTab || 'person', net = 0;
    list.forEach(function (p) { var ex = extrasFor(p.eid, p.month); net += p.t.total + ex.add - ex.ded; });
    var tools = (all ? '' : '<button class="btn" id="printAll">' + ico('download') + ' 列印這 ' + list.length + ' 人的薪資單</button>') + '<button class="btn ghost" id="payExport">匯出這份名單</button>' +
      (all ? '' : (CLOSED[UI.month] ? '<button class="btn ghost" id="reopenMonth">解除關帳</button>' : '<button class="btn ghost" id="closeMonth">' + ico('lock') + ' 關帳</button>')) +
      tip('列印與匯出只包含目前篩選的人員。發薪後按「關帳」記錄實發金額。');
    var h = pageHead('薪資明細　' + (all ? '全部月份' : monthLabel(UI.month)) + (CLOSED[UI.month] ? ' <span class="tag good">已關帳</span>' : ''), list.length + ' 人・實發合計 ' + money(net) + ' 元', tools);
    if (!all) h += closedCard(UI.month);
    var tabs = [['person', '個人明細'], ['list', '名單總表'], ['daily', '每日明細']].concat(all ? [] : [['extras', '其他加扣項']]);
    if (!tabs.some(function (x) { return x[0] === tab; })) tab = 'person';
    h += '<div class="subtabs">' + tabs.map(function (x) { return '<button data-paytab="' + x[0] + '" class="' + (x[0] === tab ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>';
    if (tab === 'list') return h + payTable();
    if (tab === 'daily') return h + '<div class="flush-wrap">' + viewDaily() + '</div>';
    if (tab === 'extras') return h + '<div class="flush-wrap">' + extrasListCard() + '</div>';
    return h + payMasterDetail(list);
  }
  // 個人明細：左邊名單、右邊這個人的薪資明細（↑ ↓ 換人）
  function payMasterDetail(list) {
    var all = UI.month === '全部';
    if (!list.length) return panel(payFilters(true) + '<p class="muted">無符合條件的同仁。</p>', 'flush-top');
    var sel = list.filter(function (x) { return x.eid === UI.personEid; })[0] || list[0]; UI.personEid = sel.eid;
    var left = '<div class="md-list panel flush-top">' + payFilters(true) + '<div class="ms-list" id="msList">' + list.map(function (p) {
      var ex = extrasFor(p.eid, p.month);
      return '<button type="button" class="ms-item' + (p === sel ? ' on' : '') + '" aria-pressed="' + (p === sel) + '" data-pick="' + esc(p.eid) + '"><span class="ms-name"><b>' + esc(p.eid) + '</b> ' + esc(mask(p.name)) + (p.t.holdDays ? ' <span class="tag warn">待處理</span>' : '') + '</span><span class="num">' + money(p.t.total + ex.add - ex.ded) + '</span></button>';
    }).join('') + '</div><p class="muted small ms-foot">↑ ↓ 換人</p></div>';
    return '<div class="md">' + left + '<div class="md-detail panel">' + (all ? personAllHTML(sel.eid) : personDetailHTML(sel)) + '</div></div>';
  }
  function selectPayPerson(eid, focusList) {
    var list = $('#msList'), scroll = list.scrollTop;
    UI.personEid = eid;
    render();
    list = $('#msList');
    list.scrollTop = scroll;
    var selected = list.querySelector('[aria-pressed="true"]');
    if (selected.offsetTop < list.scrollTop) list.scrollTop = selected.offsetTop;
    if (selected.offsetTop + selected.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = selected.offsetTop + selected.offsetHeight - list.clientHeight;
    }
    if (focusList) selected.focus({ preventScroll: true });
  }
  function personDetailHTML(p) {
    // 薪資單本身已有應發、扣項、實發與每日明細，這裡不再重複放合計卡
    return slipHTML(p, null, '<div class="row md-tools"><button class="btn ghost sm" data-pp="simple">列印薪資單</button><button class="btn ghost sm" data-pp="modal">管理加扣項</button></div>');
  }
  function personAllHTML(eid) {
    var ms = R.people.filter(function (x) { return x.eid === eid; });
    return '<h2 style="margin-top:0">' + esc(mask(ms[0].name)) + '　<small class="muted">' + esc(eid) + '・' + esc(ms[0].home) + '專案・各月份合計</small></h2>' +
      '<div class="tbl-wrap"><table class="rtable"><thead><tr><th>月份</th><th class="num">計薪天數</th><th class="num">正常工時</th><th class="num">加班</th><th class="num">薪資</th><th class="num">津貼</th><th class="num">加班費</th><th class="num">小計</th><th>待處理</th><th></th></tr></thead><tbody>' +
      ms.map(function (p) { var t = p.t; return '<tr>' + td('月份', monthLabel(p.month), 'nowrap') + td('計薪天數', t.paidDays, 'num') + td('正常工時', hm(t.normalMin), 'num') + td('加班', hm(t.otMin), 'num') + td('薪資', money(t.wage), 'num') + td('津貼', money(t.allowance), 'num') + td('加班費', money(t.otPay), 'num') + td('小計', money(t.total), 'num strong') + td('待處理', t.holdDays ? '<span class="tag warn">' + t.holdDays + ' 天</span>' : '—') + td('', '<button class="btn ghost sm" data-month="' + p.month + '">查看</button>') + '</tr>'; }).join('') +
      '</tbody></table></div>';
  }
  // 欄位：xcol＝勾「顯示更多欄位」才出現；mx＝手機版不顯示（手機只看員編、姓名、實發，點進去看薪資單）
  // 篩選列：專案、只看、搜尋（個人明細與名單總表共用）
  function payFilters(compact) {
    return '<div class="toolbar' + (compact ? ' compact' : '') + '"><select data-filtersel="proj" aria-label="專案">' + ['全部'].concat(projList()).map(function (p) { return '<option value="' + p + '"' + (UI.proj === p ? ' selected' : '') + '>' + (p === '全部' ? '全部專案' : p + '專案') + '</option>'; }).join('') + '</select>' +
      '<select data-filtersel="filter" aria-label="只看">' + [['all', '全部人員'], ['hold', '有待處理'], ['ot', '有加班'], ['late', '有遲到']].map(function (x) { return '<option value="' + x[0] + '"' + (UI.filter === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' +
      '<input type="search" id="q" placeholder="搜尋員編或姓名" value="' + esc(UI.q) + '" aria-label="搜尋員編或姓名"></div>';
  }
  function payTable() {
    var rc = rateKeys(), list = filteredPeople();
    var T = { paidDays: 0, holdDays: 0, wage: 0, allowance: 0, otPay: 0, total: 0, otMin: 0, lateMin: 0, restMin: 0, holidayMin: 0, supportMin: 0, normalMin: 0, rate: {}, add: 0, ded: 0 };
    list.forEach(function (p) { var t = p.t, ex = extrasFor(p.eid, p.month); T.add += ex.add; T.ded += ex.ded; ['paidDays', 'holdDays', 'wage', 'allowance', 'otPay', 'total', 'otMin', 'lateMin', 'restMin', 'holidayMin', 'supportMin', 'normalMin'].forEach(function (k) { T[k] += t[k]; }); rc.forEach(function (r) { T.rate[r] = (T.rate[r] || 0) + (t.rateMin[r] || 0); }); });
    var body = '<div class="tbl-wrap sticky2 tall' + (UI.showX ? '' : ' hide-x') + '"><table class="pay rtable"><thead><tr>' + th('員編', 'eid') + th('姓名', 'name') + '<th scope="col" class="mx">狀態</th>' + th('專案', 'home', 'mx') + th('計薪<br>天數', 'days', 'num xcol') +
      rc.map(function (r) { return '<th class="num xcol">平日 ' + r + '</th>'; }).join('') +
      '<th class="num xcol">國定<br>假日</th><th class="num xcol">支援<br>他專案</th><th class="num mx">正常<br>工時</th>' + th('加班', 'ot', 'num xcol') + th('遲到扣', 'late', 'num xcol') + '<th class="num xcol">休息扣</th>' + th('薪資', 'wage', 'num mx') + th('津貼', 'allow', 'num mx') + th('加班費', 'otpay', 'num mx') + th('小計', 'total', 'num xcol') + '<th class="num xcol">其他<br>加項</th><th class="num xcol">扣項</th>' + th('實發', 'net', 'num') + '</tr></thead><tbody>';
    list.forEach(function (p) {
      var t = p.t, ex = extrasFor(p.eid, p.month);
      body += '<tr class="click" data-person="' + esc(p.eid) + '" tabindex="0">' + td('員編', esc(p.eid)) + td('姓名', esc(mask(p.name)), 'nowrap') + td('狀態', t.holdDays > 0 ? '<span class="tag warn">待處理 ' + t.holdDays + ' 天</span>' : '—', 'mx nowrap') + td('專案', esc(p.home), 'mx') + td('計薪天數', t.paidDays, 'num xcol') +
        rc.map(function (r) { return td('平日 ' + r, hm(t.rateMin[r] || 0), 'num xcol'); }).join('') +
        td('國定假日', hm(t.holidayMin), 'num xcol') + td('支援他專案', hm(t.supportMin), 'num xcol') + td('正常工時', hm(t.normalMin), 'num mx') + td('加班', hm(t.otMin), 'num xcol') + td('遲到扣', t.lateMin ? t.lateMin + '分' : '0', 'num xcol') + td('休息扣', hm(t.restMin), 'num xcol') +
        td('薪資', money(t.wage), 'num mx') + td('津貼', money(t.allowance), 'num mx') + td('加班費', money(t.otPay), 'num mx') + td('小計', money(t.total), 'num xcol') +
        td('其他加項', ex.add ? money(ex.add) : '—', 'num xcol') + td('扣項', ex.ded ? money(ex.ded) : '—', 'num xcol') + td('實發', money(t.total + ex.add - ex.ded), 'num strong') + '</tr>';
    });
    body += '</tbody><tfoot><tr>' + td('', '合計（' + list.length + ' 人）', 'nowrap') + '<td class="m-hide"></td>' + td('狀態', T.holdDays ? '<span class="tag warn">待處理 ' + T.holdDays + ' 天</span>' : '', 'm-hide mx nowrap') + '<td class="m-hide mx"></td>' + td('計薪天數', T.paidDays, 'num xcol') + rc.map(function (r) { return td('平日 ' + r, hm(T.rate[r] || 0), 'num xcol'); }).join('') +
      td('國定假日', hm(T.holidayMin), 'num xcol') + td('支援他專案', hm(T.supportMin), 'num xcol') + td('正常工時', hm(T.normalMin), 'num mx') + td('加班', hm(T.otMin), 'num xcol') + td('遲到扣', T.lateMin + '分', 'num xcol') + td('休息扣', hm(T.restMin), 'num xcol') + td('薪資', money(T.wage), 'num mx') + td('津貼', money(T.allowance), 'num mx') + td('加班費', money(T.otPay), 'num mx') + td('小計', money(T.total), 'num xcol') + td('其他加項', money(T.add), 'num xcol') + td('扣項', money(T.ded), 'num xcol') + td('實發', money(T.total + T.add - T.ded), 'num strong') + '</tr></tfoot></table></div>';
    return panel(payFilters() + '<p class="row" style="margin:8px 0"><label class="chk"><input type="checkbox" id="showX"' + (UI.showX ? ' checked' : '') + '> 顯示更多欄位</label>' + tip('點列查看個人明細，點欄位名稱排序。時數格式為「小時:分鐘」。') + '</p>' + body, 'flush-top');
  }
  /* 匯出目前篩選結果（全部欄位，含完整姓名） */
  function exportRows(fname, sheet, rows) {
    confirmBox('匯出的檔案含有個資', '檔案含姓名、員編與薪資，請依公司規定保存。', '我了解，匯出', function () {
      var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheet); XLSX.writeFile(wb, fname + '.xlsx');
    });
  }
  function exportDailyList() {
    var rows = [['日期', '星期', '員編', '姓名', '原屬專案', '成本歸屬', '班表', '上班打卡', '下班打卡', '狀態', '休息扣（時）', '遲到（分）', '正常工時（時）', '加班（時）', '薪資', '津貼', '加班費', '小計']];
    (UI.dList || []).forEach(function (d) { var ok = d.status === 'ok'; rows.push([d.date, d.wk, d.eid, d.name, d.home, ok ? d.costProj : '', shiftText(d.raw), d.punchIn != null ? PT.secText(d.punchIn) : '', d.punchOut != null ? PT.secText(d.punchOut) : '', ok ? '正常' : PT.STATUS[d.status].label, ok ? PT.hrs(d.restMin) : '', ok ? d.lateMin : '', ok ? PT.hrs(d.normalMin) : '', ok ? PT.hrs(d.otMin) : '', ok ? d.wage : '', ok ? d.allowance : '', ok ? d.otPay : '', ok ? d.wage + d.allowance + d.otPay : '']); });
    exportRows('每日明細_' + (UI.month === '全部' ? '全部月份' : UI.month), '每日明細', rows);
  }
  function exportPayList() {
    var rc = rateKeys(), list = filteredPeople();
    var rows = [['月份', '員編', '姓名', '專案', '計薪天數'].concat(rc.map(function (r) { return '平日' + r + '（時）'; })).concat(['國定假日（時）', '支援他專案（時）', '正常工時（時）', '加班（時）', '遲到扣（分）', '休息扣（時）', '薪資', '津貼', '加班費', '小計', '其他加項', '扣項', '實發', '待處理天數'])];
    list.forEach(function (p) { var t = p.t, ex = extrasFor(p.eid, p.month); rows.push([p.month, p.eid, p.name, p.home, t.paidDays].concat(rc.map(function (r) { return PT.hrs(t.rateMin[r] || 0); })).concat([PT.hrs(t.holidayMin), PT.hrs(t.supportMin), PT.hrs(t.normalMin), PT.hrs(t.otMin), t.lateMin, PT.hrs(t.restMin), t.wage, t.allowance, t.otPay, t.total, ex.add, ex.ded, t.total + ex.add - ex.ded, t.holdDays])); });
    exportRows('薪資明細_' + (UI.month === '全部' ? '全部月份' : UI.month), '薪資明細', rows);
  }
  function miniTile(l, v, strong, sub) { return '<div class="mtile' + (strong ? ' strong' : '') + '"><span>' + l + '</span><b>' + money(v) + '</b><small>元</small>' + (sub ? '<em>' + sub + '</em>' : '') + '</div>'; }

  /* ---------- 兼職薪資單 ---------- */
  function dayPlain(d) { // 兼職看得懂的一句話
    if (d.status !== 'ok') return PT.STATUS[d.status].label + '：' + d.reason + '。' + (d.status === 'missing' ? S.backpayNote : '');
    var s = '上班 ' + PT.fmtDur(d.normalMin + d.otMin);
    if (d.restMin) s += '（已扣休息 ' + PT.fmtDur(d.restMin) + (d.lateMin ? '、遲到 ' + d.lateMin + ' 分' : '') + '）';
    else if (d.lateMin) s += '（已扣遲到 ' + d.lateMin + ' 分）';
    if (d.otMin) s += '，其中加班 ' + PT.fmtDur(d.otMin);
    if (d.holiday) s += '，' + d.holiday + '薪資 ×' + S.holidayMult;
    if (d.support) s += '，支援 ' + d.support + ' 專案';
    return s;
  }
  function slipHTML(p, nav, inlineTools) {
    var t = p.t;
    var h = '<article class="slip detail">';
    h += '<div class="slip-head"><div><p class="slip-kind">薪資單</p><h2>' + esc(p.name) + '　<small>' + esc(p.eid) + '・' + esc(p.home) + '專案</small></h2><p class="muted">' + monthLabel(p.month) + '</p></div>';
    if (nav) h += '<div class="screen-only row"><button class="btn ghost" id="prevP" ' + (nav.prev ? '' : 'disabled') + '>← 上一位</button><button class="btn ghost" id="nextP" ' + (nav.next ? '' : 'disabled') + '>下一位 →</button><button class="btn ghost" id="printSimple">列印薪資單</button><button class="btn ghost" id="closeModal">關閉</button></div>';
    h += '</div>';
    h += payBox(p) + (inlineTools || '') + closedNote(p) + attStrip(p);
    if (nav) h += '<div class="screen-only">' + extrasEditor(p) + '</div>';
    var rulesHtml = '<div class="rules2"><div><h3>計薪時段表（A～D 專案）</h3>' + rateTable(p) + '</div><div><h3>其他規則</h3><ul class="small-list">' +
      '<li><b>休息</b>：' + restTierText() + '。休息時間不計薪資與津貼。</li>' +
      '<li><b>遲到</b>：晚幾分鐘扣幾分鐘（秒數不算），遲到不扣津貼。</li>' +
      '<li><b>加班</b>：一天超過 8 小時的部分；前 2 小時 ×' + S.ot1 + '，之後 ×' + S.ot2 + '。加班時薪 = 時段時薪 + 當月平均每小時津貼' + (t.otMin ? '（本月 ' + p.aph + ' 元 = 津貼 ' + money(p.allowTotal) + ' ÷ ' + PT.fmtDur(p.normalTotal) + '，進位）' : '') + '。</li>' +
      '<li><b>國定假日</b>：薪資 ×' + S.holidayMult + '，津貼不加倍；超過 8 小時以加班時薪 ×' + S.otHolidayMult + '。</li>' +
      '<li><b>進位</b>：薪資、加班費無條件進位到元。晚走未備註不算加班。</li></ul></div></div>';
    h += nav || inlineTools ? innerFold('slip-rules', '計薪規則（時段表、休息、加班、國定假日）', rulesHtml, false) : rulesHtml;
    h += '<h3 class="pb">每日明細</h3><div class="tbl-wrap"><table class="days rtable"><thead><tr><th>日期</th><th>班表</th><th>打卡</th><th class="num">扣休息</th><th class="num">扣遲到</th><th class="num">計薪工時</th><th class="num">加班</th><th class="num">薪資</th><th class="num">津貼</th><th class="num">加班費</th><th class="num">小計</th></tr></thead><tbody>';
    p.days.forEach(function (d) {
      var ok = d.status === 'ok';
      h += '<tr class="xrow' + (ok ? '' : ' holdrow') + '" data-date="' + d.date + '" title="計算明細">' + td('日期', '<span class="xarr" aria-hidden="true">▸</span>' + shortDate(d.date) + '（' + d.wk + '）' + (d.holiday ? '<br><span class="tag">' + esc(d.holiday) + '</span>' : '') + (d.support ? '<br><span class="tag">支援' + d.support + '</span>' : ''), 'nowrap') +
        td('班表', esc(shiftText(d.raw)), 'raw') + td('打卡', (d.punchIn != null ? PT.secText(d.punchIn, d.date) : '—') + '<br>' + (d.punchOut != null ? PT.secText(d.punchOut, d.date) : '—') + (isFix(DB.punch[d.eid + '|' + d.date]) ? ' <span class="tag">補登</span>' : ''), 'nowrap small');
      if (ok) h += td('扣休息', d.restMin ? PT.fmtDur(d.restMin) : '—', 'num') + td('扣遲到', d.lateMin ? d.lateMin + '分' : '—', 'num') + td('計薪工時', PT.fmtDur(d.normalMin), 'num') + td('加班', d.otMin ? PT.fmtDur(d.otMin) : '—', 'num') + td('薪資', money(d.wage), 'num') + td('津貼', d.allowance ? money(d.allowance) : '—', 'num') + td('加班費', d.otPay ? money(d.otPay) : '—', 'num') + td('小計', money(d.wage + d.allowance + d.otPay), 'num strong') + '</tr>';
      else h += '<td colspan="8" data-label="說明">' + (d.status === 'missing' ? '<span class="st-hold">' + esc(d.missType || d.reason) + '</span>' : '<span class="st-hold">' + PT.STATUS[d.status].label + '</span> <span class="muted">' + esc(d.reason) + '</span>') + '</td></tr>';
      h += '<tr class="exp screen-only"><td colspan="11"><b>計算明細</b><ul>' + PT.explainShort(d, S).map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul></td></tr>';
    });
    h += '</tbody><tfoot><tr>' + td('', '合計', '') + '<td class="m-hide"></td><td class="m-hide"></td>' + td('扣休息', PT.fmtDur(t.restMin), 'num') + td('扣遲到', t.lateMin + '分', 'num') + td('計薪工時', PT.fmtDur(t.normalMin), 'num') + td('加班', PT.fmtDur(t.otMin), 'num') + td('薪資', money(t.wage), 'num') + td('津貼', money(t.allowance), 'num') + td('加班費', money(t.otPay), 'num') + td('小計', money(t.total), 'num strong') + '</tr></tfoot></table></div>';
    h += '<p class="muted small">如對薪資有疑問，請洽薪資承辦。本明細依班表與打卡紀錄計算，原始資料未經修改。</p>';
    h += '<section class="print-only appendix"><h3>附頁：每日計算明細（' + esc(p.name) + '　' + monthLabel(p.month) + '）</h3>' +
      p.days.map(function (d) { return '<div class="ap-day"><b>' + shortDate(d.date) + '（' + d.wk + '）' + esc(shiftText(d.raw)) + (d.holiday ? '　' + esc(d.holiday) : '') + (d.support ? '　支援' + d.support : '') + '</b><ul>' + PT.explainShort(d, S).map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul></div>'; }).join('') + '</section>';
    return h + '</article>';
  }
  function personList() { return UI.month === '全部' ? [] : filteredPeople(); }
  function personModal(eid, month, focusDate) {
    if (!need('pay', '查看個人薪資')) return;
    month = month || UI.month;
    if (month === '全部') return personAllModal(eid);
    var p = R.people.find(function (x) { return x.eid === eid && x.month === month; });
    if (!p) return;
    // 上一位／下一位：看的就是上方選的月份時沿用名單篩選；從別的月份點進來時，用那個月份的全部人員（不改動上方共用月份）
    var list = month === UI.month ? personList() : R.people.filter(function (x) { return x.month === month; }).sort(function (a, b) { return a.eid < b.eid ? -1 : 1; });
    var i = list.findIndex(function (x) { return x.eid === eid; });
    var scroll = $('#modalBody').scrollTop;
    openModal(slipHTML(p, { prev: i > 0 ? list[i - 1] : null, next: i >= 0 && i < list.length - 1 ? list[i + 1] : null }), 'drawer');
    if (personModal._keep) { $('#modalBody').scrollTop = scroll; personModal._keep = false; }
    if (focusDate) {
      var body = $('#modalBody'), row = body.querySelector('tr[data-date="' + focusDate + '"]');
      if (row) {
        row.classList.add('focusday');
        if (row.nextElementSibling && row.nextElementSibling.classList.contains('exp')) { row.nextElementSibling.classList.add('open'); row.classList.add('open'); }
        var headerHeight = body.querySelector('.slip-head').offsetHeight;
        var rowTop = row.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop;
        var visibleHeight = body.clientHeight - headerHeight;
        body.scrollTop = rowTop - headerHeight - Math.max(12, visibleHeight / 3);
      }
    }
    $('#printSimple').onclick = function () { withFixCheck(month, [p.eid], function () { PROG[month] = PROG[month] || {}; PROG[month].slips = Date.now(); markDirty(); printHTML(simpleSlipHTML(p)); }); };
    $('#closeModal').onclick = function () { closeModal(); render(); };
    $('#prevP').onclick = function () { if (i > 0) personModal(list[i - 1].eid, month); };
    $('#nextP').onclick = function () { if (i < list.length - 1) personModal(list[i + 1].eid, month); };
    var form = $('#exForm'), toggle = $('#exToggle');
    if (toggle) toggle.onclick = function () {
      form.hidden = !form.hidden;
      toggle.setAttribute('aria-expanded', String(!form.hidden));
      toggle.textContent = form.hidden ? '新增項目' : '取消新增';
      if (!form.hidden) $('#exName').focus();
    };
    if (form) form.onsubmit = function (event) {
      event.preventDefault();
      if (!need('edit', '新增加扣項')) return;
      var b = $('#exAdd'), amt = Math.round(parseFloat($('#exAmt').value)), nm = $('#exName').value.trim();
      if (!nm) { toast('請輸入項目名稱'); $('#exName').focus(); return; }
      if (!(amt > 0)) { toast('請輸入大於 0 的金額'); $('#exAmt').focus(); return; }
      DB.extras.push({ id: 'x' + (++extrasSeq), month: b.dataset.month, eid: b.dataset.eid, name: b.dataset.name, type: $('#exType').value, name2: nm, amount: amt, note: $('#exNote').value.trim(), src: '手動' });
      logOnly('新增加扣項', b.dataset.eid + ' ' + monthLabel(b.dataset.month) + '：' + ($('#exType').value === 'add' ? '加項 ' : '扣項 ') + nm + ' ' + money(amt) + ' 元', $('#exType').value === 'add' ? amt : -amt);
      personModal._keep = true; personModal(eid, month); toast('已新增「' + nm + '」');
    };
    $$('#modal [data-exdel]').forEach(function (b) { b.onclick = function () { var x0 = DB.extras.find(function (x) { return x.id === b.dataset.exdel; }); DB.extras = DB.extras.filter(function (x) { return x.id !== b.dataset.exdel; }); if (x0) logOnly('刪除加扣項', x0.eid + ' ' + monthLabel(x0.month) + '：' + x0.name2 + ' ' + money(x0.amount) + ' 元', x0.type === 'add' ? -x0.amount : x0.amount); personModal._keep = true; personModal(eid, month); toast('已刪除'); }; });
  }
  function personAllModal(eid) {
    var ms = R.people.filter(function (x) { return x.eid === eid; });
    if (!ms.length) return;
    var h = '<div><div class="slip-head"><div><h2>' + esc(ms[0].name) + '　<small>' + esc(eid) + '・' + esc(ms[0].home) + '專案</small></h2><p class="muted">各月份合計</p></div><div class="row"><button class="btn ghost" id="closeModal">關閉</button></div></div>' +
      '<div class="tbl-wrap"><table class="rtable"><thead><tr><th>月份</th><th class="num">計薪天數</th><th class="num">正常工時</th><th class="num">加班</th><th class="num">薪資</th><th class="num">津貼</th><th class="num">加班費</th><th class="num">合計</th><th>待處理</th><th></th></tr></thead><tbody>' +
      ms.map(function (p) { var t = p.t; return '<tr>' + td('月份', monthLabel(p.month), 'nowrap') + td('計薪天數', t.paidDays, 'num') + td('正常工時', hm(t.normalMin), 'num') + td('加班', hm(t.otMin), 'num') + td('薪資', money(t.wage), 'num') + td('津貼', money(t.allowance), 'num') + td('加班費', money(t.otPay), 'num') + td('合計', money(t.total), 'num strong') + td('待處理', t.holdDays ? t.holdDays + ' 天' : '—') + td('', '<button class="btn ghost" data-open-month="' + p.month + '">薪資單</button>') + '</tr>'; }).join('') +
      '</tbody></table></div></div>';
    openModal(h);
    $('#closeModal').onclick = closeModal;
    $$('[data-open-month]').forEach(function (b) { b.onclick = function () { personModal(eid, b.dataset.openMonth); }; });
  }
  function printHTML(html) {
    var a = $('#printArea'); a.innerHTML = html;
    document.body.classList.add('printing');
    setTimeout(function () { window.print(); }, 50);
  }
  window.addEventListener('afterprint', function () { document.body.classList.remove('printing'); $('#printArea').innerHTML = ''; });

  function isOpen(key, dflt) { UI.open = UI.open || {}; return key in UI.open ? UI.open[key] : !!dflt; }
  // 可收合的方框：標題列顯示一行摘要，點開才看細節
  function fold(title, summary, body, opt) {
    opt = opt || {}; var key = opt.key || title;
    return '<details class="card fold' + (opt.cls ? ' ' + opt.cls : '') + '" data-fold="' + esc(key) + '"' + (isOpen(key, opt.open) ? ' open' : '') + '><summary><span class="f-title">' + title + '</span><span class="f-sum">' + (summary || '') + '</span><span class="f-chev" aria-hidden="true">▾</span></summary><div class="f-body">' + body + '</div></details>';
  }
  function innerFold(key, title, body, dflt) {
    return '<details class="inner-fold" data-fold="' + esc(key) + '"' + (isOpen(key, dflt) ? ' open' : '') + '><summary>' + title + '</summary><div>' + body + '</div></details>';
  }
  function card(title, body, cls, right) {
    return '<section class="card' + (cls ? ' ' + cls : '') + '">' + (title ? '<div class="card-head"><h2>' + title + '</h2>' + (right || '') + '</div>' : '') + body + '</section>';
  }
  function extrasFor(eid, month) {
    var a = 0, dd = 0, items = [];
    DB.extras.forEach(function (x) {
      if (x.eid === eid && (month === '全部' || x.month === month)) { items.push(x); if (x.type === 'add') a += x.amount; else dd += x.amount; }
    });
    return { add: a, ded: dd, items: items };
  }
  function extrasMonthTotal(month, proj) {
    var t = { add: 0, ded: 0, n: 0 };
    DB.extras.forEach(function (x) {
      if (x.month !== month) return;
      if (proj) { var p = R.people.find(function (q) { return q.eid === x.eid && q.month === month; }); if (!p || p.home !== proj) return; }
      t.n++; if (x.type === 'add') t.add += x.amount; else t.ded += x.amount;
    });
    return t;
  }
  function minWageAt(iso) {
    var r = null;
    (S.minWage || []).slice().sort(function (a, b) { return a.from < b.from ? -1 : 1; }).forEach(function (m) { if (m.from && m.from <= iso) r = m; });
    return r;
  }
  function minWageCheck() {
    var rates = [S.rateNormal]; (S.rateBands || []).forEach(function (b) { rates.push(b.rate); });
    Object.keys(S.supportRates).forEach(function (L) { var c = S.supportRates[L]; if (c.base > 0) rates.push(c.base); (c.bands || []).forEach(function (b) { if (b.rate > 0) rates.push(b.rate); }); });
    var low = Math.min.apply(null, rates);
    var ms = monthsList(), bad = [], ok = [];
    ms.forEach(function (m) {
      var last = m + '-' + pad(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate());
      var mw = minWageAt(last);
      if (mw && low < mw.hourly) bad.push({ m: m, mw: mw }); else if (mw) ok.push({ m: m, mw: mw });
    });
    var lastIso = ms.length ? ms[ms.length - 1] + '-31' : new Date().toISOString().slice(0, 10);
    var up = (S.minWage || []).filter(function (m) { return m.from > lastIso; }).sort(function (a, b) { return a.from < b.from ? -1 : 1; })[0];
    return { low: low, bad: bad, ok: ok, upcoming: up && up.hourly > low ? up : null };
  }
  function minWageCard() {
    var c = minWageCheck(), h = '';
    if (c.bad.length) h += '<p class="alert bad-bg">✕ ' + c.bad.map(function (x) { return (+x.m.slice(5)) + '月'; }).join('、') + '：目前最低的時薪設定 ' + c.low + ' 元，<b>低於當時每小時最低工資 ' + c.bad[0].mw.hourly + ' 元</b>。請到「規則設定」確認時薪。</p>';
    if (c.ok.length) h += '<p class="alert good-bg">✓ ' + c.ok.map(function (x) { return (+x.m.slice(5)) + '月'; }).join('、') + '：時薪最低 ' + c.low + ' 元，符合當時每小時最低工資 ' + c.ok[0].mw.hourly + ' 元。</p>';
    if (c.upcoming) h += '<p class="alert warn-bg">' + ico('alert') + ' ' + c.upcoming.from.replace(/-/g, '/') + ' 起每小時最低工資為 <b>' + c.upcoming.hourly + ' 元</b>' + (c.upcoming.note ? '（' + esc(c.upcoming.note) + '）' : '') + '，目前時薪設定 ' + c.low + ' 元，屆時請到「規則設定」調整時薪。</p>';
    h += '<p class="muted small">最低工資表內建於系統，可在「規則設定」更新。<a href="https://www.mol.gov.tw/1607/28690/87756/87780/87783/lpsimplelist" target="_blank" rel="noopener noreferrer">查勞動部「歷年最低工資」公告 ↗</a>（只開啟網頁，不會傳送任何資料）</p>';
    return fold('最低時薪檢查', c.bad.length ? '<span class="tag warn">時薪低於最低工資</span>' : (c.upcoming ? '✓ 目前符合；' + ico('alert') + ' ' + c.upcoming.from.replace(/-/g, '/') + ' 起最低 ' + c.upcoming.hourly + ' 元' : '✓ 符合'), h, { open: c.bad.length > 0 });
  }
  function extrasListCard() {
    var items = DB.extras.filter(function (x) { return x.month === UI.month; });
    var body = '<p class="muted">獎金、勞保費、健保費等不是每月固定的項目，請在<b>個人薪資單</b>裡按「新增」。這些項目<b>不會</b>改變薪資、津貼、加班費的計算，也不算入逐字稿定義的人力成本。</p>' +
      '<p class="alert warn-bg">未建立資料檔時，手動輸入的項目關閉網頁後會清除，請先匯出 Excel。</p>';
    if (items.length) {
      body += '<div class="tbl-wrap"><table class="rtable"><thead><tr><th>員編</th><th>姓名</th><th>類別</th><th>項目</th><th class="num">金額</th><th>備註</th><th></th></tr></thead><tbody>' +
        items.map(function (x) { return '<tr>' + td('員編', esc(x.eid)) + td('姓名', esc(mask(x.name))) + td('類別', x.type === 'add' ? '<span class="tag good">加項</span>' : '<span class="tag warn">扣項</span>') + td('項目', esc(x.name2)) + td('金額', money(x.amount), 'num') + td('備註', esc(x.note || '')) + td('', '<button class="btn ghost sm" data-exdel="' + x.id + '">刪除</button>') + '</tr>'; }).join('') + '</tbody></table></div>';
    } else body += '<p class="muted">本月無其他加扣項。</p>';
    return fold('其他加扣項（手動輸入）', items.length ? items.length + ' 筆' : '無', body);
  }
  function rateTable(p) {
    var sups = {}; if (p) p.days.forEach(function (d) { if (d.support) sups[d.support] = 1; });
    var h = '<table class="rate-tbl"><thead><tr><th>時段</th><th class="num">時薪</th></tr></thead><tbody>' +
      (S.rateBands || []).map(function (b) { return '<tr><td>' + PT.bandLabel(b) + '</td><td class="num">' + b.rate + ' 元</td></tr>'; }).join('') +
      '<tr><td>其他時段</td><td class="num">' + S.rateNormal + ' 元</td></tr></tbody></table>' +
      '<table class="rate-tbl"><thead><tr><th>晚班津貼時段</th><th class="num">每小時</th></tr></thead><tbody>' +
      (S.allowBands || []).map(function (b) { return '<tr><td>' + PT.bandLabel(b) + '</td><td class="num">' + b.amt + ' 元</td></tr>'; }).join('') + '<tr><td>其他時段</td><td class="num">—</td></tr></tbody></table>';
    Object.keys(sups).forEach(function (L) { if (S.supportRates[L]) h += '<p class="small">支援 ' + L + ' 專案當日時薪：' + PT.rateText(S, L) + '（津貼相同）。</p>'; });
    return h;
  }
  function payBox(p) {
    var t = p.t, ex = extrasFor(p.eid, p.month), adds = ex.items.filter(function (x) { return x.type === 'add'; }), deds = ex.items.filter(function (x) { return x.type === 'ded'; });
    var gross = t.total + ex.add, net = gross - ex.ded, ok = p.days.filter(function (d) { return d.status === 'ok'; });
    // 薪資：每個時薪分開（國定假日、支援專案另列）
    var W = {}, wk = [];
    ok.forEach(function (d) { (d.wageLines || []).forEach(function (w) {
      var k = (d.support ? '支援' + d.support + ' ' : '') + w.rate + (w.mult > 1 ? '|h' : ''); if (!W[k]) { W[k] = { rate: w.rate, sup: d.support, hol: w.mult > 1, mult: w.mult, min: 0, amt: 0 }; wk.push(k); }
      W[k].min += w.min; W[k].amt += w.amount; }); });
    wk.sort(function (a, b) { var x = W[a], y = W[b]; return (x.hol - y.hol) || ((x.sup ? 1 : 0) - (y.sup ? 1 : 0)) || (x.rate - y.rate); });
    // 津貼：照班表時段
    var A = {}, ak = [];
    ok.forEach(function (d) { (d.allowLines || []).forEach(function (a) { if (!A[a.band]) { A[a.band] = { per: a.per, min: 0 }; ak.push(a.band); } A[a.band].min += a.min; }); });
    // 加班：照倍率
    var O = {}, ok2 = [];
    ok.forEach(function (d) { (d.otLines || []).forEach(function (o) { var k = o.tier; if (!O[k]) { O[k] = { mult: o.mult, min: 0 }; ok2.push(k); } O[k].min += o.min; }); });
    var row = function (l, v, cls, note) { return '<tr class="' + (cls || '') + '"><td>' + l + (note ? '<small>' + note + '</small>' : '') + '</td><td class="num">' + (v == null ? '' : money(v)) + '</td></tr>'; };
    var h = '<div class="paybox2"><p class="pb-netline"><span>實發</span><b>' + money(net) + ' 元</b><span class="muted">＝ 應發 ' + money(gross) + (ex.ded ? ' − 扣項 ' + money(ex.ded) : '') + '</span></p><table class="pb-lines"><tbody>';
    h += row('薪資', t.wage, 'grp', '計薪工時 ' + PT.fmtDur(t.normalMin));
    wk.forEach(function (k) { var w = W[k]; h += row((w.hol ? '國定假日 ' : '') + (w.sup ? '支援' + w.sup + '專案 ' : '') + w.rate + ' 元 × ' + hm(w.min) + (w.hol ? ' × ' + w.mult : ''), w.amt, 'sub'); });
    h += row('晚班津貼', t.allowance, 'grp', '照班表時段，休息不算、遲到不扣');
    if (ak.length) ak.forEach(function (k) { var a = A[k]; h += row(esc(k) + '　每小時 ' + a.per + ' 元 × ' + hm(a.min), a.min * a.per / 60, 'sub'); });
    else h += row('無晚班時段', null, 'sub muted');
    h += row('加班費', t.otPay, 'grp', t.otMin ? '加班時薪＝時段時薪＋本月平均每小時津貼 ' + p.aph + ' 元' : '');
    if (ok2.length) ok2.forEach(function (k) { var o = O[k]; h += row(k + ' × ' + o.mult + '　' + hm(o.min), null, 'sub'); });
    else h += row('沒有加班', null, 'sub muted');
    adds.forEach(function (x) { h += row(esc(x.name2), x.amount, 'grp', esc(x.note || '')); });
    h += row('應發合計', gross, 'sum');
    if (deds.length) { deds.forEach(function (x) { h += row('扣：' + esc(x.name2), -x.amount, 'grp', esc(x.note || '')); }); h += row('實發', net, 'sum'); }
    return h + '</tbody></table></div>';
  }
  function attStrip(p) {
    var t = p.t;
    var lateCount = p.days.filter(function (d) { return d.status === 'ok' && d.lateMin; }).length;
    var holidayCount = p.days.filter(function (d) { return d.status === 'ok' && d.holiday; }).length;
    var metrics = [['出勤', t.paidDays + ' 天'], ['正常計薪工時', PT.fmtDur(t.normalMin)]];
    if (t.otMin) metrics.push(['加班', PT.fmtDur(t.otMin)]);
    if (lateCount) metrics.push(['遲到', lateCount + ' 次，共 ' + t.lateMin + ' 分']);
    if (holidayCount) metrics.push(['國定假日出勤', holidayCount + ' 天']);
    return '<dl class="attendance-summary">' + metrics.map(function (item) {
      return '<div><dt>' + item[0] + '</dt><dd>' + item[1] + '</dd></div>';
    }).join('') + '</dl>' + (t.holdDays ? '<p class="attendance-hold"><b>暫不計薪 ' + t.holdDays + ' 天</b>　' +
      p.days.filter(function (d) { return PT.STATUS[d.status].kind === 'hold'; }).map(function (d) {
        return shortDate(d.date) + ' ' + esc(d.missType || PT.STATUS[d.status].label);
      }).join('、') + '</p>' + (S.backpayNote ? '<p class="muted small">' + esc(S.backpayNote) + '</p>' : '') : '');
  }
  // 發給兼職同仁的薪資單：只列各項目金額與實發（勞基法施行細則第 14 條之 1 要求的項目），不列每日計算
  function simplePayBox(p) {
    var t = p.t, ex = extrasFor(p.eid, p.month), gross = t.total + ex.add, net = gross - ex.ded;
    var row = function (l, v, cls, note) { return '<tr class="' + (cls || '') + '"><td>' + l + (note ? '<small>' + note + '</small>' : '') + '</td><td class="num">' + money(v) + ' 元</td></tr>'; };
    var h = '<table class="pay-simple"><tbody>';
    h += row('薪資', t.wage, '', '計薪工時 ' + PT.fmtDur(t.normalMin));
    h += row('晚班津貼', t.allowance);
    h += row('加班費', t.otPay, '', t.otMin ? '加班 ' + PT.fmtDur(t.otMin) : '');
    ex.items.filter(function (x) { return x.type === 'add'; }).forEach(function (x) { h += row(esc(x.name2), x.amount, '', esc(x.note || '')); });
    h += row('應發合計', gross, 'sum');
    ex.items.filter(function (x) { return x.type === 'ded'; }).forEach(function (x) { h += row('扣：' + esc(x.name2), -x.amount, '', esc(x.note || '')); });
    h += row('實發金額', net, 'net');
    return h + '</tbody></table>';
  }
  function simpleSlipHTML(p) {
    var h = '<article class="slip simple"><div class="slip-head"><div><p class="slip-kind">薪資單</p><h2>' + esc(p.name) + '　<small>' + esc(p.eid) + '・' + esc(p.home) + '專案</small></h2><p class="muted">' + monthLabel(p.month) + '</p></div></div>';
    h += simplePayBox(p) + closedNote(p) + attStrip(p);
    h += '<p class="muted small">對金額有疑問，請洽薪資承辦。</p></article>';
    return h;
  }
  function extrasEditor(p) {
    var ex = extrasFor(p.eid, p.month), editable = can('edit');
    var h = '<section class="adjustments"><div class="adjustments-head"><h3>加扣項</h3>' +
      (editable ? '<button class="btn ghost sm" id="exToggle" aria-expanded="false" aria-controls="exForm">新增項目</button>' : '') + '</div>';
    h += ex.items.length ? '<div class="tbl-wrap"><table class="rtable"><thead><tr><th>類別</th><th>項目</th><th class="num">金額（元）</th><th>備註</th>' +
      (editable ? '<th>操作</th>' : '') + '</tr></thead><tbody>' + ex.items.map(function (x) {
        return '<tr>' + td('類別', x.type === 'add' ? '加項' : '扣項') + td('項目', esc(x.name2)) +
          td('金額（元）', money(x.amount), 'num') + td('備註', esc(x.note || '—')) +
          (editable ? td('操作', '<button class="link" data-exdel="' + esc(x.id) + '">刪除</button>') : '') + '</tr>';
      }).join('') + '</tbody></table></div>' : '<p class="muted small">無加扣項。</p>';
    if (!editable) return h + '</section>';
    h += '<form id="exForm" hidden><div class="exform"><label>類別<select id="exType"><option value="add">加項</option><option value="ded">扣項</option></select></label>' +
      '<label>項目名稱<input type="text" id="exName" list="exNames" required></label><datalist id="exNames">' +
      ['節慶獎金', '全勤獎金', '績效獎金', '勞保費（自付）', '健保費（自付）', '勞退自提', '所得稅扣繳'].map(function (name) {
        return '<option value="' + name + '">';
      }).join('') + '</datalist>' +
      '<label>金額（元）<input id="exAmt" type="number" min="1" step="1" inputmode="numeric" required></label>' +
      '<label>備註（選填）<input type="text" id="exNote"></label>' +
      '<button class="btn" id="exAdd" type="submit" data-eid="' + esc(p.eid) + '" data-name="' + esc(p.name) + '" data-month="' + p.month + '">新增</button></div>' +
      (!FILE.key ? '<p class="muted small">尚未連結薪資資料檔。關閉頁面前，請建立資料檔或匯出 Excel。</p>' : '') + '</form></section>';
    return h;
  }

  /* ---------- 第10版：側欄、重點數字、個人明細、每日明細總表、成本組成圖 ---------- */
  // 原本的左側欄改成右上角「設定」選單（規則、國定假日、變更紀錄、說明、顯示姓名）
  function renderSide() {
    var a = $('#setMenu'); if (!a) return;
    var old = a.querySelector('details'), wasOpen = old && old.open;
    var items = [['rules', 'settings', '規則設定'], ['hol', 'home', '國定假日'], ['log', 'history', '變更紀錄'], ['help', 'help', '使用說明']];
    a.innerHTML = '<details class="filemenu"' + (wasOpen ? ' open' : '') + '><summary class="chip off">' + ico('settings') + ' 設定 ▾</summary><div class="fm-panel menu-list">' +
      items.map(function (x) { return '<button class="side-link' + (UI.tab === x[0] ? ' on' : '') + '" data-act="' + x[0] + '">' + ico(x[1]) + ' ' + x[2] + '</button>'; }).join('') +
      '<label class="chk side-chk"><input type="checkbox" id="nameToggle"' + (UI.showNames ? ' checked' : '') + '> 顯示完整姓名</label></div></details>';
    var acts = { hol: function () { UI.rulesSec = '國定假日'; go('rules'); }, rules: function () { go('rules'); }, log: function () { go('log'); }, help: function () { go('help'); } };
    a.querySelectorAll('[data-act]').forEach(function (b) { b.onclick = function () { a.querySelector('details').open = false; acts[b.dataset.act](); }; });
    var nt = $('#nameToggle'); if (nt) nt.onchange = function () { UI.showNames = nt.checked; render(); };
  }
  // 全域搜尋：輸入員編或姓名，直接打開那個人的薪資單（看的是上方選的月份）
  function renderSearch() {
    var box = $('#gsearch'); if (!box) return;
    box.hidden = !(R && R.days.length && can('pay'));
    if (renderSearch.bound) return; renderSearch.bound = true;
    var inp = box.querySelector('input'), res = box.querySelector('.gs-res');
    var find = function () {
      var q = inp.value.trim(); if (!q || !R) return [];
      var seen = {}, out = [];
      R.people.forEach(function (p) { if (seen[p.eid]) return; if (p.eid.toUpperCase().indexOf(q.toUpperCase()) >= 0 || (p.name || '').indexOf(q) >= 0) { seen[p.eid] = 1; out.push(p); } });
      return out.sort(function (a, b) { return a.eid < b.eid ? -1 : 1; }).slice(0, 8);
    };
    var open = function (eid) { res.hidden = true; inp.value = ''; inp.blur(); personModal(eid, UI.month === '全部' ? '全部' : curMonth()); };
    inp.oninput = function () {
      var l = find(); res.hidden = !inp.value.trim();
      res.innerHTML = l.length ? l.map(function (p) { return '<button type="button" class="side-link" data-gs="' + esc(p.eid) + '">' + esc(p.eid) + ' ' + esc(mask(p.name)) + ' <span class="muted small">' + esc(p.home) + '專案</span></button>'; }).join('') : '<p class="muted small" style="margin:6px 10px">找不到符合的同仁</p>';
      res.querySelectorAll('[data-gs]').forEach(function (b) { b.onclick = function () { open(b.dataset.gs); }; });
    };
    inp.onkeydown = function (e) { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter') { var l = find(); if (l.length) open(l[0].eid); } else if (e.key === 'Escape') { inp.value = ''; res.hidden = true; inp.blur(); } };
    document.addEventListener('click', function (e) { if (!box.contains(e.target)) res.hidden = true; });
  }
  // 上方工具列：月份、匯出、顯示姓名（資料檔狀態在 renderChip）
  function renderKpi() {
    var has = R && R.days.length, k = $('#topMonth');
    if (k) k.innerHTML = has ? '<span class="tb-lab">月份</span>' + monthButtons(UI.month, true) : '';
    var eb = $('#exportBtn'); if (eb) eb.hidden = !has || !can('export');
    var nt = $('#nameToggle'); if (nt) { nt.checked = !!UI.showNames; nt.closest('label').hidden = !tabOK('pay'); }
    var ni = $('#navImp'); if (ni) ni.textContent = DB.imports.length ? '✓' : '';
  }
  function statsRow(total, monthlyCosts) {
    var all = UI.month === '全部';
    var comparison = '';
    if (!all) {
      var month = UI.month.split('-').map(Number);
      var previousMonth = new Date(Date.UTC(month[0], month[1] - 2, 1)).toISOString().slice(0, 7);
      var previousCost = monthlyCosts[previousMonth];
      if (previousCost > 0) {
        var difference = Math.round(pct(total - previousCost, previousCost) * 10) / 10;
        comparison = difference ? '比上月' + (difference > 0 ? '多 ' : '少 ') + Math.abs(difference).toFixed(1) + '%' : '與上月持平';
      }
    }
    var ppl = {}; R.people.forEach(function (p) { if (p.t.paidDays && (all || p.month === UI.month)) ppl[p.eid] = 1; });
    var pd = pending().filter(inMonth), miss = pd.filter(function (d) { return d.status === 'missing'; }).length, abn = pd.filter(function (d) { return ['early', 'badcell', 'rule', 'badpunch', 'dup'].indexOf(d.status) >= 0; }).length;
    var st = function (label, val, go, cls, sub, change) {
      return '<button class="stat' + (cls ? ' ' + cls : '') + '" data-goto="' + go + '"><span>' + label + '</span><b>' + val + '</b>' +
        (change ? '<small class="stat-change">' + change + '</small>' : '') + (sub ? '<small>' + sub + '</small>' : '') + '</button>';
    };
    var holdN = pd.filter(function (d) { return PT.STATUS[d.status].kind === 'hold'; }).length;
    return '<div class="stats">' + st('人力成本', money(total) + ' 元', 'boss', 'stat-primary', holdN ? '不含待處理 ' + holdN + ' 天' : '', comparison) +
      st('計薪人數', Object.keys(ppl).length + ' 人', 'pay') + st('待補登', miss + ' 筆', 'pending', miss ? 'warn' : 'stat-zero') +
      st('其他異常', abn + ' 筆', 'pending', abn ? 'warn' : 'stat-zero') + '</div>';
  }

  /* 個人薪資明細：選月份、選員工，直接在頁面上看 */
  function viewPerson() {
    var ms = monthsList(), m = UI.month === '全部' || ms.indexOf(UI.month) < 0 ? ms[ms.length - 1] : UI.month;
    var plist = R.people.filter(function (p) { return p.month === m && (UI.proj === '全部' || p.home === UI.proj); }).sort(function (a, b) { return a.eid < b.eid ? -1 : 1; });
    if (!plist.length) return card('', '<p class="muted">本月無資料。</p>');
    var p = plist.find(function (x) { return x.eid === UI.personEid; }) || plist[0]; UI.personEid = p.eid;
    var t = p.t, ex = extrasFor(p.eid, m), i = plist.indexOf(p);
    var h = card('', '<div class="toolbar"><label>員工 <select data-filtersel="personEid" class="wide-sel">' + plist.map(function (x) { return '<option value="' + esc(x.eid) + '"' + (x === p ? ' selected' : '') + '>' + esc(x.eid) + ' ' + esc(mask(x.name)) + '（' + esc(x.home) + '專案）' + (x.t.holdDays ? '・有待處理' : '') + '</option>'; }).join('') + '</select></label>' +
      '<button class="btn ghost sm" data-pp="prev"' + (i > 0 ? '' : ' disabled') + '>← 上一位</button><button class="btn ghost sm" data-pp="next"' + (i < plist.length - 1 ? '' : ' disabled') + '>下一位 →</button></div>', 'slim');
    h += '<section class="card"><div class="tiles small">' + miniTile('實發合計', t.total + ex.add - ex.ded, true) + miniTile('薪資', t.wage) + miniTile('津貼', t.allowance) + miniTile('加班費', t.otPay) +
      '<div class="mtile"><span>正常工時／加班</span><b>' + hm(t.normalMin) + '</b><small>／' + hm(t.otMin) + '</small></div></div>' +
      '<p class="muted small">遲到 ' + t.lateMin + ' 分｜休息扣除 ' + hm(t.restMin) + '｜國定假日工時 ' + hm(t.holidayMin) + '｜待處理 ' + t.holdDays + ' 天' + (ex.add || ex.ded ? '｜其他加項 ' + money(ex.add) + '、扣項 ' + money(ex.ded) : '') + '</p>' +
      '<div class="row"><button class="btn" data-pp="simple">列印薪資單</button><button class="btn ghost" data-pp="modal">＋ 加扣項／薪資單視窗</button></div></section>';
    h += '<section class="card">' + slipHTML(p) + '</section>';
    return h;
  }
  function payViewToggle() {
    return '<div class="seg" role="group" aria-label="檢視方式"><button data-payview="list" class="' + (UI.payView !== 'person' ? 'on' : '') + '">' + ico('users') + ' 全部人員</button><button data-payview="person" class="' + (UI.payView === 'person' ? 'on' : '') + '">' + ico('user') + ' 個人薪資明細</button></div>';
  }

  /* 每日明細總表：所有人、所有天，一張表篩選 */
  function viewDaily() {
    var ms = monthsList();
    UI.dMonths = UI.dMonths || {}; var anySel = ms.some(function (m) { return UI.dMonths[m]; });
    var dq = (UI.dQ || '').trim().toUpperCase(), st = UI.dSt || '', dp = UI.dProj || '';
    var list = R.days.filter(function (d) {
      if (!inMonth(d)) return false;
      if (dp && (d.status === 'ok' ? d.costProj : d.home) !== dp) return false;
      if (st === 'ok' && d.status !== 'ok') return false;
      if (st === 'hold' && PT.STATUS[d.status].kind !== 'hold') return false;
      if (st === 'info' && PT.STATUS[d.status].kind !== 'info') return false;
      if (st === 'ot' && !(d.status === 'ok' && d.otMin)) return false;
      if (st === 'late' && !(d.status === 'ok' && d.lateMin)) return false;
      if (st === 'hol' && !(d.status === 'ok' && d.holiday)) return false;
      if (dq && d.eid.toUpperCase().indexOf(dq) < 0 && (d.name || '').indexOf(UI.dQ.trim()) < 0) return false;
      return true;
    }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.eid < b.eid ? -1 : 1; });
    UI.dList = list;
    var per = window.innerWidth <= 640 ? 30 : 100, pages = Math.max(1, Math.ceil(list.length / per)), pg = Math.min(UI.dPage || 0, pages - 1);
    var sum = { w: 0, a: 0, o: 0 }; list.forEach(function (d) { if (d.status === 'ok') { sum.w += d.wage; sum.a += d.allowance; sum.o += d.otPay; } });
    var h = card('', 
      '<div class="toolbar"><label>成本歸屬專案 <select data-filtersel="dProj"><option value="">全部</option>' + costProjList().map(function (p) { return '<option' + (dp === p ? ' selected' : '') + ' value="' + p + '">' + p + '專案</option>'; }).join('') + '</select></label>' +
      '<label>狀態 <select data-filtersel="dSt">' + [['', '全部'], ['ok', '已計薪'], ['hold', '待處理（暫不計薪）'], ['info', '參考（有打卡沒排班）'], ['ot', '有加班'], ['late', '有遲到'], ['hol', '國定假日']].map(function (x) { return '<option value="' + x[0] + '"' + (st === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></label>' +
      '<input type="search" id="dq" data-search="dQ" placeholder="搜尋員編或姓名" value="' + esc(UI.dQ || '') + '"></div>' +
      '<div class="row"><button class="btn ghost" id="dExport">匯出這份清單</button><label class="chk"><input type="checkbox" id="showXd"' + (UI.showXd ? ' checked' : '') + '> 顯示更多欄位</label></div>', 'slim');
    var rows = list.slice(pg * per, pg * per + per);
    var body = '<p class="row"><b>' + list.length.toLocaleString('zh-TW') + ' 筆</b><span class="muted">薪資 ' + money(sum.w) + '｜津貼 ' + money(sum.a) + '｜加班費 ' + money(sum.o) + '｜合計 ' + money(sum.w + sum.a + sum.o) + ' 元（已計薪的天數）</span></p>' +
      '<div class="tbl-wrap sticky2 tall' + (UI.showXd ? '' : ' hide-x') + '"><table class="rtable daily"><thead><tr><th>日期</th><th class="mx">員編</th><th>姓名</th><th class="xcol">原屬專案</th><th class="mx">專案</th><th class="mx">班表</th><th class="xcol">上班打卡</th><th class="xcol">下班打卡</th><th>狀態</th><th class="num xcol">休息扣</th><th class="num xcol">遲到</th><th class="num mx">正常工時</th><th class="num mx">加班</th><th class="num xcol">薪資</th><th class="num xcol">津貼</th><th class="num xcol">加班費</th><th class="num">小計</th></tr></thead><tbody>' +
      rows.map(function (d) {
        var ok = d.status === 'ok';
        return '<tr class="click' + (ok ? '' : ' holdrow') + '" data-dday="' + esc(d.eid) + '|' + d.date.slice(0, 7) + '|' + d.date + '" tabindex="0">' + td('日期', shortDate(d.date) + '（' + d.wk + '）' + (d.holiday ? ' <span class="dot">假</span>' : ''), 'nowrap') + td('員編', esc(d.eid), 'mx') + td('姓名', esc(mask(d.name)), 'nowrap') + td('原屬專案', esc(d.home), 'xcol') + td('專案', ok ? esc(d.costProj) : esc(d.home), 'mx') +
          td('班表', esc(shiftText(d.raw)), 'raw mx') + td('上班打卡', d.punchIn != null ? PT.secText(d.punchIn, d.date) : '<span class="bad">缺</span>', 'nowrap xcol') + td('下班打卡', d.punchOut != null ? PT.secText(d.punchOut, d.date) : '<span class="bad">缺</span>', 'nowrap xcol') +
          td('狀態', ok ? '正常' : '<span class="tag warn">' + PT.STATUS[d.status].label + '</span>') + td('休息扣', ok && d.restMin ? hm(d.restMin) : '—', 'num xcol') + td('遲到', ok && d.lateMin ? d.lateMin + '分' : '—', 'num xcol') + td('正常工時', ok ? hm(d.normalMin) : '—', 'num mx') + td('加班', ok && d.otMin ? hm(d.otMin) : '—', 'num mx') +
          td('薪資', ok ? money(d.wage) : '—', 'num xcol') + td('津貼', ok && d.allowance ? money(d.allowance) : '—', 'num xcol') + td('加班費', ok && d.otPay ? money(d.otPay) : '—', 'num xcol') + td('小計', ok ? money(d.wage + d.allowance + d.otPay) : '暫不計', 'num strong') + '</tr>';
      }).join('') + '</tbody></table></div>';
    if (pages > 1) body += '<div class="row pager"><button class="btn ghost sm" data-dpage="' + (pg - 1) + '"' + (pg ? '' : ' disabled') + '>← 上一頁</button><span>第 ' + (pg + 1) + ' / ' + pages + ' 頁（每頁 ' + per + ' 筆）</span><button class="btn ghost sm" data-dpage="' + (pg + 1) + '"' + (pg < pages - 1 ? '' : ' disabled') + '>下一頁 →</button></div>';
    return h + card('', body);
  }

  /* 成本組成圖：每個專案、每個月份，薪資／津貼／加班費疊起來 */
  function niceStep(v) { if (!v) return 10000; var raw = v / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; }
  function compChart(ms, ps) {
    var data = [], max = 0;
    ps.forEach(function (p) { ms.forEach(function (m) { var c = getCost(m, p); var v = c ? [c.wage, c.allowance, c.otPay] : [0, 0, 0]; data.push({ p: p, m: m, v: v }); max = Math.max(max, v[0] + v[1] + v[2]); }); });
    if (!max) return '<p class="muted">沒有資料。</p>';
    var W = 860, H = 300, L = 70, B = 56, T = 12, gw = (W - L - 10) / ps.length, bw = Math.min(30, (gw - 20) / ms.length - 4);
    var step = niceStep(max), top = Math.ceil(max / step) * step, y = function (v) { return T + (H - T - B) * (1 - v / top); };
    var cols = ['var(--s1)', 'var(--s3)', 'var(--s2)'], names = ['薪資', '津貼', '加班費'];
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart" role="img" aria-label="各專案每月成本組成">';
    for (var v = 0; v <= top + 1; v += step) svg += '<line x1="' + L + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '" class="grid"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" class="axis" text-anchor="end">' + (Math.round(v / 1000) / 10).toLocaleString('zh-TW') + '萬</text>';
    ps.forEach(function (p, gi) {
      var gx = L + gi * gw + (gw - ms.length * (bw + 4)) / 2;
      ms.forEach(function (m, mi) {
        var d = data[gi * ms.length + mi], x = gx + mi * (bw + 4), acc = 0;
        d.v.forEach(function (val, k) { if (!val) return; var y0 = y(acc), y1 = y(acc + val); acc += val; svg += '<rect x="' + x + '" y="' + y1 + '" width="' + bw + '" height="' + Math.max(0.5, y0 - y1 - (k ? 1 : 0)) + '" fill="' + cols[k] + '"><title>' + p + '專案 ' + monthLabel(m) + '｜' + names[k] + ' ' + money(val) + ' 元</title></rect>'; });
        svg += '<text x="' + (x + bw / 2) + '" y="' + (H - B + 14) + '" class="axis" text-anchor="middle" font-size="11">' + (+m.slice(5)) + '月</text>';
      });
      svg += '<text x="' + (L + gi * gw + gw / 2) + '" y="' + (H - B + 34) + '" class="axis" text-anchor="middle" font-weight="700">' + p + '專案</text>';
    });
    svg += '<line x1="' + L + '" x2="' + W + '" y1="' + y(0) + '" y2="' + y(0) + '" class="base"/></svg>';
    return '<div class="legend">' + names.map(function (n, k) { return '<span><i style="background:' + cols[k] + '"></i>' + n + '</span>'; }).join('') + '<span class="muted small">滑鼠移到長條上可看金額</span></div>' + svg;
  }

  /* ---------- 人力成本 ---------- */
  var COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];
  function getCost(m, p) { var c = R.cost[m + '|' + p]; return c && c.days ? c : null; }
  function trendBars(ms, ps) { // 每個專案一組，各月份橫條＋直接標金額（手機也看得清楚）
    var max = 0; ms.forEach(function (m) { ps.forEach(function (p) { var c = getCost(m, p); if (c && c.total > max) max = c.total; }); });
    var home = projList();
    return '<div class="trend">' + ps.map(function (p, j) {
      return '<div class="tr-proj"><div class="tr-name"><i style="background:' + COLORS[j % 8] + '"></i>' + p + '專案' + (home.indexOf(p) < 0 ? '（支援）' : '') + '</div>' +
        ms.map(function (m, i) {
          var c = getCost(m, p), v = c ? c.total : 0, prev = i ? getCost(ms[i - 1], p) : null;
          return '<div class="tr-row"><span class="tr-m">' + (+m.slice(5)) + '月</span><span class="tr-bar"><b style="width:' + Math.max(v / max * 100, v ? 0.8 : 0) + '%;background:' + COLORS[j % 8] + '"></b></span><span class="tr-v">' + money(v) + '</span><span class="tr-c">' + (prev ? chg(v, prev.total) : '') + '</span></div>';
        }).join('') + '</div>';
    }).join('') + '</div>';
  }
  function viewCost() {
    var ms = monthsList(), ps = costProjList();
    if (ms.length > 6 && UI.costRange !== 'all') ms = ms.slice(-6);
    var h = '<section class="card"><div class="card-head"><h2>各專案每月人力成本（明細）</h2>' + (monthsList().length > 6 ? '<select data-filtersel="costRange" aria-label="月份範圍"><option value="">最近 6 個月</option><option value="all"' + (UI.costRange === 'all' ? ' selected' : '') + '>全部月份</option></select>' : '') + '</div><p class="muted">人力成本＝薪資＋津貼＋加班費；支援其他專案的成本計入被支援專案；不含待處理天數。</p>';
    h += '<h2>總表（元）</h2><div class="tbl-wrap"><table class="rtable"><thead><tr><th>專案</th>' + ms.map(function (m) { return '<th class="num">' + (+m.slice(5)) + ' 月</th>'; }).join('') + '<th class="num">合計</th><th class="num">首月→末月</th></tr></thead><tbody>';
    var colT = {};
    ps.forEach(function (p) {
      var sum = 0;
      h += '<tr>' + td('專案', p + '專案', 'nowrap') + ms.map(function (m) { var c = getCost(m, p), v = c ? c.total : 0; sum += v; colT[m] = (colT[m] || 0) + v; return td((+m.slice(5)) + ' 月', money(v), 'num'); }).join('');
      var a = getCost(ms[0], p), b = getCost(ms[ms.length - 1], p);
      h += td('合計', money(sum), 'num strong') + td('首月→末月', a && b && ms.length > 1 ? chg(b.total, a.total) : '—', 'num') + '</tr>';
    });
    var all = 0; ms.forEach(function (m) { all += colT[m] || 0; });
    h += '</tbody><tfoot><tr>' + td('', '合計', '') + ms.map(function (m) { return td((+m.slice(5)) + ' 月', money(colT[m] || 0), 'num'); }).join('') + td('合計', money(all), 'num strong') + '<td class="m-hide"></td></tr></tfoot></table></div>';
    h += '<h2>明細</h2><div class="tbl-wrap"><table class="rtable"><thead><tr><th>月份</th><th>專案</th><th class="num">人數</th><th class="num">計薪人次</th><th class="num">正常工時</th><th class="num">加班時數</th><th class="num">薪資</th><th class="num">其中國定假日加給</th><th class="num">津貼</th><th class="num">加班費</th><th class="num">人力成本</th><th class="num">未計入（待處理）</th></tr></thead><tbody>';
    ms.forEach(function (m) {
      ps.forEach(function (p) {
        var c = R.cost[m + '|' + p]; if (!c) return;
        h += '<tr>' + td('月份', (+m.slice(5)) + ' 月') + td('專案', p + '專案', 'nowrap') + td('人數', c.headcount, 'num') + td('計薪人次', c.days, 'num') + td('正常工時', hm(c.normalMin), 'num') + td('加班時數', hm(c.otMin), 'num') + td('薪資', money(c.wage), 'num') + td('其中國定假日加給', money(c.holidayPremium), 'num') + td('津貼', money(c.allowance), 'num') + td('加班費', money(c.otPay), 'num') + td('人力成本', money(c.total), 'num strong') +
          td('未計入（待處理）', c.pendDays ? c.pendDays + ' 天（班表 ' + hm(c.pendSchedMin) + '）' : '—', 'num') + '</tr>';
      });
    });
    h += '</tbody></table></div>';
    var exAll = monthsList().map(function (m) { var t = extrasMonthTotal(m); return t.add ? (+m.slice(5)) + ' 月 ' + money(t.add) + ' 元' : ''; }).filter(Boolean);
    if (exAll.length) h += '<p class="note">另列（不含在上方人力成本）：其他加項（獎金等）' + exAll.join('、') + '。</p>';
    var hc = holdCount('all'); if (hc) h += '<p class="note">另有 <b>' + hc + '</b> 天待處理（缺卡等）尚未計入，補登並重新匯入後會自動加入。<button class="link" data-goto="pending">待處理 →</button></p>';
    return h + '<p class="row"><button class="btn ghost" data-export="1">匯出 Excel</button></p></section>';
  }

  /* ---------- 主管摘要 ---------- */
  function monthAgg(m) {
    var a = { total: 0, wage: 0, base: 0, holidayPremium: 0, allowance: 0, otPay: 0, normalMin: 0, otMin: 0, people: {}, pendDays: 0, pendSchedMin: 0, byProj: {} };
    Object.keys(R.cost).forEach(function (k) {
      var c = R.cost[k]; if (c.month !== m) return;
      a.pendDays += c.pendDays; a.pendSchedMin += c.pendSchedMin;
      if (!c.days) return;
      a.total += c.total; a.wage += c.wage; a.holidayPremium += c.holidayPremium; a.base += c.wage - c.holidayPremium; a.allowance += c.allowance; a.otPay += c.otPay; a.normalMin += c.normalMin; a.otMin += c.otMin;
      Object.keys(c.people).forEach(function (e) { a.people[e] = 1; });
      a.byProj[c.proj] = c;
    });
    a.headcount = Object.keys(a.people).length;
    return a;
  }
  function bossReport(m) {
    var ms = monthsList(), i = ms.indexOf(m), cur = monthAgg(m), prev = i > 0 ? monthAgg(ms[i - 1]) : null, ps = costProjList();
    var h = '<article class="boss">';
    h += '<div class="boss-hero"><div><span class="t-label">' + monthLabel(m) + ' 兼職人力成本</span><span class="hero-num">' + money(cur.total) + ' <small>元</small></span>' +
      (prev ? '<span class="hero-sub">比上月 ' + signed(cur.total - prev.total) + ' 元 ' + chg(cur.total, prev.total) + '</span>' : '') + '</div></div>';
    var hrs = (cur.normalMin + cur.otMin) / 60;
    h += '<div class="tiles small">' + miniTile('薪資', cur.wage, false, pct(cur.wage, cur.total).toFixed(1) + '%') + miniTile('津貼', cur.allowance, false, pct(cur.allowance, cur.total).toFixed(1) + '%') + miniTile('加班費', cur.otPay, false, pct(cur.otPay, cur.total).toFixed(1) + '%') +
      '<div class="mtile"><span>兼職人數／計薪工時</span><b>' + cur.headcount + '</b><small>人</small><em>' + hm(cur.normalMin + cur.otMin) + ' 小時，平均每小時 ' + money(hrs ? cur.total / hrs : 0) + ' 元</em></div></div>';
    // 專案排名
    var rank = ps.map(function (p) { return { p: p, c: cur.byProj[p], pc: prev && prev.byProj[p] }; }).filter(function (x) { return x.c; }).sort(function (a, b) { return b.c.total - a.c.total; });
    var max = rank.length ? rank[0].c.total : 1;
    h += '<h3>各專案成本</h3><div class="rank">' + rank.map(function (x) {
      var j = ps.indexOf(x.p);
      return '<div class="rk-row"><span class="rk-name">' + x.p + '專案</span><span class="rk-bar"><b style="width:' + Math.max(x.c.total / max * 100, 0.8) + '%;background:' + COLORS[j % 8] + '"></b></span><span class="rk-v">' + money(x.c.total) + ' 元<small>' + pct(x.c.total, cur.total).toFixed(1) + '%</small></span><span class="rk-c">' + (x.pc ? chg(x.c.total, x.pc.total) : '') + '</span></div>';
    }).join('') + '</div>';
    // 變化原因
    if (prev) {
      var d = { base: cur.base - prev.base, hol: cur.holidayPremium - prev.holidayPremium, al: cur.allowance - prev.allowance, ot: cur.otPay - prev.otPay };
      var dh = (cur.normalMin - prev.normalMin);
      var reasons = [['一般薪資（工時增減）', d.base, '正常工時 ' + hm(prev.normalMin) + ' → ' + hm(cur.normalMin) + '（' + (dh >= 0 ? '+' : '−') + hm(Math.abs(dh)) + '）'], ['國定假日加給', d.hol, '國定假日薪資多出的部分'], ['津貼', d.al, '晚班時段工時變化'], ['加班費', d.ot, '加班 ' + hm(prev.otMin) + ' → ' + hm(cur.otMin)]];
      var top = reasons.slice().sort(function (a, b) { return Math.abs(b[1]) - Math.abs(a[1]); })[0];
      h += '<h3>較上月' + (cur.total >= prev.total ? '增加 ' : '減少 ') + money(Math.abs(cur.total - prev.total)) + ' 元</h3>';
      h += '<p class="insight">主要來自「' + top[0] + '」' + signed(top[1]) + ' 元。</p>';
      h += '<div class="tbl-wrap"><table class="rtable"><thead><tr><th>項目</th><th class="num">影響金額</th><th>說明</th></tr></thead><tbody>' +
        reasons.map(function (r) { return '<tr>' + td('項目', r[0]) + td('影響金額', signed(r[1]) + ' 元', 'num') + td('說明', esc(r[2])) + '</tr>'; }).join('') +
        '</tbody><tfoot><tr>' + td('', '合計') + td('影響金額', signed(cur.total - prev.total) + ' 元', 'num strong') + td('', '') + '</tr></tfoot></table></div>';
      h += '<h3>各專案變化</h3><div class="tbl-wrap"><table class="rtable"><thead><tr><th>專案</th><th class="num">上月</th><th class="num">本月</th><th class="num">差額</th><th class="num">人數</th><th class="num">正常工時</th><th class="num">國定假日加給</th><th class="num">加班費</th></tr></thead><tbody>' +
        ps.map(function (p) {
          var c = cur.byProj[p], q = prev.byProj[p]; if (!c && !q) return '';
          c = c || { total: 0, headcount: 0, normalMin: 0, holidayPremium: 0, otPay: 0 }; q = q || { total: 0, headcount: 0, normalMin: 0, holidayPremium: 0, otPay: 0 };
          return '<tr>' + td('專案', p + '專案', 'nowrap') + td('上月', money(q.total), 'num') + td('本月', money(c.total), 'num') + td('差額', signed(c.total - q.total), 'num strong') + td('人數', q.headcount + ' → ' + c.headcount, 'num') + td('正常工時', hm(q.normalMin) + ' → ' + hm(c.normalMin), 'num') + td('國定假日加給', money(c.holidayPremium), 'num') + td('加班費', money(q.otPay) + ' → ' + money(c.otPay), 'num') + '</tr>';
        }).join('') + '</tbody></table></div>';
    }
    var ins = scheduleInsights(m, true);
    if (ins.length) h += '<h3>排班觀察</h3><ul class="insights small-ins">' + ins.map(function (x) { return '<li><b>【' + x[0] + '】</b>' + esc(x[1]) + '</li>'; }).join('') + '</ul>';
    var exm = extrasMonthTotal(m);
    if (exm.add) h += '<p class="note">另列（不含在上方人力成本，逐字稿未定義）：本月其他加項（獎金等）共 <b>' + money(exm.add) + ' 元</b>。</p>';
    var cd = closedDiff(m), cds = cd.reduce(function (a, x) { return a + x.diff; }, 0);
    h += '<p class="status-line">資料狀態：' + (CLOSED[m] ? '' + ico('lock') + ' 已於 ' + new Date(CLOSED[m].at).toLocaleDateString('zh-TW') + ' 關帳' + (cd.length ? '，關帳後 ' + cd.length + ' 人需補發／扣回，合計 ' + signed(cds) + ' 元' : '，關帳後無變動') : '尚未關帳（金額可能因補登而變動）') + '；待處理 ' + cur.pendDays + ' 天' + (FILE.lastSaved ? '；資料最後存檔 ' + FILE.lastSaved.toLocaleString('zh-TW') : '') + '。</p>';
    if (cur.pendDays) h += '<p class="note">' + ico('alert') + ' 本月另有 <b>' + cur.pendDays + ' 天</b>（班表共 ' + hm(cur.pendSchedMin) + ' 小時）因缺卡等原因尚未計入上述金額，補登後金額會增加。</p>';
    h += '<p class="muted small">資料來源：班表與打卡紀錄；人力成本 = 薪資 + 津貼 + 加班費。產出時間：' + new Date().toLocaleString('zh-TW') + '</p>';
    return h + '</article>';
  }
  // 全部月份的總表（列印時放第一頁，後面接各月月報）
  function isNextMonth(a, b) { var y = +a.slice(0, 4), m = +a.slice(5) + 1; if (m > 12) { m = 1; y++; } return b === y + '-' + pad(m); }
  function bossSummary(ms) {
    var ps = costProjList(), aggs = ms.map(monthAgg), T = { total: 0, wage: 0, allowance: 0, otPay: 0, normalMin: 0, otMin: 0, pendDays: 0, people: {} };
    aggs.forEach(function (a) { ['total', 'wage', 'allowance', 'otPay', 'normalMin', 'otMin', 'pendDays'].forEach(function (k) { T[k] += a[k]; }); Object.keys(a.people).forEach(function (e) { T.people[e] = 1; }); });
    var heads = Object.keys(T.people).length, hrs = (T.normalMin + T.otMin) / 60, range = monthsText(ms);
    var h = '<article class="boss boss-sum">';
    h += '<div class="boss-hero"><div><span class="t-label">' + range + ' 兼職人力成本合計</span><span class="hero-num">' + money(T.total) + ' <small>元</small></span>' +
      '<span class="hero-sub">共 ' + ms.length + ' 個月，平均每月 ' + money(ms.length ? T.total / ms.length : 0) + ' 元</span></div></div>';
    h += '<div class="tiles small">' + miniTile('薪資', T.wage, false, pct(T.wage, T.total).toFixed(1) + '%') + miniTile('津貼', T.allowance, false, pct(T.allowance, T.total).toFixed(1) + '%') + miniTile('加班費', T.otPay, false, pct(T.otPay, T.total).toFixed(1) + '%') +
      '<div class="mtile"><span>兼職人數／計薪工時</span><b>' + heads + '</b><small>人</small><em>' + hm(T.normalMin + T.otMin) + ' 小時，平均每小時 ' + money(hrs ? T.total / hrs : 0) + ' 元</em></div></div>';
    // 各月份
    h += '<h3>各月份人力成本</h3><div class="tbl-wrap"><table class="rtable"><thead><tr><th>月份</th><th class="num">人力成本</th><th class="num">較上月</th><th class="num">薪資</th><th class="num">津貼</th><th class="num">加班費</th><th class="num">人數</th><th class="num">待處理</th></tr></thead><tbody>' +
      ms.map(function (m, i) {
        var a = aggs[i], pv = i > 0 && isNextMonth(ms[i - 1], m) ? aggs[i - 1] : null;
        return '<tr>' + td('月份', monthLabel(m), 'nowrap') + td('人力成本', money(a.total), 'num strong') + td('較上月', pv ? chg(a.total, pv.total) : '—', 'num') + td('薪資', money(a.wage), 'num') + td('津貼', money(a.allowance), 'num') + td('加班費', money(a.otPay), 'num') + td('人數', a.headcount, 'num') + td('待處理', a.pendDays ? a.pendDays + ' 天' : '—', 'num') + '</tr>';
      }).join('') + '</tbody><tfoot><tr>' + td('', '合計', 'nowrap') + td('人力成本', money(T.total), 'num strong') + td('', '') + td('薪資', money(T.wage), 'num') + td('津貼', money(T.allowance), 'num') + td('加班費', money(T.otPay), 'num') + td('人數', heads, 'num') + td('待處理', T.pendDays ? T.pendDays + ' 天' : '—', 'num') + '</tr></tfoot></table></div>';
    // 各專案合計
    var rank = ps.map(function (p) { var t = 0; ms.forEach(function (m) { var c = getCost(m, p); if (c) t += c.total; }); return { p: p, t: t }; }).filter(function (x) { return x.t; }).sort(function (a, b) { return b.t - a.t; });
    var max = rank.length ? rank[0].t : 1;
    h += '<h3>各專案合計</h3><div class="rank">' + rank.map(function (x) {
      return '<div class="rk-row"><span class="rk-name">' + x.p + '專案</span><span class="rk-bar"><b style="width:' + Math.max(x.t / max * 100, 0.8) + '%;background:' + COLORS[ps.indexOf(x.p) % 8] + '"></b></span><span class="rk-v">' + money(x.t) + ' 元<small>' + pct(x.t, T.total).toFixed(1) + '%</small></span><span class="rk-c"></span></div>';
    }).join('') + '</div>';
    if (ms.length <= 6) { // 月份不多時，加上「專案 × 月份」表
      h += '<h3>各專案每月</h3><div class="tbl-wrap"><table class="rtable"><thead><tr><th>專案</th>' + ms.map(function (m) { return '<th class="num">' + (+m.slice(5)) + ' 月</th>'; }).join('') + '<th class="num">合計</th></tr></thead><tbody>' +
        rank.map(function (x) { return '<tr>' + td('專案', x.p + '專案', 'nowrap') + ms.map(function (m) { var c = getCost(m, x.p); return td((+m.slice(5)) + ' 月', c ? money(c.total) : '—', 'num'); }).join('') + td('合計', money(x.t), 'num strong') + '</tr>'; }).join('') + '</tbody></table></div>';
    }
    var exAdd = 0; ms.forEach(function (m) { exAdd += extrasMonthTotal(m).add; });
    if (exAdd) h += '<p class="note">另列（不含在上方人力成本，逐字稿未定義）：其他加項（獎金等）共 <b>' + money(exAdd) + ' 元</b>。</p>';
    var closed = ms.filter(function (m) { return CLOSED[m]; });
    h += '<p class="status-line">資料狀態：' + (closed.length === ms.length ? '全部月份都已關帳' : closed.length ? monthsText(closed) + ' 已關帳，其餘尚未關帳（金額可能因補登而變動）' : '尚未關帳（金額可能因補登而變動）') + '；待處理 ' + T.pendDays + ' 天' + (FILE.lastSaved ? '；資料最後存檔 ' + FILE.lastSaved.toLocaleString('zh-TW') : '') + '。</p>';
    h += '<p class="muted small">資料來源：班表與打卡紀錄；人力成本 = 薪資 + 津貼 + 加班費。' + (ms.length > 1 ? '列印時，下一頁起依序為各月份月報。' : '') + '產出時間：' + new Date().toLocaleString('zh-TW') + '</p>';
    return h + '</article>';
  }
  function bossPrintHTML() { // 選「全部月份」：總表＋各月月報；選單一月份：該月月報
    if (UI.month !== '全部') return bossReport(curMonth());
    var ms = monthsList();
    return bossSummary(ms) + ms.map(bossReport).join('');
  }
  function projStats(m) {
    var st = {};
    R.days.forEach(function (d) {
      if (d.date.slice(0, 7) !== m || d.status !== 'ok') return;
      var p = d.costProj, x = st[p] || (st[p] = { p: p, shifts: 0, min: 0, total: 0, wage: 0, allow: 0, ot: 0, otMin: 0, otDays: 0, hol: 0, late: 0, nightMin: 0, people: {}, fromHome: {} });
      x.shifts++; x.min += d.normalMin + d.otMin; x.total += d.wage + d.allowance + d.otPay; x.wage += d.wage; x.allow += d.allowance; x.ot += d.otPay; x.otMin += d.otMin; if (d.otMin) x.otDays++;
      x.hol += d.holidayPremium || 0; x.late += d.lateMin; x.people[d.eid] = 1;
      (d.allowLines || []).forEach(function (a) { x.nightMin += a.min; });
      if (d.support) x.fromHome[d.home] = (x.fromHome[d.home] || 0) + 1;
    });
    return st;
  }
  function scheduleInsights(m, short) {
    var ms = monthsList(), first = ms[0], st = projStats(m), st0 = first !== m ? projStats(first) : null, ps = costProjList().filter(function (p) { return st[p]; }), out = [];
    var pctf = function (a, b) { return b ? (a / b * 100) : 0; };
    if (st0) ps.forEach(function (p) {
      var a = st0[p], b = st[p]; if (!a || !b || !a.total) return;
      var c = pctf(b.total - a.total, a.total); if (Math.abs(c) < 10) return;
      out.push(['趨勢', p + '專案人力成本 ' + monthLabel(first) + '→' + monthLabel(m) + (c > 0 ? ' 增加 ' : ' 減少 ') + Math.abs(c).toFixed(1) + '%（' + money(a.total) + ' → ' + money(b.total) + ' 元），計薪工時 ' + hm(a.min) + ' → ' + hm(b.min) + '；建議確認是否反映業務量變化。']);
    });
    var home = ps.filter(function (p) { return projList().indexOf(p) >= 0; });
    var byAllow = home.slice().sort(function (x, y) { return pctf(st[y].allow, st[y].total) - pctf(st[x].allow, st[x].total); })[0];
    if (byAllow && st[byAllow].allow) out.push(['夜間時段', byAllow + '專案晚班津貼占成本 ' + pctf(st[byAllow].allow, st[byAllow].total).toFixed(1) + '%，為各專案最高（有津貼的工時 ' + hm(st[byAllow].nightMin) + '）；若業務允許，部分班次移到 19 點前可降低津貼與 21–24 點時薪較高的成本。']);
    var byOt = ps.filter(function (p) { return st[p].ot; }).sort(function (x, y) { return st[y].ot - st[x].ot; })[0];
    if (byOt) out.push(['加班', byOt + '專案有 ' + st[byOt].otDays + ' 天班超過 8 小時，加班 ' + hm(st[byOt].otMin) + '、加班費 ' + money(st[byOt].ot) + ' 元（占 ' + pctf(st[byOt].ot, st[byOt].total).toFixed(1) + '%），為各專案最高；加班時薪含平均津貼並從 ×' + S.ot1 + ' 起算，可評估把超過 8 小時的長班拆成兩班。']);
    var byHol = ps.filter(function (p) { return st[p].hol; }).sort(function (x, y) { return st[y].hol - st[x].hol; })[0];
    if (byHol) out.push(['國定假日', byHol + '專案國定假日加給 ' + money(st[byHol].hol) + ' 元，為各專案最高；國定假日排班越多，加給越高。']);
    var byLate = home.filter(function (p) { return st[p].late; }).sort(function (x, y) { return st[y].late / st[y].min - st[x].late / st[x].min; })[0];
    if (byLate) out.push(['出勤紀律', byLate + '專案每 100 小時遲到 ' + (st[byLate].late / st[byLate].min * 6000).toFixed(1) + ' 分鐘，為各專案最高，可加強提醒。']);
    var sup = ps.filter(function (p) { return projList().indexOf(p) < 0; });
    sup.forEach(function (p) { var f = st[p].fromHome; out.push(['跨專案支援', '本月支援 ' + p + ' 專案 ' + st[p].shifts + ' 人次、成本 ' + money(st[p].total) + ' 元，人力來自 ' + Object.keys(f).sort().map(function (k) { return k + '專案（' + f[k] + '）'; }).join('、') + '；若需求穩定，可評估固定排班。']); });
    var pend = 0; Object.keys(R.cost).forEach(function (k) { if (R.cost[k].month === m) pend += R.cost[k].pendDays; });
    if (pend) out.push(['待補登', '本月還有 ' + pend + ' 天待處理，未計入成本。']);
    if (short) {
      var tr = out.filter(function (x) { return x[0] === '趨勢' && projList().some(function (p) { return x[1].indexOf(p + '專案') === 0; }); }).sort(function (a, b) { return Math.abs(parseFloat(b[1].split('增加 ')[1] || b[1].split('減少 ')[1])) - Math.abs(parseFloat(a[1].split('增加 ')[1] || a[1].split('減少 ')[1])); })[0];
      return [tr].concat(out.filter(function (x) { return x[0] === '夜間時段' || x[0] === '加班'; })).filter(Boolean).slice(0, 3);
    }
    var h = '<ul class="insights">' + out.map(function (x) { return '<li><b>【' + x[0] + '】</b>' + esc(x[1]) + '</li>'; }).join('') + '</ul>';
    h += '<h3>各專案排班指標（' + monthLabel(m) + '）</h3><div class="tbl-wrap"><table class="rtable"><thead><tr><th>專案</th><th class="num">人數</th><th class="num">班次</th><th class="num">平均班長</th><th class="num">每小時成本</th><th class="num">津貼占比</th><th class="num">加班天數</th><th class="num">加班費占比</th><th class="num">國定假日加給</th><th class="num">每百小時遲到</th></tr></thead><tbody>' +
      ps.map(function (p) { var x = st[p]; return '<tr>' + td('專案', p + '專案', 'nowrap') + td('人數', Object.keys(x.people).length, 'num') + td('班次', x.shifts, 'num') + td('平均班長', hm(Math.round(x.min / x.shifts)), 'num') + td('每小時成本', money(x.total / (x.min / 60)) + ' 元', 'num') + td('津貼占比', pctf(x.allow, x.total).toFixed(1) + '%', 'num') + td('加班天數', x.otDays, 'num') + td('加班費占比', pctf(x.ot, x.total).toFixed(1) + '%', 'num') + td('國定假日加給', money(x.hol), 'num') + td('每百小時遲到', (x.late / x.min * 6000).toFixed(1) + ' 分', 'num') + '</tr>'; }).join('') +
      '</tbody></table></div><p class="muted small">依已計薪的班表與打卡計算，不含話務量。</p>';
    return h;
  }
  function viewBoss() {
    var m = curMonth(), ms = monthsList(), ps = costProjList(), tm = ms.length > 6 ? ms.slice(-6) : ms, home = projList();
    var totals = monthTotals(), previous = ms[ms.indexOf(m) - 1], total = totals[m] || 0;
    var isSup = function (p) { return home.indexOf(p) < 0; }, pname = function (p) { return p + ' 專案' + (isSup(p) ? '（支援）' : ''); };
    var allM = UI.month === '全部', allTotal = 0; ms.forEach(function (x) { allTotal += totals[x] || 0; });
    var h = pageHead('人力成本', allM ? monthsText(ms) + ' 合計 ' + money(allTotal) + ' 元' : monthLabel(m) + ' ' + money(total) + ' 元' + (previous ? '・較 ' + monthLabel(previous) + ' ' + chg(total, totals[previous] || 0) : ''),
      '<button class="btn" id="printBoss">' + ico('download') + (allM ? ' 列印主管報表（總表＋各月）' : ' 列印主管月報') + '</button>' +
      tip('人力成本＝薪資＋津貼＋加班費，不含待處理天數。支援其他專案的成本算在被支援專案。'));
    // ① 各專案每月總表
    var colT = {}, all = 0, pend = 0;
    var trow = function (p) {
      var sum = 0, cells = tm.map(function (x) { var c = getCost(x, p), v = c ? c.total : 0; sum += v; colT[x] = (colT[x] || 0) + v; return td((+x.slice(5)) + ' 月', v ? money(v) : '—', 'num' + (x === m ? ' cur' : '')); }).join('');
      all += sum; return '<tr' + (isSup(p) ? ' class="sup"' : '') + '>' + td('專案', pname(p), 'nowrap') + cells + td('合計', money(sum), 'num strong') + '</tr>';
    };
    tm.forEach(function (x) { ps.forEach(function (p) { var c = R.cost[x + '|' + p]; if (c) pend += c.pendDays || 0; }); });
    var t1 = '<div class="tbl-wrap"><table class="rtable costsum"><thead><tr><th>專案</th>' + tm.map(function (x) { return '<th class="num' + (x === m ? ' cur' : '') + '">' + (+x.slice(5)) + ' 月</th>'; }).join('') + '<th class="num">合計</th></tr></thead><tbody>' +
      ps.filter(function (p) { return !isSup(p); }).map(trow).join('') + ps.filter(isSup).map(trow).join('') +
      '</tbody><tfoot><tr>' + td('', '合計', 'nowrap') + tm.map(function (x) { return td((+x.slice(5)) + ' 月', money(colT[x] || 0), 'num' + (x === m ? ' cur' : '')); }).join('') + td('合計', money(all), 'num strong') + '</tr></tfoot></table></div>';
    h += box('各專案每月人力成本', '單位：元' + (pend ? '・另有 ' + pend + ' 天待處理尚未計入' : ''), t1);
    // ② 本月各專案：橫條長度＝本月成本，直接標金額；組成用數字欄
    var rows = ps.map(function (p) { var c = getCost(m, p), pc = previous ? getCost(previous, p) : null; return { p: p, c: c, pc: pc }; }).filter(function (x) { return x.c; });
    var max = Math.max.apply(null, rows.map(function (x) { return x.c.total; }).concat([1]));
    var t2 = '<div class="tbl-wrap"><table class="rtable costbar"><thead><tr><th>專案</th><th>本月成本</th><th class="num">較上月</th><th class="num">薪資</th><th class="num">津貼</th><th class="num">加班費</th><th class="num">人數</th></tr></thead><tbody>' +
      rows.filter(function (x) { return !isSup(x.p); }).concat(rows.filter(function (x) { return isSup(x.p); })).map(function (x) {
        var c = x.c, pct = function (v) { if (!c.total || !v) return v ? '' : '0%'; var x = Math.round(v / c.total * 100); return (x < 1 ? '<1' : x) + '%'; };
        return '<tr' + (isSup(x.p) ? ' class="sup"' : '') + '>' + td('專案', pname(x.p), 'nowrap') +
          td('本月成本', '<div class="hbar"><span style="width:' + Math.max(1, c.total / max * 100).toFixed(1) + '%"></span><b>' + money(c.total) + '</b></div>') +
          td('較上月', x.pc ? chg(c.total, x.pc.total) : '—', 'num') + td('薪資', money(c.wage) + '<small> ' + pct(c.wage) + '</small>', 'num') + td('津貼', money(c.allowance) + '<small> ' + pct(c.allowance) + '</small>', 'num') +
          td('加班費', money(c.otPay) + '<small> ' + pct(c.otPay) + '</small>', 'num') + td('人數', c.headcount, 'num') + '</tr>';
      }).join('') + '</tbody></table></div>';
    h += box(monthLabel(m) + ' 各專案', '', t2);
    h += allM ? fold(monthsText(ms) + ' 主管報表（總表）', '列印時會接著印出各月份月報', bossSummary(ms), { key: 'boss-report' }) : fold(monthLabel(m) + ' 主管月報', '', bossReport(m), { key: 'boss-report' });
    h += fold('排班觀察', monthLabel(m), scheduleInsights(m), { key: 'boss-insight' });
    var vc = viewCost().replace(/^<section class="card">/, '').replace(/<\/section>$/, '');
    return h + fold('各專案每月人力成本明細', '工時、國定假日加給、尚未計入的待處理', vc, { key: 'boss-detail' });
  }


  /* ---------- 第7版：時段編輯、備註規則、休息、行事曆、清除資料 ---------- */
  function tm2(m) { return PT.clock(m || 0); }
  function parseTm(v) { var x = /^(\d{1,2}):(\d{2})/.exec(v || ''); return x ? (+x[1]) * 60 + (+x[2]) : null; }
  function bandsOf(key) { return key === 'N' ? (S.rateBands = S.rateBands || []) : key === 'A' ? (S.allowBands = S.allowBands || []) : S.supportRates[key].bands; }
  function overlaps(bands, clockMode) {
    var seen = {}, bad = false;
    bands.forEach(function (b) {
      for (var t = 0; t < 2880; t += 30) {
        var end = b.to > b.from ? b.to : b.to + 1440, hit = clockMode ? (b.to > b.from ? (t % 1440 >= b.from && t % 1440 < b.to) : (t % 1440 >= b.from || t % 1440 < b.to)) : (t >= b.from && t < end);
        if (hit) { var k = clockMode ? t % 1440 : t; if (seen[k] && seen[k] !== b) bad = true; seen[k] = b; }
      }
    });
    return bad;
  }
  function bandEditor(key, valLabel, unit, baseInput) {
    var bands = bandsOf(key), f = key === 'A' ? 'amt' : 'rate';
    var tm = function (i, which, v) { return '<input type="text" inputmode="numeric" maxlength="5" placeholder="21:00" class="tm" data-bk="' + key + '" data-bi="' + i + '" data-bf="' + which + '" value="' + tm2(v) + '" aria-label="' + (which === 'from' ? '開始' : '結束') + '">'; };
    var h = '<table class="rtbl"><thead><tr><th>開始</th><th>結束</th><th class="num">' + valLabel + '（' + unit + '）</th><th>說明</th><th class="ed-only"></th></tr></thead><tbody>';
    if (baseInput) h += '<tr class="base"><td colspan="2">其他時段（基本）</td><td class="num">' + baseInput + '</td><td class="muted small">其他時段</td><td class="ed-only"></td></tr>';
    h += bands.map(function (b, i) {
      return '<tr><td>' + tm(i, 'from', b.from) + '</td><td>' + tm(i, 'to', b.to) + '</td><td class="num"><input type="number" step="1" data-bk="' + key + '" data-bi="' + i + '" data-bf="' + f + '" value="' + b[f] + '" aria-label="' + valLabel + '"></td>' +
        '<td class="muted small">' + (b.to === 0 ? '至 24:00' : b.to < b.from ? '跨日' : '') + '</td><td class="ed-only"><button class="btn ghost sm" data-bdel="' + key + '" data-bi="' + i + '">刪除</button></td></tr>';
    }).join('');
    if (!bands.length && !baseInput) h += '<tr><td colspan="5" class="muted">無時段</td></tr>';
    h += '</tbody></table>';
    return h + (overlaps(bands, key === 'A') ? '<p class="alert warn-bg">有時段重疊，重疊的部分以上面那一列為準。</p>' : '') + '<p class="ed-only"><button class="btn ghost sm" data-badd="' + key + '">＋新增時段</button></p>';
  }

  function restTierText() {
    var t = (S.restTiers || []).slice().sort(function (a, b) { return a.over - b.over; });
    if (!t.length) return '不扣休息';
    return '班表 ' + PT.fmtDur(t[0].over) + '（含）以內不休息；' + t.map(function (x) { return '超過 ' + PT.fmtDur(x.over) + ' 休 ' + PT.fmtDur(x.rest); }).join('；');
  }
  var NOTE_TYPES = { ignore: '不影響計薪（照班表時間計算）', rest: '指定休息時數', support: '算支援某個專案' };
  function noteRuleText(r) { return '「' + r.text + '」→ ' + (r.type === 'rest' ? '休息 ' + r.value + ' 小時' : r.type === 'support' ? '支援 ' + r.value + ' 專案' : '不影響計薪'); }
  function noteRuleDialog(text) {
    openModal('<div class="confirm"><h2>新增備註規則</h2><p>班表出現此備註時依此規則計算。</p>' +
      '<div class="form col"><label>備註文字（需與班表完全相同）<input id="nrText" value="' + esc(text || '') + '"></label>' +
      '<label>備註類型 <select id="nrType">' + Object.keys(NOTE_TYPES).map(function (k) { return '<option value="' + k + '">' + NOTE_TYPES[k] + '</option>'; }).join('') + '</select></label>' +
      '<label id="nrValWrap" hidden><span id="nrValLab"></span><input id="nrVal"></label></div><p class="bad" id="nrErr"></p>' +
      '<div class="row"><button class="btn" id="nrOk">新增規則</button><button class="btn ghost" id="nrNo">取消</button></div></div>');
    var sync = function () { var t = $('#nrType').value; $('#nrValWrap').hidden = t === 'ignore'; $('#nrValLab').textContent = t === 'rest' ? '休息幾小時（例如 0.5）' : '支援哪個專案（英文代號，例如 E）'; };
    $('#nrType').onchange = sync; sync();
    $('#nrNo').onclick = closeModal;
    $('#nrOk').onclick = function () {
      var r = { text: $('#nrText').value.trim(), type: $('#nrType').value }, v = $('#nrVal').value.trim();
      if (!r.text) { $('#nrErr').textContent = '請輸入備註文字'; return; }
      if ((S.noteRules || []).some(function (x) { return x.text === r.text; })) { $('#nrErr').textContent = '此備註已有規則'; return; }
      if (r.type === 'rest') { if (!(+v >= 0)) { $('#nrErr').textContent = '請輸入休息小時數'; return; } r.value = +v; }
      if (r.type === 'support') { v = v.toUpperCase(); if (!/^[A-Z]$/.test(v)) { $('#nrErr').textContent = '請輸入一個英文字母'; return; } if (!PT.rateValid(S.supportRates[v])) { $('#nrErr').textContent = v + ' 專案尚未設定時薪，請至「規則設定 → 時薪」新增'; return; } r.value = v; }
      S.noteRules = (S.noteRules || []).concat([r]); saveSettings(); closeModal(); commit('新增規則：班表備註', noteRuleText(r)); render(); toast('已新增規則並重新計算');
    };
  }
  function wipeFile() {
    if (!need('admin', '清空資料檔')) return;
    confirmBox('清空資料檔內容？', '班表、打卡、加扣項、關帳、變更紀錄都會刪除（規則設定與帳號保留）。<b class="bad">清空後無法復原</b>，建議先「下載備份」。', '下一步', function () {
      askPassword('輸入密碼以清空資料檔', '確認後會清空「' + esc(FILE.name) + '」裡的資料。', false, { noHint: true }).then(function (pw) {
        if (!pw) return;
        verifyPassword(pw).then(function (ok) {
          if (!ok) { toast('密碼不正確'); return; }
          DB = { sched: {}, punch: {}, imports: [], extras: [] }; UI.month = null; recalc(); UI.notified = {}; CLOSED = {}; PROG = {}; LOG = [];
          logOnly('清空資料檔內容', '班表、打卡、加扣項、關帳都已刪除；規則設定與帳號保留'); saveNow(); go('home'); toast('已清空資料檔內容');
        });
      });
    });
  }
  function discardImports() {
    confirmBox('放棄目前匯入的資料？', '清除尚未存檔的匯入資料，規則設定保留。', '放棄', function () {
      DB = { sched: {}, punch: {}, imports: [], extras: [] }; UI.month = null; recalc(); UI.notified = {}; CLOSED = {}; PROG = {}; LOG = []; renderChip(); go('home'); toast('已清除');
    });
  }
  function clearData() {
    var hasFile = !!FILE.key;
    confirmBox('清除目前資料', (hasFile ?
      '<label class="radio"><input type="radio" name="ver" value="screen" checked> <b>只清除畫面</b>：關閉資料檔，資料檔不受影響。</label>' +
      '<label class="radio"><input type="radio" name="ver" value="file"> <b>連同資料檔內容一起清空</b>：班表、打卡、加扣項、關帳都會刪除（規則設定保留），需要輸入密碼。<b class="bad">清空後無法復原</b>，建議先「下載資料檔」備份。</label>' :
      '清除匯入的班表、打卡、加扣項與紀錄，規則設定保留。') + (FILE.dirty ? '<p class="bad">目前有變更尚未存檔！</p>' : ''), '清除', function (v) {
      var wipe = function () { DB = { sched: {}, punch: {}, imports: [], extras: [] }; UI.month = null; recalc(); UI.notified = {}; CLOSED = {}; PROG = {}; };
      if (!hasFile) { wipe(); LOG = []; renderChip(); go('home'); toast('已清除'); return; }
      if (v !== 'file') { unlinkDataFileNow(); toast('已關閉資料檔，畫面已清空'); return; }
      if (!need('edit', '清空資料檔')) return;
      askPassword('輸入資料檔密碼以清空資料檔', '確認後會清空「' + esc(FILE.name) + '」裡的所有資料。', false, { hint: FILE.hint }).then(function (pw) {
        if (!pw) return;
        verifyPassword(pw).then(function (ok) {
          if (!ok) { toast('密碼不正確'); return; }
          wipe(); LOG = []; logOnly('清空資料檔內容', '班表、打卡、加扣項、關帳都已刪除；規則設定保留'); saveNow(); go('home'); toast('已清空資料檔內容');
        });
      });
    });
  }
  function unlinkDataFileNow() { return releaseLock().then(function () { ME = null; USERS = []; clearTimeout(lockTimer); FILE = { handle: null, name: '', key: null, salt: null, lastSaved: null, dirty: false, canAuto: false, saving: false }; DB = { sched: {}, punch: {}, imports: [], extras: [] }; LOG = []; CLOSED = {}; PROG = {}; UI.notified = {}; R = null; UI.month = null; renderChip(); go('home'); }); }

  /* 行事曆：點日期新增國定假日；匯入 .ics 或政府辦公日曆表 CSV */
  function holidayMap() { var m = {}; S.holidays.forEach(function (h, i) { if (h.date) m[h.date] = { name: h.name, i: i }; }); return m; }
  function calendarHTML() {
    var ms = monthsList(), cm = UI.calMonth || (ms.length ? ms[ms.length - 1] : new Date().toISOString().slice(0, 7));
    UI.calMonth = cm;
    var y = +cm.slice(0, 4), m = +cm.slice(5), first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), hm2 = holidayMap();
    var prev = (m === 1 ? (y - 1) + '-12' : y + '-' + pad(m - 1)), next = (m === 12 ? (y + 1) + '-01' : y + '-' + pad(m + 1));
    var h = '<div class="cal"><div class="cal-head"><button class="btn ghost sm" data-cal="' + prev + '">◀</button><b>' + monthLabel(cm) + '</b><button class="btn ghost sm" data-cal="' + next + '">▶</button><input type="month" id="calJump" value="' + cm + '" aria-label="跳到月份"></div><div class="cal-grid">' +
      ['日', '一', '二', '三', '四', '五', '六'].map(function (w) { return '<span class="cal-w">' + w + '</span>'; }).join('');
    for (var i = 0; i < first; i++) h += '<span></span>';
    for (var d = 1; d <= n; d++) {
      var iso = y + '-' + pad(m) + '-' + pad(d), hd = hm2[iso], wd = (first + d - 1) % 7;
      h += '<button class="cal-d' + (hd ? ' hol' : '') + (wd === 0 || wd === 6 ? ' we' : '') + '" data-day="' + iso + '" title="' + (hd ? esc(hd.name) + '（點選移除）' : '點選設為國定假日') + '"><b>' + d + '</b>' + (hd ? '<small>' + esc(hd.name) + '</small>' : '') + '</button>';
    }
    return h + '</div><p class="muted small">點日期新增或移除國定假日。</p></div>';
  }
  function holidayDialog(iso) {
    var hm2 = holidayMap();
    if (hm2[iso]) { confirmBox('移除國定假日？', iso.replace(/-/g, '/') + '「' + esc(hm2[iso].name) + '」', '移除', function () { S.holidays.splice(hm2[iso].i, 1); saveSettings(); commit('修改規則：移除國定假日', iso + ' ' + hm2[iso].name); render(); }); return; }
    openModal('<div class="confirm"><h2>新增國定假日 ' + iso.replace(/-/g, '/') + '</h2><p>當日薪資 ×' + S.holidayMult + '（跨日班以上班那天為準）。</p><div class="form col"><label>名稱 <input id="hdName" placeholder="例如：國慶日" list="hdNames"></label><datalist id="hdNames">' + ['開國紀念日', '春節', '和平紀念日', '兒童節', '民族掃墓節', '勞動節', '端午節', '中秋節', '教師節', '國慶日', '光復節', '行憲紀念日'].map(function (x) { return '<option value="' + x + '">'; }).join('') + '</datalist></div><div class="row"><button class="btn" id="hdOk">新增</button><button class="btn ghost" id="hdNo">取消</button></div></div>');
    $('#hdNo').onclick = closeModal;
    $('#hdOk').onclick = function () { var nm = $('#hdName').value.trim() || '國定假日'; S.holidays.push({ date: iso, name: nm }); S.holidays.sort(function (a, b) { return a.date < b.date ? -1 : 1; }); saveSettings(); closeModal(); commit('修改規則：新增國定假日', iso + ' ' + nm); render(); };
    setTimeout(function () { $('#hdName').focus(); }, 30);
  }
  function parseICS(text) {
    var lines = text.replace(/\r\n[ \t]/g, '').split(/\r?\n/), out = [], ev = null;
    lines.forEach(function (l) {
      if (l === 'BEGIN:VEVENT') ev = {};
      else if (l === 'END:VEVENT' && ev) {
        if (ev.s) { var s0 = ev.s, e0 = ev.e || null, d0 = Date.UTC(+s0.slice(0, 4), +s0.slice(4, 6) - 1, +s0.slice(6, 8)), d1 = e0 ? Date.UTC(+e0.slice(0, 4), +e0.slice(4, 6) - 1, +e0.slice(6, 8)) : d0 + 86400000;
          for (var t = d0; t < d1 && t < d0 + 40 * 86400000; t += 86400000) { var dt = new Date(t); out.push({ date: dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate()), name: ev.n || '假日' }); } }
        ev = null;
      } else if (ev) {
        var x = /^DTSTART[^:]*:(\d{8})/.exec(l); if (x) ev.s = x[1];
        x = /^DTEND[^:]*:(\d{8})/.exec(l); if (x) ev.e = x[1];
        x = /^SUMMARY[^:]*:(.*)$/.exec(l); if (x) ev.n = x[1].replace(/\\,/g, ',').trim();
      }
    });
    return out;
  }
  function parseGovCSV(wb) {
    var out = [];
    wb.SheetNames.forEach(function (sn) {
      var rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: false, defval: '' }), hi = -1, c = {};
      rows.slice(0, 5).forEach(function (r, i) { var t = r.map(String); if (hi < 0 && t.some(function (x) { return x.indexOf('日期') >= 0; })) { hi = i; t.forEach(function (x, j) { if (x.indexOf('日期') >= 0) c.d = j; if (x.indexOf('放假') >= 0) c.h = j; if (x.indexOf('備註') >= 0 || x.indexOf('說明') >= 0) c.n = j; }); } });
      if (hi < 0) return;
      rows.slice(hi + 1).forEach(function (r) {
        var ds = String(r[c.d] || '').replace(/\D/g, ''); if (ds.length !== 8) return;
        var hol = c.h == null || String(r[c.h]).trim() === '2' || String(r[c.h]).indexOf('是') >= 0, nm = c.n == null ? '' : String(r[c.n]).trim();
        if (hol && nm) out.push({ date: ds.slice(0, 4) + '-' + ds.slice(4, 6) + '-' + ds.slice(6, 8), name: nm });
      });
    });
    return out;
  }
  function importCalendar() {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.ics,.csv,.xlsx,.xls';
    inp.onchange = function () {
      var f = inp.files[0]; if (!f) return;
      var done = function (list) {
        var have = holidayMap(), seen = {};
        list = list.filter(function (x) { if (seen[x.date] || have[x.date]) return false; seen[x.date] = 1; return true; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
        if (!list.length) { toast('檔案中無新的假日'); return; }
        var skip = /補行上班|調整放假|補假|小年夜|除夕前/;
        openModal('<div class="confirm wide"><h2>從行事曆加入國定假日</h2><p>找到 ' + list.length + ' 個假日，請勾選要加入的日子。<b>注意：</b>民間企業國定假日依勞基法，與政府放假日不同，請依公司規定確認。</p>' +
          '<div class="tbl-wrap"><table class="rtable"><thead><tr><th>加入</th><th>日期</th><th>名稱</th></tr></thead><tbody>' + list.map(function (x, i) { return '<tr>' + td('加入', '<input type="checkbox" class="big-chk" data-calpick="' + i + '"' + (skip.test(x.name) ? '' : ' checked') + '>') + td('日期', x.date.replace(/-/g, '/') + '（' + PT.weekday(x.date) + '）', 'nowrap') + td('名稱', esc(x.name)) + '</tr>'; }).join('') + '</tbody></table></div>' +
          '<div class="row"><button class="btn" id="calOk">加入勾選的日子</button><button class="btn ghost" id="calNo">取消</button></div></div>');
        $('#calNo').onclick = closeModal;
        $('#calOk').onclick = function () {
          var add = $$('[data-calpick]').filter(function (c) { return c.checked; }).map(function (c) { return list[+c.dataset.calpick]; });
          closeModal(); if (!add.length) return;
          S.holidays = S.holidays.concat(add).sort(function (a, b) { return a.date < b.date ? -1 : 1; }); saveSettings();
          commit('修改規則：從行事曆加入國定假日', add.length + ' 天（' + f.name + '）'); render(); toast('已加入 ' + add.length + ' 個國定假日');
        };
      };
      if (/\.ics$/i.test(f.name)) f.text().then(function (t) { done(parseICS(t)); });
      else readFile(f).then(function (wb) { done(parseGovCSV(wb)); }, function () { toast('檔案無法開啟'); });
    };
    inp.click();
  }

  /* ---------- 規則設定 ---------- */
  // 規則表格：一列一個設定。kv＝「項目｜設定｜說明」
  function kvTable(rows) {
    return '<table class="rtbl kv"><tbody>' + rows.map(function (r) { return '<tr><th scope="row">' + r[0] + '</th><td>' + r[1] + '</td><td class="muted small">' + (r[2] || '') + '</td></tr>'; }).join('') + '</tbody></table>';
  }
  function num(id, v, step) { return '<input type="number" id="' + id + '" value="' + v + '" step="' + (step || 1) + '" inputmode="decimal">'; }
  function ruleSum(keys, text) {
    var d = rulesDiff(), names = { holidays: '國定假日', rateNormal: '基本時薪', rateBands: '時薪時段', supportRates: '支援專案時薪', allowBands: '晚班津貼時段', restTiers: '休息時數', restBefore19: '休息位置(19點前上班)', restFrom19: '休息位置(19點後上班)', noteRules: '班表備註規則', ot1: '加班倍率(前2小時)', ot2: '加班倍率(第3小時起)', holidayMult: '國定假日薪資倍數', otHolidayMult: '國定假日加班倍數', minWage: '最低工資表', earlyLeave: '早退處理', backpayNote: '補發說明' };
    var changed = keys.some(function (k) { return d.indexOf(names[k]) >= 0; });
    return esc(text) + (changed ? ' <span class="tag warn">已修改</span>' : '');
  }
  // 規則設定：預設唯讀（避免誤改），按「編輯規則」才能修改；完成時列出改了什麼，可保留或全部復原
  var RULE_COMMON = ['國定假日', '時薪', '發薪日與補登通知'];
  // 規則設定：左邊是規則項目（常用／進階，每項附一行目前設定），右邊只顯示選到的那一項
  // 所有項目都會產生（避免綁定找不到元素），沒選到的用 CSS 隱藏
  function viewRules() {
    var html = viewRulesRaw(), parts = html.split(/(?=<details class="card fold)/); parts.shift();
    var secs = parts.map(function (s) {
      var key = (/data-fold="([^"]+)"/.exec(s) || [])[1] || '';
      var title = (/<span class="f-title">([\s\S]*?)<\/span>/.exec(s) || [])[1] || key;
      var sum = (/<span class="f-sum">([\s\S]*?)<\/span><span class="f-chev"/.exec(s) || [])[1] || '';
      var bs = s.indexOf('<div class="f-body">'), be = s.lastIndexOf('</div></details>');
      var body = bs >= 0 && be > bs ? s.slice(bs + 20, be) : s, tail = be > 0 ? s.slice(be + 16) : '';
      return { key: key, title: title, sum: sum, body: body + tail, common: RULE_COMMON.indexOf(key) >= 0 };
    }).filter(function (x) { return x.key; });
    secs.sort(function (a, b) { return (b.common - a.common) || (a.common ? RULE_COMMON.indexOf(a.key) - RULE_COMMON.indexOf(b.key) : 0); });
    var cur = secs.filter(function (x) { return x.key === UI.rulesSec; })[0] || secs[0]; UI.rulesSec = cur.key;
    var ed = !!UI.rulesEdit;
    var tools = (ed ? '<button class="btn" id="rulesDone">完成編輯</button>' : '<button class="btn ghost" id="rulesEdit">' + ico('settings') + ' 編輯規則</button>') +
      tip('按「編輯規則」修改，修改即時重算並記錄。');
    var h = pageHead('規則設定', ed ? '<span class="tag warn">編輯中</span>' : ico('lock') + ' 唯讀', tools);
    var plain = function (s) { return String(s).replace(/<[^>]+>/g, ''); };
    var nav = function (common) { return secs.filter(function (x) { return x.common === common; }).map(function (x) { return '<button type="button" class="rs-item' + (x === cur ? ' on' : '') + '" data-rsec="' + esc(x.key) + '" title="' + esc(plain(x.sum)) + '"><span class="rs-t">' + x.title + '</span><span class="rs-v">' + esc(plain(x.sum)) + '</span><span class="rs-c" aria-hidden="true">›</span></button>'; }).join(''); };
    h += '<div class="rs' + (ed ? ' editing' : '') + '"><nav class="rs-nav box"><div class="box-head"><h2>項目</h2></div><div class="rs-grp">常用</div>' + nav(true) + '<div class="rs-grp">進階</div>' + nav(false) + '</nav>' +
      '<fieldset class="rules-fs"' + (ed ? '' : ' disabled') + '>' + secs.map(function (x) { return '<section class="rs-sec box' + (x === cur ? ' on' : '') + '" data-rsec-body="' + esc(x.key) + '"><div class="box-head"><h2>' + x.title + '</h2><span class="box-sum">' + x.sum + '</span></div><div class="box-body">' + x.body + '</div></section>'; }).join('') + '</fieldset></div>';
    return h;
  }
  function rulesChangedSince(snap) {
    var old = JSON.parse(snap), D = { holidays: '國定假日', rateNormal: '基本時薪', rateBands: '時薪時段', supportRates: '支援專案時薪', allowBands: '晚班津貼', restTiers: '休息時數', restBefore19: '休息位置（19 點前上班）', restFrom19: '休息位置（19 點後上班）', restNight: '休息位置（大夜）', noteRules: '班表備註規則', ot1: '加班前 2 小時倍率', ot2: '加班第 3 小時起倍率', holidayMult: '國定假日薪資倍數', otHolidayMult: '國定假日加班倍數', minWage: '最低工資表', earlyLeave: '早退處理', payday: '發薪日與補登通知' };
    var out = [];
    Object.keys(S).concat(Object.keys(old)).forEach(function (k) { if (out.indexOf(D[k] || k) < 0 && JSON.stringify(S[k]) !== JSON.stringify(old[k])) out.push(D[k] || k); });
    return out;
  }
  function viewRulesRaw() {
    var h = card('', '<h1>規則設定</h1><p class="lead" style="margin:0">修改即時重算並記錄。</p>', 'slim');
    h += fold('國定假日', ruleSum(['holidays'], '已設定 ' + S.holidays.length + ' 天' + (S.holidays.length ? '：' + S.holidays.slice(0, 3).map(function (x) { return (x.date || '').slice(5).replace('-', '/') + ' ' + x.name; }).join('、') + (S.holidays.length > 3 ? '…' : '') : '')), '<p class="muted">國定假日上班薪資 ×' + S.holidayMult + '，津貼不加倍；超過 8 小時的部分以加班費時薪 ×' + S.otHolidayMult + '。跨日班整段算在上班那一天。</p>' +
      '<div class="cal-wrap">' + calendarHTML() + '<div><table class="rtbl hol-list"><thead><tr><th>日期</th><th>名稱</th><th class="ed-only"></th></tr></thead><tbody>' + (S.holidays.length ? S.holidays.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).map(function (x) { var i = S.holidays.indexOf(x); return '<tr><td class="nowrap">' + (x.date || '（未填日期）').replace(/-/g, '/') + '</td><td>' + esc(x.name) + '</td><td class="ed-only"><button class="btn ghost sm" data-hdel="' + i + '">刪除</button></td></tr>'; }).join('') : '<tr><td colspan="3" class="muted">尚未設定</td></tr>') + '</tbody></table>' +
      '<div class="addrule"><b>＋從行事曆檔加入</b><span class="muted small">可匯入 .ics 或政府辦公日曆 CSV。</span><div class="row"><button class="btn sm" id="calImport">選擇行事曆檔</button><a class="btn ghost sm" href="https://data.gov.tw/dataset/14718" target="_blank" rel="noopener noreferrer">下載政府辦公日曆表 ↗</a></div></div></div></div>');
    h += fold('時薪', ruleSum(['rateNormal', 'rateBands', 'supportRates'], PT.rateText(S) + '｜支援專案：' + Object.keys(S.supportRates).sort().join('、')), '<h3>一般專案（A～D）</h3>' + bandEditor('N', '時薪', '元', num('rateNormal', S.rateNormal)) +
      Object.keys(S.supportRates).sort().map(function (L) { var c = S.supportRates[L]; return '<h3>支援 ' + L + ' 專案' + (L === 'E' ? '' : ' <span class="tag">公司新增</span> <button class="btn ghost sm" data-spdel="' + L + '">刪除專案</button>') + (PT.rateValid(c) ? '' : ' <span class="tag warn">時薪未填完整</span>') + '</h3>' + bandEditor(L, '時薪', '元', '<input type="number" data-spbase="' + L + '" value="' + (c.base || '') + '"' + (c.base > 0 ? '' : ' class="need"') + '>'); }).join('') +
      '<p class="muted small">結束早於開始表示跨日；00:00 表示到午夜。</p>' +
      '<div class="addrule"><b>＋新增規則：支援其他專案</b><span class="muted small">班表備註「支援F專案」時套用。</span><div class="row"><input id="spNew" maxlength="1" placeholder="專案代號，例如 F" style="width:12em"><button class="btn sm" id="spAdd">新增</button></div></div>');
    h += fold('晚班津貼（每小時）', ruleSum(['allowBands'], (S.allowBands || []).map(function (b) { return PT.bandLabel(b) + ' ' + b.amt + ' 元'; }).join('；') || '無津貼'), '<p class="muted">依班表時段計算；休息無津貼，遲到不扣津貼。</p>' + bandEditor('A', '每小時', '元'));
    var tiers = (S.restTiers || []).slice().sort(function (a, b) { return a.over - b.over; });
    var ex19 = S.restBefore19 === 'afterStart' ? '18:00–24:00 的班 → 休 18:00–18:30' : '18:00–24:00 的班 → 休 18:30–19:00';
    var ex19b = S.restFrom19 === 'before21' ? '19:30–24:00 的班 → 休 20:30–21:00' : '19:30–24:00 的班 → 休 19:30–20:00';
    h += fold('休息', ruleSum(['restTiers', 'restBefore19', 'restFrom19'], restTierText()), '<div class="rest2"><div><h3>① 休息時數</h3><table class="rtbl rest-tbl"><thead><tr><th>班表時數</th><th>休息</th></tr></thead><tbody>' +
      '<tr><td>' + (tiers.length ? PT.fmtDur(tiers[0].over) + '（含）以內' : '所有班') + '</td><td>不休息</td></tr>' +
      tiers.map(function (t, i) { var ix = S.restTiers.indexOf(t); return '<tr><td>超過 <input type="number" step="0.5" min="0" data-rt="' + ix + '" data-rf="over" value="' + (t.over / 60) + '"> 小時</td><td>休 <input type="number" step="5" min="0" data-rt="' + ix + '" data-rf="rest" value="' + t.rest + '"> 分 <button class="btn ghost sm" data-rtdel="' + ix + '">刪除</button></td></tr>'; }).join('') +
      '</tbody></table><p class="ed-only"><button class="btn ghost sm" id="rtAdd">＋新增級距</button></p><p class="muted small">班表備註可指定當日休息時數（例：用餐0.5小時）。</p></div>' +
      '<div><h3>② 休息時段</h3><table class="rtbl rest-tbl"><thead><tr><th>上班時間</th><th>休息時段</th><th>範例</th></tr></thead><tbody>' +
      '<tr><td>19:00 以前 <span class="tag">依逐字稿</span></td><td><select id="restBefore19"><option value="before19"' + sel(S.restBefore19, 'before19') + '>緊貼 19:00 之前</option><option value="afterStart"' + sel(S.restBefore19, 'afterStart') + '>一上班就扣</option></select></td><td class="small">' + ex19 + '</td></tr>' +
      '<tr><td>19:00–21:00 <span class="tag">依逐字稿</span></td><td><select id="restFrom19"><option value="afterStart"' + sel(S.restFrom19, 'afterStart') + '>一上班就扣</option><option value="before21"' + sel(S.restFrom19, 'before21') + '>緊貼 21:00 之前</option></select></td><td class="small">' + ex19b + '</td></tr>' +
      '<tr><td>22:00 以後（大夜） <span class="tag warn">待企業確認從幾點開始</span></td><td>半夜 00:00 起</td><td class="small">22:00–06:00 的班 → 休 00:00–01:00</td></tr></tbody></table>' +
      '<p class="muted small">大夜休息暫定 00:00 起（待企業確認）。休息無薪資、無津貼。</p></div></div>');
    var nr = S.noteRules || [];
    h += fold('班表備註', ruleSum(['noteRules'], '內建 2 種' + ((S.noteRules || []).length ? '＋公司新增 ' + S.noteRules.length + ' 條' : '')), '<table class="rtbl rest-tbl"><thead><tr><th>備註</th><th>說明</th><th></th></tr></thead><tbody>' +
      '<tr><td>支援○專案（例如「支援E專案」）</td><td>當日改用該專案時薪，成本計入該專案</td><td><span class="tag">內建</span></td></tr>' +
      '<tr><td>用餐○小時（例如「用餐0.5小時」）</td><td>當日休息改為○小時</td><td><span class="tag">內建</span></td></tr>' +
      nr.map(function (r, i) { return '<tr><td>「' + esc(r.text) + '」</td><td>' + (r.type === 'rest' ? '休息 ' + r.value + ' 小時' : r.type === 'support' ? '算支援 ' + esc(r.value) + ' 專案' : '不影響計薪（照班表時間）') + '</td><td><span class="tag">公司新增</span> <button class="btn ghost sm" data-nrdel="' + i + '">刪除</button></td></tr>'; }).join('') +
      '</tbody></table><p class="muted small">不在表內的備註會列入待處理，避免算錯。</p><button class="btn ghost" id="nrAdd">＋新增備註規則</button>');
    h += fold('加班與國定假日倍數', ruleSum(['ot1', 'ot2', 'holidayMult', 'otHolidayMult'], '加班 ×' + S.ot1 + '／×' + S.ot2 + '；國定假日薪資 ×' + S.holidayMult), kvTable([['加班前 2 小時', '× ' + num('ot1', S.ot1, 0.01), '一天超過 8 小時的前 2 小時'], ['加班第 3 小時起', '× ' + num('ot2', S.ot2, 0.01), ''], ['國定假日薪資', '× ' + num('holidayMult', S.holidayMult, 0.5), '津貼不加倍'], ['國定假日加班', '× ' + num('otHolidayMult', S.otHolidayMult, 0.5), '用加班費時薪計算']]));
    h += fold('最低工資表', ruleSum(['minWage'], (function () { var m = (S.minWage || []).slice().sort(function (a, b) { return a.from < b.from ? -1 : 1; }).pop(); return m ? '最新：' + (m.from || '').replace(/-/g, '/') + ' 起每小時 ' + m.hourly + ' 元' : '未設定'; })()), '<p class="muted">時薪低於最低工資時提醒，不自動調整。</p>' +
      '<div class="tbl-wrap"><table class="rtable"><thead><tr><th>生效日</th><th>每小時最低工資</th><th>備註</th><th></th></tr></thead><tbody>' +
      (S.minWage || []).map(function (m, i) { return '<tr>' + td('生效日', '<input type="date" data-mwd="' + i + '" value="' + m.from + '">') + td('每小時最低工資', '<input type="number" data-mwh="' + i + '" value="' + m.hourly + '" step="1">') + td('備註', '<input type="text" data-mwn="' + i + '" value="' + esc(m.note || '') + '">') + td('', '<button class="btn ghost sm" data-mwdel="' + i + '">刪除</button>') + '</tr>'; }).join('') +
      '</tbody></table></div><p class="row"><button class="btn ghost" id="mwAdd">＋新增一列</button><a class="btn ghost" href="https://www.mol.gov.tw/1607/28690/87756/87780/87783/lpsimplelist" target="_blank" rel="noopener noreferrer">勞動部歷年最低工資 ↗</a><a class="btn ghost" href="https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0030001" target="_blank" rel="noopener noreferrer">勞動基準法全文 ↗</a></p><p class="muted small">按鈕只會另開官方網頁，本系統不會傳送任何資料。</p>');
    var P = S.payday || {};
    h += fold('發薪日與補登通知', ruleSum(['payday'], P.day > 0 ? '每月 ' + P.day + ' 日發放' + (P.nextMonth ? '上個月' : '當月') + '薪資，發薪前 ' + P.remindDays + ' 天提醒' : '未設定'),
      '<p class="muted">發薪前提醒通知缺卡同仁補登，不影響薪資計算。</p>' +
      kvTable([['發薪日 <span class="tag warn">待企業確認</span>', '每月 <input type="number" id="payDay" min="0" max="31" step="1" value="' + (P.day || 0) + '" style="width:5em"> 日', '0＝不設定'], ['發放', '<select id="payNext"><option value="1"' + (P.nextMonth ? ' selected' : '') + '>上個月的薪資</option><option value="0"' + (P.nextMonth ? '' : ' selected') + '>當月的薪資</option></select>', ''], ['開始提醒', '發薪前 <input type="number" id="payRemind" min="0" max="31" step="1" value="' + (P.remindDays || 0) + '" style="width:5em"> 天', '首頁和待處理會提醒還沒通知的缺卡同仁']]) +
      '<p class="muted small">例：每月 5 日發上月薪資、提前 3 天提醒。月底無該日以最後一天計。</p>');
    h += fold('早退與缺卡', ruleSum(['earlyLeave', 'backpayNote'], S.earlyLeave === 'hold' ? '比照缺卡，當日不計薪' : '早退扣分鐘數'), kvTable([['早退 <span class="tag">假設</span>', '<select id="earlyLeave"><option value="hold"' + sel(S.earlyLeave, 'hold') + '>比照缺卡：當日不計薪，列入待處理</option><option value="deduct"' + sel(S.earlyLeave, 'deduct') + '>扣早退分鐘數（逐字稿無依據）</option></select>', ''], ['缺卡日補發說明 <span class="tag">待公司規定</span>', '<input type="text" id="backpayNote" value="' + esc(S.backpayNote) + '">', '會印在兼職薪資單上']]));
    h += fold('固定規則', '6 項，不可修改', '<table class="rtbl"><thead><tr><th>項目</th><th>規則</th></tr></thead><tbody><tr><th scope="row">遲到</th><td>依遲到分鐘數扣工時（不計秒數），扣上班開始時段的時薪；不扣津貼。</td></tr><tr><th scope="row">工時</th><td>依班表計算；晚退未備註不計加班；早到不另計。</td></tr><tr><th scope="row">加班</th><td>扣除休息與遲到後，每日超過 8 小時的部分為加班，取當日最後時段，以該時段時薪計算；加班時數僅計加班費。</td></tr><tr><th scope="row">加班費時薪</th><td>時薪＋當月每小時津貼（當月津貼總額 ÷ 當月正常工時，無條件進位；正常工時含國定假日、不含加班）。</td></tr><tr><th scope="row">進位</th><td>每日各時薪分段計算後無條件進位；國定假日先乘倍數再進位；加班費每日加總後無條件進位。</td></tr><tr><th scope="row">缺卡</th><td>補登前當日不計薪資、津貼與加班，不計入當月正常工時與人力成本。</td></tr></tbody></table>' +
      '<p class="row"><button class="btn ghost" id="resetRules">全部恢復預設值</button></p>');
    return h;
  }
  function sel(a, b) { return a === b ? ' selected' : ''; }

  /* ---------- 使用說明 ---------- */
  function viewHelp() {
    var html = viewHelpRaw(), qi = html.indexOf('</div>', html.indexOf('class="quick"')) + 6;
    var rest = html.slice(qi, html.lastIndexOf('</section>'));
    var parts = rest.split('<h2>').slice(1).map(function (seg) { var k = seg.indexOf('</h2>'); return innerFold('help-' + seg.slice(0, k), seg.slice(0, k), seg.slice(k + 5), false); });
    return html.slice(0, qi) + parts.join('') + '</section>';
  }
  /* 使用說明的流程圖：承辦、審核主管（docs/使用說明.docx 另有「網站怎麼運作」） */
  var HELP_DIAGRAMS = [
    { title: "流程圖：薪資承辦每個月怎麼用", sum: "照 1 → 8 的順序做，每一步寫出要按的按鈕", html: "<div class=\"dg\"><section class=\"dg-sheet\"><div class=\"dg-who\">薪資承辦</div>\n  <h2 class=\"dg-title\">承辦每個月怎麼用</h2>\n  <p class=\"dg-sub\">照 1 → 8 的順序做。藍色框是畫面上要按的按鈕。</p>\n  <div class=\"dg-legend\"><span><i style=\"background:#fff;border:1.5px solid #dce2e8\"></i>自己完成</span><span><i style=\"background:#fff6dc;border:1.5px solid #e3c46b\"></i>送出後要等審核主管核准</span><span><i style=\"background:#e5f4ea;border:1.5px solid #9cc9ad\"></i>收尾</span></div>\n\n  <div class=\"dg-once\">\n    <div class=\"dg-tag\">只有第一次：用主管給的臨時密碼登入</div>\n    <div class=\"dg-row\">\n      <div class=\"dg-mini\"><b>① 輸入帳號＋臨時密碼</b><span>帳號和臨時密碼由審核主管提供</span></div>\n      <div class=\"dg-harr\">→</div>\n      <div class=\"dg-mini\"><b>② 設定自己的密碼</b><span>至少 8 碼，要有英文和數字</span></div>\n      <div class=\"dg-harr\">→</div>\n      <div class=\"dg-mini\"><b>③ 保存復原碼</b><span>印出來或抄下來；忘記密碼時靠它重設</span></div>\n    </div>\n  </div>\n\n  <div class=\"dg-flow\">\n    <div class=\"dg-step\"><div class=\"dg-num\">1</div><div><h3>打開網站、登入</h3><p>選上次用的資料檔，輸入自己的帳號密碼。</p></div>\n      <div class=\"dg-click\"><small>按這裡</small><span class=\"dg-btn dg-solid\">繼續使用上次的資料檔</span></div></div>\n    <div class=\"dg-down\">↓</div>\n    <div class=\"dg-step\"><div class=\"dg-num\">2</div><div><h3>匯入這個月的班表和打卡</h3><p>把兩個 Excel 一起拖進框裡，系統會自動認出來並算好。</p></div>\n      <div class=\"dg-click\"><small>按這裡</small><span class=\"dg-btn\">匯入 Excel</span></div></div>\n    <div class=\"dg-down\">↓</div>\n    <div class=\"dg-step\"><div class=\"dg-num\">3</div><div><h3>處理「待處理」（缺卡補登）</h3><p>系統列出缺卡、早退的人，這些天先不計薪。</p>\n      <div class=\"dg-sub-flow\"><span class=\"dg-chip\">寄出補登通知</span><span class=\"dg-ar\">→</span><span class=\"dg-chip\">同仁回覆時間</span><span class=\"dg-ar\">→</span><span class=\"dg-chip\">按「補登」填上下班時間</span><span class=\"dg-ar\">→</span><span class=\"dg-chip\">確認金額</span></div></div>\n      <div class=\"dg-click\"><small>左側選單</small><span class=\"dg-btn\">待處理</span><br><span class=\"dg-btn\">補登</span></div></div>\n    <div class=\"dg-down\">↓</div>\n    <div class=\"dg-step\"><div class=\"dg-num\">4</div><div><h3>有獎金或扣款？加在薪資單上</h3><p>例如全勤獎金、勞健保自付額。沒有就跳過這步。</p></div>\n      <div class=\"dg-click\"><small>左側選單</small><span class=\"dg-btn\">薪資明細</span><br><span class=\"dg-btn\">管理加扣項</span></div></div>\n    <div class=\"dg-down\">↓</div>\n    <div class=\"dg-step dg-need\"><div class=\"dg-num\">5</div><div><h3>要改規則？送給主管審核<span class=\"dg-badge dg-w\">需要時才做</span></h3><p>例如時薪調整。改完按「完成編輯」→「送出審核」，<b>主管核准前照舊規則算</b>。</p></div>\n      <div class=\"dg-click\"><small>左側選單</small><span class=\"dg-btn\">規則設定</span><br><span class=\"dg-btn\">編輯規則</span><span class=\"dg-btn\">送出審核</span></div></div>\n    <div class=\"dg-down\">↓</div>\n    <div class=\"dg-step\"><div class=\"dg-num\">6</div><div><h3>印出報表</h3><p>一次產出：每人一頁的薪資單（給同仁）＋主管月報。</p></div>\n      <div class=\"dg-click\"><small>總覽頁</small><span class=\"dg-btn dg-solid\">一鍵產出本月報表</span></div></div>\n    <div class=\"dg-down\">↓</div>\n    <div class=\"dg-step dg-need\"><div class=\"dg-num\">7</div><div><h3>發薪後，申請關帳</h3><p>送出後由主管核准。還有待處理沒補完時，畫面會先提醒你。</p></div>\n      <div class=\"dg-click\"><small>薪資明細頁</small><span class=\"dg-btn\">關帳</span><span class=\"dg-btn\">送出申請</span></div></div>\n    <div class=\"dg-down\">↓</div>\n    <div class=\"dg-step dg-end\"><div class=\"dg-num\">8</div><div><h3>做完，退出檔案</h3><p>一定要退出，其他人才能接著編輯。</p></div>\n      <div class=\"dg-click\"><small>右上角</small><span class=\"dg-btn\">退出檔案</span></div></div>\n  </div>\n\n  <div class=\"dg-tips\">\n    <div class=\"dg-tip\"><b>同一時間只有一個人能改</b>別人正在用時，你打開會是「唯讀」，只能看不能改。</div>\n    <div class=\"dg-tip dg-w\"><b>這兩件事要主管核准</b>① 修改規則（例如時薪）<br>② 關帳</div>\n    <div class=\"dg-tip\"><b>忘記密碼</b>登入畫面按「忘記密碼？」，用復原碼重設；沒有復原碼請找主管。</div>\n  </div></section></div>" },
    { title: "流程圖：審核主管怎麼用", sum: "第一次建立資料檔與帳號；之後照順序審核申請", html: "<div class=\"dg\"><section class=\"dg-sheet\"><div class=\"dg-who\">審核主管</div>\n  <h2 class=\"dg-title\">審核主管怎麼用</h2>\n  <p class=\"dg-sub\">第一次要先把資料檔和帳號建好；之後主要的工作是「審核」承辦送來的申請。</p>\n\n  <div class=\"dg-once\">\n    <div class=\"dg-tag\">只有第一次：建立資料檔、開帳號給承辦</div>\n    <div class=\"dg-row\">\n      <div class=\"dg-mini\"><b>① 打開網站</b><span>按「第一次使用：建立資料檔」</span></div>\n      <div class=\"dg-harr\">→</div>\n      <div class=\"dg-mini\"><b>② 照畫面 4 步驟</b><span>選存放位置 → 建立帳號 → 保存復原碼 → 匯入班表打卡</span></div>\n      <div class=\"dg-harr\">→</div>\n      <div class=\"dg-mini\"><b>③ 開帳號給承辦</b><span>「帳號管理」→「新增人員」，設臨時密碼交給承辦</span></div>\n      <div class=\"dg-harr\">→</div>\n      <div class=\"dg-mini\"><b>④ 退出檔案</b><span>承辦才能開始使用</span></div>\n    </div>\n  </div>\n\n  <div class=\"dg-flow\">\n    <div class=\"dg-step\"><div class=\"dg-num\">1</div><div><h3>打開網站、登入</h3><p>和承辦一樣，用自己的帳號密碼登入。</p></div>\n      <div class=\"dg-click\"><small>按這裡</small><span class=\"dg-btn dg-solid\">繼續使用上次的資料檔</span></div></div>\n    <div class=\"dg-down\">↓</div>\n    <div class=\"dg-step\"><div class=\"dg-num\">2</div><div><h3>看首頁最上方的「待審核」</h3><p>承辦送來的申請都列在這裡。沒有申請時，這一塊不會出現。</p></div>\n      <div class=\"dg-click\"><small>總覽頁</small><span class=\"dg-btn\">待審核</span><span class=\"dg-btn dg-solid\">審核</span></div></div>\n    <div class=\"dg-down\">↓</div>\n    <div class=\"dg-order\">⚠️ <span><b>由上往下照順序審核</b>（先送的排上面）。如果同時有「規則修改」和「關帳」，<b>先審規則修改</b>，不然差額會變成補發。</span></div>\n    <div class=\"dg-down\">↓</div>\n    <div class=\"dg-branch\">\n      <div class=\"dg-bcard\"><h4>📋 規則修改（例如時薪）</h4><p>畫面會列出「目前 → 修改後」，以及每個月人力成本會差多少錢。</p>\n        <div class=\"dg-dec\"><div class=\"dg-ok\"><b>核准</b>：新規則馬上生效，全部重新計算</div><div class=\"dg-no\"><b>退回</b>：維持原規則，可以寫原因給承辦</div></div></div>\n      <div class=\"dg-bcard\"><h4>🔒 關帳</h4><p>畫面會顯示本月人數，以及還有沒有待處理。</p>\n        <div class=\"dg-dec\"><div class=\"dg-ok\"><b>核准</b>：記下每個人的實發金額；之後再改就列為補發／扣回</div><div class=\"dg-no\"><b>退回</b>：先不關帳，請承辦處理完再申請</div></div></div>\n    </div>\n    <div class=\"dg-down\">↓</div>\n    <div class=\"dg-step\"><div class=\"dg-num\">3</div><div><h3>想看細節？隨時可以查</h3><p>人力成本：各專案每月花多少錢。變更紀錄：誰在什麼時候改了什麼、金額變多少。</p></div>\n      <div class=\"dg-click\"><small>左側選單</small><span class=\"dg-btn\">人力成本</span><span class=\"dg-btn\">變更紀錄</span></div></div>\n    <div class=\"dg-down\">↓</div>\n    <div class=\"dg-step dg-end\"><div class=\"dg-num\">4</div><div><h3>做完，退出檔案</h3><p>其他人才能接著編輯。</p></div>\n      <div class=\"dg-click\"><small>右上角</small><span class=\"dg-btn\">退出檔案</span></div></div>\n  </div>\n\n  <div class=\"dg-tips\">\n    <div class=\"dg-tip\"><b>承辦忘記密碼又沒有復原碼</b>「帳號管理」→ 那個人的「重設密碼」，給他新的臨時密碼。</div>\n    <div class=\"dg-tip dg-w\"><b>打開時是「唯讀」？</b>代表承辦正在編輯。等對方退出，或按「開始編輯」接手後再審核。</div>\n    <div class=\"dg-tip\"><b>建議至少 2 位審核主管</b>主管只有一位時，這位主管忘記密碼又沒有復原碼，就沒人能重設。</div>\n  </div></section></div>" }
  ];
  function helpDiagrams() { return HELP_DIAGRAMS.map(function (d) { return fold(d.title, d.sum, d.html, { key: 'help-' + d.title }); }).join(''); }
  function viewHelpRaw() {
    return pageHead('使用說明', '', '') + helpDiagrams() + '<section class="card help">' +
      '<div class="quick"><h2>每月作業</h2><ol>' +
      '<li><b>匯入</b>：於「匯入資料」上傳班表與打卡紀錄（.xlsx、.xls、.csv）。</li>' +
      '<li><b>待處理</b>：發送補登通知並標記已通知。同仁回覆後，按缺卡那一列的「補登」填上下班時間；也可以只匯入有更正的打卡紀錄，系統依員編與日期更新。</li>' +
      '<li><b>薪資明細</b>：核對並列印薪資單（每日算式可在個人薪資明細畫面查看）；發薪後關帳。</li>' +
      '<li><b>人力成本</b>：查看各專案成本並列印主管月報。</li></ol></div>' +
      '<h2>開始使用與登入</h2><p>打開網站會先看到開始畫面，有三個選擇：</p><ul>' +
      '<li><b>開啟資料檔並登入</b>（平常每月）：選擇資料檔（.ptdata），輸入你的帳號密碼。用過一次後，Chrome／Edge 會記住，下次直接按「繼續使用上次的資料檔」。</li>' +
      '<li><b>第一次使用：建立資料檔</b>：照畫面上方的 4 個步驟做：① 選存放位置 → ② 建立你的帳號（第一位是審核主管）→ ③ 保存復原碼 → ④ 匯入班表與打卡。</li>' +
      '<li><b>只試算，不存檔</b>：不用登入，關閉網頁後資料會清除。之後想保存，可按右上角「建立新資料檔」。</li>' +
      '<li>忘記密碼：登入畫面按「忘記密碼？」，用帳號與復原碼重設；沒有復原碼請洽審核主管。</li></ul>' +
      '<h2>資料檔</h2><ul>' +
      '<li>資料檔就像上鎖的保險箱檔案：所有月份的資料和設定都在裡面，有加密，只有輸入帳號密碼才打得開。</li>' +
      '<li>Chrome／Edge 會自動存檔；其他瀏覽器每次修改後請按「下載資料檔」。</li>' +
      '<li>原始 Excel 與資料檔請存放於有權限控管的資料夾。</li></ul>' +
      '<h2>編輯權</h2><ul>' +
      '<li>同一時間僅一人可編輯，其他人為唯讀並自動更新畫面。</li>' +
      '<li>編輯完成請按「結束編輯」或「退出檔案」，其他人即可開始編輯。</li>' +
      '<li>未退出即關閉視窗時，本人重新開啟可直接編輯；他人需等待 3 分鐘。</li></ul>' +
      '<h2>帳號與身分</h2>' +
      '<table class="rtbl"><thead><tr><th>身分</th><th>權限</th></tr></thead><tbody>' +
      '<tr><th scope="row">審核主管</th><td>全部功能、帳號管理、審核</td></tr>' +
      '<tr><th scope="row">薪資承辦</th><td>匯入、待處理、薪資單、加扣項、關帳、規則（規則與關帳需審核）</td></tr>' +
      '<tr><th scope="row">專案主管</th><td>檢視總覽、待處理、人力成本、變更紀錄</td></tr>' +
      '<tr><th scope="row">檢視者</th><td>檢視總覽與人力成本</td></tr></tbody></table>' +
      '<ul><li>忘記密碼：由審核主管重設，或以復原碼重設。</li><li>身分用於區分操作權限，非加密保護。</li></ul>' +
      '<h2>格式</h2><ul>' +
      '<li>時數格式為「小時:分鐘」，例：8:30 為 8 小時 30 分。</li>' +
      '<li>待處理天數不計薪資與人力成本。</li>' +
      '<li>班表格式：「1800」換行「2400」或「18:00-24:00」；休假填「休」；備註如「支援E專案」「用餐0.5小時」。</li></ul>' +
      '<h2>快捷鍵</h2><ul>' +
      '<li><kbd>/</kbd>：搜尋員編或姓名，Enter 開啟薪資單。</li>' +
      '<li><kbd>←</kbd> <kbd>→</kbd>：切換月份；薪資單開啟時切換人員。</li>' +
      '<li><kbd>↑</kbd> <kbd>↓</kbd>：個人明細切換人員。</li>' +
      '<li><kbd>Esc</kbd>：關閉視窗。</li></ul>' +
      '</section>';
  }

  /* ---------- 互動 ---------- */
  /* 搜尋框即時篩選：注音、倉頡等輸入法選字期間不重畫畫面，選字完成後才篩選 */
  function liveSearch(inp, apply) {
    var run = function () {
      apply(); var pos = inp.selectionStart, id = inp.id; render();
      var n = id && $('#' + id); if (n) { n.focus(); n.setSelectionRange(pos, pos); }
    };
    inp.oninput = function (e) { if (e.isComposing) return; run(); };
    inp.addEventListener('compositionend', run);
  }
  function bindView() {
    bindApprovals();
    if (!can('edit')) { // 只能看的身分或唯讀開啟：會修改資料的按鈕一律停用
      $$('#view #bundleBtn, #view [data-export], #view [data-ign], #view [data-notify], #view [data-pnotice], #view [data-fixadd], #view [data-fixundo], #view [data-sendnotice], #view #copyNotice, #view input[type=file], #view #closeMonth, #view #reopenMonth, #view #clearAll, #view [data-clear], #view [data-exdel], #view #rulesEdit, #view #dfNew').forEach(function (b) { b.disabled = true; b.title = '目前為檢視權限'; });
      var dz0 = $('#drop'); if (dz0) dz0.classList.add('disabled');
    }
    var fi = $('#fileIn'); if (fi) fi.onchange = function () { addFiles(fi.files); fi.value = ''; };
    var dz = $('#drop');
    if (dz) {
      dz.ondragover = function (e) { e.preventDefault(); dz.classList.add('over'); };
      dz.ondragleave = function () { dz.classList.remove('over'); };
      dz.ondrop = function (e) { e.preventDefault(); dz.classList.remove('over'); addFiles(e.dataTransfer.files); };
      dz.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fi.click(); } };
    }
    $$('[data-goto]').forEach(function (b) { b.onclick = function () { if (b.dataset.month) UI.month = b.dataset.month; if (b.dataset.rsec) UI.rulesSec = b.dataset.rsec; go(b.dataset.goto); }; });
    $$('[data-month]').forEach(function (b) { if (b.dataset.goto) return; b.onclick = function () { UI.month = b.dataset.month; UI.dPage = 0; render(); }; });
    $$('[data-proj]').forEach(function (b) { b.onclick = function () { UI.proj = b.dataset.proj; render(); }; });
    $$('[data-filter]').forEach(function (b) { b.onclick = function () { UI.filter = b.dataset.filter; render(); }; });
    $$('[data-sort]').forEach(function (b) {
      var f = function () { var k = b.dataset.sort; UI.sort = { key: k, dir: UI.sort.key === k ? -UI.sort.dir : (['eid', 'name', 'home'].indexOf(k) >= 0 ? 1 : -1) }; render(); };
      b.onclick = f; b.onkeydown = function (e) { if (e.target === r && e.key === 'Enter') f(); };
    });
    var bb = $('#bundleBtn'); if (bb) bb.onclick = bundleDialog;
    $$('#view [data-wel]').forEach(function (b) { var a = b.dataset.wel; b.onclick = function () {
      if (a === 'open') openDataFile(); else if (a === 'new') createWizard(); else if (a === 'trial') { UI.trial = true; render(); } else if (a === 'back') { UI.trial = false; render(); }
    }; });
    document.querySelectorAll('[data-paytab]').forEach(function (b) { b.onclick = function () { UI.payTab = b.dataset.paytab; UI.dPage = 0; render(); }; });
    document.querySelectorAll('[data-pick]').forEach(function (b) { b.onclick = function () { selectPayPerson(b.dataset.pick, true); }; });
    var msl = $('#msList'); if (msl) { msl.scrollTop = UI.msScroll || 0; var on = msl.querySelector('.on'); if (on && (on.offsetTop < msl.scrollTop || on.offsetTop > msl.scrollTop + msl.clientHeight - 30)) on.scrollIntoView({ block: 'nearest' }); msl.onscroll = function () { UI.msScroll = msl.scrollTop; }; }
    var pf = $('#pickFiles'); if (pf) pf.onclick = function () { $('#hiddenFile').click(); };
    document.querySelectorAll('[data-ptab]').forEach(function (b) { b.onclick = function () { UI.pendTab = b.dataset.ptab; render(); }; });
    var sx = $('#showX'); if (sx) sx.onchange = function () { UI.showX = sx.checked; render(); };
    var sxd = $('#showXd'); if (sxd) sxd.onchange = function () { UI.showXd = sxd.checked; render(); };
    var pe = $('#payExport'); if (pe) pe.onclick = exportPayList;
    var de = $('#dExport'); if (de) de.onclick = exportDailyList;
    var q = $('#q'); if (q) liveSearch(q, function () { UI.q = q.value; });
    $$('[data-person]').forEach(function (r) { r.onclick = function () { if (UI.tab === 'pay') { UI.payTab = 'person'; UI.personEid = r.dataset.person; render(); return; } personModal(r.dataset.person); }; r.onkeydown = function (e) { if (e.key === 'Enter') personModal(r.dataset.person); }; });
    $$('[data-export]').forEach(function (b) { b.onclick = exportConfirm; });
    $$('[data-fixadd]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); var x = b.dataset.fixadd.split('|'); fixDialog(x[0], x[1]); }; });
    $$('[data-fixundo]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); undoFix(b.dataset.fixundo); }; });
    $$('[data-fixxls]').forEach(function (b) { b.onclick = function () { fixExcel(b.dataset.fixxls); }; });
    $$('[data-notify]').forEach(function (button) { button.onclick = function () {
      var key = button.dataset.notify;
      if (UI.notified[key]) delete UI.notified[key]; else UI.notified[key] = 1;
      markDirty();
      render();
      var next = $$('[data-notify]').find(function (item) { return item.dataset.notify === key; });
      (next || $('[data-filtersel="pendStatus"]') || $('#pq')).focus();
    }; });
    $$('[data-pnotice]').forEach(function (button) { button.onclick = function () {
      var day = pending().find(function (d) { return d.status === 'missing' && d.eid + '|' + d.date === button.dataset.pnotice; });
      if (!day) return;
      openModal('<div class="confirm"><h2>補登通知</h2><textarea class="notice-msg" rows="5" aria-label="通知內容" readonly>' +
        esc(noticeMsg(day.name, [day])) + '</textarea><p class="muted">傳送後請在待處理頁標記已通知。</p>' +
        '<div class="row"><button class="btn" id="pendingCopy">複製通知文字</button><button class="btn ghost" id="pendingClose">關閉</button></div></div>');
      $('#pendingCopy').onclick = function () { copyText(noticeMsg(day.name, [day])); };
      $('#pendingClose').onclick = function () { closeModal(); button.focus(); };
    }; });
    $$('[data-sendnotice]').forEach(function (b) { b.onclick = function () { sendNoticeDialog(b.dataset.sendnotice, Boolean(b.closest('.pending-page'))); }; });
    var cn = $('#copyNotice'); if (cn) cn.onclick = function () { copyText(noticeText(noticeList())); };
    var pa = $('#printAll'); if (pa) pa.onclick = function () {
      var list = filteredPeople();
      confirmBox('列印 ' + list.length + ' 人的薪資單', '每人 1 頁，列出各項金額與實發。<br>薪資單含個人姓名與薪資，請交給本人，勿外流。如要存成 PDF，請在列印視窗的「目的地」選「另存為 PDF」。', '開始列印', function () { withFixCheck(UI.month, list.map(function (p) { return p.eid; }), function () { PROG[UI.month] = PROG[UI.month] || {}; PROG[UI.month].slips = Date.now(); markDirty(); printHTML(list.map(simpleSlipHTML).join('')); }); });
    };
    $$('#view [data-exdel]').forEach(function (b) { b.onclick = function () { confirmBox('刪除這筆加扣項？', '刪除後無法復原（原始班表與打卡不受影響）。', '刪除', function () { var x0 = DB.extras.find(function (x) { return x.id === b.dataset.exdel; }); DB.extras = DB.extras.filter(function (x) { return x.id !== b.dataset.exdel; }); if (x0) logOnly('刪除加扣項', x0.eid + ' ' + monthLabel(x0.month) + '：' + x0.name2 + ' ' + money(x0.amount) + ' 元', x0.type === 'add' ? -x0.amount : x0.amount); render(); }); }; });
    var pb = $('#printBoss'); if (pb) pb.onclick = function () { (UI.month === '全部' ? monthsList() : [curMonth()]).forEach(function (x) { PROG[x] = PROG[x] || {}; PROG[x].report = Date.now(); }); markDirty(); printHTML(bossPrintHTML()); };
    $$('#clearAll, [data-clear]').forEach(function (b) { b.onclick = clearData; });
    var b1 = $('#dfNew'); if (b1) b1.onclick = createDataFile;
    var b2 = $('#dfOpen'); if (b2) b2.onclick = openDataFile;
    var b3 = $('#dfSave'); if (b3) b3.onclick = function () { saveNow().then(function (ok) { if (ok) toast('已存檔'); }); };
    var b4 = $('#dfDown'); if (b4) b4.onclick = downloadDataFile;
    var b4b = $('#dfDown2'); if (b4b) b4b.onclick = downloadDataFile;
    $$('[data-fold]').forEach(function (d) { d.addEventListener('toggle', function () { UI.open = UI.open || {}; UI.open[d.dataset.fold] = d.open; }); });
    $$('[data-payview]').forEach(function (b) { b.onclick = function () {
      // 在名單搜尋或篩選後切到個人頁：直接帶到名單上的第一位
      if (b.dataset.payview === 'person' && UI.payView !== 'person' && (UI.q.trim() || UI.proj !== '全部' || UI.filter !== 'all')) { var fp = filteredPeople()[0]; if (fp) UI.personEid = fp.eid; }
      UI.payView = b.dataset.payview; render(); }; });
    $$('[data-pp]').forEach(function (b) { b.onclick = function () {
      var ms = monthsList(), m = UI.month === '全部' || ms.indexOf(UI.month) < 0 ? ms[ms.length - 1] : UI.month;
      var plist = R.people.filter(function (p) { return p.month === m && (UI.proj === '全部' || p.home === UI.proj); }).sort(function (a, c) { return a.eid < c.eid ? -1 : 1; });
      var p = plist.find(function (x) { return x.eid === UI.personEid; }), i = plist.indexOf(p), a = b.dataset.pp;
      if (a === 'prev' && i > 0) { UI.personEid = plist[i - 1].eid; render(); }
      else if (a === 'next' && i < plist.length - 1) { UI.personEid = plist[i + 1].eid; render(); }
      else if (a === 'simple') withFixCheck(m, [p.eid], function () { PROG[m] = PROG[m] || {}; PROG[m].slips = Date.now(); markDirty(); printHTML(simpleSlipHTML(p)); });
      else if (a === 'modal') personModal(p.eid, m);
    }; });
    $$('[data-dpage]').forEach(function (b) { b.onclick = function () { UI.dPage = +b.dataset.dpage; render(); window.scrollTo(0, 0); }; });
    $$('[data-dday]').forEach(function (r) { var f = function () { var x = r.dataset.dday.split('|'); personModal(x[0], x[1], x[2]); }; r.onclick = function (e) { if (e.target.closest('input,button,a,label,select')) return; f(); }; r.onkeydown = function (e) { if (e.target === r && e.key === 'Enter') f(); }; });
    $$('[data-msel]').forEach(function (sl) { sl.onchange = function () { UI.month = sl.value; UI.dPage = 0; render(); }; });
    $$('[data-search]').forEach(function (inp) { liveSearch(inp, function () { UI[inp.dataset.search] = inp.value; UI.dPage = 0; }); });
    $$('[data-filtersel]').forEach(function (sl) { sl.onchange = function () { UI[sl.dataset.filtersel] = sl.value; UI.dPage = 0; render(); }; });
    $$('[data-ign]').forEach(function (b) { b.onclick = function () { noteRuleDialog(b.dataset.ign); }; });
    var cpm = $('#copyPM'); if (cpm) cpm.onclick = function () { copyText(pmText()); };
    var lk = $('#lockNow'); if (lk) lk.onclick = lockApp;
    $$('[data-step]').forEach(function (b) { b.onclick = function () { var m = b.dataset.m, st = b.dataset.step; UI.month = m; go(st); }; });
    var b5 = $('#dfPw'); if (b5) b5.onclick = changePassword;
    var b6 = $('#dfClose'); if (b6) b6.onclick = unlinkDataFile;
    var cm = $('#closeMonth'); if (cm) cm.onclick = function () { withFixCheck(UI.month, null, function () { closeMonth(UI.month); }); };
    var rm = $('#reopenMonth'); if (rm) rm.onclick = function () { reopenMonth(UI.month); };
    var ts = $('#tplSched'); if (ts) ts.onclick = function () { downloadTemplate('sched'); };
    var ei = $('#editImports'); if (ei) ei.onclick = function () { UI.editImports = !UI.editImports; render(); };
    $$('[data-delete-import]').forEach(function (button) {
      button.onclick = function () { deleteImport(DB.imports[Number(button.dataset.deleteImport)]); };
    });
    var tp = $('#tplPunch'); if (tp) tp.onclick = function () { downloadTemplate('punch'); };
    if (UI.tab === 'rules') bindRules();
    if (UI.tab === 'users') bindUsers();
  }
  function bindRules() {
    document.querySelectorAll('[data-rsec]').forEach(function (b) { b.onclick = function () { UI.rulesSec = b.dataset.rsec; document.querySelectorAll('[data-rsec]').forEach(function (x) { x.classList.toggle('on', x === b); }); document.querySelectorAll('[data-rsec-body]').forEach(function (x) { x.classList.toggle('on', x.dataset.rsecBody === b.dataset.rsec); }); }; });
    var re = $('#rulesEdit'); if (re) re.onclick = function () { if (!need('rules', '修改規則')) return; UI.rulesEdit = true; UI.rulesSnap = JSON.stringify(S); render(); };
    var rd = $('#rulesDone'); if (rd) rd.onclick = function () {
      var ch = rulesChangedSince(UI.rulesSnap || JSON.stringify(S));
      if (!ch.length) { UI.rulesEdit = false; render(); toast('無修改'); return; }
      if (approvalOn() && rulesDoneApproval(JSON.parse(UI.rulesSnap), ch)) return;
      openModal('<div class="confirm"><h2>確認規則修改</h2><p>這次編輯改了：</p><ul class="exlist">' + ch.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><p class="muted small">已套用並重新計算。要保留，或全部復原成編輯前的規則？</p><div class="row"><button class="btn" id="rkKeep">保留修改</button><button class="btn ghost" id="rkUndo">全部復原</button></div></div>');
      $('#rkKeep').onclick = function () { UI.rulesEdit = false; closeModal(); render(); toast('已保留修改'); };
      $('#rkUndo').onclick = function () { S = JSON.parse(UI.rulesSnap); saveSettings(); UI.rulesEdit = false; closeModal(); commit('復原規則設定', ch.join('、')); render(); toast('已取消修改'); };
    };
    function upd(label, extra) { commit(label || '修改規則設定', extra); saveSettings(); render(); toast(rulesPendingApproval() ? '已試算；按「完成編輯」送出審核' : '已套用新設定並重新計算'); }
    [['rateNormal', '基本時薪'], ['ot1', '加班前2小時倍率'], ['ot2', '加班第3小時起倍率'], ['holidayMult', '國定假日薪資倍數'], ['otHolidayMult', '國定假日加班倍數']].forEach(function (a) {
      var el = $('#' + a[0]); el.onchange = function () { var v = parseFloat(el.value); if (!(v > 0)) { toast('請輸入正確數字'); return; } S[a[0]] = v; upd('修改規則：' + a[1], '改為 ' + v); };
    });
    $$('[data-bf]').forEach(function (el) { el.onchange = function () {
      var key = el.dataset.bk, b = bandsOf(key)[+el.dataset.bi], f = el.dataset.bf, name = key === 'N' ? '一般時薪時段' : key === 'A' ? '晚班津貼時段' : '支援 ' + key + ' 專案時段';
      if (f === 'from' || f === 'to') { var m = parseTm(el.value); if (m == null) { toast('請輸入正確時間'); return; } b[f] = m; if (b.from === b.to) toast('開始和結束時間不能相同'); }
      else { var v = parseFloat(el.value); if (!(v >= 0)) { toast('請輸入正確數字'); return; } b[f] = v; }
      upd('修改規則：' + name, PT.bandLabel(b) + ' ' + (b.rate != null ? b.rate : b.amt) + ' 元');
    }; });
    $$('[data-badd]').forEach(function (b) { b.onclick = function () {
      var key = b.dataset.badd, list = bandsOf(key), base = key === 'N' ? S.rateNormal : key === 'A' ? 0 : S.supportRates[key].base;
      list.push(key === 'A' ? { from: 480, to: 540, amt: 0 } : { from: 480, to: 540, rate: base || null });
      saveSettings(); logOnly('新增規則：' + (key === 'N' ? '一般時薪' : key === 'A' ? '晚班津貼' : '支援 ' + key + ' 專案') + '時段', '請修改新時段的時間與金額'); render(); toast('已新增時段，請填入時間與金額');
    }; });
    $$('[data-bdel]').forEach(function (b) { b.onclick = function () { var key = b.dataset.bdel, list = bandsOf(key), x = list[+b.dataset.bi]; confirmBox('刪除此時段？', PT.bandLabel(x) + '（' + (x.rate != null ? x.rate : x.amt) + ' 元）', '刪除', function () { list.splice(+b.dataset.bi, 1); upd('刪除規則：時段', PT.bandLabel(x)); }); }; });
    $$('[data-spbase]').forEach(function (el) { el.onchange = function () { var v = parseFloat(el.value); if (!(v > 0)) { toast('請輸入大於 0 的時薪'); return; } S.supportRates[el.dataset.spbase].base = v; upd('修改規則：支援 ' + el.dataset.spbase + ' 專案基本時薪', '改為 ' + v + ' 元'); }; });
    $$('[data-spdel]').forEach(function (b) { b.onclick = function () { var L = b.dataset.spdel; confirmBox('刪除支援 ' + L + ' 專案的時薪？', '班表寫「支援' + L + '專案」的日子會改列為待處理。', '刪除', function () { delete S.supportRates[L]; upd('刪除規則：支援 ' + L + ' 專案時薪'); }); }; });
    $('#spAdd').onclick = function () { var L = ($('#spNew').value || '').trim().toUpperCase(); if (!/^[A-Z]$/.test(L)) { toast('請輸入一個英文字母，例如 F'); return; } if (S.supportRates[L]) { toast(L + ' 專案已經有規則'); return; } S.supportRates[L] = { base: null, bands: [] }; saveSettings(); logOnly('新增規則：支援 ' + L + ' 專案', '請填入基本時薪與各時段時薪'); render(); toast('已新增，請填入 ' + L + ' 專案的時薪'); };
    $$('[data-rt]').forEach(function (el) { el.onchange = function () { var t = S.restTiers[+el.dataset.rt], v = parseFloat(el.value); if (!(v >= 0)) { toast('請輸入正確數字'); return; } if (el.dataset.rf === 'over') t.over = Math.round(v * 60); else t.rest = Math.round(v); upd('修改規則：休息時數', restTierText()); }; });
    $$('[data-rtdel]').forEach(function (b) { b.onclick = function () { S.restTiers.splice(+b.dataset.rtdel, 1); upd('修改規則：休息時數', restTierText()); }; });
    $('#rtAdd').onclick = function () { var t = (S.restTiers || []).slice().sort(function (a, b) { return a.over - b.over; }), last = t[t.length - 1]; S.restTiers = (S.restTiers || []).concat([{ over: last ? last.over + 120 : 240, rest: last ? last.rest : 30 }]); upd('新增規則：休息級距', restTierText()); };
    ['restBefore19', 'restFrom19', 'earlyLeave', 'backpayNote'].forEach(function (id) { var el = $('#' + id); el.onchange = function () { S[id] = el.value; upd('修改規則設定'); }; });
    // 發薪日：只影響提醒，不重新計算薪資
    ['payDay', 'payNext', 'payRemind'].forEach(function (id) { var el = $('#' + id); if (el) el.onchange = function () {
      var P = S.payday = S.payday || { day: 0, nextMonth: true, remindDays: 3 }, v = parseInt(el.value, 10);
      if (id === 'payNext') P.nextMonth = el.value === '1';
      else { if (!(v >= 0 && v <= 31)) { toast('請輸入 0～31'); return; } if (id === 'payDay') P.day = v; else P.remindDays = v; }
      saveSettings(); logOnly('修改設定：發薪日與補登通知', P.day > 0 ? '每月 ' + P.day + ' 日發放' + (P.nextMonth ? '上個月' : '當月') + '薪資，發薪前 ' + P.remindDays + ' 天提醒' : '不設定發薪日'); render();
    }; });
    $$('[data-nrdel]').forEach(function (b) { b.onclick = function () { var r = S.noteRules[+b.dataset.nrdel]; S.noteRules.splice(+b.dataset.nrdel, 1); upd('刪除規則：班表備註', noteRuleText(r)); }; });
    $('#nrAdd').onclick = function () { noteRuleDialog(''); };
    $$('[data-cal]').forEach(function (b) { b.onclick = function () { UI.calMonth = b.dataset.cal; render(); }; });
    var cj = $('#calJump'); if (cj) cj.onchange = function () { if (cj.value) { UI.calMonth = cj.value; render(); } };
    $$('[data-day]').forEach(function (b) { b.onclick = function () { holidayDialog(b.dataset.day); }; });
    $('#calImport').onclick = importCalendar;
    $$('[data-hdel]').forEach(function (el) { el.onclick = function () { var x = S.holidays[+el.dataset.hdel]; S.holidays.splice(+el.dataset.hdel, 1); upd('修改規則：移除國定假日', (x.date || '') + ' ' + x.name); }; });
    $$('[data-mwd]').forEach(function (el) { el.onchange = function () { S.minWage[+el.dataset.mwd].from = el.value; upd('修改規則：最低工資表'); }; });
    $$('[data-mwh]').forEach(function (el) { el.onchange = function () { var v = parseFloat(el.value); if (!(v > 0)) { toast('請輸入正確金額'); return; } S.minWage[+el.dataset.mwh].hourly = v; upd('修改規則：最低工資表'); }; });
    $$('[data-mwn]').forEach(function (el) { el.onchange = function () { S.minWage[+el.dataset.mwn].note = el.value; upd('修改規則：最低工資表'); }; });
    $$('[data-mwdel]').forEach(function (el) { el.onclick = function () { S.minWage.splice(+el.dataset.mwdel, 1); upd('修改規則：最低工資表'); }; });
    $('#mwAdd').onclick = function () { S.minWage.push({ from: '', hourly: '', note: '' }); saveSettings(); render(); };
    $('#resetRules').onclick = function () { confirmBox('恢復預設值？', '所有規則將回到預設值。', '恢復', function () { S = JSON.parse(JSON.stringify(PT.DEFAULTS)); try { localStorage.removeItem('pt-rule-settings'); } catch (e) { /* 忽略 */ } commit('規則恢復預設值'); render(); toast('已恢復預設值'); }); };
  }
  var modalTrigger;
  function openModal(html, mode) {
    var modal = $('#modal'), body = $('#modalBody');
    if (modal.hidden) modalTrigger = document.activeElement;
    modal.classList.toggle('drawer', mode === 'drawer');
    body.innerHTML = html;
    var heading = body.querySelector('h1,h2,h3');
    if (heading) {
      heading.id = heading.id || 'modalTitle';
      modal.setAttribute('aria-labelledby', heading.id);
    } else modal.removeAttribute('aria-labelledby');
    modal.hidden = false;
    $('.app').inert = true;
    document.body.classList.add('modal-open');
    body.scrollTop = 0;
    modal.scrollTop = 0;
    body.focus({ preventScroll: true });
  }
  function closeModal() {
    $('#modal').hidden = true;
    $('.app').inert = false;
    document.body.classList.remove('modal-open');
    if (modalTrigger?.isConnected) modalTrigger.focus({ preventScroll: true });
    modalTrigger = null;
    // 等目前對話框的操作完成，再重新確認編輯權。
    if (FILE.readonly && FILE.roPrompt) setTimeout(function () {
      if (FILE.readonly && FILE.roPrompt && $('#modal').hidden) roTick();
    }, 0);
  }
  function confirmBox(title, msg, okText, fn) {
    openModal('<div class="confirm"><h2>' + esc(title) + '</h2><p>' + msg + '</p><div class="row"><button class="btn" id="cOk">' + esc(okText) + '</button><button class="btn ghost" id="cNo">取消</button></div></div>');
    $('#cOk').onclick = function () { var r = document.querySelector('#modal input[name=ver]:checked'); var v = r ? r.value : null; closeModal(); fn(v); };
    $('#cNo').onclick = closeModal;
  }
  function copyText(t) {
    function fallback() { var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { toast(document.execCommand('copy') ? '已複製' : '無法自動複製，請手動選取'); } catch (e) { toast('無法自動複製，請手動選取'); } ta.remove(); }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(function () { toast('已複製'); }, fallback); else fallback();
  }

  /* ---------- 匯出 ---------- */
  function exportConfirm() {
    if (!need('export', '下載含個資的報表')) return;
    confirmBox('匯出的檔案含有個資', '檔案含姓名、員編與薪資，請依公司規定保存。', '我了解，匯出', doExport);
  }
  function doExport() {
    var wb = XLSX.utils.book_new(), ms = monthsList(), rk = rateKeys();
    var sum = [['月份', '員工編號', '姓名', '所屬專案', '計薪天數', '暫不計薪天數'].concat(rk.map(function (r) { return '平日' + r + '(時:分)'; }), ['國定假日(時:分)', '支援他專案(時:分)', '正常工時合計(時:分)', '加班(時:分)', '遲到扣(分)', '休息扣(時:分)', '當月每小時津貼', '薪資', '津貼', '加班費', '小計(人力成本)', '其他加項', '扣項', '實發'])];
    R.people.forEach(function (p) { var t = p.t; sum.push([p.month, p.eid, p.name, p.home, t.paidDays, t.holdDays].concat(rk.map(function (r) { return hm(t.rateMin[r] || 0); }), [hm(t.holidayMin), hm(t.supportMin), hm(t.normalMin), hm(t.otMin), t.lateMin, hm(t.restMin), p.aph, t.wage, t.allowance, t.otPay, t.total].concat((function () { var ex = extrasFor(p.eid, p.month); return [ex.add, ex.ded, t.total + ex.add - ex.ded]; })()))); });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sum), '每人每月薪資');
    var det = [['日期', '星期', '員工編號', '姓名', '所屬專案', '成本歸屬專案', '國定假日', '班表', '班表原文', '上班打卡', '下班打卡', '狀態', '休息(時:分)', '休息時段', '遲到(分)', '正常工時(時:分)', '加班(時:分)', '各時薪時數', '薪資', '其中國定假日加給', '津貼', '加班費', '小計', '計算說明']];
    R.days.forEach(function (d) {
      var ok = d.status === 'ok';
      det.push([d.date, d.wk, d.eid, d.name, d.home, ok ? d.costProj : '', d.holiday, shiftText(d.raw), d.raw || '', d.punchIn != null ? PT.secText(d.punchIn) : '', d.punchOut != null ? PT.secText(d.punchOut) : '', PT.STATUS[d.status].label,
        ok ? hm(d.restMin) : '', ok && d.restMin ? PT.hhmm(d.restFrom, true) + '–' + PT.hhmm(d.restTo) : '', ok ? d.lateMin : '', ok ? hm(d.normalMin) : '', ok ? hm(d.otMin) : '',
        ok ? Object.keys(d.byRate).map(function (r) { return r + '元 ' + hm(d.byRate[r]); }).join('；') : '', ok ? d.wage : '', ok ? d.holidayPremium : '', ok ? d.allowance : '', ok ? d.otPay : '', ok ? d.wage + d.allowance + d.otPay : '', PT.explain(d, S).join('\n')]);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(det), '每日明細');
    var ps = costProjList(), cs = [['月份', '專案', '人數', '計薪人次', '正常工時(時:分)', '加班(時:分)', '薪資', '其中國定假日加給', '津貼', '加班費', '人力成本', '待處理未計入天數', '待處理班表時數(時:分)']];
    ms.forEach(function (m) { ps.forEach(function (p) { var c = R.cost[m + '|' + p]; if (c) cs.push([m, p + '專案', c.headcount, c.days, hm(c.normalMin), hm(c.otMin), c.wage, c.holidayPremium, c.allowance, c.otPay, c.total, c.pendDays, hm(c.pendSchedMin)]); }); });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cs), '專案人力成本');
    var pd = [['類別', '日期', '員工編號', '姓名', '專案', '班表', '班表原文', '上班打卡', '下班打卡', '原因', '處理方式', '已通知']];
    pending().forEach(function (d) { pd.push([PT.STATUS[d.status].label, d.date, d.eid, d.name, d.home, shiftText(d.raw), d.raw || '', d.punchIn != null ? PT.secText(d.punchIn) : '', d.punchOut != null ? PT.secText(d.punchOut) : '', d.reason, d.action, UI.notified[d.eid + '|' + d.date] ? '是' : '']); });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(pd), '待處理清單');
    var xs = [['月份', '員工編號', '姓名', '類別', '項目', '金額', '備註']];
    DB.extras.forEach(function (x) { xs.push([x.month, x.eid, x.name, x.type === 'add' ? '加項' : '扣項', x.name2, x.amount, x.note || '']); });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(xs), '其他加扣項');
    var diff = rulesDiff();
    var rl = [['項目', '設定值'], ['國定假日', S.holidays.map(function (h) { return h.date + ' ' + h.name; }).join('、')], ['一般時薪', PT.rateText(S)], ['支援專案時薪', Object.keys(S.supportRates).sort().map(function (L) { return PT.supportRateText(S, L); }).join('；')], ['晚班津貼時段', (S.allowBands || []).map(function (b) { return PT.bandLabel(b) + ' ' + b.amt + ' 元'; }).join('；')], ['休息', restTierText()], ['班表備註規則（公司新增）', (S.noteRules || []).map(noteRuleText).join('、') || '無'], ['加班倍率', '前2小時 ' + S.ot1 + '；第3小時起 ' + S.ot2 + '；國定假日 ×' + S.otHolidayMult], ['國定假日薪資倍數', S.holidayMult], ['早退處理', S.earlyLeave === 'hold' ? '比照缺卡暫不計薪' : '扣早退分鐘數'], ['與預設值不同的項目', diff.length ? diff.join('、') : '無（全部為預設值）'], ['匯出時間', new Date().toLocaleString('zh-TW')], ['注意', '本檔含個資，請妥善保管']];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rl), '計算規則');
    XLSX.writeFile(wb, 'PT薪資核算結果_' + monthsFileText(ms) + '.xlsx');
    toast('已匯出');
  }

  function downloadTemplate(kind) {
    var mv = ($('#tplMonth') || {}).value || tplDefaultMonth(), y = +mv.slice(0, 4), m = +mv.slice(5), n = new Date(Date.UTC(y, m, 0)).getUTCDate();
    var wb = XLSX.utils.book_new(), ym = '' + y + pad(m);
    if (kind === 'sched') {
      var hdr = ['姓名', '員工編號'], wk = [null, null];
      for (var d = 1; d <= n; d++) {
        var iso = y + '-' + pad(m) + '-' + pad(d);
        hdr.push(isoToDay(iso)); wk.push(PT.weekday(iso));
      }
      ['A', 'B', 'C', 'D'].forEach(function (p) {
        var ex = ['（範例）王小明', 'P9999'].concat(Array(n).fill('休')); ex[2] = '1800\n2400'; ex[3] = '2200\n0600'; ex[4] = '1800\n2400\n支援E專案'; ex[5] = '0900\n1900\n用餐0.5小時';
        var sheet = XLSX.utils.aoa_to_sheet(p === 'A' ? [hdr, wk, ex] : [hdr, wk]);
        sheet['!merges'] = [XLSX.utils.decode_range('A1:A2'), XLSX.utils.decode_range('B1:B2')];
        sheet['!cols'] = [{ width: 16.57 }, { width: 12 }].concat(hdr.slice(2).map(function () { return { width: 11 }; }));
        for (var col = 2; col < hdr.length; col++) sheet[XLSX.utils.encode_cell({ r: 0, c: col })].z = 'mm/dd';
        XLSX.utils.book_append_sheet(wb, sheet, p + '專案');
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['填寫說明'], ['1. 每個專案一張工作表，保留「A專案」等工作表名稱。'], ['2. 第一列是日期、第二列是星期，從第三列開始每人一列。'], ['3. 上班格填「1800」換行「2400」（Alt+Enter 換行），或「18:00-24:00」。休假填「休」。'], ['4. 跨日班直接寫下班時間，例如 2200 換行 0600。'], ['5. 例外寫在第三行：「支援E專案」、「用餐0.5小時」。'], ['6. A專案工作表的範例列（P9999）請刪除後再匯入。']]), '說明');
      XLSX.writeFile(wb, 'PT班表_範本_' + ym + '.xlsx');
    } else {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['專案', '員工編號', '姓名', '日期', '上班打卡', '下班打卡'], ['A專案', 'P9999', '（範例）王小明', y + '/' + pad(m) + '/01', y + '/' + pad(m) + '/01 17:55:00', y + '/' + pad(m) + '/02 00:03:00']]), ym);
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['填寫說明'], ['1. 一天一列。日期填上班那天（跨日班也是）。'], ['2. 打卡時間請寫完整日期與時間，例如 2026/10/01 17:55:00；跨日下班寫隔天日期。'], ['3. 只寫時間（例如 17:55）也可以，下班早於上班時系統視為隔天。'], ['4. 沒打卡就留空白，系統會列入待處理，不會自動補值。'], ['5. 範例列（P9999）請刪除後再匯入。']]), '說明');
      XLSX.writeFile(wb, 'PT打卡紀錄_範本_' + ym + '.xlsx');
    }
    toast('範本已下載');
  }

  /* ---------- 啟動 ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    $$('#nav button[data-tab]').forEach(function (b) { b.onclick = function () {
      if (b.disabled) return;
      go(b.dataset.tab);
    }; });
    $('#exportBtn').onclick = exportConfirm;
    // 深色／淺色：跟系統 → 淺色 → 深色 輪流切換，記在這台電腦
    var THEMES = { system: ['auto', '跟系統'], light: ['sun', '淺色'], dark: ['moon', '深色'] }, themePref = 'system';
    try { themePref = localStorage.getItem('pt-theme') || 'system'; } catch (e) { /* 忽略 */ }
    var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    var applyTheme = function () {
      var eff = themePref === 'system' ? (mq && mq.matches ? 'dark' : 'light') : themePref;
      document.documentElement.setAttribute('data-theme', eff);
      var tb = $('#themeBtn'); if (tb) { tb.innerHTML = ico(THEMES[themePref][0]) + ' 外觀：' + THEMES[themePref][1]; tb.title = '外觀：' + THEMES[themePref][1] + '（點選切換）'; }
    };
    applyTheme();
    if (mq && mq.addEventListener) mq.addEventListener('change', function () { if (themePref === 'system') applyTheme(); });
    $('#themeBtn').onclick = function () { themePref = { system: 'light', light: 'dark', dark: 'system' }[themePref]; try { localStorage.setItem('pt-theme', themePref); } catch (e) { /* 忽略 */ } applyTheme(); };
    $('#nameToggle').onchange = function () { if (this.checked && !can('pay')) { this.checked = false; need('pay', '顯示完整姓名'); return; } UI.showNames = this.checked; render(); };
    $('#hiddenFile').onchange = function () { addFiles(this.files); this.value = ''; };
    document.addEventListener('click', function (e) { var r = e.target.closest && e.target.closest('table.days tr.xrow'); if (!r || e.target.closest('button,a,input')) return; var x = r.nextElementSibling; if (x && x.classList.contains('exp')) { x.classList.toggle('open'); r.classList.toggle('open'); } });
    $('#rulesBar').onclick = function (e) { if (e.target.dataset.goto) go(e.target.dataset.goto); };
    $('#modal').onclick = function (e) { if (e.target.id === 'modal') closeModal(); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });
    // 快捷鍵：/ 搜尋同仁；← → 換月份（薪資單面板開著時換上一位／下一位）
    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var tg = e.target, typing = tg && (/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName) || tg.isContentEditable);
      if (typing || !(R && R.days.length)) return;
      var md = $('#modal'), open = !md.hidden;
      if (e.key === '/' && !open) { var gi = $('#gsearch input'); if (gi) { e.preventDefault(); gi.focus(); } return; }
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !open && UI.tab === 'pay' && (UI.payTab || 'person') === 'person') {
        var pl = filteredPeople(), pi = pl.map(function (x) { return x.eid; }).indexOf(UI.personEid), pj = pi + (e.key === 'ArrowUp' ? -1 : 1);
        if (pj >= 0 && pj < pl.length) { e.preventDefault(); selectPayPerson(pl[pj].eid, tg.matches('.ms-item')); }
        return;
      }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (open) { if (md.classList.contains('drawer')) { var nb = $(e.key === 'ArrowLeft' ? '#prevP' : '#nextP'); if (nb && !nb.disabled) { e.preventDefault(); nb.click(); } } return; }
      var ms = monthsList(), i = ms.indexOf(UI.month); if (i < 0) return;
      var j = i + (e.key === 'ArrowLeft' ? -1 : 1); if (j < 0 || j >= ms.length) return;
      e.preventDefault(); UI.month = ms[j]; UI.dPage = 0; render();
    });
    document.addEventListener('dragover', function (e) { e.preventDefault(); });
    document.addEventListener('drop', function (e) { e.preventDefault(); if (e.dataTransfer && e.dataTransfer.files.length && !e.target.closest('#drop')) addFiles(e.dataTransfer.files); });
    window.addEventListener('beforeunload', function (e) { if (DB.imports.length && (!FILE.key || FILE.dirty)) { e.preventDefault(); e.returnValue = ''; } });
    render();
  });
})();
