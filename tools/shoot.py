"""Screenshot one staged scene of the game with headless Chromium.

Usage: python3 tools/shoot.py "game/index.html?shot=play&seed=7" out.jpg
Set CHROME to a Chromium binary if Playwright's own download is not present.
"""
import os
import sys

from playwright.sync_api import sync_playwright

url, out = sys.argv[1], sys.argv[2]
exe = os.environ.get("CHROME") or None
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=exe, args=["--no-sandbox", "--hide-scrollbars"])
    page = browser.new_page(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
    page.goto(url, wait_until="load")
    page.wait_for_function("window.__shotReady === true", timeout=20000)
    page.wait_for_timeout(350)
    page.screenshot(path=out, type="jpeg", quality=88)
    browser.close()
print(out)
