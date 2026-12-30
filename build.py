#!/usr/bin/env python3
"""Build the single-file pure-frontend HTML for 剖腹产择时系统 v1.0.0.
Reads src/core/*.js + src/xiyong.js + src/engine.js + src/ui.html, writes index.html (self-contained).
Also prepares site/ (index.html + PWA assets) for GitHub Pages.
"""
from pathlib import Path
import json
import shutil

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"

def main():
    data = {
        "solarTerms": json.loads((SRC / "solar_terms.json").read_text(encoding="utf-8")),
        "lunarStarts": json.loads((SRC / "lunar_starts.json").read_text(encoding="utf-8")),
        "tiaohou": json.loads((SRC / "tiaohou.json").read_text(encoding="utf-8")),
        "cities": json.loads((SRC / "cities.json").read_text(encoding="utf-8")),
    }
    # Data bundle for Node-side self-tests / optional reuse
    (ROOT / "data_bundle.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    core_files = ["chart.js", "score.js", "calendar.js"]
    core_js = "\n".join((SRC / "core" / f).read_text(encoding="utf-8") for f in core_files)
    xiyong_js = (SRC / "xiyong.js").read_text(encoding="utf-8")
    engine_js = (SRC / "engine.js").read_text(encoding="utf-8")
    ui = (SRC / "ui.html").read_text(encoding="utf-8")
    data_js = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    html = (ui.replace("__CT_DATA__", data_js)
              .replace("__XIYONG_JS__", core_js + "\n" + xiyong_js)
              .replace("__ENGINE_JS__", engine_js))
    assert "__CT_DATA__" not in html and "__XIYONG_JS__" not in html and "__ENGINE_JS__" not in html
    out = ROOT / "index.html"
    out.write_text(html, encoding="utf-8")
    print(f"built {out} ({out.stat().st_size:,} bytes)")

    # GitHub Pages 静态站点目录（PWA 资源若存在则一并复制）。先清空旧产物，
    # 避免源码已删除的报告/截图在本地 site/ 中残留，导致构建结果不可复现。
    site = ROOT / "site"
    if site.exists():
        shutil.rmtree(site)
    site.mkdir(exist_ok=True)
    shutil.copy2(out, site / "index.html")
    pwa_assets = [
        "manifest.webmanifest", "sw.js", "README.md",
        "icon.svg", "icon-192.png", "icon-512.png",
        "icon-maskable-192.png", "icon-maskable-512.png", "apple-touch-icon.png",
    ]
    for name in pwa_assets:
        src_file = ROOT / name
        if src_file.exists():
            shutil.copy2(src_file, site / name)
    # PWA manifest 安装预览截图（宽屏 / 移动端）随静态站点一并发布
    screenshots_dir = ROOT / "screenshots"
    if screenshots_dir.exists():
        shutil.copytree(screenshots_dir, site / "screenshots")
    # README 引用的根目录研究报告随静态站点一并发布，避免文档相对链接 404
    for markdown in ROOT.glob("*.md"):
        shutil.copy2(markdown, site / markdown.name)
    # README 预览截图与开发日志随静态站点一并发布，避免 site/README.md 文档链接图片 404
    docs_dir = ROOT / "docs"
    if docs_dir.exists():
        site_docs = site / "docs"
        site_docs.mkdir(exist_ok=True)
        for markdown in docs_dir.glob("*.md"):
            shutil.copy2(markdown, site_docs / markdown.name)
        for preview in docs_dir.glob("preview-*.png"):
            shutil.copy2(preview, site_docs / preview.name)
    print(f"prepared {site}")

if __name__ == "__main__":
    main()
