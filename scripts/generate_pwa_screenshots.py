#!/usr/bin/env python3
"""用 Playwright 为 PWA manifest 生成宽屏/移动端安装预览截图。"""
import functools
import http.server
import os
import socketserver
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "screenshots"
OUT.mkdir(exist_ok=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{port}/index.html"
    try:
        with sync_playwright() as p:
            exe = os.environ.get("CHROMIUM_PATH") or ("/usr/local/bin/chromium" if os.path.exists("/usr/local/bin/chromium") else None)
            launch_kwargs = {"args": ["--no-sandbox"]}
            if exe:
                launch_kwargs["executable_path"] = exe
            browser = p.chromium.launch(**launch_kwargs)

            # 宽屏：择时页 + 一个 3 天示例结果
            ctx = browser.new_context(viewport={"width": 1440, "height": 960}, device_scale_factor=1)
            page = ctx.new_page()
            page.goto(base, wait_until="load")
            page.wait_for_timeout(500)
            page.fill("#startDate", "2026-03-01")
            page.fill("#endDate", "2026-03-03")
            page.click("#runBtn")
            page.wait_for_selector(".top-card", timeout=15000)
            page.wait_for_timeout(500)
            page.evaluate("document.getElementById('result').scrollIntoView({block:'start'})")
            page.wait_for_timeout(250)
            page.screenshot(path=str(OUT / "timing-wide.png"), type="png")

            # 宽屏：八字评分页
            page.click("#tabBazi")
            page.wait_for_timeout(600)
            page.evaluate("window.scrollTo(0, 0)")
            page.click('[data-bz-mode="chart"]')
            page.wait_for_timeout(300)
            page.fill("#bzChartInput", "甲戌 丁卯 甲午 乙亥")
            page.click("#bzRunBtn")
            page.wait_for_timeout(1100)
            page.evaluate("window.scrollTo(0, 0)")
            page.wait_for_timeout(200)
            page.screenshot(path=str(OUT / "bazi-wide.png"), type="png")
            ctx.close()

            # 移动端：择时首页
            ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
            page = ctx.new_page()
            page.goto(base, wait_until="load")
            page.wait_for_timeout(500)
            page.evaluate("window.scrollTo(0, 0)")
            page.screenshot(path=str(OUT / "timing-narrow.png"), type="png")
            ctx.close()
            browser.close()

        from PIL import Image
        for name, expected in [("timing-wide.png", (1440, 960)), ("bazi-wide.png", (1440, 960)), ("timing-narrow.png", (390, 844))]:
            im = Image.open(OUT / name)
            assert im.size == expected, f"{name} 尺寸应为 {expected}，实际 {im.size}"
            print(f"wrote screenshots/{name} {im.size} { (OUT / name).stat().st_size:,} bytes")
        print("all PWA screenshots ready")
    finally:
        srv.shutdown()


if __name__ == "__main__":
    main()
