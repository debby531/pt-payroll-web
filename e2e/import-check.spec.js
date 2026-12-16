// 匯入檢查：用小型假資料測匯入時的特殊情況。
const { test, expect } = require('@playwright/test');
const path = require('path');
const XLSX = require('../vendor/xlsx.full.min.js');

// 做一個班表 Excel（只在記憶體裡，不存檔）
function schedFile(name, sheet, rows) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheet);
  return { name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })) };
}
async function importedRow(page, files, fileName) {
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  await page.locator('#hiddenFile').setInputFiles(files);
  await page.locator('#nav [data-tab="import"]').click();
  await page.getByText('已匯入的檔案', { exact: true }).click();
  return page.getByRole('row').filter({ hasText: fileName });
}

test('班表中間有一列看不出專案：只略過那一列，後面的人照常匯入，並寫出第幾列', async ({ page }) => {
  const row = await importedRow(page, [schedFile('PT班表_202607.xlsx', '班表', [
    [],
    ['員工編號', '姓名', '專案', '2026/07/01'],
    ['P1', '甲', 'A', '1800\n2200'],
    [],
    ['P2', '乙', null, '1800\n2200'],
    ['P3', '丙', 'B', '1800\n2200']
  ])], 'PT班表_202607.xlsx');
  await expect(row).toContainText('2 人、2 個班');
  await row.locator('summary').click();
  await expect(row).toContainText('第 5 列 P2');
});
