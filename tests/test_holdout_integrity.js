// 120 例独立留出集数据完整性护栏：数量、唯一性、与开发集零重叠、四柱合法、JS/JSON 口径一致。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { HOLDOUT_CASES, HOLDOUT_META } = require(path.join(root, 'holdout_cases.js'));
const holdoutJson = JSON.parse(fs.readFileSync(path.join(root, 'holdout_cases.json'), 'utf8'));
const { rows: devRows } = require(path.join(root, 'famous_bazi_check.js'));
const { createEngine } = require(path.join(root, 'src', 'engine.js'));

const engine = createEngine({
  solarTerms: require(path.join(root, 'src', 'solar_terms.json')),
  lunarStarts: require(path.join(root, 'src', 'lunar_starts.json')),
  tiaohou: require(path.join(root, 'src', 'tiaohou.json')),
  cities: require(path.join(root, 'src', 'cities.json')),
});

assert.strictEqual(HOLDOUT_CASES.length, 120, '留出集应为 120 例');
assert.strictEqual(holdoutJson.cases.length, 120, 'holdout_cases.json 应为 120 例');
assert.deepStrictEqual(HOLDOUT_META, holdoutJson.meta, 'HOLDOUT_META 应与 JSON meta 一致');

const devPillars = new Set(devRows.map(r => r.pillars));
const names = new Set(), pillars = new Set();
const tierCounts = {}, sexCounts = {};
for (let i = 0; i < HOLDOUT_CASES.length; i++) {
  const row = HOLDOUT_CASES[i];
  assert(Array.isArray(row) && row.length === 7, `第 ${i + 1} 例字段数应为 7`);
  const [name, source, cat, tier, sex, chartText, verdict] = row;
  assert(name && typeof name === 'string' && !names.has(name), `留出集名称重复或为空：${name}`);
  names.add(name);
  assert.strictEqual(source, '滴天髓阐微（留出集）');
  assert(/^留出·/.test(cat), `分类应以“留出·”开头：${cat}`);
  assert([1, 2, 3].includes(tier), `档位应为 1/2/3：${name}`);
  assert(['male', 'female'].includes(sex), `性别非法：${name}`);
  assert(verdict && verdict.length <= 120, `判词摘要应为不超过 120 字的非空文本：${name}`);
  const parts = String(chartText).trim().split(/\s+/);
  assert.strictEqual(parts.length, 4, `四柱格式应为 4 组干支：${name}`);
  assert(!pillars.has(chartText), `留出集四柱重复：${name} ${chartText}`);
  assert(!devPillars.has(chartText), `留出集与 474 例开发集四柱重叠：${name} ${chartText}`);
  pillars.add(chartText);
  tierCounts[tier] = (tierCounts[tier] || 0) + 1;
  sexCounts[sex] = (sexCounts[sex] || 0) + 1;

  // 四柱须同时满足干支阴阳、五虎遁、五鼠遁（engine.findTimeForChart 会对非法组合返回 found:false）
  const chart = {};
  ['year', 'month', 'day', 'hour'].forEach((k, idx) => { chart[k] = { gan: parts[idx][0], zhi: parts[idx][1] }; });
  assert.strictEqual(engine.findTimeForChart(chart, { preferYear: 2000 }).found, true, `四柱不合法：${name} ${chartText}`);

  // JS 摘要与 JSON 记录须逐项一致（判词允许为 JSON 全文的前缀截断）
  const j = holdoutJson.cases[i];
  assert.strictEqual(j.name, name);
  assert.strictEqual(`留出·${j.chap}`, cat);
  assert.strictEqual(`T${tier}`, j.tier);
  assert.strictEqual(j.sex, sex);
  assert.strictEqual(j.pillars, chartText);
  assert(verdict === j.verdict || j.verdict.startsWith(verdict), `第 ${i + 1} 例判词与 JSON 不一致`);
}

assert.strictEqual(tierCounts[1], HOLDOUT_META.tiers.T1, 'T1 数量与 meta 不一致');
assert.strictEqual(tierCounts[2], HOLDOUT_META.tiers.T2, 'T2 数量与 meta 不一致');
assert.strictEqual(tierCounts[3], HOLDOUT_META.tiers.T3, 'T3 数量与 meta 不一致');
assert.strictEqual(sexCounts.male, HOLDOUT_META.sex.male, '男性数量与 meta 不一致');
assert.strictEqual(sexCounts.female, HOLDOUT_META.sex.female, '女性数量与 meta 不一致');
console.log('holdout integrity passed: 120 例唯一 / 与开发集零重叠 / 四柱全合法 / 分档与 meta 一致');