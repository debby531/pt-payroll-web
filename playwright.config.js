// CI 主機偶爾卡住（例如瀏覽器檔案寫入），失敗時自動重跑 1 次；本機不重跑
module.exports = { testDir: 'e2e', timeout: 60000, retries: process.env.CI ? 1 : 0, use: { headless: true } };
