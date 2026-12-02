// 整套驗算：把 7–9 月測試資料（假資料）丟進網頁，檢查重點數字。
// 這組數字與另一套獨立寫的 Python 版本（pt-payroll）一致。
const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

test('7–9 月：人力成本 3,272,203 元、55 人、待補登 12 筆', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const dir = path.resolve(__dirname, '../testdata');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f));
  await page.locator('#hiddenFile').setInputFiles(files);
  const kpi = page.locator('#view .stat'); // 總覽頁的重點數字
  // 預設顯示最新月份（9 月）；上方月份切到「全部月份」看 7–9 月合計
  await expect(page.locator('#topMonth select')).toHaveValue('2026-09');
  await page.locator('#topMonth select').selectOption('全部');
  await expect(kpi.filter({ hasText: '人力成本' })).toContainText('3,272,203 元');
  await expect(kpi.filter({ hasText: '計薪人數' })).toContainText('55 人');
  await expect(kpi.filter({ hasText: '待補登' })).toContainText('12 筆');
  expect(errors).toEqual([]);
});
