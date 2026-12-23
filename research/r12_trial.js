// R12 离线试算：用神透藏 / 方向一致 / 岁运耦合影子诊断的判别力复核。
// 只读取引擎输出的 yonghen_diagnosis 字段，不改正式总分公式；开发集与留出集分别统计。
const fs = require('fs');
const path = require('path');
const { createEngine } = require('../src/engine.js');
const { CASES } = require('../famous_bazi_check.js');
const { HOLDOUT_CASES } = require('../holdout_cases.js');

const root = path.resolve(__dirname, '..');
const DATA = {
  solarTerms: JSON.parse(fs.readFileSync(path.join(root, 'src/solar_terms.json'), 'utf8')),
  lunarStarts: JSON.parse(fs.readFileSync(path.join(root, 'src/lunar_starts.json'), 'utf8')),
  tiaohou: JSON.parse(fs.readFileSync(path.join(root, 'src/tiaohou.json'), 'utf8')),
  cities: JSON.parse(fs.readFileSync(path.join(root, 'src/cities.json'), 'utf8')),
};
const eng = createEngine(DATA);

function parsePillars(str) {
  const a = str.trim().split(/\s+/);
  const o = {};
  ['year', 'month', 'day', 'hour'].forEach((n, i) => { o[n] = { gan: a[i][0], zhi: a[i][1] }; });
  return o;
}

function maxQuality(records) {
  return (records || []).reduce((m, x) => Math.max(m, Number(x.quality_score) || 0), 0);
}
function countFlag(records, flag) {
  return (records || []).filter(x => x[flag]).length;
}
function extractFeatures(y) {
  const xiang = y.geju_xiang || [];
  const th = y.tiaohou_records || [];
  const fuyi = y.fuyi || [];
  return {
    shadow_score: Number(y.shadow_score) || 0,
    consistency_score: Number(y.consistency_score) || 0,
    aligned_count: (y.aligned_elements || []).length,
    luck_positive_ratio: Number(y.luck_positive_ratio) || 0,
    best_xiang: maxQuality(xiang),
    best_tiaohou: maxQuality(th),
    best_fuyi: maxQuality(fuyi),
    xiang_visible: countFlag(xiang, 'visible'),
    xiang_strong: xiang.filter(x => x.root_tier === 'strong').length,
    th_visible: countFlag(th, 'visible'),
    th_strong: th.filter(x => x.root_tier === 'strong').length,
    fuyi_visible: countFlag(fuyi, 'visible'),
    fuyi_strong: fuyi.filter(x => x.root_tier === 'strong').length,
    direction_conflicts: (y.direction_conflicts || []).length,
  };
}

function computeCase(tuple, dataset) {
  const [name, source, cat, tier, sex, pillars, verdict] = tuple;
  const r = eng.computeAll({
    dateTime: '2000-01-01T12:00', timeType: 'civil', longitude: 120,
    sex, chartOverride: parsePillars(pillars), parentBranches: [], errorMinutes: 30,
  });
  const y = r.yonghen_diagnosis || {};
  return {
    dataset, name, source, cat, tier, sex, pillars: r.chartText, verdict,
    ge: r.bazi_core.main_ge_name, geStatus: r.bazi_core.geju_status,
    final: Math.round((r.scores.final_low + r.scores.final_high) / 2 * 10) / 10,
    mingju: Math.round((r.scores.tracks.mingju_quality_low + r.scores.tracks.mingju_quality_high) / 2 * 10) / 10,
    r12_final: Math.round((r.r12_track.comprehensive_low + r.r12_track.comprehensive_high) / 2 * 10) / 10,
    r12_mingju: Math.round((r.r12_track.mingju_low + r.r12_track.mingju_high) / 2 * 10) / 10,
    ...extractFeatures(y),
  };
}

const devRows = CASES.map(c => computeCase(c, 'dev'));
const holdoutRows = HOLDOUT_CASES.map(c => computeCase(c, 'holdout'));

const round1 = x => Math.round(x * 10) / 10;
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
const median = a => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const mid = Math.floor((s.length - 1) / 2);
  return s.length % 2 ? s[mid] : (s[mid] + s[mid + 1]) / 2;
};
const quantile = (a, q) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const p = (s.length - 1) * q;
  const i = Math.floor(p);
  const j = Math.ceil(p);
  return round1(s[i] + (s[j] - s[i]) * (p - i));
};
function ranks(vals) {
  const idx = vals.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(vals.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[idx[k][1]] = rank;
    i = j + 1;
  }
  return out;
}
function spearman(vals, tiers) {
  if (vals.length < 3) return null;
  const rv = ranks(vals), rt = ranks(tiers), n = vals.length;
  const mv = mean(rv), mt = mean(rt);
  let num = 0, dv = 0, dt = 0;
  for (let i = 0; i < n; i++) {
    const a = rv[i] - mv, b = rt[i] - mt;
    num += a * b; dv += a * a; dt += b * b;
  }
  return dv && dt ? num / Math.sqrt(dv * dt) : null;
}
function auc(pos, neg) {
  if (!pos.length || !neg.length) return null;
  let win = 0;
  for (const p of pos) for (const n of neg) win += p > n ? 1 : p === n ? 0.5 : 0;
  return win / (pos.length * neg.length);
}

const FEATURES = [
  ['final', '现行综合分（基线）'],
  ['r12_final', 'R12 双轨综合分（候选）'],
  ['r12_mingju', 'R12 双轨命局分（候选）'],
  ['shadow_score', 'R12 影子总分'],
  ['best_xiang', '最佳相神质量'],
  ['best_tiaohou', '最佳调候质量'],
  ['best_fuyi', '最佳扶抑质量'],
  ['consistency_score', '三派一致度'],
  ['aligned_count', '三派交集五行数'],
  ['luck_positive_ratio', '大运正向耦合比例'],
  ['xiang_visible', '相神透干个数'],
  ['xiang_strong', '相神强根个数'],
  ['th_visible', '调候透干个数'],
  ['th_strong', '调候强根个数'],
  ['fuyi_visible', '扶抑透干个数'],
  ['fuyi_strong', '扶抑强根个数'],
  ['direction_conflicts', '方向冲突个数'],
];

function featureMetrics(rows, key) {
  const high = rows.filter(r => r.tier <= 2).map(r => r[key]);
  const t3 = rows.filter(r => r.tier === 3).map(r => r[key]);
  const vals = rows.map(r => r[key]);
  return {
    n: rows.length,
    mean: round1(mean(vals)),
    median: round1(median(vals)),
    auc_high_vs_t3: auc(high, t3) == null ? null : Math.round(auc(high, t3) * 1000) / 1000,
    mean_diff_high_minus_t3: mean(high) != null && mean(t3) != null ? round1(mean(high) - mean(t3)) : null,
    spearman_vs_tier: spearman(vals, rows.map(r => r.tier)) == null ? null : Math.round(spearman(vals, rows.map(r => r.tier)) * 1000) / 1000,
    corr_vs_final: spearman(vals, rows.map(r => r.final)) == null ? null : Math.round(spearman(vals, rows.map(r => r.final)) * 1000) / 1000,
    tier_means: [1, 2, 3].map(t => {
      const g = rows.filter(r => r.tier === t).map(r => r[key]);
      return { tier: t, n: g.length, mean: round1(mean(g)), median: round1(median(g)) };
    }),
  };
}

function divergenceGroups(rows) {
  const falseLow = rows.filter(r => r.tier <= 2 && r.final < 56);
  const highOther = rows.filter(r => r.tier <= 2 && r.final >= 56);
  const falseHigh = rows.filter(r => r.tier === 3 && r.final > 64);
  const t3Other = rows.filter(r => r.tier === 3 && r.final <= 64);
  const groupMeans = list => Object.fromEntries(FEATURES.map(([k]) => [k, round1(mean(list.map(r => r[k])))]));
  return {
    counts: { false_low: falseLow.length, high_other: highOther.length, false_high: falseHigh.length, t3_other: t3Other.length },
    means: {
      false_low: groupMeans(falseLow),
      high_other: groupMeans(highOther),
      false_high: groupMeans(falseHigh),
      t3_other: groupMeans(t3Other),
    },
    samples: {
      false_low: falseLow.sort((a, b) => a.shadow_score - b.shadow_score).slice(0, 20),
      false_high: falseHigh.sort((a, b) => b.shadow_score - a.shadow_score).slice(0, 20),
    },
  };
}

const thresholdsFor = key => ({
  p20: quantile(devRows.map(r => r[key]), 0.2),
  p50: quantile(devRows.map(r => r[key]), 0.5),
  p80: quantile(devRows.map(r => r[key]), 0.8),
  p90: quantile(devRows.map(r => r[key]), 0.9),
});
const bandThresholds = {
  r12_final: thresholdsFor('r12_final'),
  r12_mingju: thresholdsFor('r12_mingju'),
};
const report = {
  generatedAt: '2026-12-23',
  note: 'R12 影子诊断只作离线复核；used_in_total=false，正式 final/mingju 分数未接入该字段。',
  bandThresholds,
  dev: { n: devRows.length, features: Object.fromEntries(FEATURES.map(([k]) => [k, featureMetrics(devRows, k)])), divergence: divergenceGroups(devRows) },
  holdout: { n: holdoutRows.length, features: Object.fromEntries(FEATURES.map(([k]) => [k, featureMetrics(holdoutRows, k)])), divergence: divergenceGroups(holdoutRows) },
};
fs.writeFileSync(path.join(root, 'research', 'r12_trial.json'), JSON.stringify(report, null, 2) + '\n');

function fmt(x) { return x == null ? '—' : Number(x).toFixed(1); }
function featureTable(section) {
  const head = '| 特征 | 均值 | 中位 | AUC 高 vs T3 | 高−T3 | ρ vs 档位 | ρ vs 综合分 |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: |';
  const lines = FEATURES.map(([k, label]) => {
    const m = section.features[k];
    return `| ${label} | ${fmt(m.mean)} | ${fmt(m.median)} | ${m.auc_high_vs_t3 == null ? '—' : m.auc_high_vs_t3.toFixed(3)} | ${fmt(m.mean_diff_high_minus_t3)} | ${m.spearman_vs_tier == null ? '—' : m.spearman_vs_tier.toFixed(3)} | ${m.corr_vs_final == null ? '—' : m.corr_vs_final.toFixed(3)} |`;
  });
  return head + '\n' + lines.join('\n');
}
function tierTable(section) {
  const head = '| 特征 | T1 均值 | T2 均值 | T3 均值 |\n| --- | ---: | ---: | ---: |';
  const lines = FEATURES.map(([k, label]) => {
    const t = section.features[k].tier_means;
    return `| ${label} | ${fmt(t[0].mean)}（n=${t[0].n}） | ${fmt(t[1].mean)}（n=${t[1].n}） | ${fmt(t[2].mean)}（n=${t[2].n}） |`;
  });
  return head + '\n' + lines.join('\n');
}
function divergenceTable(section, group) {
  const counts = section.divergence.counts;
  const means = section.divergence.means[group];
  const cmp = group === 'false_low' ? 'high_other' : 't3_other';
  const head = '| 特征 | 背离组均值 | 对照组均值 | 差值 |\n| --- | ---: | ---: | ---: |';
  const lines = FEATURES.map(([k, label]) => `| ${label} | ${fmt(means[k])} | ${fmt(section.divergence.means[cmp][k])} | ${fmt(round1((means[k] ?? 0) - (section.divergence.means[cmp][k] ?? 0)))} |`);
  return `计数：背离 ${counts[group]} / 对照 ${counts[cmp]}\n\n` + head + '\n' + lines.join('\n');
}
function sampleSamples(section, group) {
  const samples = section.divergence.samples[group];
  if (!samples.length) return '无样本。';
  const head = '| 样本 | 档位 | 综合分 | 格局 | R12 影子分 | 相神 | 调候 | 扶抑 |';
  const lines = samples.map(s => `| ${s.name} | T${s.tier} | ${fmt(s.final)} | ${s.ge} | ${fmt(s.shadow_score)} | ${fmt(s.best_xiang)} | ${fmt(s.best_tiaohou)} | ${fmt(s.best_fuyi)} |`);
  return head + '\n' + lines.join('\n');
}

const baseline = { dev: report.dev.features.final.auc_high_vs_t3, holdout: report.holdout.features.final.auc_high_vs_t3 };
const passesGate = (k) => {
  const d = report.dev.features[k], h = report.holdout.features[k];
  return k !== 'final' && d.auc_high_vs_t3 > 0.5 && h.auc_high_vs_t3 > 0.5 &&
    d.mean_diff_high_minus_t3 > 0 && h.mean_diff_high_minus_t3 > 0 &&
    d.auc_high_vs_t3 > baseline.dev && h.auc_high_vs_t3 > baseline.holdout;
};
const qualified = FEATURES.map(([k, label]) => {
  const d = report.dev.features[k], h = report.holdout.features[k];
  return { k, label, eligible: passesGate(k), dev: d.auc_high_vs_t3, holdout: h.auc_high_vs_t3 };
}).filter(x => x.eligible);
// 结论文案按实际指标生成，避免硬编码措辞与数字漂移（开发/留出 AUC、是否过门槛都从 report 读取）
const feat = (k, s) => report[s].features[k];
const auc3 = (k, s) => feat(k, s).auc_high_vs_t3.toFixed(3);
const gateText = (k, passNote, failNote) => passesGate(k) ? passNote : failNote;
const mingjuPass = passesGate('r12_mingju');

const md = `# R12 用神影子诊断离线试算报告

> 生成脚本：\`node research/r12_trial.js\`；明细：\`research/r12_trial.json\`。
>
> R12 字段包括相神/调候/扶抑的透藏、根气档位、方向交集、受损与大运耦合；**影子分不进入正式总分**，` +
`\`used_in_total=false\`。本报告只判断这些离线特征是否对 T1/T2 vs T3 有额外判别力。
>
> R12 重构后的候选原局为 50 分：格局成败 20（状态 10 + 格局核心 3 + 忌神防护 2 + 完整度 2 + 格局适配 3），相神协同 10、扶抑协同 10、调候协同 10；扶抑协同再并入日主承载 0.3 权重。

## 〇、R12 分位阈值（开发集标定，留出集只复核）

| 口径 | P20 | P50 | P80 | P90 |
| --- | ---: | ---: | ---: | ---: |
| R12 综合分 | ${report.bandThresholds.r12_final.p20} | ${report.bandThresholds.r12_final.p50} | ${report.bandThresholds.r12_final.p80} | ${report.bandThresholds.r12_final.p90} |
| R12 命局分 | ${report.bandThresholds.r12_mingju.p20} | ${report.bandThresholds.r12_mingju.p50} | ${report.bandThresholds.r12_mingju.p80} | ${report.bandThresholds.r12_mingju.p90} |

## 一、开发集 474 例

### 1.1 特征判别力

${featureTable(report.dev)}

### 1.2 分档位均值

${tierTable(report.dev)}

### 1.3 假低样本（T1/T2 但综合分 <56）

${divergenceTable(report.dev, 'false_low')}

${sampleSamples(report.dev, 'false_low')}

### 1.4 假高样本（T3 但综合分 >64）

${divergenceTable(report.dev, 'false_high')}

${sampleSamples(report.dev, 'false_high')}

## 二、留出集 120 例

### 2.1 特征判别力

${featureTable(report.holdout)}

### 2.2 分档位均值

${tierTable(report.holdout)}

### 2.3 假低样本（T1/T2 但综合分 <56）

${divergenceTable(report.holdout, 'false_low')}

${sampleSamples(report.holdout, 'false_low')}

### 2.4 假高样本（T3 但综合分 >64）

${divergenceTable(report.holdout, 'false_high')}

${sampleSamples(report.holdout, 'false_high')}

## 三、验收结论

1. **R12 双轨候选与影子总分暂不并入正式总分**：R12 双轨综合分开发集 AUC ${auc3('r12_final', 'dev')}（基线 ${baseline.dev.toFixed(3)}），留出集 AUC ${auc3('r12_final', 'holdout')}（基线 ${baseline.holdout.toFixed(3)}），${gateText('r12_final', '单特征通过合并门槛（见结论 3），但仍只作候选诊断', '未同时高于现行基线')}；R12 命局分开发集 AUC ${auc3('r12_mingju', 'dev')}、留出集 AUC ${auc3('r12_mingju', 'holdout')}，${gateText('r12_mingju', '单特征通过合并门槛（见结论 3），但仍只作候选诊断', '未同时高于现行基线')}；R12 影子总分开发集 AUC ${auc3('shadow_score', 'dev')}（基线 ${baseline.dev.toFixed(3)}），留出集 AUC ${auc3('shadow_score', 'holdout')}（基线 ${baseline.holdout.toFixed(3)}），${gateText('shadow_score', '单特征通过合并门槛', '双集均未超过现行基线，未达合并门槛')}。正式总分链路仍由 final / mingju 基线给出，R12 保持 \`used_in_total=false\`。
2. **R12 命局分（候选）**：开发集 AUC ${auc3('r12_mingju', 'dev')} 对基线 ${baseline.dev.toFixed(3)}（差 ${(feat('r12_mingju', 'dev').auc_high_vs_t3 - baseline.dev >= 0 ? '+' : '')}${(feat('r12_mingju', 'dev').auc_high_vs_t3 - baseline.dev).toFixed(3)}），留出集 AUC ${auc3('r12_mingju', 'holdout')} 对基线 ${baseline.holdout.toFixed(3)}（差 ${(feat('r12_mingju', 'holdout').auc_high_vs_t3 - baseline.holdout >= 0 ? '+' : '')}${(feat('r12_mingju', 'holdout').auc_high_vs_t3 - baseline.holdout).toFixed(3)}）；${mingjuPass ? '两套样本方向一致且均略高于现行基线，按门槛记为通过，但增益幅度有限，只作候选对照，不单独提权。' : '未能同时高于现行基线，泛化方向不一致，不能单独提权。'}
3. **本轮通过正式合并门槛的特征**：${qualified.length ? qualified.map(x => `${x.label}（开发 ${x.dev.toFixed(3)} / 留出 ${x.holdout.toFixed(3)}）`).join('、') : '无'}。门槛为开发集与留出集 AUC 均 >0.5、高−T3 均差同向为正，且 AUC 均高于现行基线。
4. **弱正向线索仅保留诊断**：调候质量开发集 AUC ${auc3('best_tiaohou', 'dev')}、留出集 ${auc3('best_tiaohou', 'holdout')}，两套样本均为弱正向；扶抑质量开发集 ${auc3('best_fuyi', 'dev')}、留出集 ${auc3('best_fuyi', 'holdout')}，留出集较强但开发集边际有限；大运正向耦合比例开发 ${auc3('luck_positive_ratio', 'dev')}、留出 ${auc3('luck_positive_ratio', 'holdout')}（高−T3 均差开发 ${feat('luck_positive_ratio', 'dev').mean_diff_high_minus_t3.toFixed(1)} / 留出 ${feat('luck_positive_ratio', 'holdout').mean_diff_high_minus_t3.toFixed(1)}），接近随机，均不能单独提权。
5. **假高未被 R12 压低**：开发集假高影子均值 ${report.dev.divergence.means.false_high.shadow_score.toFixed(1)}，高于 T3 对照 ${report.dev.divergence.means.t3_other.shadow_score.toFixed(1)}；留出集同样为 ${report.holdout.divergence.means.false_high.shadow_score.toFixed(1)} vs ${report.holdout.divergence.means.t3_other.shadow_score.toFixed(1)}。说明当前“透干/强根/方向支持”的正向信号偏表面，尚未把病药负载、纯杂程度、残余忌神等降档信号纳入足够权重。
6. **下一步方向**：继续保留 R12 影子字段；离线试算优先转向假高鉴别器，复查成格质量/病药负载、忌神透藏根气、结构纯杂与合绊方向，避免再给用神侧叠加正向权重。
`;
fs.writeFileSync(path.join(root, 'R12影子诊断离线试算报告.md'), md);

console.log(JSON.stringify({
  dev: { n: report.dev.n, false_low: report.dev.divergence.counts.false_low, false_high: report.dev.divergence.counts.false_high },
  holdout: { n: report.holdout.n, false_low: report.holdout.divergence.counts.false_low, false_high: report.holdout.divergence.counts.false_high },
  keyDev: Object.fromEntries(FEATURES.slice(0, 7).map(([k]) => [k, report.dev.features[k].auc_high_vs_t3])),
  keyHoldout: Object.fromEntries(FEATURES.slice(0, 7).map(([k]) => [k, report.holdout.features[k].auc_high_vs_t3])),
}, null, 2));
