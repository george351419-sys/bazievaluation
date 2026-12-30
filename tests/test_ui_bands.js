const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'src/ui.html'), 'utf8');
const built = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const buildPy = fs.readFileSync(path.join(root, 'build.py'), 'utf8');

// 提取并执行 UI 中的分段函数，验证边界值
const trial = JSON.parse(fs.readFileSync(path.join(root, 'research/r12_trial.json'), 'utf8'));
const fmtBand = x => Number(x).toFixed(1);
const expectBands = `comprehensive: [${fmtBand(trial.bandThresholds.r12_final.p20)}, ${fmtBand(trial.bandThresholds.r12_final.p50)}, ${fmtBand(trial.bandThresholds.r12_final.p80)}, ${fmtBand(trial.bandThresholds.r12_final.p90)}],\n  mingju: [${fmtBand(trial.bandThresholds.r12_mingju.p20)}, ${fmtBand(trial.bandThresholds.r12_mingju.p50)}, ${fmtBand(trial.bandThresholds.r12_mingju.p80)}, ${fmtBand(trial.bandThresholds.r12_mingju.p90)}]`;
assert(src.includes(expectBands), 'UI R12 色带阈值须与 research/r12_trial.json 同步');
const blockMatch = src.match(/const LEGACY_BAND_THRESHOLDS = [\s\S]*?\nfunction scoreLegendHTML/);
assert(blockMatch, '未找到分段阈值 / scoreBand');
const block = blockMatch[0].replace(/\nfunction scoreLegendHTML$/, '');
const legacyPrefs = {algorithm:'legacy', scoreMode:'comprehensive'};
const r12Prefs = {algorithm:'r12', scoreMode:'comprehensive'};
const r12MingjuPrefs = {algorithm:'r12', scoreMode:'mingju'};
const legacyBand = new Function('PREFS','activeAlgorithm', `${block}; return scoreBand;`)(legacyPrefs, () => 'legacy');
const r12Band = new Function('PREFS','activeAlgorithm', `${block}; return scoreBand;`)(r12Prefs, () => 'r12');
const r12MingjuBand = new Function('PREFS','activeAlgorithm', `${block}; return scoreBand;`)(r12MingjuPrefs, () => 'r12');

const cases = [
  [0, 1], [33.999, 1], [34, 2], [59.999, 2], [60, 3], [69.999, 3],
  [70, 4], [74.999, 4], [75, 5], [100, 5]
];
for (const [v, id] of cases) {
  assert.strictEqual(legacyBand(v).id, id, `基线分数 ${v} 应落入第 ${id} 段`);
}
assert.strictEqual(legacyBand(NaN).id, 0);
const r12Cases = [[48.69,1],[48.7,2],[58.49,2],[58.5,3],[66.69,3],[66.7,4],[71.29,4],[71.3,5]];
for (const [v,id] of r12Cases) {
  assert.strictEqual(r12Band(v).id, id, `R12 综合分 ${v} 应落入第 ${id} 段`);
}
const r12MingjuCases = [[50.59,1],[50.6,2],[59.49,2],[59.5,3],[66.39,3],[66.4,4],[69.99,4],[70.0,5]];
for (const [v,id] of r12MingjuCases) {
  assert.strictEqual(r12MingjuBand(v).id, id, `R12 命局分 ${v} 应落入第 ${id} 段`);
}

for (const label of ['P20–P50', 'P50–P80', 'P80–P90', 'P90以上']) {
  assert(src.includes(label), `UI 缺少分段说明：${label}`);
}
for (const cls of ['score-band-1', 'score-band-2', 'score-band-3', 'score-band-4', 'score-band-5']) {
  assert(built.includes(cls), `构建产物缺少颜色类：${cls}`);
}
assert(built.includes('scoreLegendHTML()'), '结果渲染未插入颜色图例');
assert(src.includes('近5年全部时辰基线分布') && src.includes('R12 开发集分布'), '缺少基线 / R12 百分位口径说明');
// 八字评分结果卡：主分数使用单盘 natal 口径（命局质量+神煞，不含择日），候选缺失时按 natal 兜底
assert(src.includes("const low = c ? displayScore(c) : fallbackLow;") && src.includes("const high = c ? displayScoreHigh(c) : fallbackHigh;"), '八字结果卡主分数未复用候选分');
assert(src.includes("<span class=\"bz-score-head\">${esc(PREFS.scoreMode === 'mingju' ? '命局质量分' : '命局 + 神煞')}</span>"), '八字结果卡标题未按单盘命局+神煞口径展示');
assert(src.includes('natalLow:tr.natal_low') && src.includes('natalLow:t.natal_low'), 'scoreSource 未返回 R12/legacy 单盘 natal 兜底分');
assert(src.includes('score:natalLow != null ? natalLow : r.scores.final_low') && src.includes('r12Score:rt ? rt.natal_low : null'), 'legacy/R12 候选 natal 分不得混用');
assert(src.includes('scoreRulesHTML(r, complete, true)'), '八字细则未以单盘 natal 口径剔除择日公式');
assert(src.includes("if(alg === 'r12' && c.r12Score != null)") && src.includes("PREFS.scoreMode === 'mingju' && c.r12MingjuLow != null"), 'R12 候选与命局口径回退不得混用综合分');
// 八字详情弹窗与导出：弹窗必须用原始输入重算（不能回落到时辰中点样本）；导出须携带口径标记
assert(src.includes('c._inputOverride = {...input};') && !src.includes("if(meta.mode === 'chart') c._inputOverride"), '八字详情弹窗须固定携带原始输入重算');
assert(src.includes("metric_label:PREFS.scoreMode === 'mingju' ? '命局质量分' : '命局 + 神煞'"), '八字评分导出缺少单盘口径标记');
assert(src.includes('当前排序口径：命局质量分') && src.includes('slotName:c.slot && c.slot.name'), '详情弹窗口径提示或导出候选时辰名缺失');
// 相神透藏与病药合解文案：藏支强根次相神计入当前支持；格局忌神病药不得拼接结构合解残留说明
assert(src.includes('藏支强根（根气≥0.60）的次要相神同样计作当前有效支持'), '相神次用边界文案未说明藏支强根同样有效');
assert(src.includes("const bingUsesHe = !!(r.bingyao_detail && r.bingyao_detail.source==='secondary');"), '病药维度须区分格局忌神病与次要结构病，避免误接合解残留');
assert(src.includes('本半段有喜用助结构，仍按正面底分计') && src.includes('另有天干结构事件'), '结构变化正面事件须说明未解化残留不冲抵正面分，且天干事件不混入地支合解');
// 择时页核心链路：日期范围、快捷区间、Top5 与逐日逐时辰评分不得被后续重构误删
for (const token of ['id="startDate"', 'id="endDate"', 'data-quick="7"', 'data-quick="15"', 'data-quick="30"', 'data-quick="60"', 'class="slot-grid"', 'class="top-card"']) {
  assert(src.includes(token), `择时源码缺少时间段/候选结果结构：${token}`);
  assert(built.includes(token), `择时构建产物缺少时间段/候选结果结构：${token}`);
}
// 第八轮审计：对比位保序/状态同步、历史详情不重复注入工具与 ID、校验失败复位计算按钮、八字台州一次性迁移
assert(src.includes('const slotSelected = Array.from({length:4}') && src.includes('slotSelected.map((chosen, i)'), '对比选择位应保留各自空位，不得把后续候选挤到前位');
assert(!src.includes('if(!selected.length && interactive && sortedAll[0]) selected.push(sortedAll[0]);'), '清空全部对比位后不应强制回填默认候选');
assert(src.includes('以重建后的 DOM 为准同步状态') && src.includes('STATE.compareIds = [...nextPanel.querySelectorAll'), '对比面板重建后应同步 STATE.compareIds');
assert(src.includes('const toolsHTML = opts.interactiveCompare') && src.includes("const panelId = interactive ? ' id=\"comparePanel\"' : '';"), '历史记录详情不应注入重复的导出/打印按钮 ID 与 comparePanel ID');
assert((src.match(/\$\('runBtn'\)\.disabled = false;/g) || []).length >= 1 && (src.match(/\$\('bzRunBtn'\)\.disabled = false;/g) || []).length >= 1, '表单校验失败时应复位计算按钮');
assert(src.includes("if(!sp || !ep || sp.y<1901 || ep.y>2099) return null;"), 'normalizeSaved 应校验 1901–2099 年范围');
assert(src.includes('raw.schemaVersion !== 2') && src.includes('schemaVersion: 2,'), '八字保存应带 schemaVersion，旧台州默认值只迁移一次');
assert(src.includes("if(!errRaw || !Number.isFinite(errorMinutes)") && src.includes("dp && dp.y >= 1901 && dp.y <= 2099"), '空时间误差与八字保存日期越界应被校验');
// 第九轮审计：四柱直接输入模式不暴露/校验出生地经度，参考时刻固定 120°E；清除最近输入时复位保存态与错误态
assert(src.includes('class="field f-bz-lon bz-birth-only"'), '直接输入四柱模式应隐藏出生地经度字段');
assert(src.includes("return {mode, chart: parseChartInput($('bzChartInput').value), chartInput, timeType, sex, province, city, longitude:120, name};"), '四柱参考时刻应固定使用 120°E 经度，并保存姓名/备注');
assert(src.includes("meta = {mode:'chart', chart:p.chart, province:p.province, city:p.city, longitude:120"), '四柱模式导出的 meta 经度应记录固定参考经度 120°E');
assert(src.includes("const saveState = $('saveState');") && src.includes("saveState.textContent=''; saveState.className='save-state';"), '清除最近表单输入时应复位保存状态文案');
// 第十轮审计：四柱草稿旧经度归一为 120°E；计算失败时清掉上一次八字结果，避免旧命盘与错误提示同屏
assert(src.includes('const longitude = mode === \'chart\' ? 120 :'), '四柱模式保存草稿经度应归一为固定 120°E');
assert(src.includes('function resetBaziResult()') && (src.match(/resetBaziResult\(\);/g) || []).length >= 2, '八字计算失败路径应复位并清空上一次结果/详情上下文');
assert(built.includes('function resetBaziResult()'), '构建产物应包含八字结果复位逻辑');
// 第十一轮审计：择时计算校验/失败路径同样清空旧候选与对比状态；site 产物先清空再复建；CI 回归报告与分类统计纳入复现检查
assert(src.includes('function resetTimingResult()') && (src.match(/resetTimingResult\(\);/g) || []).length >= 2, '择时计算失败路径应复位并清空上一次结果/对比上下文');
assert(built.includes('function resetTimingResult()'), '构建产物应包含择时结果复位逻辑');
assert(buildPy.includes('shutil.rmtree(site)') && buildPy.includes('site.mkdir'), '静态站点复建前应清空旧 site 产物，避免残留已删除文档');
const ci = fs.readFileSync(path.join(root, 'ci/workflows/ci.yml'), 'utf8');
assert(ci.includes('node gen_report.js') && ci.includes('node research/category_stats.js'), 'CI 复现检查应刷新名人对照与分类统计产物');
assert(ci.includes('node research/ge_quality_anchors.js') && ci.includes('node research/r12_trial.js') && ci.includes('node research/build_holdout.js'), 'CI 复现检查应刷新影子分锚点、R12 试算与留出集产物');
assert(ci.includes('名人八字评分对照.md') && ci.includes('古籍命例分类评分统计.md') && ci.includes('research/category_stats.json'), 'CI diff 应覆盖回归报告与分类统计产物');
assert(ci.includes('成格质量影子评分与锚点报告.md') && ci.includes('research/ge_quality_anchors.json') && ci.includes('research/r12_trial.json') && ci.includes('R12影子诊断离线试算报告.md') && ci.includes('holdout_cases.js') && ci.includes('holdout_cases.json'), 'CI diff 应覆盖影子分锚点、R12 试算与留出集产物');
assert(ci.includes('playwright==1.64.1'), 'CI E2E 应固定 Playwright 版本，避免运行环境漂移');
// README 文档护栏：本地相对链接必须存在，npm 脚本必须在 package.json 中登记，避免文档命令/链接漂移
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
assert(pkg.repository?.url && pkg.repository.url.includes('bazievaluation'), 'package.json 应登记仓库地址');
assert(pkg.homepage && pkg.homepage.includes('bazievaluation'), 'package.json 应登记在线 Demo 首页');
assert(pkg.bugs?.url && pkg.bugs.url.includes('bazievaluation'), 'package.json 应登记 Issue 反馈地址');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const readmeLinks = [...readme.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)].map(m => m[1]).filter(u => !u.startsWith('http') && !u.startsWith('#'));
for (const link of [...new Set(readmeLinks)]) {
  const p = path.join(root, link.split('#')[0]);
  assert(fs.existsSync(p), `README 本地链接缺失：${link}`);
}
for (const m of readme.matchAll(/npm run ([a-zA-Z0-9:_-]+)/g)) {
  assert(pkg.scripts[m[1]], `README 引用了未登记的 npm 脚本：npm run ${m[1]}`);
}
assert(buildPy.includes('docs_dir.glob("preview-*.png")'), '构建脚本应随静态站点复制 README 预览截图');
assert(buildPy.includes('ROOT.glob("*.md")'), '构建脚本应随静态站点复制 README 引用的根目录研究报告');
for (const report of ['古籍案例对照规则升级总览.md', '名人八字评分对照.md', '古籍命例分类评分统计.md', '背离分流表.md', '成格质量病药轻重离线试算报告.md']) {
  assert(fs.existsSync(path.join(root, 'site', report)), `静态站点缺少 README 链接报告：${report}`);
}
for (const preview of ['preview-timing.png', 'preview-bazi.png']) {
  assert(fs.existsSync(path.join(root, 'site', 'docs', preview)), `静态站点缺少 README 预览截图：docs/${preview}`);
}
assert(fs.existsSync(path.join(root, 'site', 'docs', 'DEVELOPMENT_LOG.md')), '静态站点缺少 README 链接的开发日志：docs/DEVELOPMENT_LOG.md');
assert(src.includes('class="key-extra"') && src.includes('<em>${esc(xiangLabel)}</em>') && src.includes("'顺势喜用'"), '格局卡缺少相神/外格顺势喜用补充行');
assert(src.includes('<em>扶抑所需</em>') && src.includes('fus.fuyi_favored'), '身强身弱卡缺少扶抑所需五行补充行');
assert(src.includes('backup_xiang_shen') && src.includes('备选：'), '格局卡/明细缺少备选相神展示');
assert(src.includes('备选相神默认不命中主路线忌神') && src.includes('实际核验忌神'), '规则说明缺少备选相神豁免口径');
for (const token of ['data-app-tab="timing"','data-app-tab="bazi"','id="baziForm"','id="bzChartInput"','ENGINE.findTimeForChart','viewBazi','id="bzName"','id="saveBaziBtn"','id="bzHistoryList"','id="bzHistoryBtn"','id="bzHistoryPop"']) {
  assert(src.includes(token), `八字评分页缺少关键结构：${token}`);
}
for (const token of ['BAZI_HISTORY_KEY', 'renderBaziHistoryList', 'openBaziHistoryRecord', 'saveBaziRecord', 'normalizeBaziHistoryRecord']) {
  assert(src.includes(token), `八字历史记录缺少函数或存储键：${token}`);
}
assert(src.includes('<div class="top-actions">') && /<div class="top-actions">[\s\S]{0,1400}id="bzHistoryBtn"[\s\S]{0,500}id="bzHistoryPop"/.test(src), '八字历史记录应改为顶部右上角按钮 + 下拉列表');
assert(src.includes('.top-history-btn{display:none') && src.includes('body[data-tab="bazi"] .top-history-btn{display:inline-flex}') && src.includes('.history-pop{position:absolute'), '历史记录按钮仅在八字页显示，并以浮层形式弹出');
assert(!src.includes('<aside class="bz-side"') && !src.includes('id="bzHistoryCard"'), '旧右侧常驻历史栏应已移除');
assert(src.includes('function recomputeBaziHistoryRecord') && src.includes('fresh = recomputeBaziHistoryRecord(rec)') && src.includes('let c = rec.candidate, failed = false;') && src.includes('scoreText(c)'), '历史列表与详情应按当前引擎实时重算，而不是显示保存时的旧快照分数');
assert(src.includes('<details class="bz-rule-detail" open>'), '本造逐项得分与计算过程应默认展开');
assert(built.includes('id="bzName"') && built.includes('id="bzHistoryList"'), '构建产物缺少八字姓名输入或历史记录区域');
// 八字评分页：默认出生地北京市 + 底部分项评分细则
assert(/province:'北京市', city:'北京', longitude:116\.41/.test(src), '八字评分默认出生地应为北京市');
assert(src.includes('value="116.41"'), '八字评分经度默认值应为北京 116.41');
assert(src.includes('id="baziRules"'), '八字评分页缺少底部评分细则卡片');
assert(src.includes("id=\"prefAlgorithm\"") && src.includes("id=\"prefAlgorithmBazi\"") && src.includes("algorithm:'legacy'") && src.includes("现行基线（经典子平）") && src.includes("综合候选（R12 协同）"), '前端双算法选择器缺少默认基线、两套算法命名或双页面同步');
assert(built.includes('prefAlgorithm') && built.includes('prefAlgorithmBazi') && built.includes('现行基线（经典子平）') && built.includes('综合候选（R12 协同）'), '构建产物缺少双算法选择器');
assert(src.includes("相神协同(10) / 扶抑协同(10) / 调候协同(10)") && src.includes('格局核心 3 + 忌神防护 2 + 完整度 2 + 格局适配 3'), 'R12 候选分项公式与说明未落地');
assert(src.includes('中强根（0.40–0.59）') && src.includes('有效根（0.30–0.39）'), 'R12 根气档位 badge 未区分中强根与有效根');
assert(src.includes('真破格边界：基线 4.1 固定 0 分') && src.includes('合去忌神或合化成功不扣仅留记录'), 'R12 真破格边界或合绊例外说明缺失');
assert(src.includes('fitGuardTxt') && src.includes('baseFitA') && src.includes('Number(baseFitA)>0') && src.includes('a_base=') && src.includes('禄刃格月令保护折减'), 'R12 格局适配缺少月令冲刑折减括号说明或零分护栏');
assert(src.includes('藏支有根，大运补根') && src.includes('虚透无根，大运补根') && src.includes('全步大运均无该五行信号 −0.5'), 'R12 岁运耦合新状态或未补扣分口径说明缺失');
assert(src.includes('if(x.absent){') && src.includes('原局未见，固定 0 分') && src.includes('原局未见，不计方向支持') && src.includes('藏支按五行判定'), 'R12 未见候选 UI 零分护栏或藏支五行口径说明缺失');
assert(src.includes('vps.length>1') && src.includes('x.adjacent_pillar||x.pillar'), 'R12 多透干柱位展示或贴邻柱位回退缺失');
assert(src.includes('调候自身判定') && src.includes('未构成受克时不套用通用透干克扣分') && src.includes('不强行锚月份') && src.includes('扶抑组与调候组一律锚日主') && src.includes('日主完全无根时以日支柱位距离兜底'), 'R12 调候受克范围、日主锚点或外格无锚说明缺失');
// 第二十八轮：方向支持口径须与实现一致（合格支持派计分、扶抑反向只提示不撤销）；相神根支俱冲归属主相神；未见候选不显示贴邻远近
assert(src.includes('命中 2 派及以上 +1、仅 1 派 +0.5') && src.includes('不撤销格局/调候已给的合格支持分') && !src.includes('方向冲突时不给同向加分'), 'R12 方向支持说明未按合格支持派口径修正');
assert(src.includes('属纯扶抑忌神·扶抑反向') && src.includes('无合格支持派'), 'R12 候选记录缺少扶抑反向/无合格支持派提示');
assert(src.includes('主相神「根支俱冲」只记在相神组的主相神候选上'), 'R12 受损说明缺少相神根支俱冲归属边界');
assert(src.includes("if(x.absent) adjTxt='原局未见，不参与贴邻判定';"), 'R12 未见候选不应显示贴邻距离');
// 第三十轮：主结果页补大运排布 + 调候方向支持精确到天干 + 透干/藏支分锚点
assert(src.includes('<h2>大运排布</h2>') && src.includes('${luckChartHTML(r)}') && src.indexOf('<h2>四柱排盘</h2>') < src.indexOf('<h2>大运排布</h2>'), '八字评分主结果页须在四柱排盘下方显示大运排布');
assert(src.includes('起运 ${num1(ls.start_age_exact)} 岁'), '主结果页大运排布缺少起运/顺逆摘要');
assert(src.includes('调候派系精确到天干主/次用字') && src.includes('同五行异阴阳干（如丙火、乙木）不继承调候支持'), 'R12 方向支持说明缺少调候精确到天干口径');
assert(src.includes('按候选组采用不同锚点') && src.includes('扶抑组与调候组一律锚日主') && src.includes('同阴阳核心根') && src.includes('不借异阴阳根或日柱兜底') && src.includes('未计贴近'), 'R12 贴邻说明缺少透干/藏支分轨与新锚点口径');
assert(src.includes('position_basis') && src.includes('ge_root_anchor') && src.includes('格神根锚点'), 'R12 候选卡缺少藏支格神根锚点展示');
assert(src.includes('const candPillar=useRoot?x.position_pillar:(x.position_pillar||x.adjacent_pillar||x.pillar);'), '藏支无同阴阳根时不得回退展示异阴阳根柱位');
// 第二十九轮：核心根 + 六害口径、基线参照来源说明
assert(src.includes('·核心根') && src.includes('核心根所在支与其他柱支成六害') && src.includes('地支六害损根'), 'R12 说明缺少核心根与六害口径');
assert(src.includes('年干与时干遥隔三柱') && src.includes('通关五行透干且根气≥0.30') && src.includes('通关泄克生目标'), 'R12 说明缺少年时遥隔与三派一致通关口径');
assert(src.includes('同阴阳本气 → 同阴阳中气 → 同阴阳余气 → 异阴阳本气 → 异阴阳中气 → 异阴阳余气'), 'R12 说明缺少核心根优先级');
assert(src.includes('正式 4.2 格局配合 B 项（相神）') && src.includes('正式 4.4 调候质量整项'), 'R12 基线参照须标明正式评分来源与量纲');
assert(!src.includes("const legacyLine=legacy.legacy_score!=null?`；基线参照 ${legacy.legacy_score} 分`:'';"), '基线参照旧文案不得残留（须标明 4.2/4.4 来源）');
assert(built.includes('相神协同') && built.includes('扶抑协同') && built.includes('调候协同') && built.includes('综合候选原局'), '构建产物缺少 R12 协同分项与说明');
assert(src.includes('日主锚点') && src.includes('日主根锚点') && src.includes('日主无根且未取日支兜底') && src.includes('x.position_anchor_role') && src.includes('日干自合不反记为同名候选牵绊') && src.includes('missTxt') && src.includes('r12RootStrengthBonus') && src.includes('根气加成+${num2(rsb)}') && src.includes('异阴阳偏根的 ×0.80 折减只计一次') && !src.includes('根质系数') && !src.includes('root_polarity_factor'), 'R12 候选卡缺少日主锚点、五合柱距分档、自合排除或同档根气微调文案');
for (const token of ['根气来源', '方向支持', '诊断质量', '贴邻锚点', '基础 ', 'r12-record', '候选记录', '严重受损', '锚点', '相邻一柱', '相隔两柱', 'r12-evidence-list']) {
  assert(src.includes(token), `R12 详细计算过程缺少说明项：${token}`);
  assert(built.includes(token), `构建产物缺少 R12 详细计算过程：${token}`);
}
assert(src.includes('function scoreRulesHTML') && src.includes('${scoreRulesHTML(r, finalComplete, natalChart)}') && src.includes('scoreRulesHTML(r, complete, true)'), '评分细则须由弹窗与八字评分页共用同一份渲染，并在八字页传入 natal 口径');
assert(src.includes('function renderBaziRules'), '缺少底部评分细则渲染函数');
assert(src.includes('xiang_rank') && src.includes('主相神') && src.includes('次相神'), '缺少相神主次展示');
assert(src.includes('pattern_name') && src.includes('xiang_adjacent_to_ge') && src.includes('xiang_cooperation_shadow'), '缺少成局名称、格神贴邻与相神影子分诊断展示');
assert(src.includes('贴邻格神') && src.includes('隔位') && src.includes('不并入正式总分'), '格局卡须区分贴邻/隔位并标注影子分不进总分');
assert(src.includes('hostile_pair') && src.includes('pure_control') && src.includes('十神敌对对'), '备选相神须按五行相克/十神敌对对判定');
assert(src.includes('五行能量占比') && src.includes('占比≥68%'), '6.1 缺少能量占比口径说明');
for (const t of ['原局评分','岁运评分','结构补充','规则封顶','择日口径','神煞口径','百分位色带']) {
  assert(src.includes(t), `评分细则缺少条目：${t}`);
}
// PWA / 离线链路：图标资源存在，构建脚本复制 PNG，且应用源码与产物不残留外部字体依赖
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function pngSize(file, label){
  assert(fs.existsSync(file), `${label || 'PNG'} 缺失：${file}`);
  const buf = fs.readFileSync(file);
  assert(buf.slice(0, 8).equals(PNG_MAGIC), `${label || file} 不是有效 PNG`);
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}
const pwaPngs = [
  ['icon-192.png', 192], ['icon-512.png', 512],
  ['icon-maskable-192.png', 192], ['icon-maskable-512.png', 512],
  ['apple-touch-icon.png', 180]
];
for (const [asset, size] of pwaPngs) {
  const [w, h] = pngSize(path.join(root, asset), asset);
  assert(w === size && h === size, `${asset} 实际尺寸应为 ${size}×${size}，当前 ${w}×${h}`);
  assert(buildPy.includes(asset), `build.py 未复制 ${asset}`);
  assert(fs.existsSync(path.join(root, 'site', asset)), `site/ 缺少 PWA 资源：${asset}`);
}
for (const token of [
  'viewport-fit=cover', 'mobile-web-app-capable', 'apple-mobile-web-app-capable',
  'apple-mobile-web-app-status-bar-style', 'apple-mobile-web-app-title',
  'rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png"',
  'id="pwaInstallBtn"', 'id="pwaInstallModal"', 'id="pwaNotice"',
  'window.addEventListener(\'beforeinstallprompt\'', 'window.addEventListener(\'appinstalled\'',
  'display-mode: standalone', 'env(safe-area-inset-top)', 'env(safe-area-inset-bottom)',
  "navigator.serviceWorker.register('./sw.js', {updateViaCache: 'none'})"
]) {
  assert(src.includes(token), `PWA 源码缺少关键能力：${token}`);
  assert(built.includes(token), `PWA 构建产物缺少关键能力：${token}`);
}
assert(!src.includes('miaoda.feishu.cn') && !built.includes('miaoda.feishu.cn'), '应用不应残留外部字体域名');
// Service Worker：应用外壳须网络优先（缓存优先会让已安装用户长期停留在旧 index.html），并清理旧版本缓存
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
assert(sw.includes('网络优先') && sw.includes('req.mode === \'navigate\''), 'Service Worker 页面导航应采用网络优先策略');
assert(sw.includes("CACHE = 'bazi-evaluation-v1.1.0'") && !/CACHE = 'bazi-evaluation-v1\.0\.[01]'/.test(sw), 'Service Worker 缓存版本需随 PWA 改造升级并清理旧缓存');
assert(sw.includes('navigationPreload') && sw.includes('event.preloadResponse'), 'Service Worker 应启用导航预加载并在导航请求中复用');
assert(sw.includes("caches.delete(k)"), 'Service Worker 激活时应清理旧缓存');
assert(sw.includes("resp.status !== 200"), 'Service Worker 不应缓存非 200 响应');
assert(sw.includes('ignoreSearch: true'), 'Service Worker 离线匹配应忽略查询串，避免带参导航无法回退缓存');
assert(sw.includes('status: 503') && !sw.includes('catch(() => caches.match(SHELL_FALLBACK))'), '静态资源离线失败不应回退为 index.html，应返回 503 文本响应');
assert(sw.includes('event.waitUntil(') && sw.includes('cache.put(req, copy)'), 'Service Worker 回写缓存应通过 waitUntil 维持生命周期');
for (const asset of ['icon-maskable-192.png', 'icon-maskable-512.png', 'apple-touch-icon.png']) {
  assert(sw.includes(asset), `Service Worker 预缓存清单缺少：${asset}`);
}
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
assert(manifest.id === './' && manifest.start_url === './index.html' && manifest.scope === './', 'manifest 缺稳定 id / start_url / scope');
assert(manifest.display === 'standalone' && manifest.display_override.includes('standalone'), 'manifest 应声明 standalone 与 display_override');
assert(manifest.shortcuts && manifest.shortcuts.length >= 2 && manifest.shortcuts.some(s => s.url.endsWith('#timing')) && manifest.shortcuts.some(s => s.url.endsWith('#bazi')), 'manifest 缺少择时 / 八字评分快捷方式');
const anyIcons = manifest.icons.filter(i => String(i.purpose || 'any').split(/\s+/).includes('any'));
const maskableIcons = manifest.icons.filter(i => String(i.purpose || '').split(/\s+/).includes('maskable'));
for (const size of ['192x192', '512x512']) {
  assert(anyIcons.some(i => i.sizes === size), `manifest 缺少 ${size} any 图标`);
  assert(maskableIcons.some(i => i.sizes === size), `manifest 缺少 ${size} maskable 图标`);
}
for (const icon of manifest.icons) {
  const iconPath = path.join(root, icon.src);
  assert(fs.existsSync(iconPath), `manifest 图标文件不存在：${icon.src}`);
  if (icon.sizes !== 'any') {
    const [w, h] = pngSize(iconPath, icon.src);
    assert(`${w}x${h}` === icon.sizes, `manifest 图标 ${icon.src} 声明 ${icon.sizes}，实际 ${w}x${h}`);
  }
}
assert(manifest.screenshots && manifest.screenshots.length >= 2, 'manifest 缺少安装预览截图');
assert(manifest.screenshots.some(s => s.form_factor === 'wide') && manifest.screenshots.some(s => s.form_factor === 'narrow'), 'manifest 截图应同时包含 wide 与 narrow');
for (const shot of manifest.screenshots) {
  const shotPath = path.join(root, shot.src);
  const [w, h] = pngSize(shotPath, shot.src);
  assert(`${w}x${h}` === shot.sizes, `manifest 截图 ${shot.src} 声明 ${shot.sizes}，实际 ${w}x${h}`);
  assert(fs.existsSync(path.join(root, 'site', shot.src)), `site/ 缺少安装预览截图：${shot.src}`);
}
assert(buildPy.includes('screenshots_dir') && buildPy.includes('site / "screenshots"'), 'build.py 应随站点复制 screenshots/ 安装预览截图');

// 第四十轮：有合先论合但冲刑害仍计并减半；病药/结构变化最低不设0、可为负
assert(!src.includes('有合先论合不计') && !built.includes('有合先论合不计'), '不得残留“有合先论合不计冲刑害”旧文案');
assert(!src.includes('结构变化中冲月令/格神相神根气或涉月令三刑取 0') && !src.includes('同一半段病药并见仍按负面优先'), '不得残留病药/结构变化硬负面取 0 的旧口径');
for (const text of ['有合时仍计冲、刑、害的负向影响，但相应扣分减半','六冲/天干冲 0.30→0.15','三刑 0.40→0.20','相刑/自刑 0.20→0.10','硬负面×0.5 扣分','病药与结构变化最低不设 0 分，可为负分']) {
  assert(src.includes(text), `源码缺少第四十轮岁运规则文案：${text}`);
  assert(built.includes(text), `构建产物缺少第四十轮岁运规则文案：${text}`);
}
// 第四十一轮：喜用排序先比各派交集层级，同层再看格局结构位
for (const text of ['先看各派交集层级','同层再看格局结构位']) {
  assert(src.includes(text), `源码缺少第四十一轮喜用排序文案：${text}`);
  assert(built.includes(text), `构建产物缺少第四十一轮喜用排序文案：${text}`);
}
assert(!src.includes('排序规则</b>：先看格局结构位') && !built.includes('排序规则</b>：先看格局结构位'), '旧“先看格局结构位”排序文案不得残留');
assert(src.includes('− 硬负面 ${nv(hardSum)} − 有合减半硬负面 ${nv(halfSum)} − 小损 ${nv(penSum)}') && src.includes('原硬负面1.00×0.5') && src.includes('每项按1.00全额扣'), '病药/结构变化逐维公式与有合硬负面减半说明缺失');
// 第四十九轮：运支同五行只是间接助病，不得写成地支直接引动天干
assert(src.includes('属五行同气间接助病，非地支直接作用于天干') && src.includes('不表示大运地支直接引动或作用于原局天干') && !src.includes('引动病神${bi.ten_god'), '病药事件须区分五行同气增势与地支直接作用于天干');
assert(built.includes('属五行同气间接助病，非地支直接作用于天干') && !built.includes('引动病神${bi.ten_god'), '构建产物病药文案须同步澄清五行同气口径');

// 第五十一轮：顶部右侧摘要卡改为命盘亮点/问题点，不得再复述喜用神/忌神
assert(src.includes('function chartInsightList') && built.includes('function chartInsightList'), '构建产物须包含命盘亮点/问题点生成器');
for (const t of ['命盘亮点', '问题点', '综合优势', '需要留意', 'bz-insight-card']) {
  assert(src.includes(t) && built.includes(t), `亮点/问题点卡缺少内容或样式：${t}`);
}
assert(!src.includes('bz-xy-card') && !built.includes('bz-xy-card') && !src.includes('bz-xy-row'), '旧喜用神/忌神摘要卡样式与结构不得残留');
assert(!src.includes('bzDetailBtn') && !built.includes('bzDetailBtn'), '亮点/问题点摘要卡不再保留跳转完整命盘按钮');
assert(src.includes("add(cons, '关键干支结构严重未解', severeStructEvents.map(describeStructEvent).join('；'))") && built.includes("add(cons, '关键干支结构严重未解', severeStructEvents.map(describeStructEvent).join('；'))"), '严重 6.2 关键干支结构必须进入问题点');
assert(src.includes("add(pros, '五行流通有加分'") && built.includes("add(pros, '五行流通有加分'"), '整体流通加分可作为亮点列出');
assert(!src.includes('pros.slice(0, 3)') && !built.includes('pros.slice(0, 3)'), '亮点条数不得固定截断为三条');
assert(!src.includes('cons.slice(0, 3)') && !built.includes('cons.slice(0, 3)'), '问题点条数不得固定截断为三条');

// 第五十二轮自查：亮点文案不得出现「七杀格格神」重复、双救应重复，且基础模式不得混入 R12 相神
assert(src.includes('在${geName}中，格神与相神配合完整') && built.includes('在${geName}中，格神与相神配合完整'), '格局亮点应避免 geName 已含「格」时出现「七杀格格神」');
assert(!src.includes('${geName}格神') && !built.includes('${geName}格神'), '不得残留拼出「格格神」的旧模板');
assert(src.includes("const isR12 = activeAlgorithm() === 'r12'") && built.includes("const isR12 = activeAlgorithm() === 'r12'") && src.includes("isR12 && r.yonghen_diagnosis") && built.includes("isR12 && r.yonghen_diagnosis"), '命盘亮点/问题点仅在 R12 模式纳入 R12 主相神诊断，避免与经典基线混用');
assert(src.includes("by.bing_rescue_state === 'effective' && num(by.baseline) >= 0.5 && !state.includes('败中有救')"), '格局败中有救已含救应说明，病处有救不得重复占亮点位');

// 第五十三轮：中等宽度摘要卡不得被右侧双栏高度反向拉高，提前单列并保留双栏亮点/问题点
assert(src.includes('@media(max-width:900px){\n  .bz-summary-grid{grid-template-columns:1fr}\n}') && built.includes('@media(max-width:900px){\n  .bz-summary-grid{grid-template-columns:1fr}\n}'), '≤900px 摘要网格应切为单列，避免左卡被右侧亮点/问题点高度拉长');
assert(src.includes('@media(max-width:620px){\n  .bz-insight-grid{grid-template-columns:1fr}\n}') && built.includes('@media(max-width:620px){\n  .bz-insight-grid{grid-template-columns:1fr}\n}'), '≤620px 亮点/问题点应切为上下单列');
const m760 = src.slice(src.indexOf('@media(max-width:760px){'), src.indexOf('@media(max-width:768px){', src.indexOf('@media(max-width:760px){')));
assert(!m760.includes('.bz-summary-grid{grid-template-columns:1fr}') && !m760.includes('.bz-insight-grid{grid-template-columns:1fr}'), '旧 760px 摘要断点不应重复残留');

// 第五十四轮：R12 模式保底亮点不得回退经典 4.2/12 口径，岁运/流通文案不得混入择时或晦涩措辞
assert(src.includes("sc.r12_core_parts || {})['4.2']") && built.includes("sc.r12_core_parts || {})['4.2']"), 'R12 模式的格局配合保底亮点应读取 R12 4.2 协同分');
assert(src.includes('R12 格局配合协同') && built.includes('R12 格局配合协同'), 'R12 格局配合保底文案应标注 R12 口径');
assert(!src.includes("格局配合 ${num1(num((f['4.2'] || {}).score))}/12") && !built.includes("格局配合 ${num1(num((f['4.2'] || {}).score))}/12"), '不得在 R12 模式输出经典 4.2/12 的保底文案');
assert(!src.includes('更依赖原局与择时') && !built.includes('更依赖原局与择时'), '岁运问题文案不得混入择时口径');
assert(src.includes('五行能量主要依靠原局自身分布承接') && src.includes('关键用神更依赖原局透藏与岁运配合'), '岁运与流通问题文案应使用清晰、命盘内口径');

// 第五十五轮：病神轻重不得误写成虚透/有根；0 分结构补充也应进入问题点
assert(!src.includes('透干有根，病势较实') && !src.includes('虚透有根，属轻病'), '病神摘要不得在根气证据不足时写成透干或虚透');
assert(src.includes('病势较实，根气较足') && src.includes('属轻病，病力未完全成势'), '病神轻重措辞应与根气证据脱钩，只保留病势层级');
assert(src.includes('} else if(supp < 9){') && !src.includes('supp > 0 && supp < 9'), '结构补充 0 分也应作为偏弱问题点列出，不得被 >0 条件漏掉');

// 第五十六轮：V1/V2 否决项必须进入问题点，且不得被普通调候/身弱文案稀释
assert(src.includes('v1.status === \'triggered\'') && src.includes('v2.status === \'triggered\''), '摘要生成器须读取 V1/V2 否决状态');
assert(src.includes('月令调候五行不见') && built.includes('月令调候五行不见'), 'V1 月令五行不见须列为独立问题点');
assert(src.includes('身弱无根无依') && built.includes('身弱无根无依'), 'V2 身弱无根须列为独立问题点');
assert(src.includes('if(thActive && !v1On)') && src.includes('} else if(!v1On && thSec'), 'V1 触发时不得继续输出调候亮点，避免与硬性否决冲突');
assert(src.includes("tag === '身弱' && !v2On"), 'V2 触发时普通“日主偏弱”文案不得重复占位');

// 第五十七轮：病神列表同一干支重复出现时，摘要层须先去重，避免“比肩甲（木）、比肩甲（木）”
assert(src.includes('const bingDesc = [...new Set(bingList.map') && built.includes('const bingDesc = [...new Set(bingList.map'), '病神摘要须按十神+天干+五行去重');
assert(!src.includes("病神${by.bing_desc || '已成病'}"), '病神问题点不得直接拼接未去重的 bing_desc');

// 第五十八轮：格局问题点须落到具体破因；三派交集/冲突按根气与受克进入亮点或问题点
assert(src.includes('const threatJis = (gd.ji_eval || []).filter') && built.includes('const threatJis = (gd.ji_eval || []).filter'), '格局破因须读取实际威胁忌神');
assert(src.includes('gd.xiang_root_smashed') && built.includes('gd.xiang_root_smashed'), '格局破因须识别相神根气受损');
assert(src.includes('warXiangs.map') && src.includes('mainRank.ten_god'), '相神相战源码须落到具体备选十神/天干与主相神');
assert(built.includes('warXiangs.map') && built.includes('mainRank.ten_god'), '相神相战产物须落到具体备选十神/天干与主相神');
assert(src.includes("e.score_owner === '6.2'") && built.includes("e.score_owner === '6.2'"), '格局破因只读取未解的 6.2 结构事件，不混入 6.1 病气/生活硬伤');
assert(src.includes('财星生杀攻身，原局未解') && built.includes('财星生杀攻身，原局未解'), '财党七杀须写明具体生杀方向');
assert(src.includes('六害，根气与宫位牵制未解') && built.includes('六害，根气与宫位牵制未解'), '六害破因须落到具体地支牵制');
assert(src.includes('三派用神有交集') && built.includes('三派用神有交集'), '两派以上支持且有力的用神须进入亮点');
assert(src.includes('三派用神分散') && built.includes('三派用神分散'), '单派支持/扶抑相左/受损的用神须进入问题点');
assert(src.includes('qualified_support || rec.direction_support') && built.includes('qualified_support || rec.direction_support'), '三派一致性须读取合格支持派记录');
assert(!src.includes('格局主体仍成但存在破点') && !built.includes('格局主体仍成但存在破点'), '不得只保留“存在破点”的泛称文案');

// 第五十九轮：摘要二次自查——空支持派记录剔除、主相神/备选相神具体到干、格局状态备注兜底
assert(src.includes('if(!s.dims.size) continue;') && built.includes('if(!s.dims.size) continue;'), '无合格支持派的候选不得进入三派优缺点');
assert(src.includes('rec.stem ? [rec.stem]') && built.includes('rec.stem ? [rec.stem]'), '三派用神标签须携带代表天干');
assert(src.includes("const dimOrder = ['geju', 'fuyi', 'tiaohou']"), '三派名称须按格局、扶抑、调候固定排序');
assert(src.includes('gd.status_note') && built.includes('gd.status_note'), '其他结构化破因缺失时须用格局状态备注兜底');
assert(src.includes('x => x.xiang_war') && !src.includes('x => x.xiang_war || x.hostile_pair'), '相战判定只认已成立的 xiang_war，不把单纯敌对对算作相战');

// 第六十轮：未见用神不进亮点、择日硬伤单独入账、扶抑反向兜底剔除
assert(src.includes('gd.special_ge') && built.includes('gd.special_ge'), '特殊格局识别须兼容 geju_detail.special_ge 标记');
assert(src.includes('if(!rec.absent)') && built.includes('if(!rec.absent)'), '未见候选不得把代表天干写入亮点标签');
assert(src.includes('if(!s.present)') && built.includes('if(!s.present)'), '原局不见的用神只能进入问题点');
assert(src.includes('dmg.he_bound || dmg.branch_harm || dmg.damage_level === \'strong\'') && built.includes('dmg.he_bound || dmg.branch_harm || dmg.damage_level === \'strong\''), '三派用神受损判定须覆盖天干牵绊、六害与强受损');
assert(src.includes("if(s.dims.has('fuyi')) s.against = false"), '扶抑派已支持的候选不得再标记为扶抑反向');
assert(src.includes('择日参考事项') && built.includes('择日参考事项') && src.includes('仅作明细参考，不计入八字单盘主分'), '显著择日事项须在问题点中说明，且不计入单盘主分');

console.log('ui score bands tests passed');
