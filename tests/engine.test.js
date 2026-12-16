// 計算規則的手算測試：每題先人工算出答案，再讓 engine.js 算，兩邊必須一致。
// 執行：node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const PT = require('../src/engine.js');

const H = 60;
const S = () => JSON.parse(JSON.stringify(PT.DEFAULTS));

// 算一天：raw＝班表格子；late＝遲到秒數；早到/準時打卡
function day(raw, opts = {}) {
  const { lateSec = 0, date = "2026-07-01", settings = S() } = opts;
  const outSec = "outSec" in opts ? opts.outSec : undefined;
  const parsed = PT.parseShift(raw);
  const sc = { eid: 'T001', name: '測試', home: 'A', date, raw, parsed, src: 'test' };
  const pu = { eid: 'T001', name: '測試', proj: 'A', date,
    inSec: parsed.start * 60 + lateSec, outSec: outSec === undefined ? parsed.end * 60 : outSec, src: 'test' };
  const r = PT.computeAll({ ['T001|' + date]: sc }, { ['T001|' + date]: pu }, settings);
  return r.days[0];
}
const wages = d => Object.fromEntries(d.wageLines.map(w => [w.rate, w.amount]));

test('班表格子：跨日、支援、用餐備註、休', () => {
  let p = PT.parseShift('2200\n0600');
  assert.equal(p.start, 22 * H); assert.equal(p.end, 30 * H);
  assert.equal(PT.parseShift('1800\n2200\n支援E專案').support, 'E');
  assert.equal(PT.parseShift('0900\n1900\n用餐0.5小時').restOverride, 30);
  assert.ok(PT.parseShift('休').off);
});

test('班表備註保留原文：「遲到」不會變成「遲-」，照班表打的備註規則對得上', () => {
  // 時間那一行的「到」「至」「~」仍可當成「-」
  const t = PT.parseShift('18:00到22:00');
  assert.equal(t.start, 18 * H); assert.equal(t.end, 22 * H);
  const p = PT.parseShift('1800\n2200\n遲到');
  assert.deepEqual(p.unknown, ['遲到']);
  // 承辦照班表打「遲到」，設成不影響計薪：18–22 照常計薪 196×3＋200×1＝788 元，津貼 20×3＝60 元
  const s = S(); s.noteRules = [{ text: '遲到', type: 'ignore' }];
  const d = day('1800\n2200\n遲到', { settings: s });
  assert.equal(d.status, 'ok');
  assert.deepEqual(wages(d), { 196: 588, 200: 200 }); assert.equal(d.allowance, 60);
  // 舊版資料檔裡存的是被改過的「遲-」，也要繼續對得上
  const old = S(); old.noteRules = [{ text: '遲-', type: 'ignore' }];
  assert.equal(day('1800\n2200\n遲到', { settings: old }).status, 'ok');
  const both = S();
  both.noteRules = [{ text: '遲-', type: 'rest', minutes: 30 }, { text: '遲到', type: 'ignore' }];
  const exact = day('1800\n2200\n遲到', { settings: both });
  assert.equal(exact.appliedNotes[0].type, 'ignore');
  assert.deepEqual(wages(exact), { 196: 588, 200: 200 });
});

test('上下班時間相同（多半是打錯）：列入待處理，不當成 24 小時班', () => {
  // 1800-1800 若當成 18:00 到隔天 18:00，會算出 15 小時加班、加班費 6,244 元；正確做法是不計薪、請承辦確認
  for (const raw of ['1800-1800', '0800\n0800', '00:00-00:00']) {
    const p = PT.parseShift(raw);
    assert.ok(p.error, raw + ' 應判為無法判讀');
  }
  const date = '2026-07-01', raw = '1800\n1800';
  const sc = { eid: 'T001', name: '測試', home: 'A', date, raw, parsed: PT.parseShift(raw), src: 'test' };
  const pu = { eid: 'T001', name: '測試', proj: 'A', date, inSec: 18 * 3600, outSec: 42 * 3600, src: 'test' };
  const d = PT.computeAll({ ['T001|' + date]: sc }, { ['T001|' + date]: pu }, S()).days[0];
  assert.equal(d.status, 'badcell');
  assert.equal(d.wage + d.allowance + d.otPay, 0);
});

test('正常的跨日班不受影響：18:00–02:00 仍是 8 小時班', () => {
  const p = PT.parseShift('1800\n0200');
  assert.equal(p.error, undefined);
  assert.equal(p.end - p.start, 8 * H);
});

test('19:30–24:00：休 30 分扣在 19:30–20:00', () => {
  const d = day('1930\n2400');
  assert.deepEqual([d.restFrom, d.restTo], [19 * H + 30, 20 * H]);
  assert.deepEqual(wages(d), { 196: 196, 200: 600 });
  assert.equal(d.allowance, 100); assert.equal(d.otMin, 0);
});

test('18:00–24:00：休 30 分緊貼 19 點前', () => {
  const d = day('1800\n2400');
  assert.deepEqual([d.restFrom, d.restTo], [18 * H + 30, 19 * H]);
  assert.deepEqual(wages(d), { 196: 490, 200: 600 });
  assert.equal(d.allowance, 120);
});

test('大夜 22:00–06:00：休 00:00–01:00', () => {
  const d = day('2200\n0600');
  assert.deepEqual([d.restFrom, d.restTo], [24 * H, 25 * H]);
  assert.deepEqual(wages(d), { 196: 980, 200: 400 });
  assert.equal(d.allowance, 290); assert.equal(d.normalMin, 7 * H);
});

test('大夜 22:00–09:00：加班 2 小時取最後面，津貼照班表', () => {
  const d = day('2200\n0900');
  assert.deepEqual(wages(d), { 196: 1176, 200: 400 });
  assert.equal(d.otMin, 120); assert.equal(d.allowance, 390);
  // 當月只有這天：每小時津貼 390÷8 = 48.75 → 49；(196+49)×1.34×2 = 656.6 → 657
  assert.equal(d.aph, 49); assert.equal(d.otPay, 657);
});

test('遲到 10 分 37 秒：扣 10 分、扣上班開始那段時薪、津貼不扣', () => {
  const d = day('1800\n2200', { lateSec: 10 * 60 + 37 });
  assert.equal(d.lateMin, 10);
  assert.deepEqual(wages(d), { 196: 556, 200: 200 });
  assert.equal(d.allowance, 60);
});

test('秒數不算：晚 42 秒不算遲到', () => {
  assert.equal(day('1800\n2200', { lateSec: 42 }).lateMin, 0);
});

test('國定假日：薪資 ×2、津貼不加倍', () => {
  const d = day('1800\n2200', { date: '2026-09-25' });
  assert.deepEqual(wages(d), { 196: 1176, 200: 400 });
  assert.equal(d.allowance, 60);
});

test('支援 E 專案：時薪照 E 專案、成本算 E', () => {
  const d = day('1800\n2200\n支援E專案');
  assert.deepEqual(wages(d), { 200: 200, 210: 420, 220: 220 });
  assert.equal(d.allowance, 60); assert.equal(d.costProj, 'E');
});

test('用餐備註 0.5 小時造成加班', () => {
  const d = day('0900\n1900\n用餐0.5小時');
  assert.deepEqual(wages(d), { 196: 1568 });
  assert.equal(d.otMin, 90); assert.ok(d.allowance === 0);
});

test('08:00–21:00：休息扣 18–19，加班 4 小時', () => {
  const d = day('0800\n2100');
  assert.deepEqual([d.restFrom, d.restTo], [18 * H, 19 * H]);
  assert.deepEqual(wages(d), { 196: 1568 });
  assert.equal(d.otMin, 240); assert.equal(d.allowance, 40);
});

test('遲到會減少加班', () => {
  assert.equal(day('2200\n0700', { lateSec: 15 * 60 }).otMin, 0);
  const d = day('2200\n0800', { lateSec: 15 * 60 });
  assert.equal(d.otMin, 45); assert.equal(d.normalMin, 8 * H);
});

test('休息與遲到分開扣：19:30–24:00 遲到 10 分', () => {
  assert.deepEqual(wages(day('1930\n2400', { lateSec: 600 })), { 196: 164, 200: 600 });
  assert.deepEqual(wages(day('1830\n2400', { lateSec: 600 })), { 196: 360, 200: 600 });
});

test('休息不會扣到 21–24 點', () => {
  for (const raw of ['1930\n2400', '1900\n2400', '1800\n2400', '1500\n2400', '2200\n0700']) {
    const d = day(raw);
    assert.ok(!(d.restFrom < 24 * H && d.restTo > 21 * H), raw);
  }
});

test('缺下班卡：當天待補登、不計薪', () => {
  const d = day('1800\n2200', { outSec: null });
  assert.equal(d.status, 'missing'); assert.equal(d.wage, 0);
});

test('發薪日設定只用來提醒，不影響任何金額', () => {
  // 同一個 18–24 遲到 5 分的班：不設發薪日、設每月 5 日，金額必須完全相同
  const a = day('1800\n2400', { lateSec: 5 * 60 });
  const s = S(); s.payday = { day: 5, nextMonth: true, remindDays: 3 };
  const b = day('1800\n2400', { lateSec: 5 * 60, settings: s });
  assert.deepEqual([b.wage, b.allowance, b.otPay, b.normalMin], [a.wage, a.allowance, a.otPay, a.normalMin]);
});
