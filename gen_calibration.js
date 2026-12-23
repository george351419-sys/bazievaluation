// 第 98 轮：评分校准仪表盘（开发集 474 + 留出集 120；三轨口径：命局质量分 / 择日分 / 综合分）
const fs = require('fs');
const path = require('path');
const { createEngine } = require('./src/engine.js');
const { rows: devRows } = require('./famous_bazi_check.js');
const { HOLDOUT_CASES } = require('./holdout_cases.js');

const data = {
  solarTerms: require('./src/solar_terms.json'),
  lunarStarts: require('./src/lunar_starts.json'),
  tiaohou: require('./src/tiaohou.json'),
  cities: require('./src/cities.json'),
};
const eng = createEngine(data);

function parsePillars(str) {
  const a = str.trim().split(/\s+/); const o = {};
  ['year', 'month', 'day', 'hour'].forEach((n, i) => { o[n] = { gan: a[i][0], zhi: a[i][1] }; });
  return o;
}
const holdoutRows = HOLDOUT_CASES.map(([name, source, cat, tier, sex, pillars, verdict]) => {
  const r = eng.computeAll({
    dateTime: '2000-01-01T12:00', timeType: 'civil', longitude: 120,
    sex, chartOverride: parsePillars(pillars), parentBranches: [], errorMinutes: 30,
  });
  return {
    name, source, cat, tier, sex, pillars: r.chartText,
    mingju: Math.round((r.scores.tracks.mingju_quality_low + r.scores.tracks.mingju_quality_high) / 2 * 10) / 10,
    zeri: r.scores.tracks.zeri_score,
    final: Math.round((r.scores.final_low + r.scores.final_high) / 2 * 10) / 10,
    ge: r.bazi_core.main_ge_name, geStatus: r.bazi_core.geju_status, verdict,
  };
});

const round1 = x => Math.round(x * 10) / 10;
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const sorted = a => [...a].sort((x, y) => x - y);
function quantile(a, q) {
  const s = sorted(a); if (!s.length) return null;
  const pos = (s.length - 1) * q; const lo = Math.floor(pos), hi = Math.ceil(pos);
  return round1(s[lo] + (s[hi] - s[lo]) * (pos - lo));
}
function ranks(vals) {
  const idx = vals.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(vals.length); let i = 0;
  while (i < idx.length) {
    let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const r = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[idx[k][1]] = r;
    i = j + 1;
  }
  return out;
}
function spearman(vals, tiers) {
  const rv = ranks(vals), rt = ranks(tiers), n = vals.length;
  const mv = mean(rv), mt = mean(rt);
  let num = 0, dv = 0, dt = 0;
  for (let i = 0; i < n; i++) { const a = rv[i] - mv, b = rt[i] - mt; num += a * b; dv += a * a; dt += b * b; }
  if (!dv || !dt) return 0;
  return num / Math.sqrt(dv * dt);
}
function auc(pos, neg) {
  if (!pos.length || !neg.length) return null;
  let win = 0;
  for (const p of pos) for (const n of neg) win += p > n ? 1 : p === n ? 0.5 : 0;
  return win / (pos.length * neg.length);
}
function ks(pos, neg) {
  if (!pos.length || !neg.length) return null;
  const all = sorted([...new Set([...pos, ...neg])]);
  let max = 0;
  for (const x of all) {
    const fp = pos.filter(v => v <= x).length / pos.length;
    const fn = neg.filter(v => v <= x).length / neg.length;
    max = Math.max(max, Math.abs(fp - fn));
  }
  return max;
}
function topBottom(vals, tiers) {
  const arr = vals.map((v, i) => ({ v, t: tiers[i] })).sort((a, b) => b.v - a.v);
  const k = Math.max(1, Math.round(arr.length * 0.1));
  const top = arr.slice(0, k), bottom = arr.slice(-k);
  return {
    top10_high_rate: round1(top.filter(x => x.t <= 2).length / k * 100),
    bottom10_t3_rate: round1(bottom.filter(x => x.t === 3).length / k * 100),
  };
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function bootstrapCI(rows, key, metricFn, B = 800, seed = 20261219, digits = 1) {
  const rnd = mulberry32(seed);
  const vals = [];
  for (let b = 0; b < B; b++) {
    const sample = [];
    for (let i = 0; i < rows.length; i++) sample.push(rows[Math.floor(rnd() * rows.length)]);
    const v = metricFn(sample, key);
    if (v != null && Number.isFinite(v)) vals.push(v);
  }
  vals.sort((a, b) => a - b);
  if (!vals.length) return null;
  const f = 10 ** digits;
  return [Math.round(vals[Math.floor(vals.length * 0.025)] * f) / f, Math.round(vals[Math.floor(vals.length * 0.975)] * f) / f];
}
function evaluate(rows, key) {
  const by = t => rows.filter(r => r.tier === t).map(r => r[key]);
  const all = rows.map(r => r[key]), t1 = by(1), t2 = by(2), t3 = by(3), high = [...t1, ...t2];
  const diff = mean(high) - mean(t3);
  const tb = topBottom(all, rows.map(r => r.tier));
  return {
    n: all.length,
    mean: round1(mean(all)), median: quantile(all, 0.5), q1: quantile(all, 0.25), q3: quantile(all, 0.75),
    tiers: [1, 2, 3].map(t => {
      const g = by(t);
      return { tier: t, n: g.length, mean: round1(mean(g)), median: quantile(g, 0.5) };
    }),
    spearman: round1(spearman(all, rows.map(r => r.tier)) * 1000) / 1000,
    auc_t1_vs_t3: round1(auc(t1, t3) * 1000) / 1000,
    auc_high_vs_t3: round1(auc(high, t3) * 1000) / 1000,
    ks_high_vs_t3: round1(ks(high, t3) * 1000) / 1000,
    mean_diff_high_minus_t3: round1(diff),
    ci95_mean_diff: bootstrapCI(rows, key, s => {
      const h = s.filter(r => r.tier <= 2).map(r => r[key]);
      const l = s.filter(r => r.tier === 3).map(r => r[key]);
      return h.length && l.length ? mean(h) - mean(l) : null;
    }),
    ci95_auc_high_vs_t3: bootstrapCI(rows, key, s => {
      const h = s.filter(r => r.tier <= 2).map(r => r[key]);
      const l = s.filter(r => r.tier === 3).map(r => r[key]);
      return auc(h, l);
    }, 800, 20261219, 3),
    ...tb,
  };
}
function zeriStats(rows) {
  const zs = rows.map(r => r.zeri);
  return {
    mean: round1(mean(zs)), median: quantile(zs, 0.5), q1: quantile(zs, 0.25), q3: quantile(zs, 0.75),
    negative_count: zs.filter(z => z < 0).length,
    negative_rate: round1(zs.filter(z => z < 0).length / zs.length * 100),
    diff_corr_tier: round1(spearman(zs, rows.map(r => r.tier)) * 1000) / 1000,
  };
}

const result = {
  generatedAt: '2026-12-23',
  tracks: ['mingju', 'final'],
  trackLabels: { mingju: '命局质量分（原局+岁运+结构+流通，不含神煞与择日）', final: '综合分（命局+神煞+择日）' },
  dev: { n: devRows.length, mingju: evaluate(devRows, 'mingju'), comprehensive: evaluate(devRows, 'final'), zeri: zeriStats(devRows) },
  holdout: { n: holdoutRows.length, mingju: evaluate(holdoutRows, 'mingju'), comprehensive: evaluate(holdoutRows, 'final'), zeri: zeriStats(holdoutRows) },
};
fs.writeFileSync(path.join(__dirname, 'research', 'calibration_report.json'), JSON.stringify(result, null, 2) + '\n');

const fmt = n => (n == null ? '—' : Number(n).toFixed(1));
function block(title, m, z) {
  return `### ${title}\n\n` +
    `| 指标 | 命局质量分 | 综合分 |\n| --- | ---: | ---: |\n` +
    `| 样本数 | ${m.n} | ${m.n} |\n` +
    `| 均值 | ${fmt(m.mingju.mean)} | ${fmt(m.comprehensive.mean)} |\n` +
    `| 中位数（Q1–Q3） | ${fmt(m.mingju.median)}（${fmt(m.mingju.q1)}–${fmt(m.mingju.q3)}） | ${fmt(m.comprehensive.median)}（${fmt(m.comprehensive.q1)}–${fmt(m.comprehensive.q3)}） |\n` +
    `| T1 均值/中位 | ${fmt(m.mingju.tiers[0].mean)} / ${fmt(m.mingju.tiers[0].median)}（n=${m.mingju.tiers[0].n}） | ${fmt(m.comprehensive.tiers[0].mean)} / ${fmt(m.comprehensive.tiers[0].median)}（n=${m.comprehensive.tiers[0].n}） |\n` +
    `| T2 均值/中位 | ${fmt(m.mingju.tiers[1].mean)} / ${fmt(m.mingju.tiers[1].median)}（n=${m.mingju.tiers[1].n}） | ${fmt(m.comprehensive.tiers[1].mean)} / ${fmt(m.comprehensive.tiers[1].median)}（n=${m.comprehensive.tiers[1].n}） |\n` +
    `| T3 均值/中位 | ${fmt(m.mingju.tiers[2].mean)} / ${fmt(m.mingju.tiers[2].median)}（n=${m.mingju.tiers[2].n}） | ${fmt(m.comprehensive.tiers[2].mean)} / ${fmt(m.comprehensive.tiers[2].median)}（n=${m.comprehensive.tiers[2].n}） |\n` +
    `| T1+T2 − T3 均差（95% CI） | ${fmt(m.mingju.mean_diff_high_minus_t3)}（${m.mingju.ci95_mean_diff ? m.mingju.ci95_mean_diff.map(fmt).join(' ~ ') : '—'}） | ${fmt(m.comprehensive.mean_diff_high_minus_t3)}（${m.comprehensive.ci95_mean_diff ? m.comprehensive.ci95_mean_diff.map(fmt).join(' ~ ') : '—'}） |\n` +
    `| AUC（T1 vs T3） | ${m.mingju.auc_t1_vs_t3.toFixed(3)} | ${m.comprehensive.auc_t1_vs_t3.toFixed(3)} |\n` +
    `| AUC（T1+T2 vs T3） | ${m.mingju.auc_high_vs_t3.toFixed(3)}（95% CI ${m.mingju.ci95_auc_high_vs_t3 ? m.mingju.ci95_auc_high_vs_t3.map(x => x.toFixed(2)).join(' ~ ') : '—'}） | ${m.comprehensive.auc_high_vs_t3.toFixed(3)}（95% CI ${m.comprehensive.ci95_auc_high_vs_t3 ? m.comprehensive.ci95_auc_high_vs_t3.map(x => x.toFixed(2)).join(' ~ ') : '—'}） |\n` +
    `| KS（T1+T2 vs T3） | ${m.mingju.ks_high_vs_t3.toFixed(3)} | ${m.comprehensive.ks_high_vs_t3.toFixed(3)} |\n` +
    `| Spearman ρ（档位） | ${m.mingju.spearman.toFixed(3)} | ${m.comprehensive.spearman.toFixed(3)} |\n` +
    `| Top 10% 中 T1/T2 占比 | ${fmt(m.mingju.top10_high_rate)}% | ${fmt(m.comprehensive.top10_high_rate)}% |\n` +
    `| Bottom 10% 中 T3 占比 | ${fmt(m.mingju.bottom10_t3_rate)}% | ${fmt(m.comprehensive.bottom10_t3_rate)}% |\n` +
    `| 择日分均值 / 负分占比 | ${fmt(z.mean)} / ${fmt(z.negative_rate)}%（${z.negative_count} 例） | — |\n`;
}
const md = `# 评分校准仪表盘（第 98 轮 · 第 38 轮五档锚点校准）\n\n` +
`> 生成脚本：\`node gen_calibration.js\`；数据明细：\`research/calibration_report.json\`。\n>\n` +
`> **三轨口径**：命局质量分 = 原局 + 岁运 + 结构补充 + 整体流通（否决后，不含神煞与择日）；择日分 = B1–B7 独立记账；综合分 = 命局 + 神煞 + 择日（即现行最终分）。本报告只做口径拆分与校准展示，不改正式总分公式。\n>\n` +
`> **留出集说明**：120 例取自《滴天髓阐微》未进入 474 例开发集的合法候选，四柱通过阴阳/五虎遁/五鼠遁校验且与开发集无重复；T1/T2/T3 为原文关键词加权粗标（详见 \`holdout_cases.json\`），仅用于泛化验收，不参与后续规则调参。Bootstrap 为重抽样 800 次、固定随机种子。\n\n` +
`> **五档锚点校准（第 38 轮）**：4.1 将败中有救拆为「救应有效 / 救应部分」。初始锚点 20/14/12/9/0 在 474 例开发集 AUC 0.592、ρ -0.117、T1+T2−T3 均差 4.5；只在开发集网格扫描后取 20/14/13/9/0（AUC 0.593、ρ -0.120、均差 4.6），120 例留出集仅验收、未参与挑参：AUC 0.576→0.582、ρ -0.210→-0.220、均差 3.2→3.4，方向一致。\n\n` +
`## 一、开发集 474 例\n\n${block('474 例基线', result.dev, result.dev.zeri)}\n` +
`## 二、留出集 120 例（首次评估，未参与调规则）\n\n${block('120 例留出集', result.holdout, result.holdout.zeri)}\n` +
`## 三、口径对照解读\n\n` +
`1. **综合分受择日分污染的程度**：开发集择日分负分占比 ${fmt(result.dev.zeri.negative_rate)}%，留出集 ${fmt(result.holdout.zeri.negative_rate)}%；择日分与档位相关系数仅 ${result.dev.zeri.diff_corr_tier.toFixed(3)} / ${result.holdout.zeri.diff_corr_tier.toFixed(3)}（开发/留出）。择日分本身不应作为命局贵贱的排序依据，三轨展示可让用户明确看到“命局结构分高但日期冲支扣分”的原因。\n` +
`2. **命局质量分 vs 综合分的判别力**：开发集 T1+T2−T3 均差：命局 ${fmt(result.dev.mingju.mean_diff_high_minus_t3)} vs 综合 ${fmt(result.dev.comprehensive.mean_diff_high_minus_t3)}；留出集：命局 ${fmt(result.holdout.mingju.mean_diff_high_minus_t3)} vs 综合 ${fmt(result.holdout.comprehensive.mean_diff_high_minus_t3)}。AUC（T1+T2 vs T3）开发集 ${result.dev.mingju.auc_high_vs_t3.toFixed(3)} / ${result.dev.comprehensive.auc_high_vs_t3.toFixed(3)}，留出集 ${result.holdout.mingju.auc_high_vs_t3.toFixed(3)} / ${result.holdout.comprehensive.auc_high_vs_t3.toFixed(3)}。\n` +
`3. **必须诚实说明**：当前命局质量分仍偏弱（AUC 接近 0.5–0.6 区间，且留出集样本量小、T1 仅 ${result.holdout.mingju.tiers[0].n} 例、粗标误差可能较大），不足以称为“预测准确率”；它的工程价值在于把规则争议拆成可检验的校准指标，帮助后续规则迭代避免把择日噪声当作命局规则失败。\n` +
`4. **后续验收纪律**：任何新规则先看开发集，再用留出集确认方向一致，才允许进入正式引擎；留出集不参与阈值搜索。\n`;
fs.writeFileSync(path.join(__dirname, '评分校准仪表盘.md'), md);
console.log(JSON.stringify({ dev: { mingju: result.dev.mingju.auc_high_vs_t3, comp: result.dev.comprehensive.auc_high_vs_t3, zeriNeg: result.dev.zeri.negative_count }, holdout: { mingju: result.holdout.mingju.auc_high_vs_t3, comp: result.holdout.comprehensive.auc_high_vs_t3, zeriNeg: result.holdout.zeri.negative_count } }, null, 2));
