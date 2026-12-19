/* 日期/时辰遍历辅助（UMD：供 Node 脚本、E2E、性能预算与后续模块共用） */
(function(root, factory){
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else { root.CTCore = root.CTCore || {}; root.CTCore.calendar = factory(); }
})(typeof self !== 'undefined' ? self : this, function(){
  'use strict';
  const pad2 = n => String(n).padStart(2, '0');
  function parseDateKey(s){
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) throw new Error('日期格式应为 YYYY-MM-DD：' + s);
    return { y: +m[1], m: +m[2], d: +m[3] };
  }
  function formatDateKey(y, m, d){ return `${y}-${pad2(m)}-${pad2(d)}`; }
  function addDays(dateStr, n){
    const p = parseDateKey(dateStr);
    const t = new Date(Date.UTC(p.y, p.m - 1, p.d + n));
    return formatDateKey(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  function eachDate(start, end, maxDays = 120){
    const out = [];
    let cur = start, guard = 0;
    while (cur <= end && guard < maxDays) { out.push(cur); cur = addDays(cur, 1); guard++; }
    return out;
  }
  function weekdayCN(dateStr){
    const p = parseDateKey(dateStr);
    return '周' + '日一二三四五六'[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()];
  }
  /** 13 时辰近似采样（早子 00:00 起，每两小时一段；UI 仍按真太阳时边界精算） */
  function daySampleDateTimes(dateStr, minutes = 30){
    return Array.from({ length: 13 }, (_, i) => {
      const hh = i === 0 ? 0 : (i === 12 ? 23 : (i - 1) * 2 + 2);
      return `${dateStr}T${pad2(hh)}:${pad2(minutes)}`;
    });
  }
  return { parseDateKey, formatDateKey, addDays, eachDate, weekdayCN, daySampleDateTimes };
});
