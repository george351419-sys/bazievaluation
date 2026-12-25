// R18 第七十一轮：4 条仅由日主天干领出化神的形式通过记录逐条裁定，
// 并整理 40 条人工复核中 16 条扶抑反向记录的“忌神成势”观察清单。
// 本脚本只做离线审计与口径敏感性统计，不改动引擎默认评分链路。
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const anchor = JSON.parse(fs.readFileSync(path.join(root, 'research/r18_half_bind_anchor_audit.json'), 'utf8'));
const manual = JSON.parse(fs.readFileSync(path.join(root, 'research/r18_half_bind_manual_review.json'), 'utf8'));

const EL = { 甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土', 己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水' };
const DIM_CN = { geju: '格局', tiaohou: '调候', fuyi: '扶抑' };
const DATASET_CN = { dev: '开发集', holdout: '留出集' };

function parsePillars(str) {
  const a = str.trim().split(/\s+/);
  const o = {};
  ['year', 'month', 'day', 'hour'].forEach((p, i) => { o[p] = { gan: a[i][0], zhi: a[i][1] }; });
  return o;
}
function countBy(arr, pred) { return arr.filter(pred).length; }
function mean(arr) { return arr.length ? Math.round(arr.reduce((s, x) => s + x, 0) / arr.length * 100) / 100 : null; }

const records = manual.records.map(r => {
  const p = parsePillars(r.pillars);
  const dayMaster = p.day.gan;
  const dayEl = EL[dayMaster];
  const candidateIsDayMaster = r.stem === dayMaster;
  const sameElementAsDayMaster = r.element === dayEl;
  const comboMatchesCandidate = r.combo === r.element;
  return {
    ...r,
    day_master: dayMaster,
    day_master_element: dayEl,
    candidate_is_day_master: candidateIsDayMaster,
    same_element_as_day_master: sameElementAsDayMaster,
    combo_matches_candidate: comboMatchesCandidate,
    combo_matches_day_master: r.combo === dayEl,
  };
});

// 输入一致性护栏：人工复核 40 条必须与锚点形式通过 40 条逐条对齐；仅日主领出集合也必须一致。
function recKey(r) { return `${r.dataset}|${r.name}|${r.pillars}|${r.group}|${r.stem}|${r.element}|${r.ten_god}`; }
function sameSet(a, b) { return a.size === b.size && [...a].every(x => b.has(x)); }
{
  const anchorPass = new Set(anchor.records.filter(r => r.strict_pass).map(recKey));
  const manualPass = new Set(records.map(recKey));
  if (!sameSet(anchorPass, manualPass)) throw new Error('审计输入不一致：人工复核记录与锚点形式通过记录不一一对应');
  const anchorDayLead = new Set(anchor.records.filter(r => r.strict_pass && r.stem_lead_only_day).map(recKey));
  const manualDayLead = new Set(records.filter(r => r.stem_lead_only_day).map(recKey));
  if (!sameSet(anchorDayLead, manualDayLead)) throw new Error('审计输入不一致：仅日主领出集合在锚点与人工复核之间不一致');
  if (anchor.summary.strict_pass_excluding_day_only !== anchor.summary.strict_pass - anchor.summary.strict_pass_only_day_lead) {
    throw new Error('审计输入不一致：排除日主领出后的形式通过数不自洽');
  }
}

// 一、仅由日主天干领出化神的 4 条形式通过记录。
const dayLead = records.filter(r => r.stem_lead_only_day);
const dayLeadDetail = dayLead.map(r => ({
  name: r.name,
  pillars: r.pillars,
  dataset: r.dataset,
  group: r.group,
  category: r.category,
  stem: r.stem,
  element: r.element,
  ten_god: r.ten_god,
  visible: r.visible,
  root: r.root,
  root_tier: r.root_tier,
  combo: r.combo,
  core_branch: r.core_branch,
  partner_branch: r.partner_branch,
  day_master: r.day_master,
  day_master_element: r.day_master_element,
  candidate_is_day_master: r.candidate_is_day_master,
  same_element_as_day_master: r.same_element_as_day_master,
  combo_matches_candidate: r.combo_matches_candidate,
  combo_matches_day_master: r.combo_matches_day_master,
  stem_lead_pillars: r.stem_lead_pillars,
  qualified_support: r.qualified_support,
  against_fuyi: r.against_fuyi,
  quality_score: r.quality_score,
  baseline_points: r.baseline_points,
  guarded_points: r.guarded_points,
  manual_decision: r.manual_decision,
  verdict: r.verdict,
}));

const dayLeadSummary = {
  count: dayLead.length,
  by_dataset: Object.fromEntries(['dev', 'holdout'].map(d => [d, countBy(dayLead, r => r.dataset === d)])),
  by_group: Object.fromEntries(['相神', '调候', '扶抑'].map(g => [g, countBy(dayLead, r => r.group === g)])),
  by_category: Object.fromEntries(['new_only', 'stem_he', 'controller'].map(k => [k, countBy(dayLead, r => r.category === k)])),
  candidate_is_day_master: countBy(dayLead, r => r.candidate_is_day_master),
  same_element_as_day_master: countBy(dayLead, r => r.same_element_as_day_master),
  combo_matches_candidate: countBy(dayLead, r => r.combo_matches_candidate),
  combo_matches_day_master: countBy(dayLead, r => r.combo_matches_day_master),
  all_fuyi_supported_only: dayLead.every(r => r.qualified_support.length === 1 && r.qualified_support[0] === 'fuyi'),
  all_against_fuyi_false: dayLead.every(r => !r.against_fuyi),
};

// 口径敏感性：若未来窄口径开关要求“至少一柱非日主天干领出化神”，形式通过面由 40 降为 36。
// 注意：by_formal_pass_excluding_day_only / by_proposal 中的 retain_* 是窄口径影子模拟分类，
// 不是人工语义复核后的最终保留建议；人工复核 40 条全部建议移除半合绊根。
const currentSimulation = anchor.summary.by_proposal;
const excludingDayOnlySimulation = anchor.summary.by_formal_pass_excluding_day_only;
const manualKeep = records.filter(r => String(r.manual_decision).startsWith('retain')).length;
const allChangedRecords = anchor.summary.by_proposal.retain_light + anchor.summary.by_proposal.retain_cross_layer
  + anchor.summary.by_proposal.remove_half_bind + anchor.summary.by_proposal.remove_cross_layer_half_bind;
const sensitivity = {
  interpretation: '形式锚点敏感性：retain_* 仅表示窄口径影子模拟中保留半合轻损；人工语义复核 40 条全部建议移除半合绊根，不因形式口径变化。',
  formal_pass_current_scope: anchor.summary.strict_pass,
  formal_pass_excluding_day_only_lead: anchor.summary.strict_pass_excluding_day_only,
  removed_from_formal_pass: anchor.summary.strict_pass_only_day_lead,
  narrow_simulation_current_scope: currentSimulation,
  narrow_simulation_excluding_day_only_lead: excludingDayOnlySimulation,
  manual_semantic_final: {
    keep: manualKeep,
    remove: records.length - manualKeep,
    note: '人工语义复核独立于形式锚点口径；40 条语义绊根通过 0，全部建议移除半合绊根。',
  },
  final_recommendation_effect: {
    note: '人工语义复核建议移除全部 40 条半合，叠加未通过形式锚点的 363 条，全部半合改分均移除；若落地，halfBind 变体等同默认关闭，评分回到基线。',
    changed_records: allChangedRecords,
    half_bind_effective: false,
    baseline: { dev: anchor.dev.baseline, holdout: anchor.holdout.baseline },
  },
  metrics: {
    narrow_current_scope: {
      dev: anchor.dev.narrow,
      holdout: anchor.holdout.narrow,
    },
    narrow_excluding_day_only_lead: {
      dev: anchor.dev.narrow_excluding_day_only_lead,
      holdout: anchor.holdout.narrow_excluding_day_only_lead,
    },
  },
  delta: {
    dev_mean: Math.round((anchor.dev.narrow_excluding_day_only_lead.mean - anchor.dev.narrow.mean) * 100) / 100,
    dev_auc: Math.round((anchor.dev.narrow_excluding_day_only_lead.auc_high_vs_t3 - anchor.dev.narrow.auc_high_vs_t3) * 1000) / 1000,
    holdout_mean: Math.round((anchor.holdout.narrow_excluding_day_only_lead.mean - anchor.holdout.narrow.mean) * 100) / 100,
    holdout_auc: Math.round((anchor.holdout.narrow_excluding_day_only_lead.auc_high_vs_t3 - anchor.holdout.narrow.auc_high_vs_t3) * 1000) / 1000,
  },
};

const devN = sensitivity.metrics.narrow_current_scope.dev;
const devE = sensitivity.metrics.narrow_excluding_day_only_lead.dev;
const holdN = sensitivity.metrics.narrow_current_scope.holdout;
const holdE = sensitivity.metrics.narrow_excluding_day_only_lead.holdout;
const baseDev = sensitivity.final_recommendation_effect.baseline.dev;
const baseHold = sensitivity.final_recommendation_effect.baseline.holdout;

const decision = {
  current_audit_scope: '现行锚点审计仍按“四柱天干含日主”口径记录 40 条形式通过，历史 403/40 条结果不追溯改写。',
  future_narrow_switch_rule: '未来若重建独立窄口径半合绊根开关，化神透干应要求至少一柱非日主天干透出；stem_lead_only_day 记录不计入形式通过，只作同党扶根标记。',
  rationale: [
    '4 条均为庚/辛金日主自领同党金半合（酉-丑或酉-巳），半合五行与日主、候选五行一致，属日主自根得同气，不是异党化神领出。',
    '4 条均为扶抑组、仅扶抑合格支持、扶抑反向为否，属于同党扶根方向，不是喜用被合住或根被牵向异党，不能作为独立绊根扣分的依据。',
    `排除日主单独领出后，形式通过 ${sensitivity.formal_pass_current_scope}→${sensitivity.formal_pass_excluding_day_only_lead}，窄口径开发集 AUC ${devN.auc_high_vs_t3.toFixed(3)}→${devE.auc_high_vs_t3.toFixed(3)}、均值不变，留出集均值与 AUC 均不变；语义绊根通过仍为 0。`,
  ],
  engine_change: 'none：halfBind 继续默认关闭，未新增窄口径开关。',
};

// 二、16 条扶抑反向记录：为“忌神成势”另案规则预留观察清单，不把半合当喜用根损。
const againstFuyi = records.filter(r => r.against_fuyi);
const againstFuyiDetail = againstFuyi.map(r => ({
  name: r.name,
  pillars: r.pillars,
  dataset: r.dataset,
  group: r.group,
  category: r.category,
  stem: r.stem,
  element: r.element,
  ten_god: r.ten_god,
  visible: r.visible,
  root: r.root,
  root_tier: r.root_tier,
  quality_score: r.quality_score,
  combo: r.combo,
  core_branch: r.core_branch,
  partner_branch: r.partner_branch,
  day_master: r.day_master,
  candidate_is_day_master: r.candidate_is_day_master,
  combo_matches_candidate: r.combo_matches_candidate,
  qualified_support: r.qualified_support,
  qualified_support_cn: r.qualified_support.map(d => DIM_CN[d] || d).join('+'),
  against_fuyi: r.against_fuyi,
  baseline_points: r.baseline_points,
  guarded_points: r.guarded_points,
  existing_layer: r.existing_layer,
  manual_decision: r.manual_decision,
}));
const againstFuyiSummary = {
  total: againstFuyi.length,
  distinct_cases: new Set(againstFuyi.map(r => `${r.name}|${r.pillars}`)).size,
  by_dataset: Object.fromEntries(['dev', 'holdout'].map(d => [d, countBy(againstFuyi, r => r.dataset === d)])),
  by_group: Object.fromEntries(['相神', '调候', '扶抑'].map(g => [g, countBy(againstFuyi, r => r.group === g)])),
  by_category: Object.fromEntries(['new_only', 'stem_he', 'controller'].map(k => [k, countBy(againstFuyi, r => r.category === k)])),
  qualified_support_dimensions: Object.fromEntries([1, 2].map(n => [String(n), countBy(againstFuyi, r => r.qualified_support.length === n)])),
  with_qualified_support: countBy(againstFuyi, r => r.qualified_support.length > 0),
  visible: countBy(againstFuyi, r => r.visible),
  root_ge_0_8: countBy(againstFuyi, r => Number(r.root) >= 0.8),
  candidate_is_day_master: countBy(againstFuyi, r => r.candidate_is_day_master),
  combo_matches_candidate: countBy(againstFuyi, r => r.combo_matches_candidate),
};

const observation = {
  status: '观察清单，不落地规则；16 条均不作“喜用根损”扣分，也不新增忌神成势扣分。',
  points: [
    '16 条均为扶抑反向但保有格局/调候合格支持：相神 10、调候 6，无一条属于扶抑组。',
    '16 条半合五行均与候选五行一致，且均处于形式通过名单；按本轮人工语义复核，未见合而不化、贪恋留支或根被牵向异党证据。',
    '若未来建立“忌神/病神成势”规则，这 16 条应进入独立观察池：先判候选是否确为忌神、是否透干有根、会局是否使其成势，再决定是否在独立维度计分，不能用半合 0.50 冒充喜用根损。',
    '其中 2 条属天干五合跨层、1 条属控制器克损跨层：既有层损伤已在护栏口径保留，未来若对成势计分须先检查与既有层是否重复，不能直接再叠一次半合 0.50。',
    '本轮不定义“成势”阈值与扣分，待用户拍板后再另案校准。',
  ],
};

const result = {
  meta: {
    round: 'R18 第七十一轮',
    rule: '仅日主天干领出化神的记录单列并做口径敏感性；扶抑反向记录单列忌神成势观察池。',
    boundary: '离线审计，不改引擎；halfBind 默认关闭，R12 仍为 used_in_total=false 影子诊断。',
    sources: ['research/r18_half_bind_anchor_audit.json', 'research/r18_half_bind_manual_review.json'],
  },
  day_master_only_lead: {
    summary: dayLeadSummary,
    sensitivity,
    decision,
    records: dayLeadDetail,
  },
  against_fuyi_observation: {
    summary: againstFuyiSummary,
    observation,
    records: againstFuyiDetail,
  },
};

function table(rows) { return rows.join('\n'); }
const CAT_CN = { new_only: '无既有损伤新增轻损', stem_he: '天干五合跨层', controller: '控制器克损跨层' };
const simWith = sensitivity.narrow_simulation_current_scope;
const simWithout = sensitivity.narrow_simulation_excluding_day_only_lead;
const dayLeadMd = table(dayLeadDetail.map(r => `| ${r.name} | ${r.pillars} | ${DATASET_CN[r.dataset]} | ${r.group} | ${r.stem}${r.element}/${r.ten_god} | ${r.visible ? '透干' : '藏支'} 根气${Number(r.root).toFixed(2)} | ${r.combo} ${r.core_branch}-${r.partner_branch} | ${r.day_master}${r.day_master_element} | ${r.candidate_is_day_master ? '是' : '否'} | ${r.baseline_points}→${r.guarded_points} | ${r.verdict} |`));
const fuyiMd = table(againstFuyiDetail.map(r => `| ${r.name} | ${r.pillars} | ${DATASET_CN[r.dataset]} | ${r.group} | ${r.stem}${r.element}/${r.ten_god} | ${r.visible ? '透干' : '藏支'} 根气${Number(r.root).toFixed(2)} | ${r.combo} ${r.core_branch}-${r.partner_branch} | ${r.qualified_support_cn} | ${CAT_CN[r.category] || r.category} | ${r.baseline_points}→${r.guarded_points} |`));
const md = `# R18 仅日主领出化神与扶抑反向观察审计

## 结论摘要

- 仅由日主天干单独领出化神的形式通过记录：**${dayLeadSummary.count}** 条，全部为开发集、扶抑组、无既有损伤新增轻损（new_only）。
- ${dayLeadSummary.count} 条均为庚/辛金日主自领同党金半合（酉-丑或酉-巳）：半合五行与日主、候选五行一致；候选为日主本干 ${dayLeadSummary.candidate_is_day_master} 条，其余 ${dayLeadSummary.count - dayLeadSummary.candidate_is_day_master} 条为同日主五行的比劫。
- **现行审计口径保留 ${sensitivity.formal_pass_current_scope} 条形式通过不变**；未来若重建独立窄口径半合绊根开关，建议化神透干要求“至少一柱非日主天干透出”，即排除这 ${sensitivity.removed_from_formal_pass} 条：形式通过 ${sensitivity.formal_pass_current_scope}→${sensitivity.formal_pass_excluding_day_only_lead}。仅按形式锚点做窄口径影子模拟，保留半合轻损 ${simWith.retain_light}→${simWithout.retain_light}、移除半合轻损 ${simWith.remove_half_bind}→${simWithout.remove_half_bind}；跨层模拟保留/移除 ${simWith.retain_cross_layer}→${simWithout.retain_cross_layer} / ${simWith.remove_cross_layer_half_bind}→${simWithout.remove_cross_layer_half_bind}。**人工语义复核最终建议不随该敏感性变化：${records.length} 条全部移除半合绊根、保留 ${sensitivity.manual_semantic_final.keep} 条。**
- 口径敏感性：排除日主单独领出后，窄口径开发集均值 ${devN.mean.toFixed(2)}→${devE.mean.toFixed(2)}、AUC ${devN.auc_high_vs_t3.toFixed(3)}→${devE.auc_high_vs_t3.toFixed(3)}，留出集均值 ${holdN.mean.toFixed(2)}→${holdE.mean.toFixed(2)}、AUC ${holdN.auc_high_vs_t3.toFixed(3)}→${holdE.auc_high_vs_t3.toFixed(3)}；语义绊根通过仍为 0 条。
- **最终建议合并效果**：363 条形式未通过记录已建议移除半合，人工语义复核对 40 条也判定通过 0、全部移除；若 ${sensitivity.final_recommendation_effect.changed_records} 条半合改分全部按建议移除，halfBind 变体等同默认关闭，评分回到基线（开发集 ${baseDev.mean.toFixed(2)} / ${baseDev.auc_high_vs_t3.toFixed(3)}，留出集 ${baseHold.mean.toFixed(2)} / ${baseHold.auc_high_vs_t3.toFixed(3)}）。
- 扶抑反向记录：**${againstFuyiSummary.total}** 条（${againstFuyiSummary.distinct_cases} 个命例），相神 ${againstFuyiSummary.by_group.相神}、调候 ${againstFuyiSummary.by_group.调候}、扶抑 ${againstFuyiSummary.by_group.扶抑}；全部保有格局/调候合格支持，全部半合五行与候选一致。本轮列为“忌神成势”观察池，不新增扣分，也不作喜用根损。

## 一、仅由日主天干领出化神的 ${dayLeadSummary.count} 条记录

| 命例 | 四柱 | 来源 | 分组 | 候选 | 透藏/根气 | 半合 | 日主 | 候选即日主 | 既有→护栏 | 判词 |
|---|---|---|---|---|---|---:|---:|---|---|---:|---|
${dayLeadMd}

### 裁定

- **为什么保留在现行形式通过名单**：四柱天干含日主时，化神确实在天干透出，形式上满足“天干领出”；历史 403/40 条结果保持一致。
- **为什么未来窄口径不应把它们当独立绊根**：${dayLeadSummary.count} 条都是日主自身五行的同党半合（庚/辛日主，酉-丑或酉-巳合金），属于日主自根得同气，合局方向是扶根而非把根牵向异党；且均扶抑反向为否、仅扶抑合格支持，属于同党扶根方向，不是喜用被合住或根被牵向异党。
- **敏感性**：排除日主单独领出后，形式通过由 ${sensitivity.formal_pass_current_scope} 条降为 ${sensitivity.formal_pass_excluding_day_only_lead} 条；窄口径影子模拟中保留半合轻损由 ${simWith.retain_light} 降为 ${simWithout.retain_light}，移除半合轻损由 ${simWith.remove_half_bind} 升为 ${simWithout.remove_half_bind}；跨层模拟保留与移除不变（${simWithout.retain_cross_layer} / ${simWithout.remove_cross_layer_half_bind}）。上述仅为形式锚点影子模拟，**不等于最终建议**：人工语义复核结论仍是 ${records.length} 条全部移除半合绊根。窄口径开发集 AUC 由 ${devN.auc_high_vs_t3.toFixed(3)} 变为 ${devE.auc_high_vs_t3.toFixed(3)}（+${sensitivity.delta.dev_auc.toFixed(3)}），均值不变；留出集不变。
- **引擎**：本轮不改引擎；\`halfBind\` 继续默认关闭，未新增窄口径开关。

## 二、${againstFuyiSummary.total} 条扶抑反向记录：忌神成势观察池

| 命例 | 四柱 | 来源 | 分组 | 候选 | 透藏/根气 | 半合 | 合格支持派 | 类别 | 既有→护栏 |
|---|---|---|---|---|---|---:|---|---|---|---:|
${fuyiMd}

### 观察口径

${observation.points.map(p => `- ${p}`).join('\n')}

## 边界

- \`halfBind\` 默认关闭；R12 仍为 \`used_in_total=false\` 影子诊断，legacy 4.1/4.2/4.3/4.4 正式总分链路未切换。
- 本报告只做离线裁定与观察池整理，不改变 ${records.length} 条人工复核“全部移除半合绊根”的结论，不新增忌神成势扣分。
- 若按最终建议移除全部 ${sensitivity.final_recommendation_effect.changed_records} 条半合改分，halfBind 变体没有实际增量效果，等同回到基线；因此后续没有金标样本时不应启用该开关。
`;
fs.writeFileSync(path.join(root, 'research/r18_day_lead_and_against_fuyi_audit.json'), JSON.stringify(result, null, 2));
fs.writeFileSync(path.join(root, 'research/r18_day_lead_and_against_fuyi_audit.md'), md);
console.log(JSON.stringify({ dayLeadSummary, sensitivity, againstFuyiSummary }, null, 2));