// 锚点验收集：从《滴天髓阐微》剩余未入开发集/120 例留出集的合法候选中抽取。
// 纪律：本集只用于锚点复核与泛化验收，不参与 474 例开发集调参；tier 仍为关键词粗标。
const fs = require('fs');
const path = require('path');
const { createEngine } = require('../src/engine.js');
const { CASES } = require('../famous_bazi_check.js');
const { HOLDOUT_CASES } = require('../holdout_cases.js');

const DATA = {
  solarTerms: JSON.parse(fs.readFileSync(path.join(__dirname, '../src/solar_terms.json'))),
  lunarStarts: JSON.parse(fs.readFileSync(path.join(__dirname, '../src/lunar_starts.json'))),
  tiaohou: JSON.parse(fs.readFileSync(path.join(__dirname, '../src/tiaohou.json'))),
};
const eng = createEngine(DATA);
const raw = require('./raw/dts_new_candidates.json');

const GAN = '甲乙丙丁戊己庚辛壬癸';
const ZHI = '子丑寅卯辰巳午未申酉戌亥';
const used = new Set([...CASES.map(c => c[5]), ...HOLDOUT_CASES.map(c => c[5])]);

function validPillars(p) {
  if (p.length !== 4) return false;
  for (const x of p) {
    if (x.length !== 2 || !GAN.includes(x[0]) || !ZHI.includes(x[1])) return false;
    if (GAN.indexOf(x[0]) % 2 !== ZHI.indexOf(x[1]) % 2) return false;
  }
  const eM = ((GAN.indexOf(p[0][0]) % 5) * 2 + 2 + ((ZHI.indexOf(p[1][1]) - 2 + 12) % 12)) % 10;
  if (GAN.indexOf(p[1][0]) !== eM) return false;
  const eH = ((GAN.indexOf(p[2][0]) % 5) * 2 + ZHI.indexOf(p[3][1])) % 10;
  const late = ZHI.indexOf(p[3][1]) === 0 && GAN.indexOf(p[3][0]) === ((((GAN.indexOf(p[2][0]) + 1) % 10) % 5) * 2) % 10;
  if (GAN.indexOf(p[3][0]) !== eH && !late) return false;
  return true;
}

const PAT = {
  T1: { w: 2.0, re: /尚书|丞相|中堂|宰相|大学士|总督|巡抚|封疆|状元|榜眼|探花|会元|解元|翰林|侍郎|御史|给事中|将军|提督|总兵|大魁天下|大贵|极品|极贵|公侯|封侯|大富|巨富|富甲|官至卿|位至卿/g },
  T2: { w: 1.5, re: /中乡榜|乡榜|举人|进士|知县|知府|知州|太守|郡守|州牧|同知|通判|主事|司马|参军|县尉|教授|教谕|训导|编修|检讨|生员|秀才|贡生|登科|中式|授职|作幕|幕僚|发财|发福|数万|十余万|数十万|万金|小康|温饱|寿至|白手成家/g },
  T3: { w: 1.2, re: /贫|夭|早卒|不寿|不禄|早亡|身亡|死亡|饿死|冻死|破败|破耗|败尽|荡然|无存|克妻|克子|无子|孤苦|困苦|冻饿|为僧|削发|乞丐|残疾|废疾|病亡|刑丧|一败涂地|家业萧条|家业渐消|落魄|潦倒|穷困|困顿|未售|不第|不能选|不显|自缢|投河|投井|遭刑|横死|无成|一无所成|家破人亡/g },
};
function tierOf(text) {
  const score = {};
  for (const [t, cfg] of Object.entries(PAT)) score[t] = (text.match(cfg.re) || []).length * cfg.w;
  const sorted = Object.entries(score).sort((a, b) => b[1] - a[1]);
  if (sorted[0][1] < 1.2) return null;
  return { tier: sorted[0][0], score: +sorted[0][1].toFixed(2), margin: +(sorted[0][1] - sorted[1][1]).toFixed(2) };
}

const RESCUE_HE = /留官|留杀|存食|存财|去病|合去|护食|护官|救应|合官|合煞|合财|合食/;
const BAN_HE = /绊|妒合|合坏|牵绊|合去用神|用神被合|忌神合|合而不化|争合/;
const DISEASE = /身弱|身旺|偏弱|偏旺|无泄|无依|偏枯|寒|燥|湿|浊|枯|寒暖|燥湿|无依|克妻|克子|无子|孤苦|贫|夭|病/;

const rows = [];
for (const c of raw) {
  const p = c.pillars.trim().split(/\s+/);
  const key = p.join(' ');
  if (used.has(key) || !validPillars(p)) continue;
  const chart = p.map(x => ({ gan: x[0], zhi: x[1] }));
  let r;
  try {
    r = eng.computeAll({ dateTime: '1950-01-01T12:00', sex: 'male', chartOverride: { year: chart[0], month: chart[1], day: chart[2], hour: chart[3] } });
  } catch (e) {
    rows.push({ pillars: key, chap: c.chap, error: e.message });
    continue;
  }
  const final = Math.round((r.scores.final_low + r.scores.final_high) / 2 * 10) / 10;
  const tier = tierOf(c.tail);
  const gj = r.geju_detail || {};
  const routeDiag = gj.route_diagnosis || null;
  const he = gj.he_direction || [];
  const q = r.scores.ge_quality_shadow || null;
  const tags = new Set();
  if (/合/.test(c.tail)) {
    if (he.some(x => x.direction === 'rescue_ji')) tags.add('he_rescue');
    if (he.some(x => x.direction === 'ban_xiang')) tags.add('he_ban');
    if (he.some(x => x.direction === 'ge_xiang_he')) tags.add('ge_xiang_he');
    if (RESCUE_HE.test(c.tail)) tags.add('he_text_rescue');
    if (BAN_HE.test(c.tail)) tags.add('he_text_ban');
  }
  if (DISEASE.test(c.tail)) tags.add('quality_disease');
  if (routeDiag && routeDiag.inactive_routes && routeDiag.inactive_routes.length) tags.add('route_multi');
  if (routeDiag && routeDiag.hidden_xiang && routeDiag.hidden_xiang.length) tags.add('xiang_hidden');
  if (routeDiag && routeDiag.visible_xiang && routeDiag.visible_xiang.length) tags.add('xiang_visible');
  rows.push({
    pillars: key,
    chap: c.chap,
    verdict: c.tail.slice(0, 160),
    final,
    tier: tier ? tier.tier : null,
    tier_score: tier ? tier.score : null,
    tier_margin: tier ? tier.margin : null,
    ge: gj.main_ge_name || null,
    state: r.bazi_core?.geju_status || null,
    pattern: gj.pattern_name || null,
    route: gj.route_label || null,
    xiang: gj.xiang_shen_list || [],
    main_xiang: gj.main_xiang_stem || null,
    route_diagnosis: routeDiag,
    he_direction: he,
    quality_shadow: q ? q.score : null,
    quality_components: q ? q.components : null,
    tags: [...tags],
    review_status: 'pending',
  });
}

const valid = rows.filter(x => !x.error);
const summary = {
  total: valid.length,
  errors: rows.filter(x => x.error).length,
  byTier: {},
  tags: {},
};
for (const r of valid) {
  summary.byTier[r.tier || '未标'] = (summary.byTier[r.tier || '未标'] || 0) + 1;
  for (const t of r.tags) summary.tags[t] = (summary.tags[t] || 0) + 1;
}

// 锚点候选分组：每组保留原始排序，便于人工复核；不在这里做自动阈值调参。
const groups = {};
for (const tag of ['he_rescue', 'he_ban', 'ge_xiang_he', 'quality_disease', 'route_multi', 'xiang_hidden', 'xiang_visible']) {
  groups[tag] = valid.filter(r => r.tags.includes(tag)).map(r => ({
    pillars: r.pillars, chap: r.chap, tier: r.tier, final: r.final, ge: r.ge, state: r.state,
    route: r.route, xiang: r.xiang, main_xiang: r.main_xiang, route_diagnosis: r.route_diagnosis,
    he: r.he_direction, quality_shadow: r.quality_shadow, verdict: r.verdict,
  }));
}

const out = {
  meta: {
    version: 1,
    createdAt: '2026-12-22',
    purpose: '锚点复核与二次泛化验收；不参与开发集调参。',
    source: '《滴天髓阐微》未入 474 例开发集与 120 例留出集的合法候选。',
    tierMethod: '关键词粗标：T1 官爵词×2.0 / T2 功名任职词×1.5 / T3 贫夭破败词×1.2；无命中则不标 tier。',
  },
  summary,
  groups,
  rows: valid,
};

fs.writeFileSync(path.join(__dirname, 'anchor_pool.json'), JSON.stringify(out, null, 2) + '\n');

function esc(s) { return String(s ?? '').replace(/\|/g, '｜').replace(/\n/g, ' '); }
function row(x) {
  const he = (x.he || []).map(h => `${h.direction}:${h.pair.join('')}`).join('；') || '—';
  return `| ${esc(x.pillars)} | ${esc(x.chap)} | ${esc(x.tier || '未标')} | ${x.final} | ${esc(x.ge)} | ${esc(x.state)} | ${esc(x.route)} | ${he} | ${esc(x.verdict.slice(0, 70))} |`;
}
const tagTitle = {
  he_rescue: '合去忌神 / 合救成局（正向）',
  he_ban: '相神或用神被合绊（反向）',
  ge_xiang_he: '格神—相神逢合（中性待辨）',
  quality_disease: '成格质量 / 病药轻重',
  route_multi: '多路线格局与未激活路线',
  xiang_hidden: '相神藏支（含藏支强根）',
  xiang_visible: '相神透干',
};
const md = `# 锚点验收集说明（R11 二次验收候选）

> 用途：为合绊方向、成格质量/病药、正格路线、相神透藏四类规则缺口提供**不参与调参**的古籍复核样本。主验收仍以 120 例留出集为准；本池只做锚点配对与二次泛化检查。
> 来源：《滴天髓阐微》未入 474 例开发集、也未入 120 例留出集的合法候选。四柱均通过阴阳、五虎遁、五鼠遁校验；与两套既有样本无重复。

## 1. 待补锚点矩阵

| 锚点簇 | 需要覆盖的正反对子 | 最低锚点要求 | 当前候选池 | 缺口判断 |
| --- | --- | ---: | ---: | --- |
| 合绊方向 | 合去忌神 / 留官 / 存食 / 护食；相神被合绊、妒合、争合；格相逢合；邻位与隔位分别成组 | 正向 ≥5、反向 ≥5、中性 ≥3，且尽量同主格配对 | 正向 4、反向 9、中性 2；另有文本初筛 4 / 5 | 反向初够；正向差 1、中性差 1，且方向标签需人工逐条校正；缺同主格正反配对 |
| 成格质量 / 病药 | 同主格内：贵命成格满配 vs 病夭破败；身弱无扶、身旺无泄、财不真、印重埋泄、官旺身弱、偏枯寒燥 | 每个高频正格 ≥2 对，病药类型 ≥6 类 | 病药候选 ${out.groups.quality_disease.length} | 候选充足；需按主格重新配对，避免“身弱+格局”粗粒度误伤 |
| 正格路线 | 七杀/伤官多路线透出；身弱侧加取 vs 身强侧不加取；未激活路线；藏支相神补路线 | 每条多路线 ≥3 个透出锚点，弱侧/强侧各成组 | 多路线候选 ${out.groups.route_multi.length} | 可支撑路线复核；缺明确身弱/身强成对标签 |
| 相神透藏 / 位置 | 透干强根、透干有根、透干无根、藏支强根、藏支弱根、无根；贴邻格神 vs 隔位 | 六档至少各 ≥3，位置贴/隔各 ≥3 | 藏支 ${out.groups.xiang_hidden.length}、透干 ${out.groups.xiang_visible.length} | 候选充足；需复核主相神选取与根气分档 |

## 2. 当前池统计

- 有效样本：**${summary.total}**；计算错误：**${summary.errors}**
- 档位：${Object.entries(summary.byTier).map(([k, v]) => `${k} ${v}`).join('、')}
- 标签：${Object.entries(summary.tags).map(([k, v]) => `${k} ${v}`).join('、')}

## 3. 候选清单

### 3.1 ${tagTitle.he_rescue}

| 四柱 | 章节 | 档位 | 综合分 | 主格 | 状态 | 路线 | 合绊诊断 | 原文摘句 |
| --- | --- | --- | ---: | --- | --- | --- | --- | --- |
${out.groups.he_rescue.map(row).join('\n')}

### 3.2 ${tagTitle.he_ban}

| 四柱 | 章节 | 档位 | 综合分 | 主格 | 状态 | 路线 | 合绊诊断 | 原文摘句 |
| --- | --- | --- | ---: | --- | --- | --- | --- | --- |
${out.groups.he_ban.map(row).join('\n')}

### 3.3 ${tagTitle.ge_xiang_he}

| 四柱 | 章节 | 档位 | 综合分 | 主格 | 状态 | 路线 | 合绊诊断 | 原文摘句 |
| --- | --- | --- | ---: | --- | --- | --- | --- | --- |
${out.groups.ge_xiang_he.map(row).join('\n')}

### 3.4 ${tagTitle.quality_disease}（前 12 例）

| 四柱 | 章节 | 档位 | 综合分 | 主格 | 状态 | 路线 | 合绊诊断 | 原文摘句 |
| --- | --- | --- | ---: | --- | --- | --- | --- | --- |
${out.groups.quality_disease.slice(0, 12).map(row).join('\n')}

### 3.5 ${tagTitle.route_multi}（前 12 例）

| 四柱 | 章节 | 档位 | 综合分 | 主格 | 状态 | 路线 | 合绊诊断 | 原文摘句 |
| --- | --- | --- | ---: | --- | --- | --- | --- | --- |
${out.groups.route_multi.slice(0, 12).map(row).join('\n')}

### 3.6 ${tagTitle.xiang_hidden}（前 12 例）

| 四柱 | 章节 | 档位 | 综合分 | 主格 | 状态 | 路线 | 合绊诊断 | 原文摘句 |
| --- | --- | --- | ---: | --- | --- | --- | --- | --- |
${out.groups.xiang_hidden.slice(0, 12).map(row).join('\n')}

## 4. 下一步采集与复核纪律

1. **先人工校正合绊方向**：自动「he_direction」只作初筛；古籍中“合化反生、合杀留官、合财存食”不能按普通合绊降档。
2. **按主格配对**：质量病药锚点必须在同一主格内比较，不再用“身弱 + 某格局”这类粗条件直接降档。
3. **本池不调阈值**：任何新规则先在 474 例开发集外离线试算，再回到 120 例留出集与本池做二次验收；未过护栏前保持影子分隔离。
4. **高档正锚点仍偏薄**：本池 T1/T2 **0** 例、可标 T3 **31** 例；正档主要仍来自既有留出集。若要扩大高档验收，需从《神峰通考》《三命通会》《子平真诠》《千里命稿》补录未入开发集案例，并逐条校验四柱合法性。
`;

fs.writeFileSync(path.join(__dirname, '..', '锚点验收集说明.md'), md);
console.log(JSON.stringify(summary, null, 2));
