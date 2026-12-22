const assert = require('assert');
const path = require('path');
const root = path.resolve(__dirname, '..');
const chartCore = require(path.join(root, 'src/core/chart.js'));
const scoreCore = require(path.join(root, 'src/core/score.js'));
const cal = require(path.join(root, 'src/core/calendar.js'));

// chart 模块
const p = chartCore.parsePillars('癸未 辛酉 乙酉 丁亥');
assert.strictEqual(p.day.gan, '乙');
assert.deepStrictEqual(chartCore.validatePillars('癸未 辛酉 乙酉 丁亥'), []);
assert(chartCore.validatePillars('甲子 乙丑 丙寅 丁卯').length > 0);
assert.throws(() => chartCore.parsePillars('癸未 辛酉 乙酉'));

// score 模块：影子分边界与不参与总分标记
const fake = {
  geju: { resolved_state: '成格无破', score: 20 },
  peihe: { detail: { xiang_eval: [], ji_eval: [] } },
  gejuDetail: { xiang_root_smashed: [], xiang_war: false, month_clashed: false, special_ge: false, main_xiang_stem: '甲', ge_root: 1 },
  s61: { score: 6 }, s62: { score: 8 }
};
const q = scoreCore.computeGeQualityShadow(fake.geju, fake.peihe, fake.gejuDetail, fake.s61, fake.s62, []);
assert.strictEqual(q.used_in_total, false);
assert(q.score >= 14 && q.score <= 20, `影子分越界：${q.score}`);
assert.deepStrictEqual(Object.keys(q.components).sort(), ['disease_load', 'purity', 'root', 'stability', 'structure']);
assert.strictEqual(scoreCore.computeGeQualityShadow({ score: null, resolved_state: '格局待定' }, {}, {}, {}, {}), null);
assert.strictEqual(scoreCore.GE_SCORE['真破格'], 0);

// calendar 模块
assert.strictEqual(cal.addDays('2026-03-01', 59), '2026-04-29');
assert.strictEqual(cal.eachDate('2026-03-01', '2026-04-29').length, 60);
assert.strictEqual(cal.daySampleDateTimes('2026-03-01').length, 13);
assert.strictEqual(cal.daySampleDateTimes('2026-03-01')[1].slice(11), '02:30');
console.log('core modules tests passed');
