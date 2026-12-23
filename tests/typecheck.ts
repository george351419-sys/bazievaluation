/**
 * 编译期类型契约用例：只做类型检查（tsc --noEmit），不参与运行。
 * 覆盖 engine.d.ts 的公开导出、默认导出、核心入参/返回值、三轨分、影子分与喜用结构。
 */
import engineDefault, {
  createEngine,
  xiyong,
  findXiyong,
  constants,
  type Engine,
  type EngineData,
  type ComputeInput,
  type ComputeResult,
  type Scores,
  type ScoreTracks,
  type GeQualityShadow,
  type ChartFourPillars,
  type FindTimeOptions,
  type FindTimeResult,
  type XiyongDirectionResult,
  type XiyongModule,
  type SchoolPreference,
  type YonghenRecord,
  type R12Damage,
  type R12LuckCoupling,
  type R12CoreRoot,
} from '../src/engine';

const school: SchoolPreference = 'tiaohou';
const data = {
  solarTerms: { names: [], years: [], start: 1900 },
  lunarStarts: {},
  tiaohou: {},
  cities: {},
} satisfies EngineData;
const engine: Engine = createEngine(data);
const input: ComputeInput = {
  dateTime: '2026-03-01T12:00',
  timeType: 'civil',
  longitude: 116.41,
  sex: 'male',
  parentBranches: [],
  errorMinutes: 30,
  schoolPreference: school,
};
const result: ComputeResult = engine.computeAll(input);
const scores: Scores = result.scores;
const tracks: ScoreTracks = scores.tracks;
const mingjuLow: number = tracks.mingju_quality_low;
const zeri: number = tracks.zeri_score;
const shadow: GeQualityShadow | null = scores.ge_quality_shadow;
if (shadow) {
  const total: number = shadow.components.root + shadow.components.purity + shadow.components.structure + shadow.components.stability;
  const neverFormal: false = shadow.used_in_total;
  void total;
  void neverFormal;
}
const chart: ChartFourPillars = {
  year: { gan: '甲', zhi: '辰' },
  month: { gan: '甲', zhi: '戌' },
  day: { gan: '丁', zhi: '酉' },
  hour: { gan: '庚', zhi: '戌' },
};
const options: FindTimeOptions = { preferYear: 2000 };
const found: FindTimeResult = engine.findTimeForChart(chart, options);
if (found.found && found.matches) {
  const firstYear: number = found.matches[0].year;
  void firstYear;
}
const direction: XiyongDirectionResult = engine.findXiyongFromResult(result);
const direction2: XiyongDirectionResult = engine.findXiyong(result, {});
const xiyongModule: XiyongModule = xiyong;
const direction3: XiyongDirectionResult = xiyongModule.findXiyong(result);
const direction4: XiyongDirectionResult = findXiyong(result);
const favored: string[] = direction.favored.concat(direction.secondary, direction.disliked);
const stem: string = constants.STEMS[0];
const engineDefaultCheck: Engine = engineDefault.createEngine(data);
const defaultDirection: XiyongDirectionResult = engineDefault.findXiyong(result);
const yhRecords: YonghenRecord[] = (result.yonghen_diagnosis && result.yonghen_diagnosis.fuyi) || [];
const yhRank = (result.yonghen_diagnosis && result.yonghen_diagnosis.geju_quality_rank) || [];
if (yhRank.length) {
  const rankWx: string = yhRank[0].wuxing;
  const rankVisible: boolean = yhRank[0].best_visible;
  void [rankWx, rankVisible];
}
if (yhRecords.length) {
  const dmg: R12Damage = yhRecords[0].damage;
  const luck: R12LuckCoupling = yhRecords[0].luck_coupling;
  const ctrlStem: string | null = dmg.controller_stem;
  const lvl: 'strong' | 'moderate' | 'light' | 'none' = dmg.damage_level;
  const pts: number = dmg.damage_points;
  const clashMit: boolean = dmg.root_clash_mitigated;
  const clashLabel: string | null = dmg.root_clash_mitigation;
  const evtRole: 'day' | 'ge' | 'xiang' | 'ji' | 'other' | null = dmg.he_role;
  const core: R12CoreRoot | null = dmg.core_root;
  const harm: boolean = dmg.branch_harm;
  const partners: string[] = dmg.branch_harm_partners;
  const positive: boolean = luck.positive;
  void [ctrlStem, lvl, pts, clashMit, clashLabel, evtRole, core, harm, partners, positive];
}
void [mingjuLow, zeri, found, direction2, direction3, direction4, favored, stem, engineDefaultCheck, defaultDirection, yhRecords];