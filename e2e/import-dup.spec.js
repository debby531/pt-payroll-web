// 跨檔案合併班表：不同專案各交一個班表檔時的情況（小型假資料）。
const { test, expect } = require('@playwright/test');
const path = require('path');
const XLSX = require('../vendor/xlsx.full.min.js');

// 做一個班表 Excel（只在記憶體裡，不存檔）；第一列 P1 甲，日期 7/1、7/2
function schedFile(name, sheet, d1, d2) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['員工編號', '姓名', '2026/07/01', '2026/07/02'], ['P1', '甲', d1, d2]]), sheet);
  return { name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })) };
}
// 依序匯入（後匯入的檔案較新），回傳總覽的重點數字
async function importInOrder(page, files) {
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  await page.locator('#hiddenFile').setInputFiles(files);
  await expect(page.locator('#view .stat').first()).toBeVisible();
  return page.locator('#view .stat');
}

test('不同專案的班表檔排了同一人同一天：列為重複排班', async ({ page }) => {
  const kpi = await importInOrder(page, [
    schedFile('PT班表_202607_A專案.xlsx', 'A專案', '1800\n2200', null),
    schedFile('PT班表_202607_B專案.xlsx', 'B專案', '0900\n1300', null)
  ]);
  await expect(kpi.filter({ hasText: '其他異常' })).toContainText('1 筆');
  await expect(kpi.filter({ hasText: '待補登' })).toContainText('0 筆');
});

test('同一專案換檔名重交班表：用新的蓋掉舊的，不算重複', async ({ page }) => {
  const kpi = await importInOrder(page, [
    schedFile('PT班表_202607_A專案.xlsx', 'A專案', '1800\n2200', null),
    schedFile('PT班表_202607_A專案_更新.xlsx', 'A專案', '1900\n2300', null)
  ]);
  await expect(kpi.filter({ hasText: '其他異常' })).toContainText('0 筆');
  await expect(kpi.filter({ hasText: '待補登' })).toContainText('1 筆');
});

test('別的專案那天空白：不會蓋掉這個專案排的班', async ({ page }) => {
  // A 排 7/1，B 排 7/2（7/1 空白）→ 兩天都有班、都沒打卡 → 待補登 2 筆
  const kpi = await importInOrder(page, [
    schedFile('PT班表_202607_A專案.xlsx', 'A專案', '1800\n2200', null),
    schedFile('PT班表_202607_B專案.xlsx', 'B專案', null, '0900\n1300')
  ]);
  await expect(kpi.filter({ hasText: '待補登' })).toContainText('2 筆');
});

test('B 專案重交班表後，與 A 專案的重複排班仍待處理', async ({ page }) => {
  const kpi = await importInOrder(page, [
    schedFile('PT班表_202607_A專案.xlsx', 'A專案', '1800\n2200', null),
    schedFile('PT班表_202607_B專案.xlsx', 'B專案', '0900\n1300', null),
    schedFile('PT班表_202607_B專案_更新.xlsx', 'B專案', '1000\n1400', null)
  ]);
  await expect(kpi.filter({ hasText: '其他異常' })).toContainText('1 筆');
  await expect(kpi.filter({ hasText: '待補登' })).toContainText('0 筆');
});
