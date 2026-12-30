#!/usr/bin/env python3
"""Playwright E2E 冒烟：择时计算 → 候选对比 → JSON 导出 → 偏好切换 → 八字评分 → 移动端 Top3 → PWA 清单。"""
import functools
import http.server
import json
import os
import re
import socketserver
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{port}"
    exe = os.environ.get("CHROMIUM_PATH") or ("/usr/local/bin/chromium" if os.path.exists("/usr/local/bin/chromium") else None)
    try:
        with sync_playwright() as p:
            launch_kwargs = {"args": ["--no-sandbox"]}
            if exe:
                launch_kwargs["executable_path"] = exe
            browser = p.chromium.launch(**launch_kwargs)
            ctx = browser.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True)
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"{base}/index.html", wait_until="load")
            page.wait_for_timeout(600)

            # 1) 择时计算
            page.fill("#startDate", "2026-03-01")
            page.fill("#endDate", "2026-03-03")
            page.click("#runBtn")
            page.wait_for_selector(".top-card", timeout=15000)
            page.wait_for_timeout(500)
            assert page.locator(".top-card").count() == 5, "应输出 Top5 推荐"
            assert page.locator(".compare-card").count() == 2, "默认应并排对比前 2 名"
            assert page.locator("[data-compare-slot]").count() == 4, "应提供 4 个候选对比位"

            # 2) 切换第 3 个候选 → 3 列并排
            page.locator("[data-compare-slot]").nth(2).select_option(index=3)
            page.wait_for_timeout(300)
            assert page.locator(".compare-card").count() == 3, "切换候选后应出现 3 列对比"
            page.locator("[data-compare-slot]").nth(3).select_option(index=1)
            page.wait_for_timeout(250)
            assert page.locator(".compare-card").count() == 3, "重复选择同一候选不应产生重复对比卡"

            # 3) 导出 JSON（含三轨口径与对比对象）
            with page.expect_download() as di:
                page.click("#exportTimingJson")
            dl = di.value
            payload = json.loads(Path(dl.path()).read_text(encoding="utf-8"))
            assert payload["app"] == "BaziEvaluation"
            assert len(payload["candidates"]) == 39, "3 天 × 13 时辰 = 39"
            assert len(payload["compare"]) == 3
            assert "mingjuLow" in payload["candidates"][0] and "zeriScore" in payload["candidates"][0]
            assert payload["candidates"][0].get("slotName") and payload["candidates"][0].get("slotRange"), "导出候选应包含可读时辰名与时段"
            assert payload["metric_mode"] == "comprehensive"

            # 3b) 对比位保序清空：不挤位；全空显示空态且导出的 compare 与界面一致
            slots = page.locator("[data-compare-slot]")
            before_vals = [slots.nth(i).input_value() for i in range(4)]
            assert sum(1 for x in before_vals if x) == 3
            slots.nth(0).select_option(value="")
            page.wait_for_timeout(200)
            after_vals = [slots.nth(i).input_value() for i in range(4)]
            assert after_vals[0] == "" and after_vals[1] == before_vals[1] and after_vals[2] == before_vals[2], f"清空第 1 对比位不应挤动后续候选：{before_vals} → {after_vals}"
            assert page.locator(".compare-card").count() == 2, "清空第 1 位后应剩 2 张对比卡"
            for idx in range(4):
                if slots.nth(idx).input_value():
                    slots.nth(idx).select_option(value="")
                    page.wait_for_timeout(150)
            assert page.locator(".compare-card").count() == 0, "全部对比位清空后不应仍显示候选卡"
            assert "选择 1–4 个候选时辰" in page.locator("#comparePanel").inner_text(), "全部清空应显示空态提示"
            with page.expect_download() as di0:
                page.click("#exportTimingJson")
            p0 = json.loads(Path(di0.value.path()).read_text(encoding="utf-8"))
            assert p0["compare"] == [], f"界面全空时导出 compare 应为空，实际 {len(p0['compare'])}"
            slots.nth(0).select_option(index=1)
            page.wait_for_timeout(150)
            slots.nth(1).select_option(index=2)
            page.wait_for_timeout(200)
            assert page.locator(".compare-card").count() == 2, "重新选择两个候选后应恢复 2 张对比卡"

            # 4) 偏好切换：命局质量分 + 调候优先
            page.click("#advBox summary")
            page.select_option("#prefScoreMode", "mingju")
            page.wait_for_timeout(900)
            txt = page.locator("#result").inner_text()
            assert "排序口径" in txt and "命局质量分" in txt, "应切换到命局质量分口径"
            page.select_option("#prefSchool", "tiaohou")
            page.wait_for_timeout(900)
            assert "调候优先" in page.locator(".school-badge").first.inner_text()

            # 5) 打印媒体：表单隐藏、结果可见
            page.emulate_media(media="print")
            assert not page.locator("#inputForm").is_visible(), "打印时表单应隐藏"
            assert page.locator("#result").is_visible()
            page.emulate_media(media="screen")
            page.select_option("#prefScoreMode", "comprehensive")
            page.wait_for_timeout(700)

            # 5b) 历史记录：保存后切换排序口径，历史 Top5 应按当前展示口径重排
            page.fill("#projectTitle", "历史测试方案")
            page.click("#saveProjectBtn")
            page.wait_for_timeout(400)
            assert page.locator(".history-item").count() == 1, "保存后应出现 1 条历史记录"
            assert "1 条" in page.locator("#historyCount").inner_text()
            page.select_option("#prefScoreMode", "mingju")
            page.wait_for_timeout(900)
            hist = page.locator("[data-history-record]")
            assert hist.count() == 1 and "命局质量分" in hist.inner_text(), "历史记录应随当前口径显示命局质量分"
            hist_scores = [float(re.search(r"[0-9.]+", t).group()) for t in hist.locator(".top-card .top-score strong").all_inner_texts()]
            assert len(hist_scores) == 5 and hist_scores == sorted(hist_scores, reverse=True), f"历史 Top5 未按当前口径重排：{hist_scores}"
            dup_ids = page.evaluate("(() => { const seen = new Set(), dup = []; document.querySelectorAll('[id]').forEach(e => { if(seen.has(e.id)) dup.push(e.id); seen.add(e.id); }); return dup; })()")
            assert not dup_ids, f"历史详情展开后不应出现重复 DOM id：{dup_ids}"
            assert hist.locator("#exportTimingJson").count() == 0 and hist.locator("#printTimingBtn").count() == 0, "历史详情不应显示会导出当前方案的全局工具按钮"
            assert hist.locator("#comparePanel").count() == 0, "历史详情内的对比面板不应复用主结果 comparePanel id"
            page.select_option("#prefScoreMode", "comprehensive")
            page.wait_for_timeout(700)

            # 5c) 计算进行中触发表单校验失败，不应把计算按钮/状态锁死
            page.evaluate("() => { runCompute(); const el = document.getElementById('startDate'); el.value = ''; runCompute(); }")
            page.wait_for_timeout(150)
            assert not page.locator("#runBtn").is_disabled(), "校验失败后 runBtn 不应保持禁用"
            assert page.locator("#calcState").is_hidden(), "校验失败后计算状态提示应隐藏"
            assert page.locator("#formError").inner_text().strip() != "", "校验失败应显示表单错误"
            assert page.locator("#result .top-card").count() == 0, "择时校验失败应清空上一次推荐候选，避免旧结果残留"
            assert "选择时间段后点击" in page.locator("#result").inner_text(), "择时失败后应回到空态提示"
            page.fill("#startDate", "2026-03-01")
            page.click("#runBtn")
            page.wait_for_selector("#result .top-card", timeout=15000)
            page.wait_for_timeout(400)
            assert page.locator("#result .top-card").count() == 5

            # 6) 八字评分 tab
            page.click("#tabBazi")
            page.wait_for_selector("#baziForm")
            page.click('[data-bz-mode="chart"]')
            page.wait_for_timeout(300)
            assert page.locator("#bzLongitude").is_hidden(), "直接输入四柱模式不应展示出生地经度字段"
            page.fill("#bzChartInput", "甲辰 甲戌 丁酉 庚戌")
            page.click("#bzRunBtn")
            page.wait_for_timeout(900)
            bazi_text = page.locator("#baziResult").inner_text()
            assert "命局质量" in bazi_text, "八字结果应显示命局质量分"
            assert page.locator(".bz-rule-detail[open]").count() >= 1, "本造逐项得分与计算过程应默认展开"
            saved_chart = page.evaluate("JSON.parse(localStorage.getItem('ct_v33_bazi_input'))")
            assert saved_chart.get("mode") == "chart" and saved_chart.get("longitude") == 120, f"四柱草稿应固定记录 120°E：{saved_chart}"
            with page.expect_download() as di2:
                page.click("#exportBaziJson")
            bdata = json.loads(Path(di2.value.path()).read_text(encoding="utf-8"))
            assert "tracks" in bdata["scores"] and "mingju_quality_low" in bdata["scores"]["tracks"]
            assert bdata.get("ge_quality_shadow") is not None, "导出应包含成格质量影子分"
            assert bdata.get("meta", {}).get("longitude") == 120, "四柱直接输入模式导出的参考经度应为固定 120°E"
            assert bdata.get("metric_mode") == "comprehensive" and bdata.get("metric_label") == "命局 + 神煞", "八字导出应携带单盘口径标记"
            assert page.locator("#baziResult .bz-score-head").inner_text().strip() == "命局 + 神煞", "八字结果卡标题应为命局+神煞口径"
            assert page.locator("#baziResult .bz-insight-card").count() == 1, "顶部右侧应渲染命盘亮点/问题点卡"
            assert page.locator("#baziResult .bz-xy-card").count() == 0, "旧喜用神/忌神摘要卡不应再出现"
            assert "命盘亮点" in bazi_text and "问题点" in bazi_text, "亮点/问题点卡应有明确标题"
            assert page.locator("#baziResult .bz-insight-panel.pros li").count() >= 1, "命盘亮点至少应有 1 条"
            assert page.locator("#baziResult .bz-insight-panel.cons li").count() >= 1, "问题点至少应有 1 条"

            # 6a) 切换 R12 候选算法：界面标签与导出元数据应跟随；随后切回默认基线
            page.click("#tabTiming")
            page.wait_for_timeout(300)
            page.select_option("#prefAlgorithm", "r12")
            page.wait_for_timeout(900)
            page.click("#tabBazi")
            page.wait_for_timeout(400)
            assert page.locator("#prefAlgorithmBazi").is_visible(), "单盘页应直接显示算法选择器"
            assert page.locator("#prefAlgorithmBazi").input_value() == "r12", "单盘页算法选择器应同步为 R12"
            r12_text = page.locator("#baziResult").inner_text()
            assert "综合候选（R12 协同）" in r12_text, "综合候选算法标签应显示在八字结果卡"
            with page.expect_download() as di_r12:
                page.click("#exportBaziJson")
            r12_data = json.loads(Path(di_r12.value.path()).read_text(encoding="utf-8"))
            assert r12_data.get("algorithm") == "r12"
            assert r12_data.get("algorithm_label") == "综合候选（R12 协同）"

            # 6a-2) R12 禄刃格相刑折减：详情细则须展示冲/刑关系、系数与基础分折算
            page.fill("#bzChartInput", "乙巳 甲申 庚午 丁丑")
            page.click("#bzRunBtn")
            page.wait_for_timeout(900)
            page.evaluate("openModal(BAZI_STATE.candidate.id, BAZI_STATE.modalCtx)")
            page.wait_for_timeout(300)
            page.locator('#detailModal details[data-acc="4.1"] summary').first.click()
            page.wait_for_timeout(100)
            r12_modal = page.locator("#detailModal").inner_text()
            assert "申与巳相刑（刑支未得外部合救）×0.90" in r12_modal, "R12 详情应展示相刑未合保护系数"
            assert "8.0×0.90=7.20" in r12_modal, "R12 详情应展示基础分×系数=折减后适配分"
            page.click(".modal-close")

            # 6a-3) R12 相神榜只列当前有效候选（主/次/备选）；外格不套正格重排
            page.fill("#bzChartInput", "庚午 戊寅 己酉 壬申")
            page.click("#bzRunBtn")
            page.wait_for_timeout(900)
            rank_text = page.locator("#baziResult").inner_text()
            assert "主 火（丁/丙，诊断8.2·藏支）；次 水（壬，诊断3.2）" in rank_text, "目标盘 R12 应显示主火、次水且火标藏支"
            assert "主 水（壬" not in rank_text, "非有效支持候选不得占 R12 主相神"
            page.evaluate("openModal(BAZI_STATE.candidate.id, BAZI_STATE.modalCtx)")
            page.wait_for_timeout(300)
            page.locator('#detailModal details[data-acc="4.2"] summary').first.click()
            page.wait_for_timeout(100)
            target_modal = page.locator("#detailModal").inner_text()
            assert "严重受损（−1.5；忌神五行土透干有根" in target_modal and "根支逢冲（寅午半三合火，减半）" in target_modal, "壬水应显示严重受损−1.5、根支逢冲减半及叠加原因"
            assert "外比肩·非日主" in target_modal, "年支午藏己应标为外部比肩、非日主"
            assert "忌神五行水透干有根" not in target_modal, "藏支火候选不应被透干壬水挂忌神受克"
            page.click(".modal-close")
            page.wait_for_timeout(150)

            # 6a-3b) 第46轮：甲戌 丙寅 壬午 辛丑（女）——丙辛隔一位五合轻损、扶抑/调候锚日主
            page.click('[data-bz-sex="female"]')
            page.wait_for_timeout(100)
            page.fill("#bzChartInput", "甲戌 丙寅 壬午 辛丑")
            page.click("#bzRunBtn")
            page.wait_for_timeout(900)
            r46_text = page.locator("#baziResult").inner_text()
            assert "主 火（丙/丁，诊断8.8）；次 土（戊，诊断7.4·藏支）" in r46_text, "目标女命 R12 相神榜应为火8.8、土7.4、金6.0"
            page.evaluate("openModal(BAZI_STATE.candidate.id, BAZI_STATE.modalCtx)")
            page.wait_for_timeout(300)
            for acc in ("4.2", "4.3", "4.4"):
                page.locator(f'#detailModal details[data-acc="{acc}"] summary').first.click()
                page.wait_for_timeout(100)
            r46_modal = page.locator("#detailModal").inner_text()
            assert "天干五合丙辛（月干·相神·隔一位合绊（轻损0.5））" in r46_modal, "月干丙与时干辛隔一位应显示五合轻损0.5"
            assert "日柱（日主干 · 壬）" in r46_modal and "贴近日主锚点（日柱–时柱，相邻一柱）" in r46_modal, "扶抑时干辛应贴近日主干壬"
            assert "时柱（日主核心根 · 癸·丑）" in r46_modal and "贴近日主根锚点（时柱，同柱锚点）" in r46_modal, "扶抑藏支癸应锚日主核心根丑并计同柱贴近"
            assert "诊断 7.0/10" in r46_modal and "扶抑协同" in r46_modal and "6.4/10" in r46_modal, "扶抑协同应随日主锚点更新为6.4"
            assert "诊断 8.3/10" in r46_modal, "调候丙隔一位五合叠加后按同档根气微调应8.3"
            page.click(".modal-close")
            page.wait_for_timeout(150)
            page.click('[data-bz-sex="male"]')
            page.wait_for_timeout(100)

            page.fill("#bzChartInput", "丁卯 乙巳 丁卯 乙巳")
            page.click("#bzRunBtn")
            page.wait_for_timeout(900)
            sp_text = page.locator("#baziResult").inner_text()
            assert "炎上格（火专旺）" in sp_text and "顺势用神 火、喜神 土、木" in sp_text, "外格应沿用顺势用神/喜神"
            assert "无当前有效相神" not in sp_text, "外格不得落入正格 R12 空榜提示"

            page.click("#tabTiming")
            page.wait_for_timeout(300)
            page.select_option("#prefAlgorithm", "legacy")
            page.wait_for_timeout(900)
            page.click("#tabBazi")
            page.wait_for_timeout(400)
            assert page.locator("#prefAlgorithmBazi").input_value() == "legacy", "切回基线后单盘页选择器应同步"

            # 6b) 八字计算进行中触发校验失败，同样不应锁死按钮与状态
            page.evaluate("() => { runBaziCompute(); const el = document.getElementById('bzChartInput'); el.value = ''; runBaziCompute(); }")
            page.wait_for_timeout(150)
            assert not page.locator("#bzRunBtn").is_disabled(), "八字校验失败后 bzRunBtn 不应保持禁用"
            assert page.locator("#bzCalcState").is_hidden(), "八字校验失败后计算状态应隐藏"
            assert page.locator("#bzError").inner_text().strip() != ""
            assert page.locator("#baziResult .bz-res-summary").count() == 0, "八字校验失败应清空上一次结果，避免旧命盘残留"
            page.fill("#bzChartInput", "甲辰 甲戌 丁酉 庚戌")
            page.click("#bzRunBtn")
            page.wait_for_timeout(900)
            assert page.locator("#baziResult .bz-res-summary h2").inner_text().strip() == "甲辰 甲戌 丁酉 庚戌"

            # 6b-2) 八字本地历史：保存备注后，点击历史条目直接打开该条详情
            page.fill("#bzName", "历史测试命造")
            page.click("#saveBaziBtn")
            page.wait_for_timeout(300)
            assert page.locator("#bzHistoryBtn").is_visible(), "保存后八字页顶部应显示历史记录按钮"
            assert page.locator("#bzHistoryPop").is_hidden(), "历史记录列表默认应收起，不占用页面"
            btn_box = page.locator("#bzHistoryBtn").bounding_box()
            vp = page.viewport_size
            assert btn_box and btn_box["y"] < 120 and btn_box["x"] + btn_box["width"] > vp["width"] * 0.6, f"历史记录按钮应位于顶部右上角，实际 {btn_box}"
            page.click("#bzHistoryBtn")
            page.wait_for_timeout(250)
            assert page.locator("#bzHistoryPop").is_visible(), "点击历史记录按钮应弹出历史列表"
            assert page.locator("#bzHistoryList .history-item").count() == 1, "弹出列表应显示已保存的 1 条八字历史"
            shown_before = page.locator("#bzHistoryList .history-best b").first.inner_text().strip()
            assert shown_before and shown_before != "1.0", f"历史列表应显示实时评分而非篡改值，实际 {shown_before}"
            hist_bazi = page.evaluate("JSON.parse(localStorage.getItem('ct_v34_bazi_history'))")
            assert len(hist_bazi) == 1 and hist_bazi[0].get("name") == "历史测试命造", f"本地八字历史未正确保存：{hist_bazi}"
            # 篡改存档里的旧快照分数后刷新：列表仍须按当前引擎实时重算，不能回显存档旧分
            page.evaluate("""() => {
                const recs = JSON.parse(localStorage.getItem('ct_v34_bazi_history'));
                recs[0].candidate.score = 1.0; recs[0].candidate.scoreHigh = 1.0;
                recs[0].candidate.r12Score = 1.0; recs[0].candidate.r12ScoreHigh = 1.0;
                localStorage.setItem('ct_v34_bazi_history', JSON.stringify(recs));
            }""")
            page.reload()
            page.wait_for_timeout(900)
            if not page.locator("#bzHistoryBtn").is_visible():
                page.click("#tabBazi")
                page.wait_for_timeout(350)
            page.click("#bzHistoryBtn")
            page.wait_for_timeout(250)
            assert page.locator("#bzHistoryPop").is_visible(), "刷新后点击历史按钮应再次弹出列表"
            shown_after = page.locator("#bzHistoryList .history-best b").first.inner_text().strip()
            assert shown_after == shown_before, f"历史列表分数应按当前算法实时重算为 {shown_before}，不能显示存档旧分 1.0，实际 {shown_after}"
            page.locator("[data-bz-history-open]").first.click()
            page.wait_for_timeout(300)
            assert page.locator("#detailModal").is_visible(), "点击八字历史条目应直接打开详情弹窗"
            assert "甲辰 甲戌 丁酉 庚戌" in page.locator("#detailModal").inner_text(), "历史详情应保留原命盘四柱"
            page.click(".modal-close")

            # 6c) 全局切换到命局质量分口径后，八字结果卡主分数与标题应跟随
            page.click("#tabTiming")
            page.wait_for_timeout(300)
            if not page.locator("#prefScoreMode").is_visible():
                page.click("#advBox summary")
                page.wait_for_timeout(150)
            page.select_option("#prefScoreMode", "mingju")
            page.wait_for_timeout(900)
            page.click("#tabBazi")
            page.wait_for_timeout(400)
            assert page.locator("#baziResult .bz-score-head").inner_text().strip() == "命局质量分", "命局口径下八字结果卡标题应切换"
            tr = bdata["scores"]["tracks"]
            lo, hi = tr["mingju_quality_low"], tr["mingju_quality_high"]
            expect = f"{lo:.1f}" if abs(hi - lo) < 0.05 else f"{lo:.1f}–{hi:.1f}"
            shown = page.locator("#baziResult .bz-score-line strong").inner_text().strip()
            assert shown == expect, f"命局口径下八字主分数应为 {expect}，实际 {shown}"
            page.click("#tabTiming")
            page.wait_for_timeout(200)
            page.select_option("#prefScoreMode", "comprehensive")
            page.wait_for_timeout(700)
            page.click("#tabBazi")
            page.wait_for_timeout(300)

            legacy_insight = page.locator("#baziResult .bz-insight-card").inner_text()
            assert "R12主相神" not in legacy_insight and "相神候选" not in legacy_insight, "经典基线模式的亮点/问题点不得混入 R12 相神诊断"
            page.evaluate("openModal(BAZI_STATE.candidate.id, BAZI_STATE.modalCtx)")
            page.wait_for_timeout(300)
            assert page.locator("#detailModal").is_visible(), "八字详情弹窗应打开"
            page.click(".modal-close")

            # 6d) 出生时间模式：详情弹窗须用原始输入重算（保留精确时刻），不能回落到时辰中点样本
            #     北京时间 13:05 @116.41°E → 真太阳时 12:36；按未时中点 14:00 重算会变成 13:31
            page.click('[data-bz-mode="birth"]')
            page.wait_for_timeout(250)
            page.fill("#bzDate", "1990-02-13")
            page.fill("#bzTime", "13:05")
            page.click('[data-bz-timetype="civil"]')
            page.fill("#bzLongitude", "116.41")
            page.click("#bzRunBtn")
            page.wait_for_timeout(800)
            shown_chart = page.locator("#baziResult .bz-res-summary h2").inner_text().strip()
            result_meta = page.locator("#baziResult .bz-meta-line").inner_text()
            assert "12:36" in result_meta and "13:05" in result_meta, f"结果卡应显示原始输入对应时刻：{result_meta}"
            page.evaluate("openModal(BAZI_STATE.candidate.id, BAZI_STATE.modalCtx)")
            page.wait_for_timeout(350)
            assert page.locator("#detailModal").is_visible(), "出生时间模式详情弹窗应打开"
            modal_text = page.locator("#detailModal").inner_text()
            modal_chart = page.locator("#detailModal .d-sec-total").first.inner_text().strip()
            assert modal_chart == shown_chart, f"详情弹窗命盘应与结果卡一致：{shown_chart} vs {modal_chart}"
            assert "12:36" in modal_text and "13:05" in modal_text, "详情弹窗须保留原始输入时刻（真太阳时 12:36 / 北京时间 13:05），不得回落到时辰中点样本"
            page.click(".modal-close")
            page.click('[data-bz-mode="chart"]')
            page.wait_for_timeout(200)

            # 6e) 中等宽度：摘要卡单列、亮点/问题点保持双栏，左卡不被右卡高度拉长
            page.set_viewport_size({"width": 800, "height": 900})
            page.wait_for_timeout(250)
            responsive = page.evaluate("""() => {
                const sg = document.querySelector('.bz-summary-grid'), ig = document.querySelector('.bz-insight-grid');
                const sc = document.querySelector('.bz-score-card'), ic = document.querySelector('.bz-insight-card');
                return { summaryCols: getComputedStyle(sg).gridTemplateColumns.split(' ').length,
                         insightCols: getComputedStyle(ig).gridTemplateColumns.split(' ').length,
                         scoreH: sc.getBoundingClientRect().height, cardH: ic.getBoundingClientRect().height };
            }""")
            assert responsive["summaryCols"] == 1, f"800px 宽摘要网格应为单列：{responsive}"
            assert responsive["insightCols"] == 2, f"800px 宽亮点/问题点应保持双栏：{responsive}"
            assert responsive["cardH"] > responsive["scoreH"], f"800px 宽两卡应上下排列而非等高拉伸：{responsive}"
            page.set_viewport_size({"width": 1280, "height": 900})
            page.wait_for_timeout(150)

            # 7) 移动端 Top3 快捷条
            page.click("#tabTiming")
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(400)
            assert page.locator("#mobileTop3").is_visible(), "移动端 Top3 条应显示"
            assert page.locator("[data-mobile-top]").count() == 3
            page.locator("[data-mobile-top]").first.click()
            page.wait_for_timeout(300)
            assert page.locator("#detailModal").is_visible(), "移动端 Top3 点击应打开详情"
            page.click(".modal-close")

            # 8) PWA 清单、安装入口与 Service Worker
            manifest = page.evaluate("fetch('./manifest.webmanifest').then(r => r.json())")
            assert manifest["id"] == "./" and manifest["display"] == "standalone"
            assert manifest["short_name"] == "八字评分" and len(manifest["icons"]) >= 4
            assert sum(1 for i in manifest["icons"] if "maskable" in i.get("purpose", "")) >= 2, "manifest 应包含 maskable 图标"
            assert len(manifest.get("shortcuts", [])) >= 2, "manifest 应包含择时 / 八字快捷方式"
            for shot in manifest.get("screenshots", []):
                shot_status = page.evaluate("u => fetch(u).then(r => r.status)", shot["src"])
                assert shot_status == 200, f"安装预览截图无法访问：{shot['src']} ({shot_status})"
            assert page.locator("#pwaInstallBtn").is_visible(), "普通浏览器下应显示安装到桌面入口"
            page.click("#pwaInstallBtn")
            page.wait_for_timeout(150)
            assert page.locator("#pwaInstallModal").is_visible(), "点击安装入口应打开安装说明"
            install_text = page.locator("#pwaInstallModal").inner_text()
            assert "安装到桌面" in install_text and "数据仍只存在本机浏览器" in install_text
            assert "安装步骤" in install_text or "安装" in install_text
            page.click("#pwaInstallClose")
            page.wait_for_timeout(100)
            assert page.locator("#pwaInstallModal").is_hidden(), "关闭按钮应收起安装说明"
            assert page.evaluate("fetch('./sw.js').then(r => r.status)") == 200
            sw_ok = page.evaluate("navigator.serviceWorker ? navigator.serviceWorker.ready.then(r => !!r.active) : false")
            assert sw_ok, "Service Worker 应注册成功"
            page.reload(wait_until="load")
            page.wait_for_timeout(300)
            assert page.evaluate("!!(navigator.serviceWorker && navigator.serviceWorker.controller)"), "Service Worker 应接管页面"
            ctx.set_offline(True)
            page.evaluate("window.dispatchEvent(new Event('offline'))")
            page.wait_for_timeout(100)
            assert page.locator("#pwaNotice").is_visible() and "当前离线" in page.locator("#pwaNotice").inner_text(), "断网时应显示离线可用提示"
            miss = page.evaluate("fetch('./not-cached-offline.png').then(r => r.status).catch(() => -1)")
            assert miss == 503, f"离线未缓存静态资源应返回 503 文本而非回退 HTML，实际 {miss}"
            page.reload(wait_until="load")
            page.wait_for_timeout(300)
            assert page.locator("#runBtn").count() == 1, "离线时页面导航应回退到缓存的应用外壳"
            assert page.locator("#pwaNotice").is_visible() and "当前离线" in page.locator("#pwaNotice").inner_text(), "离线重载后应提示使用本机缓存"
            ctx.set_offline(False)
            page.evaluate("window.dispatchEvent(new Event('online'))")
            page.wait_for_timeout(100)
            assert "网络已恢复" in page.locator("#pwaNotice").inner_text(), "恢复联网后应提示网络已恢复"
            # 8a) manifest shortcuts 的 hash 入口应直达对应 Tab
            sc_page = ctx.new_page()
            sc_page.goto(f"{base}/index.html#bazi", wait_until="load")
            sc_page.wait_for_timeout(500)
            assert sc_page.evaluate("document.body.dataset.tab") == "bazi", "manifest 八字评分快捷方式应打开八字 Tab"
            sc_page.goto(f"{base}/index.html#timing", wait_until="load")
            sc_page.wait_for_timeout(300)
            assert sc_page.evaluate("document.body.dataset.tab") == "timing", "manifest 择时快捷方式应打开择时 Tab"
            sc_page.close()

            # 8b) 八字出生地持久化：选择「浙江·台州」刷新后不应被旧默认值迁移逻辑重置为北京
            page.click("#tabBazi")
            page.wait_for_timeout(200)
            page.click('[data-bz-mode="birth"]')
            page.wait_for_timeout(200)
            page.select_option("#bzProvince", "浙江省")
            page.select_option("#bzCity", "台州")
            page.wait_for_timeout(200)
            saved_bz = page.evaluate("JSON.parse(localStorage.getItem('ct_v33_bazi_input'))")
            assert saved_bz.get("schemaVersion") == 2 and saved_bz.get("city") == "台州", f"八字台州输入未正确保存：{saved_bz}"
            page.reload(wait_until="load")
            page.wait_for_timeout(700)
            page.click("#tabBazi")
            page.wait_for_timeout(200)
            assert page.input_value("#bzProvince") == "浙江省" and page.input_value("#bzCity") == "台州", "刷新后八字台州出生地应保持不变"
            assert page.input_value("#bzLongitude") == "121.42"

            assert not errors, f"页面运行时报错：{errors}"
            browser.close()
        print("e2e smoke passed")
    finally:
        srv.shutdown()


if __name__ == "__main__":
    main()
