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
