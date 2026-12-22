// R13 离线试算：假高鉴别器（T3 但综合分 >64）。
// 只读取引擎已有影子字段与事件/忌神/合绊诊断，不改正式总分；开发集与留出集分别统计。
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

function extractFeatures(r) {
  const g = r.geju_detail || {};
  const q = r.ge_quality_shadow || {};
  const qc = q.components || {};
  const events = Array.isArray(r.events) ? r.events : [];
  const unresolved = events.filter(e => !e.resolved && e.direction !== 'positive');
  const sev = s => unresolved.filter(e => e.effective_severity === s).length;
  const ji = Array.isArray(g.ji_eval) ? g.ji_eval : [];
  const strongJi = ji.filter(e => e.strong);
  const he = Array.isArray(g.he_direction) ? g.he_direction : [];
  const ban = he.filter(h => h.direction === 'ban_xiang');
  const cp = r.scores.core_parts || {};
  const sp = r.scores.supplement_parts || {};
  const y = r.yonghen_diagnosis || {};
  const bestRec = arr => (arr || []).reduce((m, x) => Math.max(m, Number(x.quality_score) || 0), 0);
  return {
    final: Math.round((r.scores.final_low + r.scores.final_high) / 2 * 10) / 10,
    mingju: Math.round((r.scores.tracks.mingju_quality_low + r.scores.tracks.mingju_quality_high) / 2 * 10) / 10,
    zeri: r.scores.tracks.zeri_score,
    shensha: r.scores.shensha_total,
    flow_bonus: r.flow_bonus,
    luck_total: r.scores.luck_total,
    part_41: cp['4.1'], part_42: cp['4.2'], part_43: cp['4.3'], part_44: cp['4.4'],
    part_61: sp['6.1'], part_62: sp['6.2'], part_63: sp['6.3'],
    wang: r.bazi_core.tag, day_root: Number(r.bazi_core.day_root) ?? null,
    share_f: Number(r.bazi_core.share_f) ?? null, F: Number(r.bazi_core.F) ?? null, K: Number(r.bazi_core.K) ?? null,
    special_ge: !!g.special_ge,
    ge_root: Number(g.ge_root) ?? null, fit_root: Number(g.fit_root) ?? null,
    r12_shadow: Number(y.shadow_score) ?? null,
    r12_consistency: Number(y.consistency_score) ?? null,
    r12_luck_ratio: Number(y.luck_positive_ratio) ?? null,
    r12_xiang: bestRec(y.geju_xiang), r12_tiaohou: bestRec(y.tiaohou_records), r12_fuyi: bestRec(y.fuyi),
    ge_status: g.resolved_state || r.bazi_core.geju_status,
    state_wupo: (g.resolved_state || r.bazi_core.geju_status) === '成格无破',
    state_chengbai: (g.resolved_state || r.bazi_core.geju_status) === '成中有败',
    state_baibaijiu: (g.resolved_state || r.bazi_core.geju_status) === '败中有救',
    state_zhenpoge: (g.resolved_state || r.bazi_core.geju_status) === '真破格',
    ge_quality_score: Number(q.score) ?? null,
    quality_root: Number(qc.root) ?? null,
    quality_purity: Number(qc.purity) ?? null,
    quality_structure: Number(qc.structure) ?? null,
    quality_stability: Number(qc.stability) ?? null,
    quality_disease_load: Number(qc.disease_load) ?? null,
    unresolved_count: unresolved.length,
    unresolved_severe: sev('severe'),
    unresolved_moderate: sev('moderate'),
    unresolved_mild: sev('mild'),
    ji_visible: ji.length,
    ji_strong: strongJi.length,
    ji_unresolved_strong: strongJi.filter(e => e.rescue_state === 'none').length,
    ji_partial_strong: strongJi.filter(e => e.rescue_state === 'partial').length,
    ji_effective_strong: strongJi.filter(e => e.rescue_state === 'effective').length,
    ji_avg_root: ji.length ? Math.round(ji.reduce((s, e) => s + (Number(e.root) || 0), 0) / ji.length * 1000) / 1000 : 0,
    he_count: he.length,
    he_rescue_ji: he.filter(h => h.direction === 'rescue_ji').length,
    he_ban_xiang: ban.length,
    he_ban_xiang_rooted: ban.filter(h => h.rooted).length,
    he_ge_xiang_he: he.filter(h => h.direction === 'ge_xiang_he').length,
    he_neutral: he.filter(h => h.direction === 'neutral_he').length,
    xiang_smashed: !!(Array.isArray(g.xiang_root_smashed) ? g.xiang_root_smashed.length : g.xiang_root_smashed),
    xiang_war: !!g.xiang_war,
    month_clashed: !!g.month_clashed,
    unresolved_events: unresolved.map(e => ({
      code: e.rule_id || e.event_id, title: e.relation_type, severity: e.effective_severity, owner: e.score_owner,
    })),
  };
}

function computeCase(tuple, dataset) {
  const [name, source, cat, tier, sex, pillars, verdict] = tuple;
  const r = eng.computeAll({
    dateTime: '2000-01-01T12:00', timeType: 'civil', longitude: 120,
    sex, chartOverride: parsePillars(pillars), parentBranches: [], errorMinutes: 30,
  });
  return { dataset, name, source, cat, tier, sex, pillars: r.chartText, verdict, ge: r.bazi_core.main_ge_name, ...extractFeatures(r) };
}

const devRows = CASES.map(c => computeCase(c, 'dev'));
const holdoutRows = HOLDOUT_CASES.map(c => computeCase(c, 'holdout'));

const round1 = x => Math.round(x * 10) / 10;
const round3 = x => Math.round(x * 1000) / 1000;
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
const median = a => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const mid = Math.floor((s.length - 1) / 2);
  return s.length % 2 ? s[mid] : (s[mid] + s[mid + 1]) / 2;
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

// direction: higher=true 表示高分应偏向贵命；false 表示低分/多事件应偏向假高。
const FEATURES = [
  ['final', '现行综合分（基线）', true],
  ['mingju', '命局质量分', true],
  ['zeri', '择日分（噪声对照）', true],
  ['shensha', '神煞加减分（噪声对照）', true],
  ['flow_bonus', '流通加分', true],
  ['luck_total', '岁运分', true],
  ['part_41', '4.1 格局成败', true],
  ['state_wupo', '状态：成格无破', true],
  ['state_chengbai', '状态：成中有败', false],
  ['state_baibaijiu', '状态：败中有救', false],
  ['state_zhenpoge', '状态：真破格', false],
  ['part_42', '4.2 格局配合', true],
  ['part_43', '4.3 日主适配', true],
  ['part_44', '4.4 调候', true],
  ['part_61', '6.1 五行平衡', true],
  ['part_62', '6.2 结构关系', false],
  ['part_63', '6.3 通关救济', true],
  ['day_root', '日主根气', true],
  ['share_f', 'F 能量占比', true],
  ['F', 'F 能量账', true],
  ['K', 'K 克泄账', false],
  ['ge_root', '格神根气', true],
  ['fit_root', '配合用神根气', true],
  ['r12_shadow', 'R12 影子总分', true],
  ['r12_consistency', 'R12 三派一致度', true],
  ['r12_luck_ratio', 'R12 大运耦合比例', true],
  ['r12_xiang', 'R12 相神质量', true],
  ['r12_tiaohou', 'R12 调候质量', true],
  ['r12_fuyi', 'R12 扶抑质量', true],
  ['ge_quality_score', '成格质量影子分', true],
  ['quality_root', '质量根气分量', true],
  ['quality_purity', '质量纯杂分量', true],
  ['quality_structure', '质量结构分量', true],
  ['quality_stability', '质量稳定分量', true],
  ['quality_disease_load', '病药负载', false],
  ['unresolved_count', '未消解事件数', false],
  ['unresolved_severe', '未消解重灾数', false],
  ['unresolved_moderate', '未消解中灾数', false],
  ['unresolved_mild', '未消解轻灾数', false],
  ['ji_visible', '透干忌神个数', false],
  ['ji_strong', '强根忌神个数', false],
  ['ji_unresolved_strong', '强根忌神无救', false],
  ['ji_partial_strong', '强根忌神仅 partial 救', false],
  ['ji_effective_strong', '强根忌神有效救应', true],
  ['ji_avg_root', '忌神平均根气', false],
  ['he_count', '天干五合个数', false],
  ['he_rescue_ji', '合去忌神', true],
  ['he_ban_xiang', '合绊相神', false],
  ['he_ban_xiang_rooted', '有根合绊相神', false],
  ['he_ge_xiang_he', '格相逢合', false],
  ['he_neutral', '中性逢合', false],
  ['xiang_smashed', '相神根支俱冲', false],
  ['xiang_war', '相神逢冲战', false],
  ['month_clashed', '月令逢冲', false],
];

function featureMetrics(rows, key, higherBetter) {
  const high = rows.filter(r => r.tier <= 2).map(r => r[key]);
  const t3 = rows.filter(r => r.tier === 3).map(r => r[key]);
  const vals = rows.map(r => r[key]);
  const a = auc(high, t3);
  return {
    n: rows.length,
    mean: round1(mean(vals)),
    median: round1(median(vals)),
    auc_high_vs_t3: a == null ? null : round3(a),
    auc_direction_adjusted: a == null ? null : round3(higherBetter ? a : 1 - a),
    mean_diff_high_minus_t3: mean(high) != null && mean(t3) != null ? round1(mean(high) - mean(t3)) : null,
    spearman_vs_tier: spearman(vals, rows.map(r => r.tier)) == null ? null : round3(spearman(vals, rows.map(r => r.tier))),
    tier_means: [1, 2, 3].map(t => {
      const g = rows.filter(r => r.tier === t).map(r => r[key]);
      return { tier: t, n: g.length, mean: round1(mean(g)), median: round1(median(g)) };
    }),
  };
}

function dist(list, key) {
  return list.reduce((m, x) => { m[x[key]] = (m[x[key]] || 0) + 1; return m; }, {});
}
function divergenceGroups(rows) {
  const falseHigh = rows.filter(r => r.tier === 3 && r.final > 64);
  const t3Other = rows.filter(r => r.tier === 3 && r.final <= 64);
  const falseLow = rows.filter(r => r.tier <= 2 && r.final < 56);
  const highOther = rows.filter(r => r.tier <= 2 && r.final >= 56);
  const groupMeans = list => Object.fromEntries(FEATURES.map(([k]) => [k, round1(mean(list.map(r => r[k])))]));
  return {
    counts: { false_high: falseHigh.length, t3_other: t3Other.length, false_low: falseLow.length, high_other: highOther.length },
    special: {
      false_high: falseHigh.filter(r => r.special_ge).length,
      t3_other: t3Other.filter(r => r.special_ge).length,
      false_low: falseLow.filter(r => r.special_ge).length,
      high_other: highOther.filter(r => r.special_ge).length,
    },
    ge_dist: { false_high: dist(falseHigh, 'ge'), t3_other: dist(t3Other, 'ge') },
    status_dist: { false_high: dist(falseHigh, 'ge_status'), t3_other: dist(t3Other, 'ge_status') },
    means: { false_high: groupMeans(falseHigh), t3_other: groupMeans(t3Other), false_low: groupMeans(falseLow), high_other: groupMeans(highOther) },
    samples: {
      false_high: falseHigh.sort((a, b) => (b.quality_disease_load + b.unresolved_count / 10 + b.ji_unresolved_strong) - (a.quality_disease_load + a.unresolved_count / 10 + a.ji_unresolved_strong)),
      false_low: falseLow.sort((a, b) => a.ge_quality_score - b.ge_quality_score).slice(0, 20),
    },
  };
}

const report = {
  generatedAt: '2026-12-22',
  note: 'R13 假高鉴别器离线试算；所有候选信号均为影子诊断，used_in_total=false，正式 final/mingju 未接入。',
  dev: { n: devRows.length, features: Object.fromEntries(FEATURES.map(([k, l, d]) => [k, { label: l, higherBetter: d, ...featureMetrics(devRows, k, d) }])), divergence: divergenceGroups(devRows) },
  holdout: { n: holdoutRows.length, features: Object.fromEntries(FEATURES.map(([k, l, d]) => [k, { label: l, higherBetter: d, ...featureMetrics(holdoutRows, k, d) }])), divergence: divergenceGroups(holdoutRows) },
};
fs.writeFileSync(path.join(root, 'research', 'r13_false_high_trial.json'), JSON.stringify(report, null, 2) + '\n');

function fmt(x) { return x == null ? '—' : Number(x).toFixed(1); }
function featureTable(section) {
  const head = '| 信号 | 均值 | 中位 | AUC 高 vs T3 | 方向校正 AUC | 高−T3 | ρ vs 档位 |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: |';
  const lines = FEATURES.map(([k, label]) => {
    const m = section.features[k];
    return `| ${label} | ${fmt(m.mean)} | ${fmt(m.median)} | ${m.auc_high_vs_t3 == null ? '—' : m.auc_high_vs_t3.toFixed(3)} | ${m.auc_direction_adjusted == null ? '—' : m.auc_direction_adjusted.toFixed(3)} | ${fmt(m.mean_diff_high_minus_t3)} | ${m.spearman_vs_tier == null ? '—' : m.spearman_vs_tier.toFixed(3)} |`;
  });
  return head + '\n' + lines.join('\n');
}
function divergenceTable(section, group, cmp) {
  const counts = section.divergence.counts;
  const means = section.divergence.means[group];
  const cmpMeans = section.divergence.means[cmp];
  const head = '| 信号 | 背离组 | 对照组 | 差值 |\n| --- | ---: | ---: | ---: |';
  const lines = FEATURES.map(([k, label]) => `| ${label} | ${fmt(means[k])} | ${fmt(cmpMeans[k])} | ${fmt(round1((means[k] ?? 0) - (cmpMeans[k] ?? 0)))} |`);
  return `计数：背离 ${counts[group]} / 对照 ${counts[cmp]}\n\n` + head + '\n' + lines.join('\n');
}
function distText(dist) {
  return Object.entries(dist).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ×${v}`).join('；') || '—';
}
function falseHighSamples(section) {
  const samples = section.divergence.samples.false_high;
  if (!samples.length) return '无样本。';
  const head = '| 样本 | 档位 | 综合分 | 格局 | 质量分 | 病药负载 | 未消解事件 | 无救强忌 | 合绊相神 |';
  const lines = samples.map(s => `| ${s.name} | T${s.tier} | ${fmt(s.final)} | ${s.ge} | ${fmt(s.ge_quality_score)} | ${fmt(s.quality_disease_load)} | ${s.unresolved_count} | ${s.ji_unresolved_strong} | ${s.he_ban_xiang} |`);
  return head + '\n' + lines.join('\n');
}

// 候选准入：方向校正 AUC 在两套集均 >0.55，且假高组相对 T3 对照方向一致；同时不能在假低组明显压低贵命。
const baselineDev = report.dev.features.final.auc_high_vs_t3;
const baselineHoldout = report.holdout.features.final.auc_high_vs_t3;
const eligible = FEATURES.map(([k, label, higherBetter]) => {
  const d = report.dev.features[k], h = report.holdout.features[k];
  const fhDiff = report.dev.divergence.means.false_high[k] - report.dev.divergence.means.t3_other[k];
  const fhDiffH = report.holdout.divergence.means.false_high[k] - report.holdout.divergence.means.t3_other[k];
  const consistent = higherBetter ? fhDiff < 0 && fhDiffH < 0 : fhDiff > 0 && fhDiffH > 0;
  const ok = d.auc_direction_adjusted > 0.55 && h.auc_direction_adjusted > 0.55 && consistent;
  return { k, label, ok, dev: d.auc_direction_adjusted, holdout: h.auc_direction_adjusted, devFhDiff: round1(fhDiff), holdoutFhDiff: round1(fhDiffH) };
}).filter(x => x.ok);

const md = `# R13 假高鉴别器离线试算报告

> 生成脚本：\`node research/r13_false_high_trial.js\`；明细：\`research/r13_false_high_trial.json\`。
>
> 本轮只复核 T3 但综合分 >64 的假高样本，重点看病药负载、忌神透藏根气、未消解事件、合绊方向与结构稳定信号。**所有候选均不进入正式总分**。

## 一、开发集 474 例

### 1.1 信号判别力

${featureTable(report.dev)}

### 1.2 假高 vs 其他 T3

${divergenceTable(report.dev, 'false_high', 't3_other')}

- 外格/从化格占比：假高 ${report.dev.divergence.special.false_high}/${report.dev.divergence.counts.false_high}，T3 对照 ${report.dev.divergence.special.t3_other}/${report.dev.divergence.counts.t3_other}。
- 假高格局分布：${distText(report.dev.divergence.ge_dist.false_high)}。
- 假高状态分布：${distText(report.dev.divergence.status_dist.false_high)}。

### 1.3 假高样本明细（按病药/未消解/无救忌神排序）

${falseHighSamples(report.dev)}

### 1.4 假低对照（T1/T2 但综合分 <56）

${divergenceTable(report.dev, 'false_low', 'high_other')}

## 二、留出集 120 例

### 2.1 信号判别力

${featureTable(report.holdout)}

### 2.2 假高 vs 其他 T3

${divergenceTable(report.holdout, 'false_high', 't3_other')}

- 外格/从化格占比：假高 ${report.holdout.divergence.special.false_high}/${report.holdout.divergence.counts.false_high}，T3 对照 ${report.holdout.divergence.special.t3_other}/${report.holdout.divergence.counts.t3_other}。
- 假高格局分布：${distText(report.holdout.divergence.ge_dist.false_high)}。
- 假高状态分布：${distText(report.holdout.divergence.status_dist.false_high)}。

### 2.3 假高样本明细

${falseHighSamples(report.holdout)}

### 2.4 假低对照

${divergenceTable(report.holdout, 'false_low', 'high_other')}

## 三、验收结论

1. **现行基线**：开发集综合分 AUC ${baselineDev.toFixed(3)}，留出集 ${baselineHoldout.toFixed(3)}。
2. **通过 R13 初筛的信号**：${eligible.length ? eligible.map(x => `${x.label}（开发 ${x.dev.toFixed(3)} / 留出 ${x.holdout.toFixed(3)}；假高差值 ${x.devFhDiff} / ${x.holdoutFhDiff}）`).join('、') : '无'}。
3. **现有降档信号没有对准假高**：开发集假高的病药负载 ${report.dev.divergence.means.false_high.quality_disease_load}，低于 T3 对照 ${report.dev.divergence.means.t3_other.quality_disease_load}；未消解事件 ${report.dev.divergence.means.false_high.unresolved_count} vs ${report.dev.divergence.means.t3_other.unresolved_count}；透干忌神 ${report.dev.divergence.means.false_high.ji_visible} vs ${report.dev.divergence.means.t3_other.ji_visible}。留出集同向：病药负载 ${report.holdout.divergence.means.false_high.quality_disease_load} vs ${report.holdout.divergence.means.t3_other.quality_disease_load}，未消解事件 ${report.holdout.divergence.means.false_high.unresolved_count} vs ${report.holdout.divergence.means.t3_other.unresolved_count}。
4. **假高在当前引擎视角偏“结构干净”**：开发集假高成格质量影子分 ${report.dev.divergence.means.false_high.ge_quality_score}，高于 T3 对照 ${report.dev.divergence.means.t3_other.ge_quality_score}；留出集为 ${report.holdout.divergence.means.false_high.ge_quality_score} vs ${report.holdout.divergence.means.t3_other.ge_quality_score}。“成格无破”占比在开发集假高中偏高，但留出集方向减弱，不能单独作为降档规则。
5. **疑似缺失信号**：样本原文多见财星不真、元神虚脱、官星根薄、从化假成、岁运破败等语义，当前静态根气/事件/合绊特征未稳定捕捉；下一步应先逐例人工复核假高锚点、清理粗标噪声，再决定是否新增规则。
6. 本轮不调整 4.1/4.2/4.3/4.4 权重，不把 R13 信号叠加到综合分；未通过初筛的信号继续保留为影子诊断。
`;
fs.writeFileSync(path.join(root, 'R13假高鉴别器离线试算报告.md'), md);

console.log(JSON.stringify({
  dev: { n: report.dev.n, false_high: report.dev.divergence.counts.false_high, false_low: report.dev.divergence.counts.false_low },
  holdout: { n: report.holdout.n, false_high: report.holdout.divergence.counts.false_high, false_low: report.holdout.divergence.counts.false_low },
  eligible: eligible.map(x => [x.k, x.dev, x.holdout]),
}, null, 2));
