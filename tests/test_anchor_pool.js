// 锚点验收集护栏：二次验收候选必须唯一、四柱合法、与开发集/120 例留出集零重叠。
// 本池只用于离线锚点复核，不参与开发集调参。
const assert = require('assert');
const path = require('path');
const root = path.resolve(__dirname, '..');
const pool = require(path.join(root, 'research/anchor_pool.json'));
const { CASES } = require(path.join(root, 'famous_bazi_check.js'));
const { HOLDOUT_CASES } = require(path.join(root, 'holdout_cases.js'));

const GAN = '甲乙丙丁戊己庚辛壬癸';
const ZHI = '子丑寅卯辰巳午未申酉戌亥';
const knownTags = new Set([
  'he_rescue', 'he_ban', 'ge_xiang_he', 'he_text_rescue', 'he_text_ban',
  'quality_disease', 'route_multi', 'xiang_hidden', 'xiang_visible',
]);

assert(pool.meta && typeof pool.meta.purpose === 'string', 'anchor_pool 缺少 meta.purpose');
assert(Array.isArray(pool.rows) && pool.rows.length > 0, 'anchor_pool.rows 不能为空');
assert.strictEqual(pool.summary.total, pool.rows.length, 'summary.total 与 rows 数量不一致');

const used = new Set([...CASES.map(c => c[5]), ...HOLDOUT_CASES.map(c => c[5])]);
const seen = new Set();

for (const row of pool.rows) {
  const parts = String(row.pillars || '').trim().split(/\s+/);
  assert.strictEqual(parts.length, 4, `四柱数量非法：${row.pillars}`);
  for (const x of parts) {
    assert.strictEqual(x.length, 2, `干支长度非法：${x}`);
    assert(GAN.includes(x[0]) && ZHI.includes(x[1]), `干支字符非法：${x}`);
    assert.strictEqual(GAN.indexOf(x[0]) % 2, ZHI.indexOf(x[1]) % 2, `阴阳不配：${x}`);
  }
  assert(!seen.has(row.pillars), `锚点池重复：${row.pillars}`);
  assert(!used.has(row.pillars), `锚点池与开发集/留出集重叠：${row.pillars}`);
  seen.add(row.pillars);

  assert(Number.isFinite(row.final) && row.final >= 0 && row.final <= 100, `综合分越界：${row.pillars}`);
  assert([null, 'T1', 'T2', 'T3'].includes(row.tier), `档位非法：${row.pillars} ${row.tier}`);
  assert(Array.isArray(row.tags), `tags 非法：${row.pillars}`);
  assert.strictEqual(row.review_status, 'pending', `review_status 应为待人工复核：${row.pillars}`);
  for (const tag of row.tags) assert(knownTags.has(tag), `未知标签：${tag}`);
}

for (const [tag, rows] of Object.entries(pool.groups)) {
  assert(knownTags.has(tag), `未知分组：${tag}`);
  const keys = new Set(rows.map(r => r.pillars));
  for (const key of keys) assert(seen.has(key), `分组 ${tag} 引用了不存在锚点：${key}`);
}

const tierCounts = pool.rows.reduce((acc, r) => {
  const k = r.tier || '未标';
  acc[k] = (acc[k] || 0) + 1;
  return acc;
}, {});
console.log(`anchor pool integrity passed: ${pool.rows.length} 例 / 档位 ${JSON.stringify(tierCounts)}`);
