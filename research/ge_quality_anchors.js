// 第 98 轮：成格质量连续影子分对照与成对锚点（不改正式总分）
const fs = require('fs');
const path = require('path');
const { createEngine } = require('../src/engine.js');
const { rows: devRows } = require('../famous_bazi_check.js');
const { HOLDOUT_CASES } = require('../holdout_cases.js');

const data = {
  solarTerms: require('../src/solar_terms.json'), lunarStarts: require('../src/lunar_starts.json'),
  tiaohou: require('../src/tiaohou.json'), cities: require('../src/cities.json'),
};
const eng = createEngine(data);
function parsePillars(str) { const a = str.trim().split(/\s+/); const o = {}; ['year', 'month', 'day', 'hour'].forEach((n, i) => { o[n] = { gan: a[i][0], zhi: a[i][1] }; }); return o; }
function assess(name, tier, sex, pillars) {
  const r = eng.computeAll({ dateTime: '2000-01-01T12:00', timeType: 'civil', longitude: 120, sex, chartOverride: parsePillars(pillars), parentBranches: [], errorMinutes: 30 });
  const gq = r.scores.ge_quality_shadow;
  const g41 = r.scores.core_parts['4.1'];
  const final = Math.round((r.scores.final_low + r.scores.final_high) / 2 * 10) / 10;
  const shadowTotal = gq ? Math.round((final - g41 + gq.score) * 10) / 10 : null;
  return { name, tier, ge: r.bazi_core.main_ge_name, state: r.geju_detail.resolved_state, final, g41, shadow: gq ? gq.score : null, delta: gq ? gq.score - g41 : null, ratio: gq ? gq.ratio : null, comps: gq ? gq.components : null, shadowTotal };
}
const dev = devRows.map(r => assess(r.name, r.tier, r.sex, r.pillars));
const holdout = HOLDOUT_CASES.map(([name, , , tier, sex, pillars]) => assess(name, tier, sex, pillars));

function mean(a) { return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; }
function auc(pos, neg) { let w = 0; for (const p of pos) for (const n of neg) w += p > n ? 1 : p === n ? .5 : 0; return pos.length && neg.length ? w / (pos.length * neg.length) : null; }
function evalSet(rows) {
  const all = rows.filter(r => r.shadow != null), by = t => all.filter(r => r.tier === t);
  const high = all.filter(r => r.tier <= 2).map(r => r.shadow), low = by(3).map(r => r.shadow);
  return {
    n: all.length,
    byTier: [1, 2, 3].map(t => ({ tier: t, n: by(t).length, meanShadow: mean(by(t).map(r => r.shadow)) == null ? null : +mean(by(t).map(r => r.shadow)).toFixed(2), meanFinal: mean(by(t).map(r => r.final)) == null ? null : +mean(by(t).map(r => r.final)).toFixed(2) })),
    aucShadow: auc(high, low), aucG41: auc(all.filter(r=>r.tier<=2).map(r=>r.g41), all.filter(r=>r.tier===3).map(r=>r.g41)), aucFinal: auc(all.filter(r => r.tier <= 2).map(r => r.final), all.filter(r => r.tier === 3).map(r => r.final)),
    changedPositive: all.filter(r => r.tier === 3 && r.delta < 0).length,
  };
}
const cg = dev.filter(r => r.state === '成格无破' && r.shadow != null);
const res = { dev: evalSet(dev), holdout: evalSet(holdout), chengSaturation: { n: cg.length, ge185: cg.filter(r => r.shadow >= 18.5).length, ge195: cg.filter(r => r.shadow >= 19.5).length } };

// 成对锚点：成格无破中，影子分最低的 T3（应低）与影子分最高的 T1/T2（应高）
const cheng = dev.filter(r => r.state === '成格无破' && r.shadow != null);
const lowT3 = [...cheng].filter(r => r.tier === 3).sort((a, b) => a.shadow - b.shadow || a.delta - b.delta).slice(0, 12);
const highGood = [...cheng].filter(r => r.tier <= 2).sort((a, b) => b.shadow - a.shadow || b.delta - a.delta).slice(0, 12);

const geGroups = {};
for (const r of cheng) { (geGroups[r.ge] = geGroups[r.ge] || []).push(r); }
const pairs = [];
for (const [ge, arr] of Object.entries(geGroups)) {
  const lo = arr.filter(r => r.tier === 3).sort((a, b) => a.shadow - b.shadow)[0];
  const hi = arr.filter(r => r.tier <= 2).sort((a, b) => b.shadow - a.shadow)[0];
  if (lo && hi) pairs.push({ ge, low: {...lo, delta:+lo.delta.toFixed(1)}, high: {...hi, delta:+hi.delta.toFixed(1)}, gap: +(hi.shadow - lo.shadow).toFixed(1) });
}
pairs.sort((a, b) => b.gap - a.gap);

const md = `# 成格质量连续影子分与成对锚点报告（第 98 轮）\n\n` +
`> 本报告只展示**诊断性影子分** \`ge_quality_shadow\`，它不进入正式总分，不改 4.1 状态分。\n>\n` +
`## 一、口径\n\n` +
`- 状态区间：成格无破 \`14–20\`、成中有败 \`10–14\`、败中有救·救应有效 \`10–13\`、败中有救·救应部分 \`6–9\`、真破格 \`0\`；\n` +
`- 连续质量比：用神/主相神根气 \`35%\` + 清纯度（忌神轻重）\`25%\` + 结构病神（6.1/6.2 得分）\`15%\` + 稳定性（根支俱冲/相战/月令冲）\`15%\` + 未消解病药负载 \`10%\`；\n` +
`- 字段位置：\`computeAll().scores.ge_quality_shadow = { score, ratio, components, source_root, used_in_total:false }\`；\n` +
`- 硬纪律：正式 4.1/总分不变；先用开发集与留出集对照，不通过不改正式公式。\n\n` +
`## 二、开发集与留出集对照\n\n` +
`| 数据集 | 成格可评例数 | T1 影子均分 | T2 影子均分 | T3 影子均分 | AUC（T1+T2 vs T3，影子） | AUC（4.1 状态分） | AUC（当前综合分） | T3 中被影子分下调（delta<0） |\n` +
`| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |\n` +
`| 474 开发集 | ${res.dev.n} | ${res.dev.byTier[0].meanShadow ?? '—'} | ${res.dev.byTier[1].meanShadow ?? '—'} | ${res.dev.byTier[2].meanShadow ?? '—'} | ${res.dev.aucShadow?.toFixed(3)} | ${res.dev.aucG41?.toFixed(3)} | ${res.dev.aucFinal?.toFixed(3)} | ${res.dev.changedPositive} |\n` +
`| 120 留出集 | ${res.holdout.n} | ${res.holdout.byTier[0].meanShadow ?? '—'} | ${res.holdout.byTier[1].meanShadow ?? '—'} | ${res.holdout.byTier[2].meanShadow ?? '—'} | ${res.holdout.aucShadow?.toFixed(3)} | ${res.holdout.aucG41?.toFixed(3)} | ${res.holdout.aucFinal?.toFixed(3)} | ${res.holdout.changedPositive} |\n\n` +
`> 注意：本表 AUC 是“成格可评组”相对 tier 粗标的排序检验，不是完整命局预测力；成格分只衡量 4.1 成格质量，T3 仍可能因日主/调候/神煞/择日等其它分项低而落入低分。完整校准指标见《评分校准仪表盘.md》。\n\n` +
`### 成格无破子集分布与饱和\n\n` +
`- 成格无破可评 \`${res.chengSaturation.n}\` 例，其中影子分 \`≥18.5\` 有 \`${res.chengSaturation.ge185}\` 例（\`${(100*res.chengSaturation.ge185/res.chengSaturation.n).toFixed(1)}%\`），\`≥19.5\` 有 \`${res.chengSaturation.ge195}\` 例（\`${(100*res.chengSaturation.ge195/res.chengSaturation.n).toFixed(1)}%\`）→ 连续分存在高分段拥挤，说明根气/清纯度阈值偏宽，暂不宜并入总权重。\n\n` +
`## 三、成对锚点（同主格、成格无破子集内一低一高）\n\n` +
`| 主格 | 应低（T3 影子最低） | 低分 | 4.1 | delta | 应高（T1/T2 影子最高） | 高分 | 4.1 | delta | 分差 |\n| --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |\n` +
pairs.slice(0, 10).map(p => `| ${p.ge} | ${p.low.name} | ${p.low.shadow} | ${p.low.g41} | ${p.low.delta} | ${p.high.name} | ${p.high.shadow} | ${p.high.g41} | ${p.high.delta} | ${p.gap} |`).join('\n') + `\n\n` +
`### 尾部反例：成格无破但 T3 影子仍 ≥18.5\n\n` +
`| 人物 | 主格 | 影子分 | 根气 | 清纯度 | 结构 | 稳定 | 病药负载 |\n| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |\n` +
[...cg].filter(r => r.tier === 3 && r.shadow >= 18.5).sort((a, b) => b.shadow - a.shadow).slice(0, 8).map(r => `| ${r.name} | ${r.ge} | ${r.shadow} | ${r.comps.root} | ${r.comps.purity} | ${r.comps.structure} | ${r.comps.stability} | ${r.comps.disease_load} |`).join('\n') + `\n\n` +
`### 附录：成格无破子集 T3 低分与 T1/T2 高分榜\n\n` +
`### 应低：T3 中影子分最低（成格但病重）\n\n` +
`| 人物 | 格局 | 4.1 状态分 | 影子分 | delta | 根气 | 清纯度 | 结构 | 稳定 | 病药负载 | 释因 |\n| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |\n` +
lowT3.map(r => `| ${r.name} | ${r.ge} | ${r.g41} | ${r.shadow} | ${r.delta.toFixed(1)} | ${r.comps.root} | ${r.comps.purity} | ${r.comps.structure} | ${r.comps.stability} | ${r.comps.disease_load} | ${r.tier === 3 ? 'T3 反例' : ''} |`).join('\n') + `\n\n` +
`### 应高：T1/T2 中影子分最高（成格且用神有力）\n\n` +
`| 人物 | 格局 | 4.1 状态分 | 影子分 | delta | 根气 | 清纯度 | 结构 | 稳定 | 病药负载 | 释因 |\n| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |\n` +
highGood.map(r => `| ${r.name} | ${r.ge} | ${r.g41} | ${r.shadow} | ${r.delta.toFixed(1)} | ${r.comps.root} | ${r.comps.purity} | ${r.comps.structure} | ${r.comps.stability} | ${r.comps.disease_load} | ${r.tier <= 2 ? 'T1/T2 正例' : ''} |`).join('\n') + `\n\n` +
`## 四、结论与纪律\n\n` +
`1. 相对原 4.1 状态分，影子分把 AUC 从开发集 \`${res.dev.aucG41?.toFixed(3)}\` 提到 \`${res.dev.aucShadow?.toFixed(3)}\`，留出集从 \`${res.holdout.aucG41?.toFixed(3)}\` 提到 \`${res.holdout.aucShadow?.toFixed(3)}\`；但留出集影子分单独 AUC 仅 \`${res.holdout.aucShadow?.toFixed(3)}\`，低于随机基线，且显著低于综合分 \`${res.holdout.aucFinal?.toFixed(3)}\`（开发集 \`${res.dev.aucFinal?.toFixed(3)}\`），不具备泛化判别力。\n` +
`2. 结论：影子分暂时**只作诊断，不进入正式总分**（\`used_in_total:false\`），不改变 \`raw_quality\`、\`final\`、UI 分数与任何测试基线。\n` +
`3. 下一步若要切换：先压缩成格高分段（阈值/根气口径），再在同一主格内逐对复核上表锚点，最后重新做独立留出验收；禁止在 474 例上直接调阈值。\n`;

fs.writeFileSync(path.join(__dirname, '..', '成格质量影子评分与锚点报告.md'), md);
fs.writeFileSync(path.join(__dirname, 'ge_quality_anchors.json'), JSON.stringify({ summary: res, lowT3, highGood }, null, 2) + '\n');
console.log(JSON.stringify(res, null, 2));
