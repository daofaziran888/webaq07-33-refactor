#!/usr/bin/env python3
"""端到端验收：青溪中学简报 + 题稿，覆盖双入口渲染口径与退回后的勘误/替换/待发更正流程。

用法: python acceptance.py [BASE_URL]
默认 http://127.0.0.1:5173 （vite dev）。
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173"
CHROMIUM = "/usr/bin/chromium"

SCHOOL_PAPER = "QX-ZX-2026-09"
QUESTION_NO = "3"
SECRET = "SECRET-INTERNAL-NOTE-9F3K"

# 同一份含段落、强调、选项列表、装饰属性的题稿输入。
BODY = """<p>青溪中学2026年秋季开放日题稿</p>
<p>下列关于<em>校园开放路线</em>的说法，<strong>正确的一项是</strong>：</p>
<ol class="option-list" style="color: rgb(0, 0, 0);" data-internal="decor" title="装饰标题">
  <li data-opt="A">A. 东门集合后沿<em>银杏道</em>步行</li>
  <li data-opt="B">B. 南门乘接驳车直达教学楼</li>
  <li data-opt="C">C. 西门进入后先参观图书馆</li>
  <li data-opt="D">D. 北门停车场可免费停放</li>
</ol>
<p>末段<strong>请以准印稿为准</strong>。</p>"""

CORRECTED_MARK = "CORRECTED-WUTONG-7Q：路线更正为东门沿梧桐道步行，其余选项作废重排。"
ERRATUM_MARK = "ERRATUM-MARK-2K：该题已退回，原简报引文失效，向读者补此勘误并指向原引文。"
ERRATUM_CORRECTED_MARK = "ERRCORR-5X：正确路线为东门沿梧桐道步行。"
REPL_TITLE = "青溪中学开放日简报（REPL-MARK-9Q 替代版）"
REPL_TEXT = "REPLACE-MARK-8W：经确认的整份替代文句——开放日路线以梧桐道新版为准，原选项列表作废。"

failures = []
checks = 0


def check(name, cond, detail=""):
    global checks
    checks += 1
    mark = "PASS" if cond else "FAIL"
    print(f"[{mark}] {name}" + (f" — {detail}" if detail and not cond else ""))
    if not cond:
        failures.append(f"{name} :: {detail}")


def js_dom_summary(page, selector, scope_selector=".public-text"):
    return page.evaluate(
        """([sel, scope]) => {
      const root = document.querySelector(sel);
      if (!root) return null;
      const body = root.querySelector(scope) || root;
      return {
        ol: body.querySelectorAll('ol').length,
        ul: body.querySelectorAll('ul').length,
        li: body.querySelectorAll('li').length,
        p: body.querySelectorAll('p').length,
        strong: [...body.querySelectorAll('strong')].map(e => e.textContent),
        em: [...body.querySelectorAll('em')].map(e => e.textContent),
        attrNodes: [...body.querySelectorAll('*')].reduce((n, e) => n + e.attributes.length, 0),
        styleAttr: !!body.querySelector('[style]'),
        dataAttr: !!body.querySelector('[data-internal]'),
        titleAttr: !!body.querySelector('[title]'),
        text: body.textContent || '',
      };
    }""",
        [selector, scope_selector],
    )


def store_bulletins(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('exam-proof-desk:bulletins-v1') || '[]')")


def store_proofs(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('exam-proof-desk:print-proof-v1') || '[]')")


def find_bulletin(page, title):
    for b in store_bulletins(page):
        if b.get("title") == title:
            return b
    raise AssertionError(f"找不到简报: {title}")


def select_bulletin(page, bid):
    page.click(f'[data-testid="open-bulletin-{bid}"]')
    page.wait_for_selector(f'#published[data-bulletin-id="{bid}"]', timeout=10000)


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=CHROMIUM, args=["--no-sandbox", "--disable-dev-shm-usage"]
        )
        context = browser.new_context(viewport={"width": 1440, "height": 1000}, locale="zh-CN")
        page = context.new_page()
        page_errors = []
        page.on("pageerror", lambda e: page_errors.append(str(e)))

        # ========== 阶段 1：印制校样登记、准印、下载考生校样、双口径 DOM ==========
        print("\n== 阶段1 印制校样 ==")
        page.goto(BASE + "/print-proofs", wait_until="networkidle")
        page.wait_for_selector(".data-table")
        reg = page.locator("form.filter-bar").first
        reg.locator("label.filter-item").filter(has_text="试卷号").locator("input").fill(SCHOOL_PAPER)
        reg.locator("label.filter-item").filter(has_text="题号").locator("input").fill(QUESTION_NO)
        reg.locator("label.filter-item").filter(has_text="校样正文").locator("textarea").fill(BODY)
        reg.locator("label.filter-item").filter(has_text="内部备注").locator("input").fill(
            f"内部备注：选项顺序待命题组确认（{SECRET}），不得进入公开校样。"
        )
        reg.get_by_role("button", name="登记校样").click()
        page.wait_for_selector("[data-testid^='proof-row-']", timeout=10000)
        proofs = store_proofs(page)
        check("登记出 1 份校样", len(proofs) == 1, json.dumps(proofs, ensure_ascii=False)[:200])
        pid = proofs[0]["id"]
        cid_proof_row = f'[data-testid="proof-row-{pid}"]'

        # 准印
        page.click(f'[data-testid="approve-proof-{pid}"]')
        page.wait_for_function(
            f"""() => {{
          const row = document.querySelector({json.dumps(cid_proof_row)});
          return row && !!row.querySelector('[class*="proof-status-准印"]');
        }}""",
            timeout=10000,
        )
        check("校样可准印", True)

        # 下载考生校样：必须含列表与强调，不含内部备注
        issue_form = page.locator("form.filter-bar").nth(1)
        issue_form.locator("select").select_option(label=SCHOOL_PAPER)
        with page.expect_download(timeout=15000) as dl:
            issue_form.get_by_role("button", name="下载考生校样").click()
        download = dl.value
        dl_path = download.path()
        dl_html = Path(dl_path).read_text(encoding="utf-8", errors="replace") if dl_path else ""
        check("下载的考生校样含 <li> 选项", "<li>" in dl_html and dl_html.count("<li>") == 4, dl_html[:200])
        check("下载校样含强调文字", "正确的一项是" in dl_html and "银杏道" in dl_html)
        check("下载校样不含内部备注密记", SECRET not in dl_html and "内部备注" not in dl_html)

        # 校样预览 DOM（profile=proof：列表保留、属性剥离）
        pv = js_dom_summary(page, f'[data-testid="proof-preview-{pid}"]')
        check("校样 DOM 保留 1 个 ol", pv and pv["ol"] == 1, str(pv and pv["ol"]))
        check("校样 DOM 保留 4 个 li", pv and pv["li"] == 4, str(pv and pv["li"]))
        check("校样 DOM 保留 strong 强调", pv and "正确的一项是" in pv["strong"] and "请以准印稿为准" in pv["strong"], str(pv and pv["strong"]))
        check("校样 DOM 保留 em 强调", pv and "校园开放路线" in pv["em"] and "银杏道" in pv["em"], str(pv and pv["em"]))
        check("校样公开 DOM 不带任何属性", pv and pv["attrNodes"] == 0, str(pv and pv["attrNodes"]))
        check("校样预览不泄露内部备注", pv and SECRET not in pv["text"])
        check("校样预览不含装饰属性", pv and not pv["styleAttr"] and not pv["dataAttr"] and not pv["titleAttr"])

        # 重新打开校样，强调/列表仍可从可见 DOM 复核
        page.reload(wait_until="networkidle")
        page.wait_for_selector(f'[data-testid="proof-preview-{pid}"]', timeout=10000)
        pv2 = js_dom_summary(page, f'[data-testid="proof-preview-{pid}"]')
        check("重开校样后 li 仍在 DOM", pv2 and pv2["li"] == 4)
        check("重开校样后强调仍在 DOM", pv2 and "银杏道" in pv2["em"])

        # ========== 阶段 2：简报入口同文核看 + 保存 + 重开 ==========
        print("\n== 阶段2 现场简报双口径核看 ==")
        page.goto(BASE + "/desk.html", wait_until="networkidle")
        page.wait_for_selector("#bulletin-app h1", timeout=10000)
        page.fill("#bulletin-title", "青溪中学现场简报·核看稿")
        page.fill("#draft", BODY)
        page.click("#save")
        page.wait_for_selector("#published", timeout=10000)
        page.wait_for_function(
            "() => document.querySelectorAll('#published > p').length >= 3",
            timeout=10000,
        )
        bv = js_dom_summary(page, "#published")
        check("简报 DOM 保留段落 p>=3", bv and bv["p"] >= 3, str(bv and bv["p"]))
        check("简报 DOM 保留 strong", bv and "正确的一项是" in bv["strong"] and "请以准印稿为准" in bv["strong"], str(bv and bv["strong"]))
        check("简报 DOM 保留 em", bv and "校园开放路线" in bv["em"] and "银杏道" in bv["em"], str(bv and bv["em"]))
        check("简报 DOM 不保留 ol/ul/li（既有行为）", bv and bv["ol"] == 0 and bv["ul"] == 0 and bv["li"] == 0,
              f"ol={bv and bv['ol']} li={bv and bv['li']}")
        check("简报可见文字仍含全部选项文句", bv and all(x in bv["text"] for x in ["A. 东门集合后沿银杏道步行", "B. 南门乘接驳车直达教学楼", "C. 西门进入后先参观图书馆", "D. 北门停车场可免费停放"]))
        check("简报公开 DOM 不带装饰属性", bv and bv["attrNodes"] == 0 and not bv["styleAttr"] and not bv["dataAttr"] and not bv["titleAttr"], str(bv and bv["attrNodes"]))
        check("简报不显示内部备注密记", bv and SECRET not in bv["text"])

        page.reload(wait_until="networkidle")
        page.wait_for_selector("#published", timeout=10000)
        page.wait_for_function("() => document.querySelectorAll('#published > p').length >= 3", timeout=10000)
        bv2 = js_dom_summary(page, "#published")
        check("重开简报后段落仍在", bv2 and bv2["p"] >= 3)
        check("重开简报后强调可从可见 DOM 复核", bv2 and "正确的一项是" in bv2["strong"] and "银杏道" in bv2["em"],
              f"strong={bv2 and bv2['strong']} em={bv2 and bv2['em']}")
        check("重开简报后仍无列表结构", bv2 and bv2["li"] == 0)
        legacy = find_bulletin(page, "青溪中学现场简报·核看稿")
        check("简报标题与正文已持久化", "正确的一项是" in legacy["body"])

        # ========== 阶段 3：建立三份带显式引用的简报（两份已发布、一份待发） ==========
        print("\n== 阶段3 建立引用简报 ==")

        def make_cited(title: str, publish: bool) -> dict:
            page.click('[data-testid="new-bulletin"]')
            page.wait_for_selector("#bulletin-title", timeout=5000)
            page.fill("#bulletin-title", title)
            page.click(f'[data-testid="cite-proof-{pid}"]')
            page.wait_for_selector(".citation-card", timeout=10000)
            page.wait_for_function(
                "() => (window.__none = 0) || document.querySelector('[data-testid=desk-message]')?.textContent.includes('已引用')",
                timeout=10000,
            )
            page.click("#save")
            page.wait_for_timeout(150)
            if publish:
                page.click("#publish")
                page.wait_for_function(
                    "() => document.querySelector('.reader-head .status-badge')?.textContent.includes('已发布')",
                    timeout=10000,
                )
            return find_bulletin(page, title)

        b2 = make_cited("青溪中学开放日已发布简报-勘误路径", True)
        c2 = b2["citations"][0]["id"]
        check("B2 已发布且带引文", b2["status"] == "published" and bool(c2), b2["status"])
        b3 = make_cited(REPL_TITLE, True)
        c3 = b3["citations"][0]["id"]
        check("B3 已发布且带引文", b3["status"] == "published" and bool(c3))
        b4 = make_cited("青溪中学待发研学通知-更正路径", False)
        c4 = b4["citations"][0]["id"]
        check("B4 待发布且带引文", b4["status"] == "draft" and bool(c4))

        # ========== 阶段 4：原题退回 ==========
        print("\n== 阶段4 原题退回 ==")
        page.goto(BASE + "/print-proofs", wait_until="networkidle")
        page.wait_for_selector(f'[data-testid="return-proof-{pid}"]', timeout=10000)
        page.click(f'[data-testid="return-proof-{pid}"]')
        page.wait_for_function(
            f"""() => {{
          const row = document.querySelector({json.dumps(cid_proof_row)});
          return row && !!row.querySelector('[class*="proof-status-退回"]');
        }}""",
            timeout=10000,
        )
        check("校样已办理退回", True)

        # ========== 阶段 5：B4 待发稿——警告持久 + 从原引文更正 + 重开仍提示 + 首次发布 ==========
        print("\n== 阶段5 待发稿更正 ==")
        page.goto(BASE + "/desk.html", wait_until="networkidle")
        page.wait_for_selector("#bulletin-app h1", timeout=10000)
        select_bulletin(page, b4["id"])
        stale4 = page.locator(f'[data-testid="citation-stale-{c4}"]')
        stale4.wait_for(state="visible", timeout=10000)
        check("待发稿引文显示失效警告（含退回）", "退回" in stale4.inner_text() and SCHOOL_PAPER in stale4.inner_text(),
              stale4.inner_text()[:120])
        check("顶部失效汇总出现", page.locator('[data-testid="stale-summary"]').is_visible())

        page.click(f'[data-testid="correct-citation-{c4}"]')
        correct_input = page.locator(f'[data-testid="correct-text-{c4}"]')
        correct_input.wait_for(state="visible", timeout=5000)
        prefill = correct_input.input_value()
        check("更正表单预填原引文", len(prefill) > 10 and ("青溪" in prefill or "A." in prefill), prefill[:80])
        correct_input.fill(CORRECTED_MARK)
        page.fill(f'[data-testid="correct-note-{c4}"]', "原题退回，编辑从原简报引文实际更正")
        page.click(f'[data-testid="submit-correction-{c4}"]')
        page.wait_for_selector('[data-testid="correction-done"]', timeout=10000)
        page.wait_for_function(
            "() => document.querySelector('#published')?.textContent.includes('CORRECTED-WUTONG-7Q')",
            timeout=10000,
        )
        b4_after = find_bulletin(page, b4["title"])
        check("更正记录已落盘", bool(b4_after["citations"][0].get("correction")))
        check("更正以区间替换写回正文", b4_after["citations"][0]["correction"]["applied"] == "body-replaced",
              b4_after["citations"][0]["correction"].get("applied", ""))
        b4_dom = js_dom_summary(page, "#published")
        check("更正后公开 DOM 含更正文句", b4_dom and "CORRECTED-WUTONG-7Q" in b4_dom["text"])
        check("更正后原错误文句已被替换", b4_dom and "银杏道" not in b4_dom["text"], b4_dom["text"][:200])
        check("更正后强调结构仍可复核", b4_dom and len(b4_dom["strong"]) >= 1 or len(b4_dom["em"]) >= 1)

        # 重开待发稿：办理结果在，失效引用提示仍在，且仍为待发布
        page.reload(wait_until="networkidle")
        page.wait_for_selector("#bulletin-app h1", timeout=10000)
        select_bulletin(page, b4["id"])
        page.wait_for_selector(f'[data-testid="citation-stale-{c4}"]', timeout=10000)
        check("重开待发稿后失效引用提示仍在", page.locator(f'[data-testid="citation-stale-{c4}"]').is_visible())
        check("重开后更正结果仍在", page.locator('[data-testid="correction-done"]').is_visible())
        badge4 = page.locator('.reader-head .status-badge').first.inner_text()
        check("更正后发布前仍为待发布", "待发布" in badge4, badge4)

        # 首次发布
        page.click("#publish")
        page.wait_for_function(
            "() => document.querySelector('.reader-head .status-badge')?.textContent.includes('已发布')",
            timeout=10000,
        )
        b4_pub = find_bulletin(page, b4["title"])
        check("更正后的待发稿按首次发布办理", b4_pub["status"] == "published" and bool(b4_pub.get("publishedAt")))

        # ========== 阶段 6：B2 已出具简报——勘误路径 ==========
        print("\n== 阶段6 已发布简报勘误 ==")
        select_bulletin(page, b2["id"])
        page.wait_for_selector(f'[data-testid="citation-stale-{c2}"]', timeout=10000)
        page.click(f'[data-testid="add-erratum-{c2}"]')
        page.wait_for_selector(f'[data-testid="erratum-text-{c2}"]', timeout=5000)
        page.fill(f'[data-testid="erratum-text-{c2}"]', ERRATUM_MARK)
        page.fill(f'[data-testid="erratum-corrected-{c2}"]', ERRATUM_CORRECTED_MARK)
        page.click(f'[data-testid="submit-erratum-{c2}"]')
        page.wait_for_selector("[data-testid='errata-section']", timeout=10000)
        errata_text = page.locator("[data-testid='errata-section']").inner_text()
        check("读者预览出现勘误区", "勘误" in errata_text)
        check("勘误含说明标记", ERRATUM_MARK in errata_text)
        check("勘误含正确文句", ERRATUM_CORRECTED_MARK in errata_text)
        check("勘误指向原引文来源坐标", "QX-ZX-2026-09" in errata_text and "第 3 题" in errata_text)
        check("勘误保留原引文文字", "A. 东门集合后沿银杏道步行" in errata_text or "题干" in errata_text or "青溪" in errata_text)
        b2_after = find_bulletin(page, b2["title"])
        check("勘误记录挂到原引文", bool(b2_after["errata"]) and b2_after["errata"][0]["citationId"] == c2)
        check("原简报正文未被改写（勘误是追加指向）", "正确的一项是" in b2_after["body"] or "public" in b2_after["body"])

        page.reload(wait_until="networkidle")
        select_bulletin(page, b2["id"])
        page.wait_for_selector("[data-testid='errata-section']", timeout=10000)
        check("重开已发布简报勘误仍在", ERRATUM_MARK in page.locator(".reader-article").inner_text())

        # ========== 阶段 7：B3 已出具简报——整份替换路径 ==========
        print("\n== 阶段7 整份替换 ==")
        select_bulletin(page, b3["id"])
        page.wait_for_selector(f'[data-testid="citation-stale-{c3}"]', timeout=10000)
        page.click(f'[data-testid="create-replacement-{c3}"]')
        page.wait_for_selector(f'[data-testid="replacement-text-{c3}"]', timeout=5000)
        page.fill(f'[data-testid="replacement-title-{c3}"]', REPL_TITLE)
        page.fill(f'[data-testid="replacement-text-{c3}"]', REPL_TEXT)
        page.click(f'[data-testid="submit-replacement-{c3}"]')
        page.wait_for_selector("[data-testid='replaced-banner']", timeout=10000)
        banner = page.locator("[data-testid='replaced-banner']").inner_text()
        check("旧版读者视图显示已被替换横幅", "已被替换" in banner and REPL_TITLE in banner, banner[:160])
        b3_after = find_bulletin(page, b3["title"])
        check("旧简报状态变为 replaced", b3_after["status"] == "replaced" and bool(b3_after.get("replacedBy")))
        new_b = next((x for x in store_bulletins(page) if x["id"] == b3_after["replacedBy"]), None)
        check("替代简报已发布并反向链接", new_b is not None and new_b["status"] == "published" and new_b.get("replaces") == b3["id"])
        check("替代简报正文为确认新文句", new_b is not None and REPL_TEXT in new_b["body"])
        check("旧引文记录指向替代简报", b3_after["citations"][0].get("replacementBulletinId") == new_b["id"])

        page.click("[data-testid='open-replacement']")
        page.wait_for_selector("[data-testid='replacement-banner']", timeout=10000)
        new_dom = js_dom_summary(page, "#published")
        check("替代版显示整份替代说明", "整份替代版" in page.locator(".reader-article").inner_text())
        check("替代版公开 DOM 含新文句", new_dom and "REPLACE-MARK-8W" in new_dom["text"])
        check("替代版仍保留强调/段落渲染能力", new_dom and new_dom["p"] >= 1)

        page.reload(wait_until="networkidle")
        select_bulletin(page, b3["id"])
        page.wait_for_selector("[data-testid='replaced-banner']", timeout=10000)
        check("重开旧版仍可见替换横幅", REPL_TITLE in page.locator("[data-testid='replaced-banner']").inner_text())

        # ========== 阶段 8：原引文回查，区分勘误/替换 ==========
        print("\n== 阶段8 原引文回查 ==")
        page.goto(BASE + "/desk.html", wait_until="networkidle")
        page.wait_for_selector("#citation-lookup", timeout=10000)
        page.fill("#citation-lookup", SCHOOL_PAPER)
        page.wait_for_function(
            "() => document.querySelectorAll('[data-testid^=trace-row-]').length >= 4", timeout=10000
        )
        trace_text = page.locator(".trace-panel").inner_text()
        check("回查列出勘误结论", page.locator('[data-testid="disposition-erratum"]').count() >= 1
              and "已补勘误" in trace_text)
        check("回查列出整份替换结论", page.locator('[data-testid="disposition-replacement"]').count() >= 1
              and "已整份替换" in trace_text)
        check("回查列出草稿更正后首次发布", page.locator('[data-testid="disposition-draft-corrected-published"]').count() >= 1
              and "草稿更正后首次发布" in trace_text)
        check("回查中可找到勘误标记文句", ERRATUM_MARK in trace_text)
        check("回查中可找到替代简报标题", REPL_TITLE in trace_text)
        page.fill("#citation-lookup", QUESTION_NO)
        page.wait_for_timeout(300)
        check("按题号回查同样命中", page.locator('[data-testid^="trace-row-"]').count() >= 4)
        page.fill("#citation-lookup", "不存在的试卷ZZZ")
        page.wait_for_timeout(300)
        check("无匹配时显示空态", page.locator('[data-testid="trace-empty"]').is_visible())

        check("全程无未捕获页面异常", len(page_errors) == 0, "; ".join(page_errors[:5]))
        context.close()

        # ========== 阶段 9：新上下文验证 印制校样→简报 跨入口引用意图 ==========
        print("\n== 阶段9 跨入口引用手递 ==")
        ctx2 = browser.new_context(viewport={"width": 1440, "height": 1000}, locale="zh-CN")
        p2 = ctx2.new_page()
        p2.goto(BASE + "/print-proofs", wait_until="networkidle")
        p2.wait_for_selector(".data-table")
        reg2 = p2.locator("form.filter-bar").first
        reg2.locator("label.filter-item").filter(has_text="试卷号").locator("input").fill("HANDOFF-1")
        reg2.locator("label.filter-item").filter(has_text="题号").locator("input").fill("1")
        reg2.locator("label.filter-item").filter(has_text="校样正文").locator("textarea").fill(
            "<p>手递题稿<em>强调</em></p><ul><li>选项一</li><li>选项二</li></ul>"
        )
        reg2.get_by_role("button", name="登记校样").click()
        p2.wait_for_selector("[data-testid^='proof-row-']", timeout=10000)
        pid2 = store_proofs(p2)[0]["id"]
        p2.click(f'[data-testid="cite-from-proof-{pid2}"]')
        p2.wait_for_url("**/desk.html?cite=*", timeout=10000)
        p2.wait_for_selector(".citation-card", timeout=10000)
        p2.wait_for_function(
            "() => JSON.parse(localStorage.getItem('exam-proof-desk:bulletins-v1')||'[]')[0].citations.length === 1",
            timeout=10000,
        )
        # 手递只把引用与引文放入编辑台，仍需正常“保存简报”后公开预览才更新。
        p2.click("#save")
        p2.wait_for_function(
            "() => document.querySelector('#published')?.textContent.includes('强调')",
            timeout=10000,
        )
        handoff = store_bulletins(p2)[0]["citations"][0]
        check("跨入口按钮在简报建立引用", handoff["proofId"] == pid2 and handoff["paper"] == "HANDOFF-1")
        hv = js_dom_summary(p2, "#published")
        check("手递保存后简报预览保留强调", hv and "强调" in hv["em"], str(hv and hv["em"]))
        check("手递简报仍按口径不保留列表", hv and hv["li"] == 0)
        ctx2.close()
        browser.close()

    print(f"\n========== 验收结果：{checks - len(failures)}/{checks} 通过 ==========")
    if failures:
        print("失败项：")
        for f in failures:
            print(" -", f)
        sys.exit(1)
    print("全部验收断言通过。")


if __name__ == "__main__":
    main()
