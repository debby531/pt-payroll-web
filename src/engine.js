/* ===== PT 薪資計算核心（純計算，不碰畫面） =====
 * 所有時間以「班表日期當天 00:00 起算的分鐘數」表示，跨日班的隔天時間 >= 1440。
 * 原始資料只讀不改；有疑問的資料只標記並暫不計薪。
 */
var PT = (function () {
  'use strict';

  var DEFAULTS = {
    holidays: [
      { date: '2026-09-25', name: '中秋節' },
      { date: '2026-09-28', name: '教師節' }
    ],
    holidayMult: 2,          // 國定假日薪資倍數
    rateNormal: 196,         // 一般專案：基本時薪（沒有列在時段裡的時間）
    rateBands: [{ from: 1260, to: 0, rate: 200 }],            // 21:00–24:00 時薪 200
    supportRates: { E: { base: 200, bands: [                  // 支援 E 專案：19 點前 200
      { from: 1140, to: 1260, rate: 210 }, { from: 1260, to: 1320, rate: 220 }, { from: 1320, to: 480, rate: 230 } ] } },
    allowBands: [            // 晚班津貼（每小時）；跨日時段 to < from
      { from: 1140, to: 1320, amt: 20 }, { from: 1320, to: 120, amt: 30 }, { from: 120, to: 480, amt: 50 } ],
    restTiers: [{ over: 240, rest: 30 }, { over: 360, rest: 60 }],  // 班表超過 4 小時休 30 分；超過 6 小時休 60 分
    otThreshold: 480,        // 一天超過 8 小時算加班（分鐘）
    ot1Minutes: 120,         // 加班前 2 小時
    ot1: 1.34, ot2: 1.67,    // 加班倍率
    otHolidayMult: 2,        // 國定假日加班：加班費時薪 × 2
    restBefore19: 'before19',   // 19點前上班：before19=緊貼19:00前 / afterStart=上班後立即
    restFrom19: 'afterStart',   // 19點(含)後上班：afterStart=上班後立即 / before21=緊貼21:00前
    restNight: 'midnight',      // 22點上的大夜：midnight=從00:00開始
    minWage: [                  // 歷年每小時最低工資（勞動部公告）
      { from: '2024-01-01', hourly: 183, note: '' },
      { from: '2025-01-01', hourly: 190, note: '' },
      { from: '2026-01-01', hourly: 196, note: '' },
      { from: '2027-01-01', hourly: 205, note: '' }
    ],
    noteRules: [],              // 公司新增的班表備註規則：{ text, type: ignore|rest|support, value }
    backpayNote: '補登完成、重新計算後，依公司規定補發。', // 缺卡日的補發說明（顯示在薪資單）
    earlyLeave: 'hold',         // 早退：hold=比照缺卡暫不計薪 / deduct=扣早退分鐘（假設）
    payday: { day: 0, nextMonth: true, remindDays: 3 } // 發薪日（只用來提醒補登通知，不影響計算；day 0＝未設定）
  };

  /* ---------- 小工具 ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hhmm(t, asStart) { // 分鐘 -> 文字
    var day = Math.floor(t / 1440), m = t - day * 1440;
    if (t === 1440 && !asStart) return '24:00';
    var s = pad(Math.floor(m / 60)) + ':' + pad(m % 60);
    return day > 0 ? '隔天' + s : s;
  }
  function fmtDur(min) {
    if (!min) return '0分';
    var h = Math.floor(min / 60), m = min % 60;
    return (h ? h + '小時' : '') + (m ? m + '分' : '');
  }
  function hrs(min) { return Math.round(min / 60 * 100) / 100; }
  function hm(min) { min = min || 0; return Math.floor(min / 60) + ':' + pad(min % 60); }
  function secText(s, date) {
    if (s == null) return '';
    var day = Math.floor(s / 86400), r = s - day * 86400;
    var t = pad(Math.floor(r / 3600)) + ':' + pad(Math.floor(r % 3600 / 60)) + ':' + pad(r % 60);
    if (!day) return t;
    if (!date) return '隔天' + t;
    var punchDate = new Date(Date.parse(date + 'T00:00:00Z') + day * 86400000);
    return (punchDate.getUTCMonth() + 1) + '/' + punchDate.getUTCDate() + ' ' + t;
  }
  var WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  function weekday(iso) {
    var p = iso.split('-');
    return WEEK[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()];
  }

  /* ---------- 解析班表格子 ---------- */
  function toHalf(s) {
    return s.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/：/g, ':').replace(/\r/g, '');
  }
  // 「到、至、~」只在時間那一行當成「-」；備註保留原文（否則「遲到」會變成「遲-」）
  function dashes(s) { return String(s).replace(/[－—–~～至到]/g, '-'); }
  function parseTok(tok) {
    tok = tok.trim(); var h, m, x;
    if ((x = /^(\d{1,2}):(\d{2})$/.exec(tok))) { h = +x[1]; m = +x[2]; }
    else if ((x = /^(\d{1,2})(\d{2})$/.exec(tok)) && tok.length >= 3) { h = +x[1]; m = +x[2]; }
    else if ((x = /^(\d{1,2})$/.exec(tok))) { h = +x[1]; m = 0; }
    else return null;
    if (m >= 60 || h > 24 || (h === 24 && m !== 0)) return null;
    return h * 60 + m;
  }
  // 回傳 {off:true} | {blank:true} | {error:'原因'} | {start,end,notes:[],support,restOverride}
  function parseShift(raw) {
    if (raw == null) return { blank: true };
    var text = String(raw).replace(/\r/g, '').trim();
    if (text === '') return { blank: true };
    if (/^(休|休假|例假|休息日|off|OFF)$/.test(text)) return { off: true };
    var lines = text.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    var start = null, end = null, rest;
    var first = toHalf(lines[0]), second = toHalf(lines[1] || '');
    var one = /^(\d{1,2}(?::?\d{2})?)\s*-\s*(\d{1,2}(?::?\d{2})?)$/.exec(dashes(first));
    if (one) { start = parseTok(one[1]); end = parseTok(one[2]); rest = lines.slice(1); }
    else if (lines.length >= 2 && /^\d{1,2}:?\d{2}$/.test(first) && /^\d{1,2}:?\d{2}$/.test(second)) {
      start = parseTok(first); end = parseTok(second); rest = lines.slice(2);
    }
    if (start == null || end == null)
      return { error: '系統看不出這格的上下班時間（應為「1800 換行 2400」或「18:00-24:00」這類寫法）' };
    if (start === 1440) return { error: '上班時間不能是 24:00' };
    if (end === start) return { error: '上班和下班寫成同一個時間，系統無法判斷是打錯還是上班 24 小時' };
    if (end < start) end += 1440;
    var out = { start: start, end: end, notes: rest, support: null, restOverride: null, unknown: [] };
    rest.forEach(function (n) {
      var a = /^支援\s*([A-Za-z])\s*專案$/.exec(n), b = /^用餐\s*([\d.]+)\s*(小時|分鐘|分)$/.exec(toHalf(n));
      if (a) out.support = a[1].toUpperCase();
      else if (b) out.restOverride = Math.round(+b[1] * (b[2] === '小時' ? 60 : 1));
      else out.unknown.push(n);
    });
    if (out.unknown.length) out.unknownOnly = true;
    if (out.unknown.length) out.error = '備註「' + out.unknown.join('、') + '」無對應規則';
    return out;
  }

  /* ---------- 時薪與津貼（時段可由公司增減） ---------- */
  function clock(m, isEnd) { if (isEnd && m === 0) return '24:00'; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  function bandLabel(b) { return clock(b.from) + '–' + clock(b.to, true) + (b.to <= b.from && b.to !== 0 ? '（跨日）' : ''); }
  // 時薪：以「上班那天 00:00」起算，跨日時段延續到隔天
  function inRateBand(t, b) { var end = b.to > b.from ? b.to : b.to + 1440; return (t >= b.from && t < end) || (t >= 1440 && t - 1440 >= b.from && t - 1440 < end); }
  // 津貼：看每天的時鐘時間
  function inClockBand(t, b) { var h = t % 1440; return b.to > b.from ? (h >= b.from && h < b.to) : (h >= b.from || h < b.to); }
  function rateCfg(sup, S) { return sup ? S.supportRates[sup] : { base: S.rateNormal, bands: S.rateBands || [] }; }
  function rateAt(t, sup, S) {
    var c = rateCfg(sup, S);
    for (var i = 0; i < c.bands.length; i++) if (inRateBand(t, c.bands[i])) return c.bands[i].rate;
    return c.base;
  }
  function allowBand(t, S) {
    var bs = S.allowBands || [];
    for (var i = 0; i < bs.length; i++) if (inClockBand(t, bs[i])) return bs[i];
    return null;
  }
  function allowAt(t, S) { var b = allowBand(t, S); return b ? b.amt : 0; }
  function allowBandName(t, S) { var b = allowBand(t, S); return b ? bandLabel(b) : ''; }
  function rateText(S, sup) {
    var c = rateCfg(sup, S);
    return '基本 ' + c.base + ' 元' + (c.bands.length ? '；' + c.bands.map(function (b) { return bandLabel(b) + ' ' + b.rate + ' 元'; }).join('；') : '');
  }
  function supportRateText(S, sup) { return sup + '專案時薪：' + rateText(S, sup); }
  function rateValid(c) { return !!(c && c.base > 0 && (c.bands || []).every(function (b) { return b.rate > 0 && b.from !== b.to; })); }

  // 把分鐘清單依某個值分段 -> [{from,to,val}]
  function segments(mins, fn) {
    var out = [];
    mins.forEach(function (t) {
      var v = fn(t), last = out[out.length - 1];
      if (last && last.to === t && last.val === v) last.to = t + 1;
      else out.push({ from: t, to: t + 1, val: v });
    });
    return out;
  }
  function rangesText(segs) { return segs.map(function (s) { return hhmm(s.from, true) + '–' + hhmm(s.to); }).join('、'); }

  /* ---------- 休息規則 ---------- */
  function tiers(S) { return (S.restTiers || []).slice().sort(function (a, b) { return a.over - b.over; }); }
  function restMinutes(len, override, S) {
    if (override != null) return override;
    var r = 0; tiers(S).forEach(function (t) { if (len > t.over) r = t.rest; });
    return r;
  }
  function restRule(len, override, S) {
    if (override != null) return '班表備註指定休息 ' + fmtDur(override);
    var hit = null; tiers(S).forEach(function (t) { if (len > t.over) hit = t; });
    if (!hit) { var ts = tiers(S); return '班表 ' + fmtDur(len) + (ts.length ? '，' + fmtDur(ts[0].over) + '（含）以內不用休息' : '，不用休息'); }
    return '班表 ' + fmtDur(len) + '，超過 ' + fmtDur(hit.over) + '，休息 ' + fmtDur(hit.rest);
  }
  function placeRest(s, e, R, S) {
    if (!R) return { from: s, to: s, why: '' };
    var from, why;
    if (s >= 1320) {
      from = 1440; why = '22:00 上班，休息自 00:00 起';
    } else if (s < 1140) {
      if (S.restBefore19 === 'afterStart') { from = s; why = '19:00 前上班，休息自上班起（設定）'; }
      else if (e < 1140) { from = e - R; why = '19:00 前上班，休息於下班前'; }
      else { from = 1140 - R; why = '19:00 前上班，休息於 19:00 前'; }
      if (from + R > 1140) return { error: '19點前上班，但19點前的時間不夠扣休息' };
    } else if (s < 1260) {
      if (S.restFrom19 === 'before21') { from = 1260 - R; why = '19:00 後上班，休息於 21:00 前（設定）'; }
      else { from = s; why = '19:00 後上班，休息於上班後、21:00 前'; }
      if (from + R > 1260 || from < s) return { error: '19點後上班，但21點前的時間不夠扣休息' };
    } else {
      return { error: '上班時間在21–22點之間，逐字稿沒有這種班的休息規則' };
    }
    if (from < s || from + R > e) return { error: '休息時段超出班表時間' };
    return { from: from, to: from + R, why: why };
  }

  /* ---------- 單日計算 ---------- */
  var STATUS = {
    ok: { label: '已計薪', kind: 'ok' },
    missing: { label: '缺卡', kind: 'hold' },
    early: { label: '早退', kind: 'hold' },
    badcell: { label: '班表無法判讀', kind: 'hold' },
    rule: { label: '規則無法套用', kind: 'hold' },
    badpunch: { label: '打卡異常', kind: 'hold' },
    dup: { label: '重複排班', kind: 'hold' },
    nosched: { label: '有打卡無排班', kind: 'info' }
  };

  function computeDay(sc, pu, S, holMap) {
    var base = sc || pu;
    var d = {
      eid: base.eid, name: base.name || (pu && pu.name) || '', home: (sc ? sc.home : pu.proj) || '',
      date: base.date, wk: weekday(base.date), raw: sc ? sc.raw : null,
      punchIn: pu ? pu.inSec : null, punchOut: pu ? pu.outSec : null, hasPunchRow: !!pu,
      src: sc ? sc.src : pu.src, holiday: holMap[base.date] || '', costProj: sc ? sc.home : (pu ? pu.proj : ''),
      wage: 0, allowance: 0, otPay: 0, normalMin: 0, otMin: 0, lateMin: 0, restMin: 0, earlyMin: 0,
      byRate: {}, lines: [], reason: '', action: ''
    };
    function hold(st, reason, action) { d.status = st; d.reason = reason; d.action = action; return d; }

    if (!sc || sc.parsed.off || sc.parsed.blank) {
      if (!pu) return null;
      d.raw = sc ? sc.raw : '（無班表）';
      return hold('nosched', '有打卡，班表為「' + (sc && sc.parsed.off ? '休' : '空白') + '」',
        '如有上班，請專案補班表後重新匯入。');
    }
    if (sc.dup) return hold('dup', '兩張班表皆有排班（' + sc.dup + '）', '請向專案確認正確班表，修正後重新匯入。');
    var p = sc.parsed;
    var nr = S.noteRules || [], findRule = function (n) {
      var legacy = dashes(toHalf(n));
      return nr.find(function (r) { return r.text === n; }) ||
        nr.find(function (r) { return r.text === legacy; });
    };
    var supX = p.support, restX = p.restOverride;
    if (p.error && p.unknownOnly && p.unknown.every(findRule)) {
      d.appliedNotes = p.unknown.map(function (n) {
        var r = findRule(n);
        if (r.type === 'rest') restX = Math.round(+r.value * 60);
        else if (r.type === 'support') supX = String(r.value).toUpperCase();
        return r;
      });
    }
    else if (p.error) { d.unknownNotes = p.unknownOnly ? p.unknown.slice() : null; return hold('badcell', p.error + '。班表原文：「' + String(sc.raw).replace(/\n/g, ' ⏎ ') + '」',
      p.unknownOnly ? '請向專案確認備註意義，新增備註規則或修正班表後重新匯入。' : '請向專案確認上班時段，修正班表後重新匯入。'); }
    if (supX && !rateValid(S.supportRates[supX]))
      return hold('badcell', '支援 ' + supX + ' 專案未設定時薪',
        '請至規則設定新增支援專案時薪。');

    var s = p.start, e = p.end, len = e - s, sup = supX;
    d.shiftStart = s; d.shiftEnd = e; d.schedMin = len; d.support = sup || '';
    if (sup) d.costProj = sup;

    // 休息
    var R = restMinutes(len, restX, S);
    var pl = placeRest(s, e, R, S);
    if (pl.error) return hold('rule', pl.error + '（班表 ' + hhmm(s) + '–' + hhmm(e) + '）', '請向專案確認休息時段。');
    d.restMin = R; d.restFrom = pl.from; d.restTo = pl.to; d.restOverride = restX;

    // 打卡
    if (!pu || pu.inSec == null || pu.outSec == null) {
      var miss = !pu ? '無打卡紀錄' : (pu.inSec == null && pu.outSec == null ? '缺上下班打卡' : pu.inSec == null ? '缺上班打卡' : '缺下班打卡');
      d.missType = miss;
      return hold('missing', miss, '請同仁補登，回覆後按「補登」填入時間，或重新匯入補登後的打卡檔。');
    }
    if (pu.outSec <= pu.inSec) return hold('badpunch', '下班打卡（' + secText(pu.outSec, d.date) + '）早於或等於上班打卡（' + secText(pu.inSec, d.date) + '）', '請確認打卡紀錄。');

    var late = pu.inSec > s * 60 ? Math.floor((pu.inSec - s * 60) / 60) : 0;
    var early = pu.outSec < e * 60 ? Math.floor((e * 60 - pu.outSec) / 60) : 0;
    if (late >= len) return hold('badpunch', '上班打卡（' + secText(pu.inSec, d.date) + '）晚於下班時間', '請確認打卡紀錄。');
    if (early > 0 && S.earlyLeave === 'hold') {
      d.earlyMin = early;
      return hold('early', '下班打卡 ' + secText(pu.outSec, d.date) + '，早於班表 ' + fmtDur(early),
        '請向專案確認（如請假）。');
    }

    // 工作分鐘
    var sched = [];
    for (var t = s; t < e; t++) if (t < pl.from || t >= pl.to) sched.push(t);
    var work = sched.slice(late);
    if (early > 0) work = work.slice(0, Math.max(0, work.length - early));
    d.lateMin = late; d.earlyMin = early;
    var normal = work.slice(0, S.otThreshold), ot = work.slice(S.otThreshold);
    d.normalMin = normal.length; d.otMin = ot.length;
    d._ot = ot.map(function (t) { return rateAt(t, sup, S); });
    d._otMins = ot;

    // 薪資（每種時薪分開算、各自無條件進位；國定假日先乘倍數再進位）
    var mult = d.holiday ? S.holidayMult : 1;
    var cnt = {};
    normal.forEach(function (t) { var r = rateAt(t, sup, S); cnt[r] = (cnt[r] || 0) + 1; });
    d.byRate = cnt;
    d.wageLines = Object.keys(cnt).map(Number).sort(function (a, b) { return a - b; }).map(function (r) {
      var amt = Math.ceil(cnt[r] * r * mult / 60);
      return { rate: r, min: cnt[r], mult: mult, amount: amt, base: Math.ceil(cnt[r] * r / 60), segs: rangesText(segments(normal, function (t) { return rateAt(t, sup, S); }).filter(function (g) { return g.val === r; })) };
    });
    d.wage = d.wageLines.reduce(function (a, b) { return a + b.amount; }, 0);
    d.holidayPremium = d.holiday ? d.wage - d.wageLines.reduce(function (a, b) { return a + b.base; }, 0) : 0;

    // 津貼（照班表時段、扣休息、不扣遲到）
    var al = 0, alc = {};
    sched.forEach(function (t) { var a = allowAt(t, S); if (a) { al += a; var k = allowBandName(t, S); alc[k] = alc[k] || { min: 0, per: a }; alc[k].min++; } });
    d.allowRaw = al / 60;
    d.allowance = Math.ceil(al / 60 - 1e-9);
    d.allowLines = Object.keys(alc).map(function (k) { return { band: k, min: alc[k].min, per: alc[k].per, amount: alc[k].min * alc[k].per / 60 }; });
    d.status = 'ok';
    d.calc = { late: late, early: early, R: R, pl: pl, len: len, sup: sup, workSegs: segments(normal, function (t) { return rateAt(t, sup, S); }), otSegs: segments(ot, function (t) { return rateAt(t, sup, S); }) };
    return d;
  }

  /* ---------- 加班費（需當月津貼） ---------- */
  function applyOT(d, aph, S) {
    d.aph = aph;
    if (!d.otMin) { d.otPay = 0; d.otLines = []; return; }
    var lines = [];
    if (d.holiday) {
      var num = 0, g = {};
      d._ot.forEach(function (r) { num += (r + aph) * S.otHolidayMult; g[r] = (g[r] || 0) + 1; });
      d.otPay = Math.ceil(num / 60 - 1e-9);
      Object.keys(g).forEach(function (r) { lines.push({ rate: +r, min: g[r], mult: S.otHolidayMult, tier: '國定假日' }); });
    } else {
      var m1 = Math.round(S.ot1 * 100), m2 = Math.round(S.ot2 * 100), n = 0, gg = {};
      d._ot.forEach(function (r, i) {
        var m = i < S.ot1Minutes ? m1 : m2; n += (r + aph) * m;
        var k = r + '|' + m; gg[k] = (gg[k] || 0) + 1;
      });
      d.otPay = Math.ceil(n / 6000 - 1e-9);
      Object.keys(gg).forEach(function (k) { var a = k.split('|'); lines.push({ rate: +a[0], min: gg[k], mult: +a[1] / 100, tier: +a[1] === m1 ? '前2小時' : '第3小時起' }); });
    }
    d.otLines = lines;
  }

  /* ---------- 計算全部 ---------- */
  function computeAll(schedMap, punchMap, S) {
    var holMap = {};
    S.holidays.forEach(function (h) { if (h.date) holMap[h.date] = h.name || '國定假日'; });
    var keys = {};
    Object.keys(schedMap).forEach(function (k) { keys[k] = 1; });
    Object.keys(punchMap).forEach(function (k) { keys[k] = 1; });
    var days = [];
    Object.keys(keys).sort().forEach(function (k) {
      var r = computeDay(schedMap[k], punchMap[k], S, holMap);
      if (r) days.push(r);
    });
    // 每人每月
    var months = {};
    days.forEach(function (d) {
      var mk = d.eid + '|' + d.date.slice(0, 7);
      var m = months[mk] || (months[mk] = { eid: d.eid, name: d.name, home: d.home, month: d.date.slice(0, 7), days: [], allowTotal: 0, normalTotal: 0 });
      if (d.name && !m.name) m.name = d.name;
      if (d.home && !m.home) m.home = d.home;
      m.days.push(d);
      if (d.status === 'ok') { m.allowTotal += d.allowance; m.normalTotal += d.normalMin; }
    });
    var people = Object.keys(months).map(function (k) {
      var m = months[k];
      m.aph = m.normalTotal ? Math.ceil(m.allowTotal * 60 / m.normalTotal - 1e-9) : 0;
      var t = { paidDays: 0, holdDays: 0, infoDays: 0, wage: 0, allowance: 0, otPay: 0, normalMin: 0, otMin: 0, lateMin: 0, restMin: 0, holidayMin: 0, supportMin: 0, rateMin: {} };
      m.days.forEach(function (d) {
        if (d.status === 'ok') {
          applyOT(d, m.aph, S);
          t.paidDays++; t.wage += d.wage; t.allowance += d.allowance; t.otPay += d.otPay;
          t.normalMin += d.normalMin; t.otMin += d.otMin; t.lateMin += d.lateMin; t.restMin += d.restMin;
          if (d.holiday) t.holidayMin += d.normalMin;
          else if (d.support) t.supportMin += d.normalMin;
          else Object.keys(d.byRate).forEach(function (r) { t.rateMin[r] = (t.rateMin[r] || 0) + d.byRate[r]; });
        } else if (STATUS[d.status].kind === 'hold') t.holdDays++;
        else t.infoDays++;
      });
      t.total = t.wage + t.allowance + t.otPay;
      m.t = t;
      return m;
    }).sort(function (a, b) { return a.month < b.month ? -1 : a.month > b.month ? 1 : a.eid < b.eid ? -1 : 1; });

    // 專案成本
    var cost = {};
    days.forEach(function (d) {
      var hold = STATUS[d.status].kind === 'hold';
      if (d.status !== 'ok' && !hold) return;
      var k = d.date.slice(0, 7) + '|' + d.costProj;
      var c = cost[k] || (cost[k] = { month: d.date.slice(0, 7), proj: d.costProj, wage: 0, allowance: 0, otPay: 0, normalMin: 0, otMin: 0, holidayPremium: 0, people: {}, days: 0, pendDays: 0, pendSchedMin: 0 });
      if (hold) { c.pendDays++; c.pendSchedMin += d.schedMin || 0; return; }
      c.wage += d.wage; c.allowance += d.allowance; c.otPay += d.otPay; c.normalMin += d.normalMin; c.otMin += d.otMin; c.holidayPremium += d.holidayPremium || 0; c.people[d.eid] = 1; c.days++;
    });
    Object.keys(cost).forEach(function (k) { var c = cost[k]; c.total = c.wage + c.allowance + c.otPay; c.headcount = Object.keys(c.people).length; });
    return { days: days, people: people, cost: cost };
  }

  /* ---------- 每日計算說明（給承辦與兼職同仁看） ---------- */
  function explain(d, S) {
    var L = [];
    if (d.status !== 'ok') { L.push('【' + STATUS[d.status].label + '】' + d.reason); L.push('處理方式：' + d.action); return L; }
    var c = d.calc;
    L.push('班表 ' + hhmm(d.shiftStart) + '–' + hhmm(d.shiftEnd) + '（共 ' + fmtDur(c.len) + '）' + (d.support ? '，支援' + d.support + '專案（' + supportRateText(S, d.support) + '）' : '') + (d.holiday ? '，國定假日（' + d.holiday + '）薪資×' + S.holidayMult + '、津貼不加倍' : ''));
    L.push('打卡 ' + secText(d.punchIn, d.date) + ' ～ ' + secText(d.punchOut, d.date) + '；工時依班表計算。');
    L.push(c.R ? '休息：' + restRule(c.len, d.restOverride, S) + '；' + c.pl.why + '，扣 ' + hhmm(c.pl.from, true) + '–' + hhmm(c.pl.to) + '（不計薪資與津貼）。'
      : '休息：' + restRule(c.len, null, S) + '。');
    if (c.late) L.push('遲到：上班打卡 ' + secText(d.punchIn, d.date) + '，遲到 ' + fmtDur(c.late) + '（不計秒數），扣 ' + fmtDur(c.late) + ' 工時；不扣津貼。');
    if (c.early) L.push('早退：扣 ' + fmtDur(c.early) + '（依設定）。');
    L.push('計薪工時：' + fmtDur(d.normalMin + d.otMin) + (d.otMin ? '，其中最後 ' + fmtDur(d.otMin) + ' 為加班（僅計加班費）' : '') + '。');
    d.wageLines.forEach(function (w) {
      L.push('薪資：時薪 ' + w.rate + ' × ' + fmtDur(w.min) + (w.mult > 1 ? ' × ' + w.mult + '倍' : '') + '（' + w.segs + '）= ' + (Math.round(w.min * w.rate * w.mult / 60 * 100) / 100) + ' → 無條件進位 ' + w.amount + ' 元');
    });
    if (d.allowLines.length) d.allowLines.forEach(function (a) { L.push('津貼：' + a.band + ' ' + fmtDur(a.min) + ' × 每小時' + a.per + ' = ' + a.amount + ' 元'); });
    else L.push('津貼：無晚班時段。');
    if (d.otMin) {
      L.push('加班費時薪 = 該時段時薪 + 當月每小時津貼 ' + d.aph + ' 元（當月津貼總額 ÷ 當月正常工時，無條件進位）');
      d.otLines.forEach(function (o) {
        L.push('加班費（' + o.tier + '）：(' + o.rate + ' + ' + d.aph + ') × ' + o.mult + ' × ' + fmtDur(o.min));
      });
      L.push('加班費合計（無條件進位）= ' + d.otPay + ' 元');
    }
    L.push('小計：薪資 ' + d.wage + ' + 津貼 ' + d.allowance + ' + 加班費 ' + d.otPay + ' = ' + (d.wage + d.allowance + d.otPay) + ' 元');
    return L;
  }

  /* ---------- 精簡版每日說明（薪資單用） ---------- */
  function explainShort(d, S) {
    var L = [];
    if (d.status !== 'ok') { L.push(d.status === 'missing' ? d.reason : STATUS[d.status].label + '：' + d.reason); return L; }
    var c = d.calc;
    if (c.R) L.push('休息 ' + hhmm(c.pl.from, true) + '–' + hhmm(c.pl.to) + '（' + (d.restOverride != null ? '班表備註指定休息 ' + fmtDur(c.R) : '班表 ' + fmtDur(c.len) + '，休 ' + fmtDur(c.R)) + '）');
    else L.push('無休息（班表 ' + fmtDur(c.len) + '）');
    if (d.appliedNotes) d.appliedNotes.forEach(function (r) { L.push('班表備註「' + r.text + '」：' + (r.type === 'rest' ? '休息 ' + fmtDur(Math.round(r.value * 60)) : r.type === 'support' ? '支援 ' + String(r.value).toUpperCase() + ' 專案' : '不影響計薪')); });
    if (c.late) L.push('遲到 ' + c.late + ' 分（' + secText(d.punchIn, d.date) + ' 打卡），扣 ' + c.late + ' 分工時');
    L.push('薪資：' + d.wageLines.map(function (w) { return w.rate + '元 × ' + fmtDur(w.min) + (w.mult > 1 ? ' × ' + w.mult + '倍' : '') + ' = ' + w.amount; }).join('；'));
    if (d.allowLines.length) L.push('津貼：' + d.allowLines.map(function (a) { return a.band + ' ' + fmtDur(a.min) + ' × ' + a.per + ' = ' + a.amount; }).join('；'));
    if (d.otMin) L.push('加班 ' + fmtDur(d.otMin) + '（' + rangesText(c.otSegs) + '）：' + d.otLines.map(function (o) { return '(' + o.rate + '+' + d.aph + ') × ' + o.mult + ' × ' + fmtDur(o.min); }).join('＋') + ' = ' + d.otPay);
    L.push('小計 ' + (d.wage + d.allowance + d.otPay) + ' 元');
    return L;
  }

  return {
    explainShort: explainShort, bandLabel: bandLabel, clock: clock, rateText: rateText, rateValid: rateValid, restRule: restRule,
    DEFAULTS: DEFAULTS, STATUS: STATUS, parseShift: parseShift, computeAll: computeAll, explain: explain,
    hhmm: hhmm, fmtDur: fmtDur, hrs: hrs, hm: hm, secText: secText, weekday: weekday, supportRateText: supportRateText
  };
})();
if (typeof module !== 'undefined') module.exports = PT;
