import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:5173'
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox','--disable-dev-shm-usage'])
    page = b.new_page()
    page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type in ('error','warning') else None)
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.goto(BASE + '/desk.html', wait_until='networkidle')
    page.wait_for_selector('#bulletin-app h1', timeout=10000)
    print('desk h1:', page.locator('h1').first.inner_text())
    print('draft exists:', page.locator('#draft').count())
    print('save exists:', page.locator('#save').count())
    print('published exists:', page.locator('#published').count())
    print('published text head:', page.locator('#published').inner_text()[:60].replace('\n',' '))
    page.goto(BASE + '/print-proofs', wait_until='networkidle')
    page.wait_for_selector('.data-table', timeout=10000)
    print('proof page title:', page.locator('h2').first.inner_text())
    print('console issues:', errors[:10])
    b.close()
