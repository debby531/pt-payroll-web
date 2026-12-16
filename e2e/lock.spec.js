// 「使用中」流程：用瀏覽器內建的私有檔案系統（OPFS）當作真實資料檔，模擬開檔、存檔、多個分頁
const { test, expect } = require('@playwright/test');
const http = require('http');
const path = require('path');
const fs = require('fs');

const DIST = path.resolve(__dirname, '../dist/index.html');
const DATA = path.resolve(__dirname, '../testdata');
let srv, url;

test.beforeAll(async () => {
  srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(DIST)); });
  await new Promise(ok => srv.listen(0, ok));
  url = 'http://localhost:' + srv.address().port + '/';
});
test.afterAll(() => srv.close());

// 檔案選擇視窗改成直接給 OPFS 裡的同一個檔案
// 登入、建立帳號等視窗打開後約 0.03 秒才把游標移到第一格；先等游標就位再輸入，以免較慢的主機把字打進別的欄位
const mockPicker = () => {
  const get = async () => {
    const d = await navigator.storage.getDirectory();
    const h = await d.getFileHandle('PT薪資資料.ptdata', { create: true });
    h.requestPermission = async () => 'granted'; h.queryPermission = async () => 'granted';
    return h;
  };
  window.showSaveFilePicker = get; window.showOpenFilePicker = async () => [await get()];
};
const editable = async p => !(await p.locator('#roBar').isVisible());
async function clickUserAction(p, selector) {
  await p.click('#userChip summary');
  await p.locator('#userChip').locator(selector).click();
}
async function login(p, acct, pw) {
  await p.goto(url);
  await p.click('[data-wel="open"]');
  await expect(p.locator('#lgAcct')).toBeFocused(); await p.fill('#lgAcct', acct); await p.fill('#lgPw', pw); await p.click('#lgOk');
  await expect(p.locator('#userChip summary')).toBeVisible({ timeout: 30000 }); // 密碼驗證較慢（CI 主機）
  await p.waitForTimeout(2500); // 等接手存檔完成
}

test('使用中：同帳號重開可編輯；他人編輯中只能唯讀，結束編輯後才能開始編輯', async ({ browser }) => {
  test.setTimeout(180000); // CI 主機的密碼運算較慢
  const ctx = await browser.newContext(); await ctx.addInitScript(mockPicker);
  const errors = [];
  const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message));
  await p.goto(url);
  await p.evaluate(async () => { const d = await navigator.storage.getDirectory(); try { await d.removeEntry('PT薪資資料.ptdata'); } catch (e) { } });

  // 建立資料檔：審核主管＋一位承辦
  await p.locator('#hiddenFile').setInputFiles(fs.readdirSync(DATA).filter(f => f.endsWith('.xlsx')).map(f => path.join(DATA, f)));
  await expect(p.locator('#view .stat').first()).toBeVisible();
  await p.click('#fileChip summary'); await p.click('[data-fm="new"]');
  await expect(p.locator('#acAcct')).toBeFocused(); await p.fill('#acAcct', 'admin01'); await p.fill('#acName', '王小明'); await p.fill('#acPw1', 'Pass1234'); await p.fill('#acPw2', 'Pass1234'); await p.click('#acOk');
  await p.check('#rcChk'); await p.click('#rcOk');
  await p.click('#nav [data-tab="users"]'); await p.click('#uAdd');
  await expect(p.locator('#acAcct')).toBeFocused(); await p.fill('#acAcct', 'clerk01'); await p.fill('#acName', '李承辦'); await p.selectOption('#acRole', 'clerk'); await p.fill('#acPw1', 'Temp1234'); await p.fill('#acPw2', 'Temp1234'); await p.click('#acOk');
  await p.waitForTimeout(2500);
  expect(await editable(p)).toBe(true);

  // 沒有按「退出檔案」就重新整理，同帳號登入 → 可編輯
  await login(p, 'admin01', 'Pass1234');
  expect(await editable(p)).toBe(true);

  // 不關閉原分頁，另開分頁用同帳號登入 → 新分頁可編輯，原分頁改為唯讀
  const p3 = await ctx.newPage(); p3.on('pageerror', e => errors.push(e.message));
  await login(p3, 'admin01', 'Pass1234');
  expect(await editable(p3)).toBe(true);
  expect(await editable(p)).toBe(false);

  // 其他帳號登入 → 唯讀；主管編輯中時按「開始編輯」不會拿走編輯權
  const p2 = await ctx.newPage(); p2.on('pageerror', e => errors.push(e.message));
  await login(p2, 'clerk01', 'Temp1234');
  expect(await editable(p2)).toBe(false);
  await expect(p2.locator('#roBar')).toContainText('編輯中');
  await clickUserAction(p2, '#editBtn'); await p2.waitForTimeout(1500);
  expect(await editable(p2)).toBe(false);
  expect(await editable(p3)).toBe(true);

  // 主管按「結束編輯」→ 主管唯讀
  await p2.click('#nav [data-tab="log"]');
  await expect(p2.locator('table.log-tbl')).not.toContainText('開始編輯');
  await p2.locator('select[data-filtersel="logKind"]').selectOption('編輯');
  await clickUserAction(p3, '#editBtn');
  await expect(p3.locator('#roBar')).toBeVisible();

  // 等待編輯權時，不以通知覆蓋已開啟的對話框。
  await expect(p2.locator('#editAvailableDialog')).toBeVisible({ timeout: 5000 });
  await expect(p.locator('#roOk')).toBeVisible();
  await p.click('#roOk');
  await expect(p.locator('#editAvailableDialog')).toBeVisible({ timeout: 5000 });
  await p.click('#roStay');
  await expect(p.locator('#modal')).toBeHidden();
  await expect(p.locator('#roBar')).toBeVisible();
  await expect(p.locator('#roBar')).not.toContainText('可以開始編輯');
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(p2.locator('table.log-tbl')).toContainText('結束編輯');
  await p2.click('#roEdit');
  await expect(p2.locator('#roBar')).toBeHidden();
  await expect(p3.locator('#roBar')).toContainText('李承辦（薪資承辦） 編輯中');
  await expect(p.locator('#modal')).toBeHidden();

  // 變更紀錄可以篩選編輯紀錄
  await p2.locator('select[data-filtersel="logKind"]').selectOption('編輯');
  await expect(p2.locator('table.log-tbl')).toContainText('開始編輯');
  await p2.locator('#lq').fill('無符合的搜尋字串');
  await expect(p2.getByText('無符合條件的紀錄。')).toBeVisible();
  // 直接退出檔案也會釋放編輯權並通知其他分頁。
  await clickUserAction(p2, '#exitBtn');
  await p2.click('#cOk');
  await expect(p2.locator('#userChip summary')).toBeHidden();
  for (const reader of [p, p3]) {
    await expect(reader.locator('#editAvailableDialog')).toBeVisible({ timeout: 5000 });
  }
  expect(errors).toEqual([]);
  await ctx.close();
});

async function firstLogin(p, acct, temp, pw) { // 首次登入：臨時密碼 → 設定個人密碼 → 保存復原碼
  await p.goto(url);
  await p.click('[data-wel="open"]');
  await expect(p.locator('#lgAcct')).toBeFocused(); await p.fill('#lgAcct', acct); await p.fill('#lgPw', temp); await p.click('#lgOk');
  await expect(p.locator('#pw1')).toBeVisible({ timeout: 30000 });
  await expect(p.locator('#pw1')).toBeFocused(); await p.fill('#pw1', pw); await p.fill('#pw2', pw); await p.click('#pwOk');
  await p.check('#rcChk', { timeout: 30000 }); await p.click('#rcOk');
  await expect(p.locator('#userChip summary')).toBeVisible();
  await p.waitForTimeout(2500);
}

test('審核：唯讀的審核主管可開始編輯後核准；專案主管首次登入可設定密碼', async ({ browser }) => {
  test.setTimeout(240000); // CI 主機的密碼運算較慢
  const ctx = await browser.newContext(); await ctx.addInitScript(mockPicker);
  const errors = [];
  const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message));
  await p.goto(url);
  await p.evaluate(async () => { const d = await navigator.storage.getDirectory(); try { await d.removeEntry('PT薪資資料.ptdata'); } catch (e) { } });
  await p.locator('#hiddenFile').setInputFiles(fs.readdirSync(DATA).filter(f => f.endsWith('.xlsx')).map(f => path.join(DATA, f)));
  await expect(p.locator('#view .stat').first()).toBeVisible();
  await p.click('#fileChip summary'); await p.click('[data-fm="new"]');
  await expect(p.locator('#acAcct')).toBeFocused(); await p.fill('#acAcct', 'admin01'); await p.fill('#acName', '王小明'); await p.fill('#acPw1', 'Pass1234'); await p.fill('#acPw2', 'Pass1234'); await p.click('#acOk');
  await p.check('#rcChk'); await p.click('#rcOk');
  for (const [a, n, r] of [['clerk01', '李承辦', 'clerk'], ['pm01', '陳專案', 'pm']]) {
    await p.click('#nav [data-tab="users"]'); await p.click('#uAdd');
    await expect(p.locator('#acAcct')).toBeFocused(); await p.fill('#acAcct', a); await p.fill('#acName', n); await p.selectOption('#acRole', r); await p.fill('#acPw1', 'Temp1234'); await p.fill('#acPw2', 'Temp1234'); await p.click('#acOk');
    await p.waitForTimeout(800);
  }
  await clickUserAction(p, '#editBtn'); // 審核主管結束編輯
  await expect(p.locator('#roBar')).toBeVisible();

  // 專案主管首次登入：設定個人密碼後仍為檢視，不占用編輯權；新密碼可以登入
  const q = await ctx.newPage(); q.on('pageerror', e => errors.push(e.message));
  await firstLogin(q, 'pm01', 'Temp1234', 'Mine5678');
  await expect(q.locator('#editBtn')).toHaveCount(0);
  await q.close();
  const q2 = await ctx.newPage(); q2.on('pageerror', e => errors.push(e.message));
  await login(q2, 'pm01', 'Mine5678');
  await expect(q2.locator('#pw1')).toBeHidden();
  await q2.close();

  // 承辦修改基本時薪 → 送出審核 → 結束編輯
  const c = await ctx.newPage(); c.on('pageerror', e => errors.push(e.message));
  await firstLogin(c, 'clerk01', 'Temp1234', 'Mine5678');
  expect(await editable(c)).toBe(true);
  await c.click('#nav [data-tab="rules"]'); await c.click('[data-rsec="時薪"]'); await c.click('#rulesEdit');
  await c.fill('#rateNormal', '200'); await c.locator('#rateNormal').dispatchEvent('change');
  // 沒按「完成編輯」就離開規則頁：仍須先送審核，不會直接生效
  await c.click('#nav [data-tab="home"]');
  await expect(c.locator('#modal h2')).toHaveText('需主管核准');
  await c.click('#apSend');
  // 津貼金額修改後直接按「結束編輯」：同樣先送審核（併入同一份申請）
  await c.click('[data-rsec^="晚班津貼"]'); await c.click('#rulesEdit');
  const amt = c.locator('input[data-bk="A"][data-bf="amt"]').first(); await amt.fill('25'); await amt.dispatchEvent('change');
  await clickUserAction(c, '#editBtn');
  await expect(c.locator('#modal h2')).toHaveText('需主管核准');
  await c.click('#apSend');
  // 承辦申請關帳：提醒還有待處理、規則修改還在審核；總覽顯示「等待核准」
  await c.click('#nav [data-tab="pay"]'); await c.click('#monthCloseBtn');
  await expect(c.locator('#modal')).toContainText('天待處理');
  await expect(c.locator('#modal')).toContainText('還有規則修改在等待審核');
  await c.click('#cOk');
  await c.click('#nav [data-tab="home"]');
  await expect(c.locator('#view')).toContainText('已申請，等待審核主管核准');
  await clickUserAction(c, '#editBtn');
  await expect(c.locator('#roBar')).toBeVisible();

  // 唯讀的審核主管：總覽顯示「審核」，開始編輯後可以核准
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await p.waitForTimeout(1500);
  if (await p.locator('#roStay').isVisible()) await p.click('#roStay');
  await p.click('#nav [data-tab="home"]');
  await expect(p.locator('[data-apopen]').first()).toHaveText('審核', { timeout: 20000 });
  // 先送的排上面：第 1 件是規則修改，第 2 件是關帳
  await expect(p.locator('.ap-box tbody tr').first()).toContainText('規則修改：晚班津貼、基本時薪');
  await expect(p.locator('.ap-box tbody tr').nth(1)).toContainText('關帳');
  // 打開關帳：提醒先審核規則修改，可直接跳過去
  await p.locator('[data-apopen]').nth(1).click();
  await expect(p.locator('#modal')).toContainText('規則修改');
  await p.click('#apRulesFirst');
  await expect(p.locator('#modal h2')).toContainText('規則修改');
  await expect(p.locator('#apEdit')).toBeVisible();
  await p.click('#apEdit');
  await expect(p.locator('#apOk')).toBeVisible({ timeout: 10000 });
  await p.click('#apOk');
  await expect(p.locator('[data-apopen]')).toHaveCount(1); // 剩關帳申請
  // 變更紀錄寫出改了什麼；試算過程不逐筆記錄
  await p.click('#nav [data-tab="log"]');
  const lg = p.locator('table.log-tbl');
  await expect(lg).toContainText('核准規則修改');
  await expect(lg).toContainText('晚班津貼：19:00–22:00 20 → 25 元');
  await expect(lg).toContainText('基本時薪：196 元 → 200 元');
  await expect(lg).not.toContainText('修改規則：');
  await expect(lg).not.toContainText('先恢復原規則計算');

  // 審核主管退回關帳並寫原因，結束編輯（存檔）
  await p.click('#nav [data-tab="home"]');
  await p.locator('[data-apopen]').first().click();
  await p.fill('#apNote', '9 月還有缺卡沒補登');
  await p.click('#apNo');
  await expect(p.locator('[data-apopen]')).toHaveCount(0);
  await expect(p.locator('.ap-result')).toHaveCount(0); // 審核主管自己沒有申請，不會收到通知
  await clickUserAction(p, '#editBtn');
  await expect(p.locator('#roBar')).toBeVisible();

  // 承辦重新開啟：總覽出現「審核結果」，核准與退回（含原因）都看得到；按「知道了」逐筆收起
  await c.close();
  const c2 = await ctx.newPage(); c2.on('pageerror', e => errors.push(e.message));
  await login(c2, 'clerk01', 'Mine5678');
  await c2.click('#nav [data-tab="home"]');
  const rb = c2.locator('.ap-result');
  await expect(rb).toContainText('規則修改：晚班津貼、基本時薪');
  await expect(rb).toContainText('已核准');
  await expect(rb).toContainText('規則已生效');
  await expect(rb).toContainText('已退回');
  await expect(rb).toContainText('9 月還有缺卡沒補登');
  await expect(rb).toContainText('王小明（審核主管）');
  await c2.click('#nav [data-tab="pay"]');
  await expect(rb).toContainText('關帳'); // 薪資明細只列關帳相關的結果
  await expect(rb).not.toContainText('規則修改');
  await c2.click('#nav [data-tab="home"]');
  await c2.locator('[data-apseen]').first().click();
  await expect(c2.locator('[data-apseen]')).toHaveCount(1);
  await c2.locator('[data-apseen]').first().click();
  await expect(c2.locator('.ap-result')).toHaveCount(0);
  await clickUserAction(c2, '#editBtn'); // 結束編輯並存檔
  await expect(c2.locator('#roBar')).toBeVisible();
  await c2.close();
  // 看過的通知存在資料檔：再開一次不會出現
  const c3 = await ctx.newPage(); c3.on('pageerror', e => errors.push(e.message));
  await login(c3, 'clerk01', 'Mine5678');
  await c3.click('#nav [data-tab="home"]');
  await expect(c3.locator('#view .page-head')).toBeVisible();
  await expect(c3.locator('.ap-result')).toHaveCount(0);
  expect(errors).toEqual([]);
  await ctx.close();
});
