// 整套驗算：把 7–9 月測試資料（假資料）丟進網頁，檢查重點數字。
// 這組數字與另一套獨立寫的 Python 版本（pt-payroll）一致。
const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

test('匯入頁可刪除單一檔案，並依剩餘資料重算', async ({ page }) => {
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const dir = path.resolve(__dirname, '../testdata');
  await page.locator('#hiddenFile').setInputFiles(fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f)));
  await page.locator('#nav [data-tab="import"]').click();
  await page.getByText('已匯入的檔案', { exact: true }).click();
  const target = page.getByRole('row').filter({ hasText: 'PT打卡紀錄_202609.xlsx' });
  await expect(target).toBeVisible();
  await expect(page.getByRole('columnheader', { name: '提醒' })).toHaveCount(0);
  await page.getByRole('button', { name: '編輯檔案', exact: true }).click();
  await target.getByRole('button', { name: /刪除檔案/ }).click();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(target).toBeVisible();
  await target.getByRole('button', { name: /刪除檔案/ }).click();
  await page.locator('#cOk').click();
  await expect(target).toHaveCount(0);
  await expect(page.getByRole('row').filter({ hasText: 'PT班表_202609.xlsx' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'PT打卡紀錄_202608.xlsx' })).toBeVisible();
  await page.locator('#nav [data-tab="home"]').click();
  const cost = page.locator('#view .stat').filter({ hasText: '人力成本' });
  await expect(cost).toContainText('0 元');
  await page.locator('#topMonth select').selectOption('2026-08');
  await expect(cost).toContainText('1,059,340 元');
});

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

test('待處理的員工抽屜直接顯示每日明細，保留關閉按鈕', async ({ page }) => {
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
    await expect(drawer.locator('.slip-head + h3')).toHaveText('每日明細');
    await expect(drawer.locator('.slip-kind')).toHaveCount(0);
    await expect(drawer).not.toContainText('如對薪資有疑問');
    await expect(drawer.getByRole('button', { name: '新增項目' })).toHaveCount(0);
    await expect(drawer.getByText('計薪規則（時段表、休息、加班、國定假日）', { exact: true })).toHaveCount(0);
    await expect(drawer.locator('.focusday')).toBeInViewport();
    // 「這天怎麼算」改成點列展開（不再用 details）：從待處理打開時，當天那一列要自動展開
    await expect(drawer.locator('.focusday + tr.exp')).toHaveClass(/open/);
    await expect(drawer.getByRole('button', { name: '關閉' })).toBeInViewport();
    expect(await drawer.evaluate(panel => ({
      top: panel.getBoundingClientRect().top,
      height: panel.clientHeight,
      overlayScroll: panel.parentElement.scrollTop,
    }))).toEqual({ top: 0, height: 840, overlayScroll: 0 });

    await page.keyboard.press('Escape');
    await expect(page.locator('#modal')).toBeHidden();
    await expect(page.locator('.pend tbody tr').first()).toBeFocused();
  }
});

test('薪資明細切換員工與月份時直接顯示每日明細', async ({ page }) => {
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const dir = path.resolve(__dirname, '../testdata');
  await page.locator('#hiddenFile').setInputFiles(fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f)));
  await page.locator('#nav [data-tab=pay]').click();
  await page.locator('table.pay [data-person="P0002"] button').click();
  const detail = page.locator('#modal.person-card');
  await expect(detail.locator('h2')).toContainText('P0002');
  await expect(detail.getByRole('heading', { name: '每日明細' })).toBeVisible();
  await expect(detail.locator('.paybox2, .slip-kind')).toHaveCount(0);
  await detail.locator('#personExtrasSection summary').click();
  await expect(detail.locator('#exNew')).toBeVisible();
  await detail.locator('#closeModal').click();
  await page.locator('#topMonth select').selectOption('全部');
  await page.locator('table.pay [data-person="P0001"] button').click();
  const months = page.locator('#modal [data-open-month]');
  await expect(months).toHaveCount(3);
  await months.first().click();
  await expect(detail.locator('h2')).toContainText('P0001');
  await expect(detail.getByRole('heading', { name: '每日明細' })).toBeVisible();
});

test('薪資單可新增項目並列印，跨日打卡標示實際日期', async ({ page }) => {
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const dir = path.resolve(__dirname, '../testdata');
  await page.locator('#hiddenFile').setInputFiles(fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f)));
  await page.locator('#nav [data-tab=pending]').click();
  const pendingRow = page.locator('.pend tbody tr').first();
  const [eid] = (await pendingRow.getAttribute('data-dday')).split('|');
  await pendingRow.click();
  const drawer = page.locator('#modalBody');
  await expect(drawer.locator('tr[data-date="2026-09-09"]')).toContainText('9/10 00:03:13');
  await drawer.locator('#printSimple').click();
  await expect(page.locator('#printArea article.simple .slip-kind').first()).toHaveText('薪資單');
  await drawer.getByRole('button', { name: '關閉' }).click();
  await page.locator('#nav [data-tab=home]').click();
  await page.locator('#gsearch input').fill(eid);
  await page.locator('[data-gs="' + eid + '"]').click();
  await expect(drawer.locator('#exForm')).toBeHidden();
  await drawer.locator('#personExtrasSection summary').click();
  await drawer.locator('#exNew').click();
  await drawer.locator('#exPreset').selectOption('custom');
  await drawer.getByLabel('項目名稱').fill('測試獎金');
  await drawer.getByLabel('金額（元）').fill('100');
  await drawer.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(drawer.locator('.adjustment-items')).toContainText('測試獎金');
  await drawer.locator('#printSimple').click();
  await expect(page.locator('#printArea article.simple')).toContainText('測試獎金');
});

test('人力成本切換單月與期間，各專案使用相同範圍的統計', async ({ page }) => {
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const dir = path.resolve(__dirname, '../testdata');
  await page.locator('#hiddenFile').setInputFiles(fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f)));
  await page.locator('#nav [data-tab=boss]').click();

  const month = page.locator('#topMonth select');
  const monthly = page.locator('table.costsum');
  const costs = page.locator('table.costbar');
  const metrics = page.locator('details[data-fold="boss-schedule-metrics"]');
  for (const [value, label] of [['2026-07', '7 月'], ['2026-08', '8 月'], ['2026-09', '9 月']]) {
    await month.selectOption(value);
    await expect(monthly.locator('th.cur')).toHaveText(label);
    await expect(monthly.locator('xpath=ancestor::section[1]')).toContainText('另有 4 天待處理尚未計入');
    await expect(costs.locator('thead th')).toHaveText(['專案', '本月成本', '較上月', '薪資', '津貼', '加班費', '人數']);
    await expect(costs.locator('tbody .hbar b')).toHaveText(await monthly.locator('tbody td.cur').allTextContents());
  }
  await month.selectOption('全部');
  await expect(monthly.locator('th.cur')).toHaveCount(0);
  await expect(monthly.locator('xpath=ancestor::section[1]')).toContainText('另有 12 天待處理尚未計入');
  await expect(page.getByRole('heading', { name: '2026 年 7–9 月各專案', exact: true })).toBeVisible();
  await expect(costs.locator('thead th')).toHaveText(['專案', '期間成本', '佔比', '期間薪資', '期間津貼', '期間加班費']);
  await expect(costs.locator('tbody .hbar b')).toHaveText(await monthly.locator('tbody td:last-child').allTextContents());

  const observations = page.locator('.box').filter({ has: page.getByRole('heading', { name: '排班觀察', exact: true }) });
  await expect(observations.locator('li')).toHaveText([
    'A專案人力成本 2026 年 7 月至2026 年 9 月增加 69,252 元（47.0%）。',
    'C專案津貼 149,010 元，佔成本 11.9%。',
  ]);
  await month.selectOption('2026-09');
  await expect(observations.locator('li')).toHaveText([
    'B專案人力成本較上月增加 58,150 元（25.1%）。',
    'C專案津貼 51,510 元，佔成本 11.5%。',
  ]);
  await expect(page.getByText(/顯示全部 \d+ 條觀察/)).toHaveCount(0);
  await expect(metrics.locator('table')).toBeHidden();
  await metrics.locator('summary').click();
  await expect(metrics.locator('table')).toBeVisible();
  await expect(metrics.locator('thead')).toContainText('加班天數');
  await expect(metrics.locator('thead')).not.toContainText('加班費占比');
  await expect(page.getByText('各專案每月人力成本明細', { exact: true })).toHaveCount(0);
});

test('主管報表：全部月份印總表＋各月月報；單月不顯示累計；薪資單沒有含明細版', async ({ page }) => {
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const dir = path.resolve(__dirname, '../testdata');
  await page.locator('#hiddenFile').setInputFiles(fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f)));
  await expect(page.locator('#topMonth select')).toHaveValue('2026-09');
  await page.locator('#nav [data-tab=boss]').click();
  // 單一月份：只印該月月報，不再有「累計」
  await page.locator('#exportBtn').click();
  await page.locator('#bxPreviewBoss').click();
  await expect(page.locator('#printArea article.boss')).toHaveCount(1);
  await expect(page.locator('#printArea h1')).toHaveText('兼職人力成本月報');
  await expect(page.locator('#printArea .report-period')).toHaveText('2026 年 9 月');
  await expect(page.locator('#printArea')).not.toContainText('累計');
  await page.locator('#bxNo').click();
  // 全部月份：第一頁是總表（月份寫成 7–9 月），後面依序是 7、8、9 月月報
  await page.locator('#topMonth select').selectOption('全部');
  await expect(page.locator('#view .ph-sum')).toContainText('2026 年 7–9 月 合計 3,272,203 元');
  await page.locator('#exportBtn').click();
  await page.locator('#bxPreviewBoss').click();
  const arts = page.locator('#printArea article.boss');
  await expect(arts).toHaveCount(4);
  await expect(arts.nth(0).locator('h1')).toHaveText('兼職人力成本報表');
  await expect(arts.nth(0).locator('.report-period')).toHaveText('2026 年 7–9 月');
  await expect(arts.nth(0)).toContainText('3,272,203');
  await expect(arts.locator('.report-period')).toHaveText(['2026 年 7–9 月', '2026 年 7 月', '2026 年 8 月', '2026 年 9 月']);
  await expect(arts.nth(0).locator('table thead th')).toHaveText(['專案', '2026/07', '2026/08', '2026/09', '合計', '佔比']);
  const firstMonth = arts.nth(1);
  await expect(firstMonth.locator('h2')).toHaveText(['一、成本彙總', '二、各專案成本', '三、備註']);
  await expect(firstMonth.locator('.report-summary thead th')).toHaveText(['項目', '本月', '佔比']);
  await expect(firstMonth.locator('.report-projects thead th')).toHaveText(['專案', '本月', '佔比', '人數']);
  await expect(arts.nth(2).locator('.report-notes li')).toHaveText([
    'C專案津貼 52,810 元，佔成本 12.4%。',
    '本月有 4 天缺卡，班表共 26小時30分未計入。',
  ]);
  await expect(arts.nth(3).locator('.report-notes li')).toHaveText([
    'B專案人力成本較上月增加 58,150 元（25.1%）。',
    'C專案津貼 51,510 元，佔成本 11.5%。',
    '本月有 4 天缺卡，班表共 30小時30分未計入。',
  ]);
  await expect(arts.nth(3).locator('.report-projects tfoot td').last()).toHaveText('55（去重）');
  await expect(arts.nth(3).locator('.report-small')).toContainText('5,297:40');
  await expect(arts.nth(3).locator('.report-summary')).toContainText('−2,010');
  for (const monthly of (await arts.all()).slice(2)) {
    await expect(monthly.locator('h2')).toHaveText(['一、成本彙總', '二、各專案成本', '三、增減原因', '四、備註']);
    const delta = await monthly.locator('.report-summary tfoot td').nth(2).textContent();
    await expect(monthly.locator('.report-reasons tfoot td')).toHaveText(delta);
  }
  await page.locator('#bxNo').click();
  // 總覽的匯出入口同樣支援全部月份
  await page.locator('#nav [data-tab=home]').click();
  await expect(page.locator('#view .ph-sum')).toHaveCount(0);
  await expect(page.locator('#view .stat').filter({ hasText: '人力成本' })).toContainText('3,272,203 元');
  await page.locator('#exportBtn').click();
  await page.locator('#bxXlsx').uncheck();
  await page.locator('#bxBoss').check();
  await expect(page.locator('#bxSlip')).toBeDisabled();
  await page.locator('#bxOk').click();
  await expect(arts).toHaveCount(4);
  await expect(arts.nth(0).locator('h1')).toHaveText('兼職人力成本報表');
  await expect(arts.nth(0).locator('.report-period')).toHaveText('2026 年 7–9 月');
  // 薪資單只剩一種列印方式
  await page.locator('#nav [data-tab=pay]').click();
  await expect(page.getByRole('button', { name: '列印含明細薪資單' })).toHaveCount(0);
});

test('缺卡按「補登」：確認時間與金額、列印前再確認、可下載補登檔、重新匯入原檔仍保留、可取消', async ({ page }) => {
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const dir = path.resolve(__dirname, '../testdata');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f));
  await page.locator('#hiddenFile').setInputFiles(files);
  await page.locator('#topMonth select').selectOption('全部');
  const kpi = page.locator('#view .stat');
  await expect(kpi.filter({ hasText: '待補登' })).toContainText('12 筆');
  await page.locator('#topMonth select').selectOption('2026-09');
  await page.locator('#nav [data-tab=pending]').click();
  await expect(page.locator('.pending-page .box-head').filter({ hasText: '缺卡' }).locator('.box-sum')).toHaveCount(0);
  // P0012 9/3 班表 19:30–24 缺上班卡；補登 19:30、24:00
  await page.locator('[data-fixadd="P0012|2026-09-03"]').click();
  const modal = page.locator('#modalBody');
  await expect(modal.locator('#fxInDate')).toHaveValue('2026-09-03');
  await expect(modal.locator('#fxOutDate')).toHaveValue('2026-09-04');
  await expect(modal.locator('#fxOut')).toHaveValue('00:00'); // 已有的下班卡先帶入
  await modal.locator('#fxIn').fill('19:30');
  await modal.locator('#fxNote').fill('同仁 LINE 回覆');
  await modal.locator('#fxOutDate').fill('2026-09-03');
  await modal.locator('#fxNext').click();
  await expect(modal.locator('#fxErr')).toHaveText('下班的日期與時間必須晚於上班。');
  await modal.locator('#fxOutDate').fill('2026-09-04');
  await modal.locator('#fxNext').click();
  await modal.locator('#fxBack').click();
  await expect(modal.locator('#fxIn')).toHaveValue('19:30');
  await expect(modal.locator('#fxOutDate')).toHaveValue('2026-09-04');
  await expect(modal.locator('#fxNote')).toHaveValue('同仁 LINE 回覆');
  await modal.locator('#fxNext').click();
  // 第一次確認：先確認補卡時間，再顯示金額
  // 手算：休 19:30–20:00；薪資 196×1 + 200×3 = 796；津貼 20×2 + 30×2 = 100；無加班 → 896 元
  await expect(modal.locator('.fixconfirm')).toContainText('上班 2026-09-03 19:30');
  await expect(modal.locator('.fixconfirm')).toContainText('下班 2026-09-04 00:00（隔天）');
  await expect(modal).toContainText('計薪 896 元');
  await modal.locator('#fxOk').click();
  await expect(page.locator('[data-fixadd="P0012|2026-09-03"]')).toHaveCount(0);
  await expect(page.locator('#view')).toContainText('手動補登紀錄');
  await expect(page.locator('#view')).toContainText('同仁 LINE 回覆');
  // 全部月份總額 +896
  await page.locator('#nav [data-tab=home]').click();
  await page.locator('#topMonth select').selectOption('全部');
  await expect(kpi.filter({ hasText: '人力成本' })).toContainText('3,273,099 元');
  await expect(kpi.filter({ hasText: '待補登' })).toContainText('11 筆');
  // 變更紀錄有記下
  await page.locator('#nav [data-tab=log]').click();
  await expect(page.locator('#view')).toContainText('手動補登');
  // 列印薪資單前，再確認一次手動補登
  await page.locator('#topMonth select').selectOption('2026-09');
  await page.locator('#nav [data-tab=pay]').click();
  await page.locator('#exportBtn').click();
  await page.locator('#bxXlsx').uncheck();
  await page.locator('#bxSlip').check();
  await page.locator('#bxOk').click();
  await expect(page.locator('#modalBody')).toContainText('請先核對手動補登');
  await expect(page.locator('#modalBody .fixlist')).toContainText('P0012');
  await page.locator('#fcOk').click();
  await expect(page.locator('#printArea article.simple').first()).toBeAttached();
  await page.locator('#nav [data-tab=pending]').click();
  // 下載補登紀錄：格式和打卡檔相同，只有這一筆
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-fixxls]').click()]);
  const rows = await page.evaluate(async b64 => {
    const wb = XLSX.read(b64, { type: 'base64' });
    return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 });
  }, fs.readFileSync(await dl.path()).toString('base64'));
  expect(rows[0]).toEqual(['專案', '員工編號', '姓名', '日期', '上班打卡', '下班打卡', '補登依據']);
  expect(rows.length).toBe(2);
  expect(rows[1].slice(1, 6)).toEqual(['P0012', '張家豪', '2026/09/03', '2026/09/03 19:30', '2026/09/04 00:00']);
  // 重新匯入原本的 9 月打卡檔（這天仍缺卡）：保留手動補登
  await page.locator('#hiddenFile').setInputFiles(files.filter(f => f.includes('打卡紀錄_202609')));
  await page.locator('#nav [data-tab=home]').click();
  await page.locator('#topMonth select').selectOption('全部');
  await expect(kpi.filter({ hasText: '人力成本' })).toContainText('3,273,099 元');
  // 取消補登：回到原本的數字
  await page.locator('#topMonth select').selectOption('2026-09');
  await page.locator('#nav [data-tab=pending]').click();
  await page.locator('[data-fixundo="P0012|2026-09-03"]').click();
  await page.locator('#cOk').click();
  await expect(page.locator('[data-fixadd="P0012|2026-09-03"]')).toHaveCount(1);
  await page.locator('#nav [data-tab=home]').click();
  await page.locator('#topMonth select').selectOption('全部');
  await expect(kpi.filter({ hasText: '人力成本' })).toContainText('3,272,203 元');
});

test('同名補登 Excel 只更新檔內的員編與日期，空白欄沿用原本打卡，保留其他月份', async ({ page }) => {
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
    ['A專案', 'P0012', '張家豪', '2026/09/03', '2026/09/03 19:30:00', ''],
    ['D專案', 'P0047', '覃思妤', '2026/09/04', '2026/09/04 14:00:00', '2026/09/04 22:00:00'],
    ['B專案', 'P0023', '吳心怡', '2026/09/12', '2026/09/12 16:00:00', ''],
    ['B專案', 'P0021', '任柏宇', '2026/09/18', '', '2026/09/18 19:00:00'],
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

  const changed = [...september[0]];
  changed[4] = '';
  await importCorrections([changed]);
  await expect(pending).toContainText('0 筆');
});

test('不同月份的班表用同一個檔名：後匯入的只更新那個月，前一個月保留', async ({ page }) => {
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const dir = path.resolve(__dirname, '../testdata');
  const input = page.locator('#hiddenFile');
  await input.setInputFiles(['PT打卡紀錄_202608.xlsx', 'PT打卡紀錄_202609.xlsx', '驗收/8月/班表.xlsx'].map(f => path.join(dir, f)));
  await input.setInputFiles(path.join(dir, '驗收/9月/班表.xlsx'));
  await page.locator('#isOk').click();
  const cost = page.locator('#view .stat').filter({ hasText: '人力成本' });
  await page.locator('#topMonth select').selectOption('2026-08');
  await expect(cost).toContainText('1,059,340 元');
  await page.locator('#topMonth select').selectOption('2026-09');
  await expect(cost).toContainText('1,194,103 元');
});

test('加扣項檔有兩筆完全相同的項目：兩筆都計入', async ({ page }) => {
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const dir = path.resolve(__dirname, '../testdata');
  const input = page.locator('#hiddenFile');
  await input.setInputFiles(fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f)));
  await input.setInputFiles(path.join(dir, '驗收/加扣項_兩筆相同.xlsx'));
  await page.locator('#nav [data-tab="pay"]').click();
  await expect(page.locator('#topMonth select')).toHaveValue('2026-09');
  await expect(page.locator('table.pay [data-person="P0001"]')).toContainText('14,090');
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
  await expect(page.locator('table.pay')).toContainText('陳');
  await expect(page.locator('table.pay')).not.toContainText('P0002'); // 林小晴被篩掉
});

test('打開網站先看到開始畫面：開啟資料檔、第一次使用（分步驟）、只試算', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  await expect(page.locator('.welcome')).toBeVisible();
  await expect(page.locator('#fileChip')).toBeHidden();
  await expect(page.locator('#sidebar')).toBeHidden();
  await expect(page.locator('.welcome .wel-card')).toHaveCount(3);
  await expect(page.locator('.wel-note')).toContainText('資料檔案經過加密');
  await expect(page.locator('.wel-note').getByText('使用說明', { exact: true })).toHaveCount(0);
  await expect(page.locator('[data-wel="open"] b')).toHaveText('開啟資料檔');
  await expect(page.locator('[data-wel="new"] b')).toHaveText('建立資料檔');
  await expect(page.locator('[data-wel="trial"] b')).toHaveText('僅試算（不存檔）');
  // 第一次使用：先說明，並顯示 4 個步驟
  await page.click('[data-wel="new"]');
  await expect(page.locator('#modal .stepbar li')).toHaveCount(4);
  await expect(page.locator('#modal .stepbar li.cur')).toContainText('選存放位置');
  await page.click('#wzNo');
  // 只試算：出現匯入框與「關閉後會清除」提醒，可回到開始畫面
  await page.click('[data-wel="trial"]');
  await expect(page.locator('#sidebar')).toBeVisible();
  await expect(page.locator('#view')).toContainText('試算模式');
  await expect(page.locator('#drop')).toBeVisible();
  // 使用說明頁有承辦、審核主管兩張流程圖
  await page.click('#nav [data-tab="help"]');
  await expect(page.locator('#view details.fold .dg')).toHaveCount(2);
  await page.locator('#view details.fold summary', { hasText: '流程圖：薪資承辦' }).click();
  await expect(page.locator('#view .dg').first()).toContainText('繼續使用上次的資料檔');
  await page.click('#nav [data-tab="home"]');
  await page.click('[data-wel="back"]');
  await expect(page.locator('.welcome')).toBeVisible();
  // 直接匯入也照常可用
  const dir = path.resolve(__dirname, '../testdata');
  await page.locator('#hiddenFile').setInputFiles(fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f)));
  await expect(page.locator('#view .stat').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('試算總覽在匯入前提供範本，匯入後啟用選單並顯示成本', async ({ page }) => {
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  await page.locator('[data-wel="trial"]').click();
  const view = page.locator('#view');
  await expect(view.locator('.page-head')).toContainText('總覽');
  await expect(page.locator('#fileChip')).toBeHidden();
  await expect(page.getByLabel('更多設定', { exact: true })).toBeVisible();
  await expect(view.getByRole('button', { name: '建立新資料檔', exact: true })).toHaveCount(1);
  await expect(view.locator('.alert')).toContainText('關閉或重新整理後資料會清除');
  await expect(view.locator('.trial-save').getByRole('button', { name: '建立新資料檔' })).toBeVisible();
  await expect(view.locator('#drop strong')).toHaveText('拖曳班表與打卡紀錄至此');
  await expect(view.locator('.home-cost, .home-project-cost, .datafile')).toHaveCount(0);
  for (const tab of ['home', 'import', 'help']) await expect(page.locator('#nav [data-tab="' + tab + '"]')).toBeEnabled();
  for (const tab of ['pending', 'pay', 'boss', 'rules', 'log']) await expect(page.locator('#nav [data-tab="' + tab + '"]')).toBeDisabled();
  for (const [label, filename] of [['下載班表範本', 'PT班表_範本_'], ['下載打卡範本', 'PT打卡紀錄_範本_']]) {
    const download = page.waitForEvent('download');
    await view.getByRole('button', { name: label }).click();
    expect((await download).suggestedFilename()).toContain(filename);
  }
  const dir = path.resolve(__dirname, '../testdata');
  await view.locator('#fileIn').setInputFiles(fs.readdirSync(dir).filter(f => f.endsWith('.xlsx')).map(f => path.join(dir, f)));
  await page.locator('#nav [data-tab="home"]').click();
  for (const tab of ['pending', 'pay', 'boss', 'rules', 'log']) await expect(page.locator('#nav [data-tab="' + tab + '"]')).toBeEnabled();
  await expect(page.locator('#fileChip')).toBeVisible();
  await expect(view.locator('.stat').first()).toBeVisible();
  await expect(view.locator('.home-cost')).toContainText('金額組成');
  await expect(view.locator('.home-project-cost')).toContainText('各專案成本');
});
