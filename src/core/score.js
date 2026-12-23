/* 计分通用工具 + 第 98 轮成格质量结构（UMD：Node require / 浏览器 CTCore.score） */
(function(root, factory){
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else { root.CTCore = root.CTCore || {}; root.CTCore.score = factory(); }
})(typeof self !== 'undefined' ? self : this, function(){
  'use strict';
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
  const GE_SCORE = { '成格无破': 20, '成中有败': 14, '败中有救·救应有效': 13, '败中有救·救应部分': 9, '真破格': 0 };
  const GE_QUALITY_BASE = { '成格无破': 14, '成中有败': 10, '败中有救·救应有效': 10, '败中有救·救应部分': 6, '真破格': 0 };
  const GE_QUALITY_SPAN = { '成格无破': 6, '成中有败': 4, '败中有救·救应有效': 3, '败中有救·救应部分': 3, '真破格': 0 };

  /**
   * 第 98 轮：成格质量连续影子评分（只做诊断，不进入正式总分）。
   * 成格无破 14–20 / 成中有败 10–14 / 败中有救·救应有效 10–13 / 败中有救·救应部分 6–9 / 真破格 0；
   * 连续质量比 = 根气 35% + 清纯度 25% + 结构病神 15% + 稳定性 15% + 未消解病药 10%。
   */
  function computeGeQualityShadow(geju, peihe, gejuDetail, s61, s62, events) {
    if (!geju || geju.score == null) return null;
    const state = geju.resolved_state;
    const base = GE_QUALITY_BASE[state] ?? 0, span = GE_QUALITY_SPAN[state] ?? 0;
    const pd = (peihe && peihe.detail) || {};
    const safeRoot = (v, fallback = 0) => Number.isFinite(Number(v)) ? Number(v) : fallback;
    let root = 0;
    if (gejuDetail && gejuDetail.special_ge) {
      root = safeRoot(gejuDetail.ge_root, 0);
    } else {
      const ms = gejuDetail && gejuDetail.main_xiang_stem;
      const xe = (pd.xiang_eval || []).find(x => x.stem === ms);
      root = safeRoot((xe && xe.root != null) ? xe.root : ((gejuDetail && gejuDetail.ge_root) || 0), 0);
    }
    const rootScore = clamp(root / 0.6, 0, 1);

    let threatPenalty = 0;
    const visJi = ((pd.ji_eval || []).filter(e => e.visible));
    for (const e of visJi) {
      const rs = e.rescue_state || (e.rescued === true ? 'effective' : (e.rescued === false ? 'partial' : 'none'));
      const w = e.strong ? 1.15 : 1;
      if (rs === 'effective') threatPenalty += 0.15 * w;
      else if (rs === 'partial') threatPenalty += 0.45 * w;
      else threatPenalty += 0.8 * w;
    }
    const purity = clamp(1 - threatPenalty, 0, 1);

    const numericScore = (x, max) => {
      const v = x && typeof x.score === 'number' && Number.isFinite(x.score) ? x.score : null;
      return v == null ? 0.5 : clamp(v / max, 0, 1);
    };
    const q61 = numericScore(s61, 6);
    const q62 = numericScore(s62, 8);
    const structure = clamp(0.5 * q61 + 0.5 * q62, 0, 1);

    let stability = 1;
    const smash = gejuDetail && gejuDetail.xiang_root_smashed;
    if ((Array.isArray(smash) && smash.length) || smash === true) stability -= 0.5;
    if (gejuDetail && gejuDetail.xiang_war) stability -= 0.3;
    if (gejuDetail && gejuDetail.month_clashed) stability -= 0.1;
    stability = clamp(stability, 0, 1);

    const sevWeight = { severe: 1, moderate: 0.6, mild: 0.2, mitigated: 0, unknown: 0 };
    const unresolved = Array.isArray(events) ? events.filter(e => !e.resolved && e.direction !== 'positive') : [];
    const diseaseRaw = unresolved.reduce((sum, e) => sum + (sevWeight[e.effective_severity] ?? 0.2), 0);
    const diseaseLoad = clamp(diseaseRaw / 3, 0, 1);

    const ratio = clamp(0.35 * rootScore + 0.25 * purity + 0.15 * structure + 0.15 * stability + 0.10 * diseaseLoad, 0, 1);
    const score = round(base + span * ratio, 1);
    return {
      score,
      state_base: base,
      state_span: span,
      ratio: round(ratio, 3),
      components: { root: round(rootScore, 3), purity: round(purity, 3), structure: round(structure, 3), stability: round(stability, 3), disease_load: round(diseaseLoad, 3) },
      source_root: round(root, 4),
      unresolved_disease_events: unresolved.length,
      used_in_total: false,
      note: '成格质量连续影子分（14–20 为成格无破区间）；只作诊断字段，不参与正式总分。'
    };
  }
  return { clamp, round, GE_SCORE, GE_QUALITY_BASE, GE_QUALITY_SPAN, computeGeQualityShadow };
});
