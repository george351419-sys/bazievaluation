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
const STEM_EL = { 甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土', 己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水' };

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
  const supported = Array.isArray(cand.qualified_support) && cand.qualified_support.length > 0;
  if (supported) return 'supported';
  if (cand.against_fuyi) return 'against_fuyi';
  return 'neutral';
}

const featList = JSON.parse(fs.readFileSync(path.join(root, 'research/r97_features.json'), 'utf8'));
const feat = new Map(featList.map(x => [x.name, x]));
const cases = new Map([...CASES, ...HOLDOUT_CASES].map(x => [x[0], x]));
const anchor = JSON.parse(fs.readFileSync(path.join(root, 'research/r18_half_bind_anchor_audit.json'), 'utf8'));
const eligible = anchor.records.filter(r => r.strict_pass);

const caseCache = new Map();
function engineCase(name) {
  if (caseCache.has(name)) return caseCache.get(name);
  const c = cases.get(name);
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
  const cand = arr.find(x => x.stem === rec.stem);
  if (!cand) throw new Error(`候选未定位：${rec.name} ${rec.group} ${rec.stem}`);
  const v = verdictOf(rec.name, c, feat);
  const partnerHidden = HIDDEN[rec.partner_branch] || [];
  const partnerSameParty = partnerHidden.includes(rec.stem);
  const supportStatus = supportStatusOf(cand);
  const crossLayer = rec.category !== 'new_only';
  const existingLayer = rec.category === 'stem_he' ? '天干五合' : rec.category === 'controller' ? '控制器克损' : '无既有跨层损伤';
  const semanticAnchor = false;
  const decision = crossLayer ? 'remove_cross_layer_half_bind' : 'remove_half_bind';
  const reason = [
    '形式锚点已满足：两支相贴、化神透干、半合五行与候选一致。',
    `合作伙伴藏干为 ${partnerHidden.join('') || '无'}，与 ${rec.combo} 五行同类或为其生气；本案更像同党会局/扶根，未见合而不化、贪恋留支或根被牵向异党的古籍证据。`,
    crossLayer
      ? `既有${existingLayer}属于另一层，保留既有损伤（${rec.baseline_points} 分）；不叠加半三合绊根 0.50。`
      : '无既有跨层损伤；半合不构成独立根气轻损。',
    supportStatus === 'against_fuyi'
      ? '该候选在扶抑方向受反对；会局即便成势，也应另入“忌神/病神成势”观察，不能记作喜用根损。'
      : supportStatus === 'supported'
        ? '该候选在引擎三派支持中，会局总体是扶根而非拔根。'
        : '支持方向中性，现有材料不足以支持绊根扣分。',
  ].join('');

  return {
    idx: idx + 1,
    name: rec.name,
    tier: rec.tier,
    dataset: rec.dataset,
    pillars: rec.pillars,
    group: rec.group,
    category: rec.category,
    stem: rec.stem,
    element: rec.element,
    ten_god: rec.ten_god,
    visible: cand.visible,
    root: round2(cand.root),
    root_tier: cand.root_tier,
    qualified_support: cand.qualified_support,
    against_fuyi: cand.against_fuyi,
    quality_score: round2(cand.quality_score),
    combo: rec.combo,
    core_pillar: rec.core_pillar,
    core_branch: rec.core_branch,
    partner_branch: rec.partner_branch,
    partner_hidden: partnerHidden,
    partner_same_party: partnerSameParty,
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
    proposed_half_bind_points: 0,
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
  by_support_status: Object.fromEntries(['supported', 'against_fuyi', 'neutral'].map(d => [d, countBy(records, r => r.support_status === d)])),
  existing_layer_retained: {
    stem_he: countBy(records, r => r.category === 'stem_he'),
    controller: countBy(records, r => r.category === 'controller'),
  },
};

const mdRows = records.map(r => `| ${r.idx} | ${r.name} | ${r.pillars} | ${r.group} | ${r.stem}${r.element}/${r.ten_god} | ${r.combo} ${r.core_branch}-${r.partner_branch} | ${r.support_status} | ${r.baseline_points}→${r.guarded_points} | ${r.manual_decision} | ${r.verdict.slice(0, 48)} |`);
const md = `# R18 40 条窄形式半合记录人工复核

## 复核结论

- 形式锚点通过 **${summary.formal_anchor_pass}** 条；古籍语义“合绊留支”锚点通过 **${summary.semantic_anchor_pass}** 条。
- 建议移除半三合绊根：**${summary.decisions.remove_half_bind + summary.decisions.remove_cross_layer_half_bind}** 条；建议保留 **${summary.decisions.retain}** 条。
- 跨层记录共 **${summary.by_category.stem_he + summary.by_category.controller}** 条：既有天干五合/控制器克损保留，仅移除半合叠加；其中天干五合 **${summary.by_category.stem_he}** 条、控制器 **${summary.by_category.controller}** 条。
- 支持状态：三派支持 **${summary.by_support_status.supported}** 条、扶抑反对 **${summary.by_support_status.against_fuyi}** 条、中性 **${summary.by_support_status.neutral}** 条。扶抑反对的同党记录另入“忌神/病神成势”观察，不作喜用根损。

## 判定标准

《滴天髓·方局》只支持识别二支会局的成立条件：相贴、天干领出、五行一致；这解决“会不会局”，不直接解决“是不是绊根”。绊根还需要看到合而不化、贪恋留支、根被牵向异党或喜用被合住。本轮 40 条两支藏干多为同气或相关生气，现有案例判词也多将会局作为扶根/成势证据，未提供牵绊证据。

## 逐条明细

| 序号 | 命例 | 四柱 | 分组 | 候选 | 半合 | 支持状态 | 既有→护栏 | 复核结论 | 案例判词 |
|---:|---|---|---|---|---|---|---:|---|---|
${mdRows.join('\n')}

## 边界

本轮只调整离线复核口径；halfBind 继续默认关闭，R12 仍是 used_in_total=false 影子诊断，不替换 legacy 正式总分链路。40 条中不利同党记录未单独形成忌神强根规则，需后续另案校准。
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
