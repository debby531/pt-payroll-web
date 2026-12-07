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

test('待處理開啟薪資單時，抽屜內捲動並保留關閉按鈕', async ({ page }) => {
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const dir = path.resolve(__dirname, '../testdata');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f));
  await page.locator('#hiddenFile').setInputFiles(files);
  await page.locator('#nav [data-tab=pending]').click();

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 840 });
    await page.locator('.pend tbody tr').first().focus();
    await page.keyboard.press('Enter');

    const drawer = page.locator('#modal.drawer #modalBody');
    await expect(drawer.locator('.focusday')).toBeInViewport();
    // 「這天怎麼算」改成點列展開（不再用 details）：從待處理打開時，當天那一列要自動展開
    await expect(drawer.locator('.focusday + tr.exp')).toHaveClass(/open/);
    await expect(drawer.getByRole('button', { name: '關閉' })).toBeInViewport();
    expect(await drawer.evaluate(panel => ({
      top: panel.getBoundingClientRect().top,
      height: panel.clientHeight,
      scrolled: panel.scrollTop > 0,
      overlayScroll: panel.parentElement.scrollTop,
    }))).toEqual({ top: 0, height: 840, scrolled: true, overlayScroll: 0 });

    await page.keyboard.press('Escape');
    await expect(page.locator('#modal')).toBeHidden();
    await expect(page.locator('.pend tbody tr').first()).toBeFocused();
  }
});

test('薪資單可新增項目並列印，跨日打卡標示實際日期', async ({ page }) => {
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const dir = path.resolve(__dirname, '../testdata');
  await page.locator('#hiddenFile').setInputFiles(fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f)));
  await page.locator('#nav [data-tab=pending]').click();
  await page.locator('.pend tbody tr').first().click();
  const drawer = page.locator('#modalBody');
  await expect(drawer.locator('tr[data-date="2026-09-09"]')).toContainText('9/10 00:03:13');
  await expect(drawer.locator('#exForm')).toBeHidden();
  await drawer.getByRole('button', { name: '新增項目' }).click();
  await drawer.getByLabel('項目名稱').fill('測試獎金');
  await drawer.getByLabel('金額（元）').fill('100');
  await drawer.locator('#exAdd').click();
  await expect(drawer.locator('.adjustments tbody')).toContainText('測試獎金');
  await drawer.getByRole('button', { name: '列印薪資單', exact: true }).click();
  await expect(page.locator('#printArea article.simple')).toContainText('測試獎金');
});

test('主管報表：全部月份印總表＋各月月報；單月不顯示累計；薪資單沒有含明細版', async ({ page }) => {
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const dir = path.resolve(__dirname, '../testdata');
  await page.locator('#hiddenFile').setInputFiles(fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f)));
  await expect(page.locator('#topMonth select')).toHaveValue('2026-09');
  await page.locator('#nav [data-tab=boss]').click();
  // 單一月份：只印該月月報，不再有「累計」
  await page.locator('#printBoss').click();
  await expect(page.locator('#printArea article.boss')).toHaveCount(1);
  await expect(page.locator('#printArea')).toContainText('2026 年 9 月 兼職人力成本');
  await expect(page.locator('#printArea')).not.toContainText('累計');
  // 全部月份：第一頁是總表（月份寫成 7–9 月），後面依序是 7、8、9 月月報
  await page.locator('#topMonth select').selectOption('全部');
  await expect(page.locator('#view .ph-sum')).toContainText('2026 年 7–9 月 合計 3,272,203 元');
  await page.locator('#printBoss').click();
  const arts = page.locator('#printArea article.boss');
  await expect(arts).toHaveCount(4);
  await expect(arts.nth(0)).toContainText('2026 年 7–9 月 兼職人力成本合計');
  await expect(arts.nth(0)).toContainText('3,272,203');
  await expect(arts.nth(1)).toContainText('2026 年 7 月 兼職人力成本');
  await expect(arts.nth(3)).toContainText('2026 年 9 月 兼職人力成本');
  // 總覽的「一鍵產出」選全部月份時，也印總表＋各月月報，標題顯示全部月份合計
  await page.locator('#nav [data-tab=home]').click();
  await expect(page.locator('#view .ph-sum')).toContainText('2026 年 7–9 月 合計 3,272,203 元');
  await page.locator('#bundleBtn').click();
  await page.locator('#bxXlsx').uncheck();
  await expect(page.locator('#bxSlip')).toBeDisabled();
  await page.locator('#bxOk').click();
  await expect(arts).toHaveCount(4);
  await expect(arts.nth(0)).toContainText('2026 年 7–9 月 兼職人力成本合計');
  // 薪資單只剩一種列印方式
  await page.locator('#nav [data-tab=pay]').click();
  await expect(page.getByRole('button', { name: '列印含明細薪資單' })).toHaveCount(0);
});

test('同名補登 Excel 只更新檔內的員編與日期，保留其他月份', async ({ page }) => {
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const dir = path.resolve(__dirname, '../testdata');
  const input = page.locator('#hiddenFile');
  await input.setInputFiles(fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f)));
  await page.locator('#topMonth select').selectOption('全部');
  const pending = page.locator('#view .stat').filter({ hasText: '待補登' });
  await expect(pending).toContainText('12 筆');

  async function importCorrections(records) {
    const base64 = await page.evaluate(rows => {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
        ['專案', '員工編號', '姓名', '日期', '上班打卡', '下班打卡'],
        ...rows,
      ]), '打卡紀錄');
      return XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
    }, records);
    await input.setInputFiles({
      name: '補登紀錄.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(base64, 'base64'),
    });
  }

  const september = [
    ['A專案', 'P0012', '張家豪', '2026/09/03', '2026/09/03 19:30:00', '2026/09/04 00:00:36'],
    ['D專案', 'P0047', '覃思妤', '2026/09/04', '2026/09/04 14:00:00', '2026/09/04 22:00:00'],
    ['B專案', 'P0023', '吳心怡', '2026/09/12', '2026/09/12 16:00:00', '2026/09/12 19:04:51'],
    ['B專案', 'P0021', '任柏宇', '2026/09/18', '2026/09/18 09:53:23', '2026/09/18 19:00:00'],
  ];
  await importCorrections(september);
  await expect(page.locator('#modalBody')).toContainText('12 筆 → 8 筆');
  await page.locator('#isOk').click();

  await importCorrections([
    ['C專案', 'P0043', '侯欣怡', '2026/07/08', '2026/07/08 22:00:00', '2026/07/09 06:02:26'],
    ['B專案', 'P0015', '江家瑜', '2026/07/17', '2026/07/17 10:00:00', '2026/07/17 14:02:30'],
    ['C專案', 'P0039', '陳明哲', '2026/07/23', '2026/07/23 19:22:30', '2026/07/24 00:00:00'],
    ['A專案', 'P0003', '張大偉', '2026/07/27', '2026/07/27 18:00:00', '2026/07/28 00:00:00'],
    ['A專案', 'P0010', '嚴俊傑', '2026/08/03', '2026/08/03 10:00:00', '2026/08/03 14:00:44'],
    ['C專案', 'P0030', '許惠如', '2026/08/03', '2026/08/03 22:00:00', '2026/08/04 07:03:32'],
    ['B專案', 'P0026', '王若瑜', '2026/08/21', '2026/08/21 10:00:00', '2026/08/21 19:00:00'],
    ['C專案', 'P0033', '董嘉玲', '2026/08/26', '2026/08/26 19:24:17', '2026/08/27 00:00:00'],
  ]);
  await expect(page.locator('#modalBody')).toContainText('8 筆 → 0 筆');
  await page.locator('#isOk').click();

  // 檔案明確包含同一員工與日期時，仍依該筆最新內容更新。
  const changed = [...september[0]];
  changed[4] = '';
  await importCorrections([changed]);
  await expect(page.locator('#modalBody')).toContainText('0 筆 → 1 筆');
  await expect(page.locator('#modalBody')).toContainText('缺上班打卡');
});

test('搜尋框可用注音輸入：選字期間不重畫，選字完成後才篩選', async ({ page }) => {
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const dir = path.resolve(__dirname, '../testdata');
  await page.locator('#hiddenFile').setInputFiles(fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f)));
  await expect(page.locator('#view .stat').first()).toBeVisible();
  await page.click('#nav [data-tab="pay"]');
  const q = page.locator('#q');
  await q.click();
  const before = await q.elementHandle();
  // 模擬注音：選字中（isComposing）輸入框不能被換掉
  await page.evaluate(() => {
    const i = document.querySelector('#q');
    i.dispatchEvent(new CompositionEvent('compositionstart'));
    i.value = 'ㄔㄣˊ';
    i.dispatchEvent(new InputEvent('input', { isComposing: true, data: 'ㄔㄣˊ' }));
  });
  expect(await before.evaluate(el => el.isConnected)).toBe(true);
  await expect(q).toHaveValue('ㄔㄣˊ');
  // 選字完成：篩選並保留游標
  await page.evaluate(() => {
    const i = document.querySelector('#q');
    i.value = '陳';
    i.dispatchEvent(new InputEvent('input', { isComposing: false, data: '陳' }));
    i.dispatchEvent(new CompositionEvent('compositionend', { data: '陳' }));
  });
  await expect(page.locator('#q')).toHaveValue('陳');
  await expect(page.locator('#q')).toBeFocused();
  await expect(page.locator('.md-list')).toContainText('陳');
  await expect(page.locator('.md-list')).not.toContainText('P0002'); // 林小晴被篩掉
});
