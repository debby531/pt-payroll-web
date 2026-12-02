"""把 src/ 的三個檔和 vendor/ 的 Excel 讀取程式組成一個 HTML。

用法：python build.py            → dist/index.html（網站）與 dist/PT薪資核算系統.html（離線版）
"""
import pathlib
import shutil

root = pathlib.Path(__file__).parent
src = root / "src"
read = lambda p: p.read_text(encoding="utf-8")

html = (read(src / "template.html")
        .replace("/*__XLSX__*/", read(root / "vendor" / "xlsx.full.min.js"))
        .replace("/*__ENGINE__*/", read(src / "engine.js"))
        .replace("/*__APP__*/", read(src / "app.js")))

dist = root / "dist"
dist.mkdir(exist_ok=True)
(dist / "index.html").write_text(html, encoding="utf-8")
shutil.copy(dist / "index.html", dist / "PT薪資核算系統.html")
print(f"dist/index.html  {len(html):,} 字元")
