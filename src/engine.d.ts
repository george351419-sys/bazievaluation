/**
 * BaziEvaluation 引擎类型声明（手写，零依赖；与 src/engine.js 公共 API 对齐）。
 * 说明：规则引擎返回的明细字段非常丰富，核心结构强类型，其余扩展字段以 [key: string] 保留。
 */

export type Sex = 'male' | 'female';
export type SchoolPreference = 'balanced' | 'tiaohou' | 'geju' | 'fuyi';
export type HeavenlyStem = string;
export type EarthlyBranch = string;

export interface Pillar { gan: HeavenlyStem; zhi: EarthlyBranch }
export interface ChartOverride { year: Pillar; month: Pillar; day: Pillar; hour: Pillar }
export interface Chart extends ChartOverride { dayMaster?: string }

export interface EngineData {
  solarTerms: { names: string[]; years: (number | null)[][]; start: number };
  lunarStarts: unknown;
  tiaohou: unknown;
  cities: unknown;
}

export interface ComputeInput {
  /** ISO 本地日期时间，如 "2026-03-01T12:00" 或 "2026-03-01 12:00" */
  dateTime: string;
  /** 默认 civil（北京时间/民用时）；true_solar（兼容别名 trueSolar）表示输入本身为真太阳时 */
  timeType?: 'civil' | 'true_solar' | 'trueSolar' | string;
  /** 经度，东经为正 */
  longitude?: number;
  latitude?: number;
  sex: Sex;
  /** 父母属相分支，用于神煞/父母信息；可为空数组 */
  parentBranches?: string[];
  /** 出生时间误差（分钟），用于时辰边界提示 */
  errorMinutes?: number;
  /** 直接指定四柱（古籍命例/测试常用），绕过时间排盘 */
  chartOverride?: ChartOverride;
  /** 三派喜用排序偏好：默认 balanced 保持基线不变 */
  schoolPreference?: SchoolPreference;
  samePillarPolicy?: 'allow' | 'forbid' | string;
  preferYear?: number;
  [key: string]: unknown;
}

export interface GeQualityShadow {
  /** 连续影子分：成格无破 14–20 / 成中有败 10–14 / 败中有救·救应有效 10–13 / 败中有救·救应部分 6–9 / 真破格 0 */
  score: number;
  state_base: number;
  state_span: number;
  ratio: number;
  components: { root: number; purity: number; structure: number; stability: number; disease_load: number };
  source_root: number;
  unresolved_disease_events?: number;
  used_in_total: false;
  note: string;
}

export type R12PillarKey = 'year' | 'month' | 'day' | 'hour';

export interface R12HeEvent {
  he_partner: HeavenlyStem;
  he_partner_pillar: R12PillarKey;
  he_source_pillar: R12PillarKey;
  /** 合伴在格局中的角色：日主/格神/相神/忌神/他干（UI 文案映射为中文） */
  he_role: 'day' | 'ge' | 'xiang' | 'ji' | 'other';
  he_bound: boolean;
  he_rescue_ji: boolean;
  he_hua: boolean;
  /** 两干柱位差：1=紧邻（中等1.0），2=隔一位（轻微0.5）；隔两位不入事件 */
  he_distance: 1 | 2;
  he_spacing: '紧邻' | '隔一位';
  /** 本项牵绊扣分：紧邻 1.0，隔一位 0.5，合去忌神/合化等例外 0 */
  he_points: number;
}

export interface R12CoreRoot {
  pillar: R12PillarKey;
  branch: string;
  hidden_stem: HeavenlyStem;
  hidden_level: '本' | '中' | '余';
  same_polarity: boolean;
  weight: number;
}

export interface R12Damage {
  controller: string | null;
  /** 可见克神取根气最高干；非调候候选无可见克神时为 null；调候无可见克神时回填代表干 */
  controller_stem: HeavenlyStem | null;
  controller_visible: boolean;
  controller_root: number;
  controller_threat: boolean;
  he_partner: HeavenlyStem | null;
  he_partner_pillar: R12PillarKey | null;
  he_source_pillar: R12PillarKey | null;
  he_role: 'day' | 'ge' | 'xiang' | 'ji' | 'other' | null;
  he_bound: boolean;
  he_rescue_ji: boolean;
  he_hua: boolean;
  he_events: R12HeEvent[];
  smashed: boolean;
  root_clashed: boolean;
  /** 核心根逢冲时，核心根自身或其冲方参与六合/三合/三会/半三合 → true（冲损减半为0.5） */
  root_clash_mitigated: boolean;
  /** 触发减半的合局标签，如「寅午半三合火」；未减半为 null */
  root_clash_mitigation: string | null;
  branch_bound: boolean;
  branch_he_type: '六合' | '三合' | '三会' | null;
  branch_he_branches: string[];
  /** 核心根所在支与其他柱支成六害（如丑午相害） */
  branch_harm: boolean;
  branch_harm_partners: string[];
  /** 多根时的核心根：受损判定只看这一条；无根或原局未见为 null */
  core_root: R12CoreRoot | null;
  rescue_effective: boolean;
  rescue_scope: 'none' | 'stem' | 'branch' | null;
  stem_distance: number | null;
  stem_distance_factor: number;
  distance_neutralized: boolean;
  bridge_el: string | null;
  bridge_stems: { stem: HeavenlyStem; pillar: R12PillarKey; root: number }[];
  rescue_by_role: boolean;
  bridge_neutralized: boolean;
  /** 受损分项累加值（0/0.5/1/1.5，封顶1.5）：0 无、0.5 轻微、1.0 中等、1.5 严重 */
  damage_points: number;
  damage_level: 'strong' | 'moderate' | 'light' | 'none';
  flags: string[];
}

export interface R12LuckCoupling {
  status: 'absent' | 'unknown' | 'no_luck_signal' | 'natal_root_luck_absent' | 'luck_floating'
    | 'natal_root_luck_transparent' | 'natal_root_luck_root'
    | 'natal_visible_luck_root' | 'natal_visible_luck_transparent' | 'luck_root_supplied';
  luck_gan_hits: number;
  luck_zhi_hits: number;
  positive: boolean;
  age_weight: number;
  /** 命中的大运步中是否有落在 20–50 岁窗口；luck/steps 未知时缺省 */
  in_age_window?: boolean;
}

export interface YonghenRecord {
  stem: HeavenlyStem;
  element: string;
  ten_god: string;
  visible: boolean;
  hidden: boolean;
  absent: boolean;
  root: number;
  root_tier: 'strong' | 'mid_high' | 'mid' | 'weak' | 'none';
  pillar: 'year' | 'month' | 'day' | 'hour' | null;
  visible_pillars: Array<'year' | 'month' | 'day' | 'hour'>;
  root_evidence: Array<Record<string, unknown>>;
  direction_support: string[];
  qualified_support: string[];
  raw_support?: string[];
  direction_roles: Record<string, number>;
  against_fuyi: boolean;
  legacy_ref: Record<string, unknown> | null;
  role: 'geju_xiang' | 'tiaohou' | 'fuyi';
  /** 位置判定依据：透干看天干柱位与格神天干柱位；藏支看候选同阴阳核心根位与格神同阴阳核心根位 */
  position_basis: 'visible' | 'root' | null;
  /** 本记录用于位置判定的候选柱位（藏支取同阴阳核心根柱） */
  position_pillar: 'year' | 'month' | 'day' | 'hour' | null;
  /** 本记录实际采用的锚点柱位（透干为格神天干柱；藏支为格神同阴阳核心根柱） */
  position_anchor_pillar: 'year' | 'month' | 'day' | 'hour' | null;
  /** 位置显示补充说明（如主相神沿用格局详情贴邻结论、藏月仅月干相神算贴邻、日主无根以日支兜底）；无则 null */
  position_note: string | null;
  /** 锚点类别：相神透干/格神天干、相神藏支/格神核心根；扶抑/调候透干锚日干，藏支锚日主核心根或日支兜底 */
  position_anchor_kind: 'ge_stem' | 'ge_root' | 'day_stem' | 'day_root' | 'day_branch_fallback' | null;
  position_anchor_role: string | null;
  position_anchor_stem: string | null;
  adjacent_to_anchor: boolean;
  adjacent_pillar: 'year' | 'month' | 'day' | 'hour' | null;
  damage: R12Damage;
  luck_coupling: R12LuckCoupling;
  /** 同档根气加成：使用已含异阴阳×0.80折减的根气值，超出当前档门槛的部分（不再另乘阴阳系数） */
  root_strength_bonus: number;
  quality_score: number;
}

/** R12 相神按五行分组后的诊断质量排序；仅正格当前有效支持，外格为空数组 */
export interface R12QualityRankGroup {
  wuxing: string;
  quality_score: number;
  stems: HeavenlyStem[];
  records: YonghenRecord[];
  best_stem: HeavenlyStem;
  best_ten_god: string;
  /** 组内最高分记录是否透干（用于标注「藏支」） */
  best_visible: boolean;
  visible_any: boolean;
  hidden_any: boolean;
}

export interface YonghenDiagnosis {
  version: string;
  used_in_total: false;
  anchor: { pillar: string | null; role: string | null; stem: string | null };
  /** 格神自身的同阴阳核心根（相神组藏支位置锚点）；格神无同阴阳根时为 null */
  ge_root_anchor: R12CoreRoot | null;
  /** 日主自身核心根（扶抑/调候藏支位置锚点）；日主完全无根时为 null，下游以日支柱位兜底 */
  day_root_anchor: R12CoreRoot | null;
  /** R12 有效格局相神按诊断质量分组排序；外格/无有效候选为空数组 */
  geju_quality_rank: R12QualityRankGroup[];
  consistency_score: number;
  aligned_elements: string[];
  two_way: Record<string, string[]>;
  direction_conflicts: Array<Record<string, unknown>>;
  geju_xiang: YonghenRecord[];
  tiaohou_records: YonghenRecord[];
  fuyi: YonghenRecord[];
  redundancy: Record<string, unknown>;
  ownership: Record<string, string>;
  luck_positive_ratio: number;
  shadow_score: number;
  note: string;
}

export interface XiangCooperationShadow {
  /** 相神配合影子分（0–10），仅诊断，不进入正式总分 */
  score: number;
  visible: boolean;
  root: number;
  adjacent_to_ge: boolean | null;
  smashed: boolean;
  war: boolean;
  used_in_total: false;
  basis: string;
}

export interface AltTrack {
  /** R10 影子双轨开关；正式总分仍走 legacy 口径 */
  enabled: boolean;
  /** 相神 0–10 影子分 */
  xiang_10: number | null;
  /** 从 legacy 4.2 移入格局成败的格局核心 A 分（0–4） */
  geju_core_moved: number | null;
  /** 从 legacy 4.2 移入格局成败的忌神状态 C 分（0–2） */
  ji_state_moved: number | null;
  /** 忌神状态折到 0–4 的影子分 */
  ji_state_moved_scaled?: number | null;
  /** 完整度 D 分（0–2） */
  completeness: number;
  /** 影子口径格局成败分（0–20） */
  alt_geju_score: number | null;
  /** 影子口径格局配合分（相神 0–10 + 完整度） */
  alt_peihe_score: number | null;
  used_in_total: false;
  note: string;
}

export interface RouteDiagnosis {
  weak_side: boolean;
  chosen_route: string;
  visible_xiang: HeavenlyStem[];
  hidden_xiang: HeavenlyStem[];
  inactive_routes: { route: string; expected_xiang: string[] }[];
  reason: string;
}

export interface HeDirectionEntry {
  pair: [HeavenlyStem, HeavenlyStem];
  pillars: ['year' | 'month' | 'hour', 'year' | 'month' | 'hour'];
  distance: number;
  a: { stem: HeavenlyStem; ji: boolean; xiang: boolean; ge: boolean; savior: boolean; root: number };
  b: { stem: HeavenlyStem; ji: boolean; xiang: boolean; ge: boolean; savior: boolean; root: number };
  rescue_ji: boolean;
  ban_xiang: boolean;
  rooted: boolean;
  direction: 'rescue_ji' | 'ban_xiang' | 'ge_xiang_he' | 'neutral_he';
}

export interface GeJuDetail {
  ge_pillar?: 'year' | 'month' | 'day' | 'hour' | null;
  ge_pillar_role?: string;
  xiang_pillar?: 'year' | 'month' | 'day' | 'hour' | null;
  xiang_adjacent_to_ge?: boolean | null;
  xiang_adjacency_reason?: string;
  pattern_name?: string | null;
  xiang_cooperation_shadow?: XiangCooperationShadow | null;
  route_diagnosis?: RouteDiagnosis | null;
  he_direction?: HeDirectionEntry[];
  [key: string]: unknown;
}

export interface ScoreTracks {
  /** 命局质量分（否决后，不含神煞与择日） */
  mingju_quality_low: number;
  mingju_quality_high: number;
  /** 择日 B1–B7 独立记账分 */
  zeri_score: number;
  /** 综合分（择时排序口径：命局 + 神煞 + 择日） */
  comprehensive_low: number;
  comprehensive_high: number;
  /** 八字单盘展示口径：命局质量 + 神煞，不含择日 B1–B7 */
  natal_low: number;
  natal_high: number;
  note: string;
}

export interface R12StructureBreakdown {
  state: number | null;
  core: number;
  ji: number;
  completeness: number;
  fit: number;
  raw: { state: number | null; A: number; C: number; D: number; fit_a: number };
}

export interface R12Synergy {
  xiang: number;
  fuyi: number;
  fuyi_diagnosis: number;
  tiaohou: number;
  daymaster_carry: number;
}

export interface R12Track {
  enabled: boolean;
  used_in_total: boolean;
  source: 'yonghen_diagnosis';
  parts: Record<'4.1' | '4.2' | '4.3' | '4.4', number | null>;
  core_total: number;
  structure: R12StructureBreakdown;
  synergy: R12Synergy;
  best: { xiang: number; tiaohou: number; fuyi: number; fuyi_diagnosis: number };
  consistency_score: number;
  aligned_count: number;
  luck_positive_ratio: number;
  raw_low: number;
  raw_high: number;
  post_low: number;
  post_high: number;
  mingju_low: number;
  mingju_high: number;
  comprehensive_low: number;
  comprehensive_high: number;
  /** 八字单盘展示口径：命局质量 + 神煞，不含择日 B1–B7 */
  natal_low: number;
  natal_high: number;
  note: string;
}

export interface Scores {
  core_total: number;
  core_parts: Record<'4.1' | '4.2' | '4.3' | '4.4', number>;
  alt_core_total: number;
  alt_core_parts: Record<'4.1' | '4.2' | '4.3' | '4.4', number>;
  alt_track: AltTrack | null;
  r12_core_total: number;
  r12_core_parts: Record<'4.1' | '4.2' | '4.3' | '4.4', number | null>;
  r12_track: R12Track | null;
  luck_total: number;
  supplement_total: number;
  supplement_parts: Record<'6.1' | '6.2' | '6.3', number>;
  raw_quality_low: number;
  raw_quality_high: number;
  post_veto_low: number;
  post_veto_high: number;
  final_low: number;
  final_high: number;
  natal_low: number;
  natal_high: number;
  single_score_display_eligible: boolean;
  research_comparison_eligible: boolean;
  tracks: ScoreTracks;
  ge_quality_shadow: GeQualityShadow | null;
  yonghen_diagnosis: YonghenDiagnosis | null;
  zeri: Record<string, unknown>;
  shensha_total: number;
  flow_bonus: number;
  [key: string]: unknown;
}

export interface ComputeResult {
  schema: string;
  engine: string;
  chart: Chart;
  chartText: string;
  time_info: Record<string, unknown>;
  bazi_core: {
    tag: string;
    day_root: number;
    main_ge_name: string;
    geju_status: string;
    favored: string[];
    disliked: string[];
    [key: string]: unknown;
  };
  bazi_detail: Record<string, unknown>;
  strength_detail: Record<string, unknown>;
  geju_detail: GeJuDetail & { resolved_state?: string; score?: number | null };
  favored_detail: Record<string, unknown>;
  bingyao_detail: Record<string, unknown>;
  four: Record<string, unknown>;
  six: Record<string, unknown>;
  ge_quality_shadow: GeQualityShadow | null;
  yonghen_diagnosis: YonghenDiagnosis | null;
  r12_track: R12Track | null;
  events: unknown[];
  special_rules: unknown;
  veto: { overall: string; [key: string]: unknown };
  luck: Record<string, unknown>;
  zeri: Record<string, unknown>;
  shensha: Record<string, unknown>;
  scores: Scores;
  unknown_parts: unknown[];
  flags: Record<string, unknown>;
  explain: unknown;
  [key: string]: unknown;
}

export interface ChartFourPillars { year: Pillar; month: Pillar; day: Pillar; hour: Pillar }
export interface FindTimeOptions {
  /** 多个匹配年份时的首选年份，默认 2000 */
  preferYear?: number;
  [key: string]: unknown;
}
export interface FindTimeResult {
  found: boolean;
  error?: string;
  date?: string;
  sample?: string;
  dateTime?: string;
  weekday?: string;
  year?: number;
  key?: string;
  candidate_count?: number;
  approximate?: boolean;
  matches?: Array<{ date: string; sample: string; key?: string; year: number; weekday: string }>;
  note?: string;
  [key: string]: unknown;
}

/** 三派喜用方向融合结果（findXiyong / findXiyongFromResult / fuseXiyongDirections 共用） */
export interface XiyongDirectionResult {
  version: string;
  season: string;
  winter_summer: unknown;
  balanced: boolean;
  school_preference: SchoolPreference;
  priority: unknown;
  dims: { geju: string[]; tiaohou: string[]; fuyi: string[] };
  favored: string[];
  secondary: string[];
  disliked: string[];
  caution_all: string[];
  candidates: Array<Record<string, unknown>>;
  special_ge: boolean;
  note: string;
  [key: string]: unknown;
}

export interface Engine {
  computeAll(input: ComputeInput): ComputeResult;
  /** 由四柱反查 1901–2099 年内的代表公历时刻；options.preferYear 默认 2000 */
  findTimeForChart(targetChart: ChartFourPillars, options?: FindTimeOptions): FindTimeResult;
  analyzeControlRescue(...args: unknown[]): unknown;
  trueSolarWindowToCivil(...args: unknown[]): unknown;
  findXiyong(input: ComputeResult | Record<string, unknown>, opts?: Record<string, unknown>): XiyongDirectionResult;
  findXiyongFromResult(result: ComputeResult, opts?: Record<string, unknown>): XiyongDirectionResult;
  xiyong: XiyongModule;
  constants: {
    STEMS: string[];
    BRANCHES: string[];
    ELEMENTS: string[];
    STEM_EL: Record<string, string>;
    BRANCH_EL: Record<string, string>;
    HIDDEN: Record<string, [string, string][]>;
    PILLARS: string[];
  };
  fmtWall(...args: unknown[]): unknown;
  parseInputLocal(...args: unknown[]): unknown;
}

export interface XiyongModule {
  version: string;
  fuseXiyongDirections(input: Record<string, unknown>): XiyongDirectionResult;
  findXiyong(input: ComputeResult | Record<string, unknown>, opts?: Record<string, unknown>): XiyongDirectionResult;
  findXiyongFromResult(result: ComputeResult, opts?: Record<string, unknown>): XiyongDirectionResult;
  [key: string]: unknown;
}

export function createEngine(data: EngineData): Engine;
export const xiyong: XiyongModule;
export function findXiyong(input: ComputeResult | Record<string, unknown>, opts?: Record<string, unknown>): XiyongDirectionResult;
export const constants: Engine['constants'];
declare const _default: {
  createEngine: typeof createEngine;
  xiyong: typeof xiyong;
  findXiyong: typeof findXiyong;
  constants: typeof constants;
};
export default _default;
