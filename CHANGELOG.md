# Changelog

遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与语义化版本。

## [Unreleased]

### Added
- R10 双轨影子口径：`scores.alt_track` 与 `scores.alt_core_parts` / `alt_core_total` 只作离线诊断；普通正格输出相神 0–10 影子分、格局核心 A 与忌神状态 C 影子迁移，外格仅保留相神 0–10 影子分。`used_in_total:false`，正式 `final_low/final_high` 仍走 legacy 4.1/4.2。
- R11 背离诊断层：`geju_detail.route_diagnosis` 记录身弱侧加取、透干/藏支相神与未激活路线；`geju_detail.he_direction` 区分合去忌神、合绊相神、格相逢合与中性逢合，并记录隔位距离、根气与救神入局。
- 成格质量影子分新增 `components.disease_load` 与 `unresolved_disease_events`：按未消解 severe/moderate/mild 事件折算病药负载，仍不并入正式总分。
- 新增 R12 用神透藏 / 方向一致 / 岁运耦合影子诊断：`yonghen_diagnosis` 分别汇总格局相神、调候首用/次用、纯扶抑喜用的透藏、根气档位、方向交集、受损合绊与大运耦合；输出 `redundancy` 重复记账标记与建议分项职责，`used_in_total:false`，正式总分链路不变。
- R12 双轨候选轨道：`scores.r12_track` / `scores.r12_core_parts` / `r12_core_total` 将格局核心、忌神、完整度、格局适配并入 20 分格局成败；相神、扶抑、调候协同各折算为 10 分；默认 `used_in_total:false`，`final_low/final_high` 不替换，便于离线对照与回退。
- 新增前端双算法选择器：默认启用「现行基线（经典子平）」（`legacy`，现行 4.1/4.2/4.3/4.4 正式规则），可切换「综合候选（R12 协同）」（`r12`，格局成败并入核心/忌神/完整度/适配，相神 / 扶抑 / 调候协同各 10 分的候选轨道）；选择器位于择时与单盘评分表单底部，两个入口双向同步，候选对象同时保存 legacy 与 R12 分数，对比卡片保留经典基线综合分对照，导出 JSON 记录 `algorithm` 与 `algorithm_label`。
- 类型声明补充相神配合影子分、R10 双轨、路线诊断、合绊方向、病药负载与 R12 用神诊断字段；引擎测试覆盖成局名称、贴邻判定、影子分边界与 `used_in_total:false`。
- 新增 `research/r12_trial.js` 与《R12影子诊断离线试算报告.md》：按 474 例开发集、120 例留出集复核 R12 各影子特征的 AUC、分档位均值与假低/假高背离表现；结论为影子总分暂不并入正式总分。
- 新增 `research/r13_false_high_trial.js` 与《R13假高鉴别器离线试算报告.md》：复核病药负载、忌神透藏根气、未消解事件、合绊方向、格局状态桶与分项分数对 T3 假高样本的区分度；当前无信号通过正式合并门槛。
- 新增 `research/build_anchor_pool.js` 与 `research/anchor_pool.json`：从《滴天髓阐微》剩余合法候选抽取 164 例二次锚点池，按合绊方向、病药质量、正格路线、相神透藏分组；与 474 例开发集、120 例留出集零重叠，并补入锚点池完整性测试。

### Changed
- 正式 `4.1/4.2/4.3/4.4` 分值、权重与总分链路保持不变；相神提权、粗粒度成格降档、合绊惩罚均未通过留出集护栏，本轮只保留离线诊断影子分与背离归因字段。

## [1.0.0] - 2026-12-19

### Added
- 纯前端八字评分与剖腹产择时引擎（`src/engine.js` + `src/xiyong.js` + `src/ui.html`），单文件构建产物 `index.html`。
- 474 例古籍命例回归集（《滴天髓阐微》《子平真诠》《神峰通考》《三命通会》《千里命稿》），T1/T2/T3 分档与假高/假低背离监控。
- **三轨评估口径**：`scores.tracks.mingju_quality_low/high`（命局质量分，不含神煞与择日）、`zeri_score`、`comprehensive_low/high`（命局 + 神煞 + 择日）。
- **120 例独立留出集**（`holdout_cases.js` / `holdout_cases.json`，T1 13 / T2 65 / T3 42），仅作泛化验收，不参与调参。
- `gen_calibration.js` 生成《评分校准仪表盘.md》：均值/中位/四分位、T1/T2/T3 对照、95% Bootstrap CI、AUC、KS、Spearman、Top/Bottom 10% 集中度、择日负分率。
- **成格质量连续影子分** `scores.ge_quality_shadow`（14–20 为成格无破区间，含根气/清纯度/结构病神/稳定性四分量），仅诊断，不进入正式总分。
- 成对锚点报告《成格质量影子评分与锚点报告.md》与 `research/ge_quality_anchors.js`。
- 自动规则影响台账 `scripts/rule_impact_ledger.js`，输出《规则影响台账.md》与 `research/rule_ledger_history.json`。
- 开源工程文件：`LICENSE`（MIT）、`package.json`、`README.md`、`docs/DEVELOPMENT_LOG.md`、`docs/preview-*.png`、GitHub Pages 在线 Demo、Playwright E2E、PWA manifest 与 Service Worker；GitHub Actions 工作流模板放在 `ci/workflows/`（需 workflow scope 复制到 `.github/workflows` 启用）。
- 产品体验：候选时辰并排对比（1–4 个，默认前 2 名）、分数区间/百分位展示、报告导出（打印/PDF 与 JSON 下载）、移动端 Top3 快捷条、流派偏好设置。

### Changed
- 评分原则：**先离线试算、过护栏，再进入正式总分**；影子分与校准口径与正式分隔离。
- 工程模块化：把四柱常量/解析、计分与影子分、日期时辰辅助拆到 `src/core/chart.js · score.js · calendar.js`，`src/engine.js` 作为编排层引用；`build.py` 仍内联打包为单文件 `index.html`。

### Fixed
- R12 候选诊断复核（第二十四轮）：无大运命中/藏支未补候选的 `age_weight` 固定为 1，仅命中全在 20–50 岁外才为 0.5；类型声明补齐 `visible_pillars` / `adjacent_pillar`；贴邻与救应规则文案对齐实现。不改变 R12 分值与阈值。
- R12 候选诊断复核（第二十三轮）：藏支改按五行判定（丙见藏丁按异阴阳偏根计根，不再误判未见）；多透干候选按全部柱位判贴邻与相邻天干五合；未见候选移出受损/岁运正向统计并补 UI 固定 0 分护栏。R12 阈值同步重算为综合 50.3 / 59.6 / 67.6 / 71.1、命局 51.9 / 60.2 / 66.9 / 70.2。
- R12 候选诊断复核（第二十二轮）：岁运耦合区分藏支未补、藏支补根、透干虚浮与虚透补根；调候主用/次用按自身 scope 判受克并与可见性/根气文案一致；外格无格柱时按日干核心或空锚处理，藏月贴邻仅限制相神组。R12 阈值同步重算为综合 49.6 / 59.0 / 67.1 / 70.1、命局 51.4 / 60.0 / 66.6 / 69.4。
- R12 候选诊断复核：受损合绊按正式五合 / 六合 / 三合 / 三会合绊组扣分，合去忌神或合化成功保留记录但不扣分；调候次用救应独立计算；多相神候选按各自柱位判贴邻；真破格时格局核心按 `raw_scores` 的 `P+F` 拆分，UI 补齐中强根 badge 与真破格边界说明。R12 阈值同步重算为综合 49.2 / 58.4 / 66.8 / 70.0、命局 50.8 / 59.8 / 66.3 / 69.3。
- 补齐 PWA 静态站点构建时遗漏的 `icon-192.png` / `icon-512.png` 复制链路。
- 对齐 `src/engine.d.ts`：补流派偏好字段，修正 `flags` 与 `scores.zeri` 的实际对象类型。
- 影子分结构分量与根气增加非有限数字防护，避免 `unknown` / 非数值评分污染连续影子分。
- 台账脚本改为真实跑一次样例引擎，核验三轨分与影子分接入，并显式记录影子分是否进正式总分。
- 保存工程时把流派偏好纳入参数比较，避免切换偏好后复用上一次候选结果。
- 图例口径随当前排序模式动态显示；清理单文件应用中的外部字体依赖，保持离线可运行。
- 八字评分结果卡主分数与标题口径跟随全局排序模式，不再固定只展示综合分。
- 独立喜用复算入口从引擎结果恢复流派偏好，保证三派候选次序可复现主引擎结果。
- PWA Service Worker 改为应用外壳网络优先、静态资源缓存优先，并将缓存版本升级到 `bazi-evaluation-v1.0.1`：修复缓存优先导致已安装用户长期停留在旧 `index.html` 的问题；仅缓存 200 响应，激活时清理旧版本缓存。
- 命局质量分口径的区间高限在缺 `mingjuHigh` 时回退到 `mingjuLow`，不再混用综合分高限；八字结果卡在候选对象缺失时按三轨分推导当前口径分数。
- 色带说明明确阈值按近 5 年综合评分分布标定，命局质量分口径沿用同一阈值仅作同尺对照；README 订正 474 例样本来源（5 部典籍 470 例 + 传世记载 / 故宫档案 4 例）。
- 修复八字评分「查看完整命盘」弹窗在出生时间模式下回落到时辰中点样本重算的问题：原逻辑只有四柱输入模式携带原始输入，出生时间模式（如北京时间 13:05 @116.41°E）在弹窗内会按未时中点 14:00 重算，排盘时刻与真太阳时/北京时间（12:36 / 13:05）显示不一致；现所有模式均携带原始输入重算。
- `src/engine.d.ts` 对齐真实 API：`findTimeForChart(targetChart: ChartFourPillars, options?: FindTimeOptions)` 双参签名与 `matches` 明细；`findXiyong` / `findXiyongFromResult` 返回结构化 `XiyongDirectionResult`，并通过 `tsc --strict` 类型检查。
- 择时方案导出的候选新增 `slotName` / `slotRange`（可读时辰名与时段），避免只有内部 `slotKey` 难以人工核对。
- 择时详情弹窗副标题明确标注「综合评分（正式）」，命局质量分口径下追加「当前排序口径：命局质量分 X.X」，避免把命局分误读为综合分。
- 《规则影响台账》中「三轨拆分」轮次由第 97 轮订正为第 98 轮，与开发日志口径一致。
- `src/engine.d.ts` 默认导出改为合法的 ambient 具名声明（修复真实 TypeScript 编译器 TS2714），新增 `tsconfig.json`、`tests/typecheck.ts` 与 `npm run typecheck`，并补入 CI 工作流模板。
- PWA Service Worker 缓存版本升至 `bazi-evaluation-v1.0.2`：离线匹配忽略查询串、缓存回写由 `waitUntil` 托管、`manifest.webmanifest` 改为网络优先；静态资源在离线且未缓存时返回 503 文本响应，不再把图片等资源错误回退成 `index.html`；应用清单图标移除不安全的 `maskable` 声明（当前图标铺满画布未留安全区）。
- 规则影响台账相对上一版本的漂移改为始终对比上一个不同 `engine_md5` 的快照，同版本重复运行保持幂等，日期改用本地日期。
- 候选时辰对比对重复选择去重并同步导出 `compare` 列表，避免界面卡数（3 张）与导出条数（4 条）不一致；界面与 README 文案统一为可选 1–4 个候选；历史记录标题为空白的条目在载入时丢弃。
- 刷新 README 的择时与八字详情预览截图至当前三轨口径界面。
- 历史记录在切换「综合分 / 命局质量分」口径后按当前口径重新排序 Top5，修复历史标题显示命局口径而排序仍为保存时综合分顺序的问题；旧版未含三轨字段的历史记录显示兼容提示。E2E 增加保存→切换口径→历史 Top5 降序断言。
- 新增留出集完整性测试 `tests/test_holdout_integrity.js`：120 例唯一性、与 474 例开发集零重叠、四柱合法性、分档与 meta 一致、JS/JSON 一致；纳入 `npm test` 与 CI，并在 CI 中校验 `gen_calibration.js` 产物可复现。
- PWA 图标测试增加 PNG 签名与实际尺寸（192/512）校验；详情弹窗关闭后归还焦点；README 色带边界由 `>75` 订正为 `≥75`。
- 八字评分 JSON 导出补齐 `metric_mode` / `metric_label` / `tracks_note`，与择时方案导出口径一致；类型契约脚本补充 `findTimeForChart` 真实验证与非法四柱错误路径。
- 候选对比清空单个对比位时不再把后续候选挤到前位；全部清空后可正常显示空态提示，不再强制回填默认候选，导出 `compare` 与界面状态保持一致，并保留对比选择控件焦点。
- 历史记录详情展开时不再复用主结果的 `exportTimingJson` / `printTimingBtn` / `comparePanel` / `compareGrid` 重复 DOM id，也不再显示会导出当前方案而非历史方案的工具按钮。
- 修复计算进行中触发表单校验失败导致 `runBtn` / `bzRunBtn` 永久禁用且「正在计算」状态残留的并发竞态：校验失败路径统一复位按钮与计算状态。
- 八字出生地选择「浙江·台州」刷新后被旧默认值迁移逻辑重置为北京的问题：保存对象加入 `schemaVersion: 2`，旧版台州默认值只迁移一次，新版台州作为正式出生地正常持久化；八字表单字段变更即保存草稿。
- 空的时间误差输入不再被当作 0 分钟通过校验；本地保存的择时/八字日期补充 1901–2099 年范围校验。
- 四柱直接输入模式不再展示或校验出生地经度：参考时刻固定按东经 120°E 找代表时刻，导出 meta 记录固定参考经度，草稿保存也不再残留用户手动经度；出生地仅作为记录，不参与四柱与喜用排盘。
- 清除最近择时表单输入时，同步复位保存状态文案与表单错误，避免旧成功提示或错误消息残留。
- 四柱直接输入模式的八字 JSON 文件名优先使用参考匹配日期，缺少匹配日期时回退为 `chart`。
- 八字计算失败时清空上一次结果、候选与详情上下文，避免旧命盘、导出参数与新错误提示同屏残留；旧四柱草稿中的非 120°E 经度在归一化时固定为参考经度 120°E。
- 静态站点构建补齐 README 引用的根目录研究报告、`docs/preview-*.png` 预览截图与 `docs/DEVELOPMENT_LOG.md` 复制链路，避免 `site/README.md` 文档链接图片 404。
- 择时计算在校验失败或异步异常时清空上一次推荐候选、对比面板与详情上下文，避免旧结果与新错误提示同屏残留；静态站点 `site/` 复建前先清空旧产物，防止源码已删除的报告或截图在本地构建中残留。
- CI 复现检查补入《名人八字评分对照.md》《古籍命例分类评分统计.md》与 `research/category_stats.json` 的刷新和 diff 校验；`package.json` 增加 `npm run category` 脚本，README 同步订正 Pages 产物部署口径。
- 第十二轮工程护栏：CI E2E 固定 Playwright 1.64.1；新增 README 本地相对链接与 `npm run` 脚本登记一致性静态检查；订正开发日志与校准报告的过期轮次描述。
- 第十三轮工程护栏：CI 复现检查补跑成格质量影子分锚点脚本与留出集构建脚本，并把对应报告、JSON、`holdout_cases.js` / `holdout_cases.json` 纳入 diff 校验；`package.json` 补登 `repository` / `homepage` / `bugs` / `keywords` 与 `anchors` / `holdout` 脚本；README 去掉过期轮次表述并补充锚点/留出集再生成命令。
- 第十四轮择时交互：把必填的日期范围与 7/15/30/60 天快捷区间前置到择时表单首屏首位，可选项目标题下移；静态护栏锁定开始/结束日期、快捷区间、Top5 卡片与逐日逐时辰评分结构，避免后续重构误删择时核心链路。

### Known Limitations
- 当前综合分对古籍 T1+T2 vs T3 的 AUC 约 0.57–0.62，仅具弱判别力，不应称为预测准确率。
- 留出集 T1 仅 13 例，粗标存在噪声；成格质量影子分在留出集 AUC 0.418，尚未通过泛化验收，故不进入总分。
- 本系统用于传统文化研究与规则工程演示，不构成医疗、择日或人生决策建议；剖腹产择时请以医生意见为准。
