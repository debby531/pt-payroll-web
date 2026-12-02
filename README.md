# PT 兼職薪資核算系統

把 **PT 班表** 和 **打卡紀錄** 的 Excel 丟進網頁，自動算出：

- 每位兼職同仁每月的薪資、津貼、加班費（含每日明細）
- 每個專案每月的人力成本

資料只在使用者自己的瀏覽器裡計算，**不會上傳到任何地方**。

- 網站：https://debby531.github.io/pt-payroll-web/
- 離線版：到 [Releases](../../releases) 下載最新的 `pt-payroll-vN.html`，用 Chrome 或 Edge 打開
- 操作說明：[docs/使用說明.docx](docs/使用說明.docx)

---

## 第一次加入（組員看這裡）

1. 接受 GitHub 寄來的 repo 邀請。
2. 打開 Claude Code，輸入：
   > 幫我把 https://github.com/debby531/pt-payroll-web 下載到電腦，設定好環境，然後帶我認識這個專案。
3. 之後想改什麼，直接用白話告訴 Claude Code，例如：
   - 「我想把薪資單的字放大」
   - 「承辦說大夜班的休息改扣 2 點以後，幫我改」
   - 「有人開了 PR 要我審，幫我看」

   分支、測試、PR 這些步驟，Claude Code 會照下面的規則處理。你只要看懂它的說明，做決定就好。

---

## 給 Claude Code 的工作規則

> 組員不熟 Git／GitHub。請**用白話中文**說明每一步在做什麼、為什麼，遇到要組員決定的事就停下來問，不要自己猜。

### A. 第一次設定環境

1. 檢查 `git`、`gh`、`python3`、`node`（20 以上）有沒有裝。缺的話告訴組員怎麼裝（macOS 用 Homebrew），不要擅自裝系統層級的東西。
2. `gh auth status` 確認已登入 GitHub；沒有就請組員自己執行 `gh auth login`（**登入要組員自己操作**）。
3. `gh repo clone debby531/pt-payroll-web`，然後在資料夾裡：
   ```bash
   npm install
   npx playwright install chromium
   npm test && npm run e2e
   ```
   兩個測試都通過，才代表環境 OK。
4. 用白話帶組員認識專案：這個系統在做什麼、下面的「資料夾」表、「協作流程」、怎麼打開 `dist/index.html` 看網頁。**不要一次丟太多**，講完問組員想先看哪裡。

### B. 每次開始工作前

```bash
git switch main && git pull
```
確認拿到最新版，再開始。

### C. 組員想改東西時

1. **先確認需求**：用一兩句話複述組員要改什麼，有不清楚的先問。
2. **開新分支**（從最新的 main）：`git switch -c <簡短描述>`，例如 `fix-payslip-font`。一個修改一個分支。
3. **修改**：只改 `src/`、`tests/`、`e2e/`、`docs/`、`README.md`。
   - 動到計算規則（`src/engine.js`）時，**先**在 `tests/engine.test.js` 寫一題手算案例（人工算出答案，算式寫在註解），再改程式。
   - 7–9 月總額（3,272,203 元）如果因此改變，要把 `e2e/full-data.spec.js` 的數字一起改，並在 PR 寫清楚為什麼變。
4. **跑測試**：`npm test && npm run e2e`，必須全部通過。
5. **給組員看結果**：說明改了什麼；畫面有變的話，請組員打開 `dist/index.html` 看。
6. **組員同意後**才 commit、`git push -u origin <分支>`，然後開 PR：
   ```bash
   gh pr create --fill
   ```
   PR 內容照 `.github/pull_request_template.md` 填好，用中文寫清楚改了什麼、為什麼。
7. 告訴組員：PR 已開，**要等另一位審核人核准**才會合併（repo 管理員例外，見「協作流程」）；合併後網站約 1 分鐘自動更新。

### D. 幫組員審核別人的 PR

1. `gh pr list` 列出待審的 PR，`gh pr view <編號>` 看說明，`gh pr diff <編號>` 看改了什麼。
2. `gh pr checkout <編號>`，跑 `npm test && npm run e2e`，打開 `dist/index.html` 實際看一下。
3. 用白話向組員說明：改了什麼、有沒有動到計算、有沒有看到問題。
4. **由組員決定**核准或要求修改，再代為送出：
   - 核准：`gh pr review <編號> --approve -b "<組員的意見>"`
   - 要改：`gh pr review <編號> --request-changes -b "<要改的地方>"`
5. 審完 `git switch main`。

### E. PR 被要求修改時

切回那個分支（`git switch <分支>`），照審核意見改、跑測試、推上去即可（同一個 PR 會自動更新）。推新修改後，之前的核准會失效，要請對方再審一次。

### F. 不可以做的事

- ❌ 直接推到 `main`、`git push --force`、刪除別人的分支（main 有保護，也會被擋）
- ❌ 改 `dist/`（自動產生）或 `vendor/`（Excel 套件）
- ❌ 為了讓測試通過而改掉測試的預期答案，除非規則真的改了，並在 PR 說明
- ❌ 沒經過組員同意就 commit、push、開 PR、送出審核
- ❌ 合併 PR：由組員自己在 GitHub 網頁按 Merge
- ❌ 把真實員工的薪資資料放進 repo（`testdata/` 只能放假資料，這個 repo 是公開的）

---

## 資料夾

| 位置 | 內容 |
|---|---|
| `src/engine.js` | **計算規則**（時薪、津貼、休息、遲到、加班），只算不碰畫面 |
| `src/app.js` | 畫面、匯入、報表、薪資單、資料檔 |
| `src/template.html` | 網頁外框與樣式 |
| `vendor/xlsx.full.min.js` | 讀寫 Excel 的套件（SheetJS 0.18.5），不要改 |
| `build.py` | 把上面組成一個 HTML → `dist/index.html`（`dist/` 不進版控） |
| `tests/engine.test.js` | 手算測試：每題先人工算答案，程式必須算得一樣 |
| `e2e/full-data.spec.js` | 整套驗算：7–9 月測試資料必須算出 3,272,203 元、55 人、待補登 12 筆 |
| `testdata/` | 7–9 月測試資料（**假資料**） |
| `docs/` | 確認紀錄、薪資計算規則說明、使用說明、企業確認問題清單 |

## 協作流程

```
開新分支 → 修改 → 跑測試 → 開 PR → 自動驗算 ＋ 另一位審核人核准 → 合併 → 網站自動更新
```

- **審核**：每個 PR 都要另一位審核人核准（名單在 `.github/CODEOWNERS`），不能核准自己的 PR。
  - 例外：repo 管理員（debby531）的 PR 可以不等核准，驗算通過後在 PR 頁面勾選「Merge without waiting for requirements to be met」自己合併。
  - 所有人（含管理員）都一定要開 PR、自動驗算一定要通過。
- **自動驗算**：PR 開出後，GitHub 會自動組出網頁、跑兩種測試，約 30 秒。沒過就不能合併。
  - PR 只改了文件（README、CLAUDE.md、`docs/`、Issue／PR 範本、CODEOWNERS）時，只跑手算測試，跳過整套驗算。
- **核准後又推新修改**，核准會失效，要再審一次。
- PR 合併後分支會自動刪除；誤刪可在 PR 頁面按 Restore branch。
- **要問承辦的規則問題**：開 Issue，選「待確認規則」範本，一題一張，問到答案填進去再關掉。

## 發布新版本給承辦

在 GitHub 的 Releases 按「Draft a new release」，新增標籤 `v11`、`v12`…並發布，系統會自動附上離線版 HTML（`pt-payroll-v11.html`）。

## 常用指令

```bash
npm test          # 手算測試
npm run e2e       # 組出網頁 + 整套驗算
python3 build.py  # 只組出網頁，打開 dist/index.html 看
```
