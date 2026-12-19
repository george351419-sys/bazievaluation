/* 八字基础常量与四柱解析（UMD：Node require / 浏览器 CTCore.chart） */
(function(root, factory){
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else { root.CTCore = root.CTCore || {}; root.CTCore.chart = factory(); }
})(typeof self !== 'undefined' ? self : this, function(){
  'use strict';
  const STEMS = Array.from('甲乙丙丁戊己庚辛壬癸');
  const BRANCHES = Array.from('子丑寅卯辰巳午未申酉戌亥');
  const ELEMENTS = ['木','火','土','金','水'];
  const STEM_EL = {甲:'木',乙:'木',丙:'火',丁:'火',戊:'土',己:'土',庚:'金',辛:'金',壬:'水',癸:'水'};
  const HIDDEN = {
    子:[['癸','本']], 丑:[['己','本'],['癸','中'],['辛','余']], 寅:[['甲','本'],['丙','中'],['戊','余']],
    卯:[['乙','本']], 辰:[['戊','本'],['乙','中'],['癸','余']], 巳:[['丙','本'],['戊','中'],['庚','余']],
    午:[['丁','本'],['己','中']], 未:[['己','本'],['丁','中'],['乙','余']], 申:[['庚','本'],['壬','中'],['戊','余']],
    酉:[['辛','本']], 戌:[['戊','本'],['辛','中'],['丁','余']], 亥:[['壬','本'],['甲','中']]
  };
  const PILLARS = ['year','month','day','hour'];
  const ROLE_CN = {year:'年柱', month:'月柱', day:'日柱', hour:'时柱'};

  /** 把 "癸未 辛酉 乙酉 丁亥" 解析为 {year:{gan,zhi},...}。 */
  function parsePillars(text){
    const parts = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length !== 4) throw new Error('四柱应为 4 组干支：' + text);
    const out = {};
    PILLARS.forEach((p, i) => {
      const s = parts[i];
      if (s.length !== 2 || !STEMS.includes(s[0]) || !BRANCHES.includes(s[1])) throw new Error('非法干支：' + s);
      out[p] = { gan: s[0], zhi: s[1] };
    });
    return out;
  }
  /** 校验四柱阴阳相配、五虎遁月干、五鼠遁时干；返回错误信息数组（空数组=合规）。 */
  function validatePillars(text){
    const p = typeof text === 'string' ? parsePillars(text) : text;
    const errors = [];
    for (const k of PILLARS) {
      if (STEMS.indexOf(p[k].gan) % 2 !== BRANCHES.indexOf(p[k].zhi) % 2) errors.push(`${ROLE_CN[k]}阴阳不配`);
    }
    const eM = ((STEMS.indexOf(p.year.gan) % 5) * 2 + 2 + (BRANCHES.indexOf(p.month.zhi) - 2 + 12) % 12) % 10;
    if (STEMS.indexOf(p.month.gan) !== eM) errors.push(`月干应为 ${STEMS[eM]}${p.month.zhi}`);
    const eH = ((STEMS.indexOf(p.day.gan) % 5) * 2 + BRANCHES.indexOf(p.hour.zhi)) % 10;
    const lateOk = BRANCHES.indexOf(p.hour.zhi) === 0 && STEMS.indexOf(p.hour.gan) === ((((STEMS.indexOf(p.day.gan) + 1) % 10) % 5) * 2) % 10;
    if (STEMS.indexOf(p.hour.gan) !== eH && !lateOk) errors.push(`时干应为 ${STEMS[eH]}${p.hour.zhi}`);
    return errors;
  }
  return { STEMS, BRANCHES, ELEMENTS, STEM_EL, HIDDEN, PILLARS, ROLE_CN, parsePillars, validatePillars };
});
