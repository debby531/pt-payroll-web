# PT 兼職薪資核算系統

把 **PT 班表** 和 **打卡紀錄** 的 Excel 丟進網頁，自動算出：

- 每位兼職同仁每月的薪資、津貼、加班費（含每日明細）
- 每個專案每月的人力成本

資料只在使用者自己的瀏覽器裡計算，**不會上傳到任何地方**。

## 怎麼用（給薪資承辦）

- **線上版**：打開本 repo 的 GitHub Pages 網址（在右側 About 欄）。
- **離線版**：到 [Releases](../../releases) 下載最新版的 `pt-payroll-v__.html`（PT薪資核算系統離線版），存在電腦上，用 Chrome 或 Edge 打開。

詳細操作見 [docs/使用說明.docx](docs/使用說明.docx)。

## 資料夾

| 位置 | 內容 | 誰會改 |
|---|---|---|
| `src/engine.js` | **計算規則**（時薪、津貼、休息、遲到、加班） | 規則負責人 |
| `src/app.js` | 畫面、匯入、報表、薪資單 | 畫面負責人 |
| `src/template.html` | 網頁外框與樣式 | 畫面負責人 |
| `vendor/xlsx.full.min.js` | 讀寫 Excel 的套件（SheetJS 0.18.5），不要改 | — |
| `build.py` | 把上面組成一個 HTML → `dist/` | — |
| `tests/engine.test.js` | 手算測試：每題先人工算答案，程式必須算得一樣 | 改規則的人 |
| `e2e/` | 整套驗算：7–9 月測試資料必須算出 3,272,203 元、55 人、待補登 12 筆 | — |
| `testdata/` | 7–9 月測試資料（假資料） | — |
| `docs/` | 確認紀錄、規則說明、使用說明 | 所有人 |

> ⚠️ 不要直接改 `dist/` 裡的 HTML，它是自動產生的，改了會被蓋掉。

## 協作流程

```
開 Issue → 開分支修改 → 開 PR → 自動測試 ＋ 組員看過 → 合併 → 網站自動更新
```

1. **先開 Issue**：要改什麼、要問承辦什麼，都先開一張 Issue（有範本可選）。
   - 「待確認規則」範本：要問承辦的計算問題，一題一張，問到答案填進去再關掉。
2. **在自己的分支上改**，不要直接改 `main`。
3. **開 PR**，說明改了什麼、關聯哪張 Issue。
4. **自動檢查**（約 2 分鐘）：GitHub 會組出網頁、跑手算測試、跑整套驗算。打 ✗ 就不能合併。
5. **互相審核**：debby531 的 PR 由 Charlie-ljz 核准，Charlie-ljz 的 PR 由 debby531 核准（設定在 `.github/CODEOWNERS`）。
   - 沒有核准、或自動檢查沒過，**合併按鈕會鎖住**，連 repo 擁有者也不能跳過。
   - 核准後又推新的修改，核准會失效，要再審一次。
   - 審核方式：PR 頁面 → Files changed → Review changes → 選 Approve（同意）或 Request changes（要求修改）。
6. 合併後，**網站自動更新**。

### 改了計算規則怎麼辦？

1. 在 `tests/engine.test.js` 先寫一題手算案例（先人工算出答案）。
2. 改 `src/engine.js`，跑測試到通過。
3. 如果 7–9 月總額因此改變，那是預期中的：把 `e2e/full-data.spec.js` 的數字改成新的，並在 PR 說明為什麼變。

### 發布新版本給承辦

在 GitHub 的 Releases 按「Draft a new release」，標籤打 `v11`、`v12`…，系統會自動附上離線版 HTML。不用再在檔名加「第 N 版」。

## 在自己電腦上跑

需要 Python 3 與 Node.js 20。

```bash
npm install            # 第一次
npm test               # 手算測試
npm run e2e            # 組出網頁 + 整套驗算（第一次要先 npx playwright install chromium）
python3 build.py       # 只組出網頁，打開 dist/index.html
```
