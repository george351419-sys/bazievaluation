// 内嵌数据与时间换算护栏（第 91 轮新增）：
// 节气表 1900–2101、农历月首表 1900–2100、调候表 121 条、城市经度表 392 条的结构完整性，
// 以及真太阳时时辰区间 ↔ 北京时间（分钟级）往返一致性。
const assert = require('assert');
const path = require('path');
const root = path.resolve(__dirname, '..');
const solarTerms = require(path.join(root, 'src/solar_terms.json'));
const lunarStarts = require(path.join(root, 'src/lunar_starts.json'));
const tiaohou = require(path.join(root, 'src/tiaohou.json'));
const cities = require(path.join(root, 'src/cities.json'));
const { createEngine } = require(path.join(root, 'src/engine.js'));
const eng = createEngine({ solarTerms, lunarStarts, tiaohou, cities });
const GAN = '甲乙丙丁戊己庚辛壬癸', ZHI = '子丑寅卯辰巳午未申酉戌亥';
const dayNum = (y, m, d) => Date.UTC(y, m - 1, d) / 86400000;

// 1) 节气表：1900–2101 共 202 年、每年 24 节气、无缺项、全局严格递增
assert.strictEqual(solarTerms.start, 1900);
assert.strictEqual(solarTerms.years.length, 202);
assert.deepStrictEqual(solarTerms.names, ['小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至']);
let termCount = 0, prev = -Infinity;
solarTerms.years.forEach((arr, i) => {
  assert.strictEqual(arr.length, 24, `${1900 + i} 年应有 24 节气`);
  arr.forEach(t => {
    assert(Number.isFinite(t), `${1900 + i} 年存在空节气时间`);
    assert(t > prev, `${1900 + i} 年节气时间应严格递增`);
    prev = t; termCount++;
  });
});
assert.strictEqual(termCount, 4848);

// 2) 农历月首表：1900 正月初一 → 2100 腊月，月长仅 29/30，闰月标记自洽
assert.strictEqual(lunarStarts.length, 2486);
assert.strictEqual(lunarStarts[0][0], dayNum(1900, 1, 31));
assert.strictEqual(lunarStarts[0][1], 1900); assert.strictEqual(lunarStarts[0][2], 1); assert(!lunarStarts[0][3]);
assert.strictEqual(lunarStarts[lunarStarts.length - 1][0], dayNum(2100, 12, 31));
let leaps = 0, newYears = 0;
for (let i = 0; i < lunarStarts.length; i++) {
  const c = lunarStarts[i];
  assert(c[2] >= 1 && c[2] <= 12, `农历月非法：${JSON.stringify(c)}`);
  if (i === 0) continue;
  const p = lunarStarts[i - 1], gap = c[0] - p[0];
  assert(gap === 29 || gap === 30, `农历月长应为 29/30：${JSON.stringify(c)} gap=${gap}`);
  if (c[3]) {
    leaps++;
    assert(c[1] === p[1] && c[2] === p[2] && !p[3], `闰月应为前月重名：${JSON.stringify(p)} → ${JSON.stringify(c)}`);
  } else {
    const ok = c[2] === p[2] + 1 || (p[2] === 12 && c[2] === 1 && c[1] === p[1] + 1);
    assert(ok, `农历月序不连续：${JSON.stringify(p)} → ${JSON.stringify(c)}`);
    if (c[2] === 1) {
      newYears++;
      const md = new Date(c[0] * 86400000).toISOString().slice(5, 10);
      assert(md >= '01-21' && md <= '02-21', `春节日期越界：${c[1]} ${md}`);
    }
  }
}
assert.strictEqual(leaps, 74);
assert.strictEqual(newYears, 200);

// 3) 调候表：121 条 = 10 日主 × 12 月支 120 组 + 乙酉分两段（段A/段B）
assert(Array.isArray(tiaohou) && tiaohou.length === 121);
const pairs = new Map();
tiaohou.forEach(e => {
  assert(GAN.includes(e.g) && ZHI.includes(e.z), `调候条目干支非法：${JSON.stringify(e).slice(0, 60)}`);
  assert(Array.isArray(e.gen) && e.gen.every(g => GAN.includes(g)), `${e.g}${e.z} gen 非法`);
  const hasSegs = Array.isArray(e.segs) && e.segs.length > 0;
  const hasCond = Array.isArray(e.cond) && e.cond.some(c => c.gans.length > 0);
  assert(e.gen.length >= 1 || hasSegs || hasCond, `${e.g}${e.z} 主用 gen、分段 segs、条件用神 cond 三者全空`);
  if (hasSegs) e.segs.forEach(sg => assert(Array.isArray(sg.gans) && sg.gans.length >= 1 && sg.gans.every(g => GAN.includes(g)), `${e.g}${e.z} segs 非法`));
  (e.cond || []).forEach(c => { assert(Array.isArray(c.gans) && c.gans.every(g => GAN.includes(g)), `${e.g}${e.z} cond 非法`); });
  assert(typeof e.quote === 'string' && e.quote.length >= 2, `${e.g}${e.z} 缺原文引句`);
  const k = e.g + e.z;
  pairs.set(k, (pairs.get(k) || 0) + 1);
});
assert.strictEqual(pairs.size, 120, '调候表应覆盖全部 120 组日主×月支');
for (const g of GAN) for (const z of ZHI) assert(pairs.has(g + z), `调候表缺 ${g}${z}`);
assert.strictEqual(pairs.get('乙酉'), 2, '乙酉应分 段A/段B 两条');
const by = tiaohou.filter(e => e.g === '乙' && e.z === '酉');
assert(by.some(e => e.seg && e.seg.startsWith('段A')) && by.some(e => e.seg && e.seg.startsWith('段B')), '乙酉缺少段A/段B 标注');
assert(tiaohou.filter(e => e.g === '乙' && e.z === '午')[0].segs.length === 2, '乙午应含上下半月两段');
assert(tiaohou.filter(e => e.g === '癸' && e.z === '辰')[0].segs.length === 2, '癸辰应含清明后/谷雨后两段');

// 4) 城市经度表：392 条 / 34 省级行政区 / 省+市不重复 / 经度在支持范围
assert.strictEqual(cities.length, 392);
assert.strictEqual(new Set(cities.map(c => c.p)).size, 34);
const citySeen = new Set();
cities.forEach(c => {
  assert(c.p && c.c && Number.isFinite(c.lon), `城市条目非法：${JSON.stringify(c)}`);
  const k = c.p + '|' + c.c;
  assert(!citySeen.has(k), `城市重复：${k}`);
  citySeen.add(k);
  assert(c.lon >= 73 && c.lon <= 136, `经度异常：${k} ${c.lon}`);
});
const spot = { '北京': 116.41, '上海': 121.47, '广州': 113.26, '乌鲁木齐': 87.62, '拉萨': 91.17, '哈尔滨': 126.54, '台州': 121.42, '三亚': 109.51 };
for (const [name, lon] of Object.entries(spot)) {
  const hit = cities.find(c => c.c === name);
  assert(hit, `城市表缺少 ${name}`);
  assert.strictEqual(hit.lon, lon, `${name} 经度应为 ${lon}`);
}

// 5) 真太阳时时辰区间 ↔ 北京时间往返一致（±1 分钟容差内），跨日窗口日期衔按实际换算
const pad2 = n => String(n).padStart(2, '0');
let roundTrips = 0, maxDiff = 0;
for (const lon of [60, 87.62, 104.07, 116.41, 121.42, 126.54, 150]) {
  for (const date of ['2024-01-15', '2024-02-11', '2024-06-21', '2024-11-03', '2024-12-21']) {
    for (let sm = 0; sm < 1440; sm += 60) {
      const em = Math.min(sm + 59, 1439);
      const w = eng.trueSolarWindowToCivil(date, sm, em, lon);
      assert(w.end_wall > w.start_wall, `窗口起止非法：${date} ${lon}`);
      const dur = (w.end_wall - w.start_wall) / 60;
      assert(dur >= 57 && dur <= 61, `1 小时时辰窗口换算后长度异常：${date} ${lon} ${dur} 分钟`);
      for (const [wall, expMin] of [[w.start_wall, sm], [w.end_wall, em]]) {
        const d = new Date(wall * 1000);
        const dt = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
        const r = eng.computeAll({ dateTime: dt, timeType: 'civil', longitude: lon, sex: 'male', parentBranches: [], errorMinutes: 0 });
        const m = r.time_info.true_solar_time.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/);
        assert(m, `true_solar_time 格式异常：${r.time_info.true_solar_time}`);
        const got = Date.UTC(+m[1], +m[2] - 1, +m[3]) / 60000 + (+m[4] * 60 + +m[5]);
        const exp = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 60000 + expMin;
        const diff = Math.abs(got - exp);
        assert(diff <= 1, `往返误差超过 1 分钟：${date} ${lon} 第 ${expMin} 分 → ${r.time_info.true_solar_time}（差 ${diff} 分）`);
        if (diff > maxDiff) maxDiff = diff;
        roundTrips++;
      }
    }
  }
}
assert.strictEqual(roundTrips, 1680);
// 非法入参拒绝
assert.throws(() => eng.trueSolarWindowToCivil('2024-01-01', 0, 60, 50), /经度/);
assert.throws(() => eng.trueSolarWindowToCivil('2024-01-01', 0, 60, 151), /经度/);
assert.throws(() => eng.trueSolarWindowToCivil('2024/01/01', 0, 60, 120), /日期格式/);

console.log(`data integrity passed: 节气 ${termCount} / 农历月 ${lunarStarts.length}（闰 ${leaps}）/ 调候 ${tiaohou.length} / 城市 ${cities.length} / 真太阳时往返 ${roundTrips} 次（最大偏差 ${maxDiff} 分钟）`);