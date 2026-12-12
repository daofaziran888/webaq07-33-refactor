#!/usr/bin/env python3
"""验证“只粘贴同一份文本、未显式点引用”时，退回后自动识别来源并可从原引文更正。"""
import json
import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173"
BODY = """<p>明远中学期中考试题</p>
<p>下列说法<strong>正确</strong>的是<em>哪一项</em>：</p>
<ol><li>A. 选项甲<em>强调词</em></li><li>B. 选项乙</li><li>C. 选项丙</li></ol>
<p>结束段<strong>准印为准</strong>。</p>"""
MARK = "DETECTED-CORRECT-MARK-55：自动识别路径的更正文句。"
fails = []


def check(name, cond, detail=""):
    print(("PASS" if cond else "FAIL"), name, "" if cond else f":: {detail}")
    if not cond:
        fails.append(name)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    ctx = b.new_context(locale="zh-CN")
    pg = ctx.new_page()
    perr = []
    pg.on("pageerror", lambda e: perr.append(str(e)))

    pg.goto(BASE + "/print-proofs", wait_until="networkidle")
    reg = pg.locator("form.filter-bar").first
    reg.locator("label.filter-item").filter(has_text="试卷号").locator("input").fill("MY-2026-02")
    reg.locator("label.filter-item").filter(has_text="题号").locator("input").fill("7")
    reg.locator("label.filter-item").filter(has_text="校样正文").locator("textarea").fill(BODY)
    reg.get_by_role("button", name="登记校样").click()
    pg.wait_for_selector("[data-testid^='proof-row-']")
    pid = pg.evaluate("() => JSON.parse(localStorage.getItem('exam-proof-desk:print-proof-v1'))[0].id")
    pg.click(f"[data-testid='approve-proof-{pid}']")
    pg.wait_for_function(f"() => document.querySelector('[data-testid=\"proof-row-{pid}\"] [class*=\"准印\"]')")

    # 简报：只粘贴同文并保存，不点“引用到本简报”
    pg.goto(BASE + "/desk.html", wait_until="networkidle")
    pg.wait_for_selector("#draft")
    pg.fill("#bulletin-title", "明远中学简报-自动识别")
    pg.fill("#draft", BODY)
    pg.click("#save")
    pg.wait_for_function("() => document.querySelectorAll('#published > p').length >= 3")
    check("简报渲染强调且无列表", pg.eval_on_selector("#published", "el => ({s: el.querySelectorAll('strong').length, e: el.querySelectorAll('em').length, li: el.querySelectorAll('li').length})") == {"s": 2, "e": 2, "li": 0})

    # 退回
    pg.goto(BASE + "/print-proofs", wait_until="networkidle")
    pg.click(f"[data-testid='return-proof-{pid}']")
    pg.wait_for_function(f"() => document.querySelector('[data-testid=\"proof-row-{pid}\"] [class*=\"退回\"]')")

    # 重开简报：应自动出现识别引文与失效警告
    pg.goto(BASE + "/desk.html", wait_until="networkidle")
    pg.wait_for_selector("#bulletin-app h1")
    stale = pg.locator(f"[data-testid='citation-stale-detected-{pid}']")
    stale.wait_for(state="visible", timeout=10000)
    check("自动识别出的引文显示退回警告", "退回" in stale.inner_text() and "MY-2026-02" in stale.inner_text(), stale.inner_text()[:100])
    check("自动识别卡片有更正按钮", pg.locator(f"[data-testid='correct-citation-detected-{pid}']").count() == 1)

    pg.click(f"[data-testid='correct-citation-detected-{pid}']")
    ta = pg.locator(f"[data-testid='correct-text-detected-{pid}']")
    ta.wait_for(state="visible")
    ta.fill(MARK)
    pg.click(f"[data-testid='submit-correction-detected-{pid}']")
    pg.wait_for_selector("[data-testid='correction-done']", timeout=10000)
    pg.wait_for_function("() => document.querySelector('#published')?.textContent.includes('DETECTED-CORRECT-MARK-55')")
    rec = pg.evaluate("() => JSON.parse(localStorage.getItem('exam-proof-desk:bulletins-v1')).find(b=>b.title==='明远中学简报-自动识别')")
    cit = rec["citations"][0]
    check("识别引文已落为正式引文并带更正", cit["detected"] is False and bool(cit.get("correction")), json.dumps(cit, ensure_ascii=False)[:200])
    check("更正写回正文", rec["correction"] if False else cit["correction"]["applied"] == "body-replaced", cit["correction"].get("applied"))
    check("原强调词已随整段替换消失", "强调词" not in pg.locator("#published").inner_text())

    # 重开仍提示失效
    pg.reload(wait_until="networkidle")
    pg.wait_for_selector("#bulletin-app h1")
    # 默认选中最近更新的该简报；若不是则从列表打开
    if pg.locator(f"[data-testid='citation-stale-detected-{pid}']").count() == 0:
        pg.click(f"[data-testid='open-bulletin-{rec['id']}']")
    pg.wait_for_selector(f"[data-testid='citation-stale-{cit['id']}']", timeout=10000)
    check("重开后失效提示仍在（正式引文 id）", pg.locator(f"[data-testid='citation-stale-{cit['id']}']").is_visible())
    check("重开后更正结果仍在", pg.locator("[data-testid='correction-done']").is_visible())

    # 首次发布成功
    pg.click("#publish")
    pg.wait_for_function("() => document.querySelector('.reader-head .status-badge')?.textContent.includes('已发布')", timeout=10000)
    rec2 = pg.evaluate("() => JSON.parse(localStorage.getItem('exam-proof-desk:bulletins-v1')).find(b=>b.title==='明远中学简报-自动识别')")
    check("更正后首次发布", rec2["status"] == "published" and bool(rec2.get("publishedAt")))
    check("无页面异常", len(perr) == 0, ";".join(perr))
    b.close()

print(f"\n自动识别路径：{'全部通过' if not fails else f'{len(fails)} 项失败: {fails}'}")
sys.exit(1 if fails else 0)
