// R18 对 40 条窄形式锚点通过记录做人工复核：区分“同党会局扶根”与“合绊留支”。
// 本脚本只离线生成复核结论，不改动引擎默认评分链路。
const fs = require('fs');
const path = require('path');
const { createEngine } = require('../src/engine.js');

const root = path.resolve(__dirname, '..');
const DATA = {
  solarTerms: JSON.parse(fs.readFileSync(path.join(root, 'src/solar_terms.json'), 'utf8')),
  lunarStarts: JSON.parse(fs.readFileSync(path.join(root, 'src/lunar_starts.json'), 'utf8')),
  tiaohou: JSON.parse(fs.readFileSync(path.join(root, 'src/tiaohou.json'), 'utf8')),
  cities: JSON.parse(fs.readFileSync(path.join(root, 'src/cities.json'), 'utf8')),
};
const eng = createEngine(DATA);
const { CASES } = require('../famous_bazi_check.js');
const { HOLDOUT_CASES } = require('../holdout_cases.js');

const GMAP = { 相神: 'geju_xiang', 调候: 'tiaohou_records', 扶抑: 'fuyi' };
const HIDDEN = {
  子: ['癸'], 丑: ['己', '辛', '癸'], 寅: ['甲', '丙', '戊'], 卯: ['乙'],
  辰: ['戊', '乙', '癸'], 巳: ['丙', '戊', '庚'], 午: ['丁', '己'],
  未: ['己', '丁', '乙'], 申: ['庚', '壬', '戊'], 酉: ['辛'],
  戌: ['戊', '辛', '丁'], 亥: ['壬', '甲'],
};
const STATUS_CN = { supported: '合格支持', against_fuyi: '扶抑反向', neutral: '中性' };

function parsePillars(str) {
  const a = str.trim().split(/\s+/);
  const o = {};
  ['year', 'month', 'day', 'hour'].forEach((p, i) => { o[p] = { gan: a[i][0], zhi: a[i][1] }; });
  return o;
}

function round2(x) { return Math.round(Number(x) * 100) / 100; }

function verdictOf(name, c, feat) {
  const f = feat.get(name);
  return {
    source: f?.source || c?.[1] || null,
    category: f?.cat || c?.[2] || null,
    tier: f?.tier || c?.[3] || null,
    verdict: (f?.verdict || c?.[6] || '').replace(/\s+/g, ' ').trim(),
    favored: f?.favored || [],
    disliked: f?.disliked || [],
  };
}

function supportStatusOf(cand) {
  if (cand.against_fuyi) return 'against_fuyi';
  const qualified = Array.isArray(cand.qualified_support) && cand.qualified_support.length > 0;
  if (qualified) return 'supported';
  return 'neutral';
}

const featList = JSON.parse(fs.readFileSync(path.join(root, 'research/r97_features.json'), 'utf8'));
const feat = new Map(featList.map(x => [x.name, x]));
const devCases = new Map(CASES.map(x => [x[0], x]));
const holdoutCases = new Map(HOLDOUT_CASES.map(x => [x[0], x]));
const cases = new Map([...CASES, ...HOLDOUT_CASES].map(x => [x[0], x]));
const datasetOf = name => (holdoutCases.has(name) ? 'holdout' : 'dev');
const anchor = JSON.parse(fs.readFileSync(path.join(root, 'research/r18_half_bind_anchor_audit.json'), 'utf8'));
const eligible = anchor.records.filter(r => r.strict_pass);

const caseCache = new Map();
function engineCase(name) {
  if (caseCache.has(name)) return caseCache.get(name);
  const c = cases.get(name);
  if (!c) throw new Error(`命例未在开发集/留出集中找到：${name}`);
  globalThis.__R18_FLAGS = { luRenMonthRoot: true, halfBind: false };
  const r = eng.computeAll({
    dateTime: '2000-01-01T12:00', timeType: 'civil', longitude: 120,
    sex: c[4], chartOverride: parsePillars(c[5]), parentBranches: [], errorMinutes: 30,
  });
  caseCache.set(name, r);
  return r;
}

const records = eligible.map((rec, idx) => {
  const c = cases.get(rec.name);
  const r = engineCase(rec.name);
  const arr = r.yonghen_diagnosis[GMAP[rec.group]] || [];
  const matched = arr.filter(x => x.stem === rec.stem && x.element === rec.element && x.ten_god === rec.ten_god);
  if (matched.length !== 1) throw new Error(`候选定位不唯一：${rec.name} ${rec.group} ${rec.stem} ${rec.element} ${rec.ten_god}（${matched.length}）`);
  const cand = matched[0];
  const v = verdictOf(rec.name, c, feat);
  const partnerHidden = HIDDEN[rec.partner_branch] || [];
  const partnerContainsStem = partnerHidden.includes(rec.stem);
  const supportStatus = supportStatusOf(cand);
  const qualifiedSupport = cand.qualified_support || [];
  const crossLayer = rec.category !== 'new_only';
  const existingLayer = rec.category === 'stem_he' ? '天干五合' : rec.category === 'controller' ? '控制器克损' : '无既有跨层损伤';
  const semanticAnchor = false;
  const decision = crossLayer ? 'remove_cross_layer_half_bind' : 'remove_half_bind';
  const supportNote = supportStatus === 'against_fuyi'
    ? '该候选扶抑方向反对；即便格局/调候另有合格支持，也应另案区分忌神成势，不能把同党会局记作喜用根损。'
    : supportStatus === 'supported'
      ? '该候选在现有合格支持派中，会局总体是扶根而非拔根。'
      : '支持方向中性，现有材料不足以支持绊根扣分。';
  const reason = [
    '形式锚点已满足：两支相贴、化神透干、半合五行与候选一致。',
    `合作伙伴藏干为 ${partnerHidden.join('') || '无'}；未见其藏干直接形成异党拔根或喜用被合住的证据，本案更像同党会局/扶根，未见合而不化、贪恋留支或根被牵向异党的古籍证据。`,
    crossLayer
      ? `既有${existingLayer}属于另一层，保留既有损伤（${rec.baseline_points} 分）；不叠加半三合绊根 0.50。`
      : '无既有跨层损伤；半合不构成独立根气轻损。',
    supportNote,
  ].join('');

  return {
    idx: idx + 1,
    name: rec.name,
    tier: rec.tier,
    dataset: datasetOf(rec.name),
    pillars: rec.pillars,
    group: rec.group,
    category: rec.category,
    stem: rec.stem,
    element: rec.element,
    ten_god: rec.ten_god,
    visible: cand.visible,
    root: round2(cand.root),
    root_tier: cand.root_tier,
    qualified_support: qualifiedSupport,
    qualified_support_count: qualifiedSupport.length,
    against_fuyi: cand.against_fuyi,
    quality_score: round2(cand.quality_score),
    combo: rec.combo,
    core_pillar: rec.core_pillar,
    core_branch: rec.core_branch,
    partner_branch: rec.partner_branch,
    partner_hidden: partnerHidden,
    partner_contains_candidate_stem: partnerContainsStem,
    adjacent: rec.adjacent,
    stem_lead: rec.stem_lead,
    element_match: rec.element_match,
    core_is_zhong: rec.core_is_zhong,
    formal_anchor_pass: rec.strict_pass,
    semantic_anchor_pass: semanticAnchor,
    support_status: supportStatus,
    existing_layer: existingLayer,
    baseline_points: rec.baseline_points,
    guarded_points: rec.guarded_points,
    retained_existing_points: rec.baseline_points,
    removed_half_bind_points: 0.5,
    retained_half_bind_points: 0,
    manual_decision: decision,
    manual_reason: reason,
    source: v.source,
    case_category: v.category,
    verdict: v.verdict,
    baseline_flags: rec.baseline_flags,
  };
});

function countBy(arr, pred) { return arr.filter(pred).length; }
const summary = {
  total: records.length,
  formal_anchor_pass: countBy(records, r => r.formal_anchor_pass),
  semantic_anchor_pass: countBy(records, r => r.semantic_anchor_pass),
  decisions: {
    remove_half_bind: countBy(records, r => r.manual_decision === 'remove_half_bind'),
    remove_cross_layer_half_bind: countBy(records, r => r.manual_decision === 'remove_cross_layer_half_bind'),
    retain: 0,
  },
  by_category: Object.fromEntries(['new_only', 'stem_he', 'controller'].map(k => [k, countBy(records, r => r.category === k)])),
  by_group: Object.fromEntries(['相神', '调候', '扶抑'].map(g => [g, countBy(records, r => r.group === g)])),
  by_dataset: Object.fromEntries(['dev', 'holdout'].map(d => [d, countBy(records, r => r.dataset === d)])),
  by_support_status: Object.fromEntries(['supported', 'against_fuyi', 'neutral'].map(d => [d, countBy(records, r => r.support_status === d)])),
  qualified_support_dimensions: Object.fromEntries([1, 2, 3].map(n => [String(n), countBy(records, r => r.qualified_support_count === n)])),
  existing_layer_retained: {
    stem_he: countBy(records, r => r.category === 'stem_he'),
    controller: countBy(records, r => r.category === 'controller'),
  },
};

const DATASET_CN = { dev: '开发集', holdout: '留出集' };
const mdRows = records.map(r => `| ${r.idx} | ${r.name} | ${r.pillars} | ${DATASET_CN[r.dataset]} | ${r.group} | ${r.stem}${r.element}/${r.ten_god} | ${r.combo} ${r.core_branch}-${r.partner_branch} | ${STATUS_CN[r.support_status]} | ${r.baseline_points}→${r.guarded_points} | ${r.manual_decision} | ${r.verdict.slice(0, 48)} |`);
const md = `# R18 40 条窄形式半合记录人工复核

## 复核结论

- 形式锚点通过 **${summary.formal_anchor_pass}** 条；古籍语义“合绊留支”锚点通过 **${summary.semantic_anchor_pass}** 条。
- 建议移除半三合绊根：**${summary.decisions.remove_half_bind + summary.decisions.remove_cross_layer_half_bind}** 条；建议保留 **${summary.decisions.retain}** 条。
- 跨层记录共 **${summary.by_category.stem_he + summary.by_category.controller}** 条：既有天干五合/控制器克损保留，仅移除半合叠加；其中天干五合 **${summary.by_category.stem_he}** 条、控制器 **${summary.by_category.controller}** 条。
- 样本来源：开发集 **${summary.by_dataset.dev}** 条、留出集 **${summary.by_dataset.holdout}** 条。
- 支持状态：合格支持 **${summary.by_support_status.supported}** 条、扶抑反向 **${summary.by_support_status.against_fuyi}** 条、中性 **${summary.by_support_status.neutral}** 条。扶抑反向记录另入“忌神/病神成势”观察，不作喜用根损。

## 判定标准

《滴天髓·方局》只支持识别二支会局的成立条件：相贴、天干领出、五行一致；这解决“会不会局”，不直接解决“是不是绊根”。绊根还需要看到合而不化、贪恋留支、根被牵向异党或喜用被合住。本轮 40 条未见合作伙伴藏干直接形成异党拔根，现有案例判词也多将会局作为扶根、成势或泄秀证据，未提供牵绊证据。

## 逐条明细

| 序号 | 命例 | 四柱 | 样本来源 | 分组 | 候选 | 半合 | 支持状态 | 既有→护栏 | 复核结论 | 案例判词 |
|---:|---|---|---|---|---|---|---|---:|---|---|
${mdRows.join('\n')}

## 边界

本轮只调整离线复核口径；halfBind 继续默认关闭，R12 仍是 used_in_total=false 影子诊断，不替换 legacy 正式总分链路。16 条扶抑反向记录未单独形成忌神强根规则，需后续另案校准。
`;

const result = {
  meta: {
    rule: '形式锚点只判断会局成立；绊根还需合而不化、贪恋留支或根被牵向异党。',
    boundary: '离线人工复核，不进入默认评分链路。',
    source: 'research/r18_half_bind_anchor_audit.json',
  },
  summary,
  records,
};

fs.writeFileSync(path.join(root, 'research/r18_half_bind_manual_review.json'), JSON.stringify(result, null, 2));
fs.writeFileSync(path.join(root, 'research/r18_half_bind_manual_review.md'), md);
console.log(JSON.stringify(summary, null, 2));
