# BaziEvaluation · 八字评分与剖腹产择时

<p align="center">
  <a href="https://george351419-sys.github.io/bazievaluation/"><img src="https://img.shields.io/badge/demo-GitHub%20Pages-2ea44f" alt="Live Demo"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License"></a>
  <img src="https://img.shields.io/badge/tests-79%20engine%20%2B%20regression%20%2B%20UI-brightgreen" alt="Tests">
  <img src="https://img.shields.io/badge/cases-474%20dev%20%2B%20120%20holdout%20%2B%20164%20anchors-orange" alt="Cases">
</p>

> **把玄学经验，做成一套可解释、可测试、可复现的规则工程。**
>
> 纯前端 · 零后端 · 不上传隐私 · 单文件即可运行 · 474 例古籍命例回归校验

<p align="center">
  <img src="./docs/preview-timing.png" alt="剖腹产择时：7 天 91 个时辰的评分与推荐" width="49%">
  <img src="./docs/preview-bazi.png" alt="八字评分详情：四柱、格局、根气与分项依据" width="49%">
</p>

<p align="center">
  <sub>左侧：剖腹产择时，将日期范围拆成真太阳时时辰逐一评分并给出 Top 5；右侧：八字评分详情，每个结论都能回溯到干支、根气、宫位与规则依据。</sub>
</p>

---

## 为什么做这个项目

传统八字排盘并不缺“结论”，缺的是**把结论说清楚的能力**：同一张盘，不同流派、不同师傅可能给出不同判断；一个“身弱”“从格”“用神有力”背后，往往没有显式阈值、没有可复核的证据链，也无法被系统化测试。

BaziEvaluation 想做的不是又一个“输入生日、输出吉凶”的黑盒，而是把八字评分拆成一套**规则明确、分层记账、逐项可解释、可回归验证**的软件系统：

- **把模糊术语变成可检查的规则**：旺衰能量账、根气公式、格局成败状态机、喜用三派融合、岁运拆半段计分、神煞与择日独立记账。
- **把不同口径分开算**：原局是原局，岁运是岁运，择日禁忌是择日禁忌，神煞是辅助；每一笔加减都能在界面展开。
- **把古籍当成测试集，而不是装饰**：从《滴天髓阐微》《子平真诠》《神峰通考》《三命通会》《千里命稿》整理 470 例命例，并补入传世记载 / 故宫档案 4 例，共 474 例，建立 T1/T2/T3 分档与假高/假低背离监控；每条新规则先离线试算、过护栏，再决定是否上线。
- **把隐私放在架构里**：纯浏览器端计算，不用注册、不传服务器、不存云端；一个 `index.html` 打开即用。

> 一句话：**不追求“算得玄”，追求“每一步都讲得清、经得起对照”。**

---

## 亮点速览

| | 亮点 | 说明 |
|---|---|---|
| 🧮 | **完整本地排盘引擎** | 界面覆盖 1901–2099；内嵌节气 1900–2101、农历 1900–2100；真太阳时、早晚子时、起运方向与交节切换全部在本地完成 |
| 🧭 | **真太阳时与 13 时辰** | 经纬度 + NOAA 均时差近似；每天拆成早子、丑……亥、晚子 13 段，并反推对应北京时间区间 |
| 🪜 | **分层计分与显式否决** | 原局 4.1–4.5、岁运 5.2、结构补充 6.1–6.3、神煞、择日 B1–B7 分账；V1–V3 触发上限明示 |
| 🔀 | **多派喜用融合** | 扶抑、格局相神、调候三派独立出候选，按季节主序与结构位排序，输出第一/第二/第三喜用及权重 |
| 🧩 | **格局状态机** | 成格无破 / 成中有败 / 败中有救 / 真破格；正格八格 + 化气、从弱、从强、专旺五格、两气成象 |
| 🔍 | **每一分都有证据** | 根气来源、藏干层次、合冲刑害、救应链、宫位加权、岁运前后半段事件，界面逐条展开 |
| 📚 | **474 例古籍回归 + 164 例二次锚点池** | 5 部典籍 + 传世记载 / 故宫档案命例，T1/T2/T3 分档；锚点池按合绊方向、病药质量、正格路线、相神透藏分组，与开发集和留出集零重叠，不参与调参 |
| 🧪 | **可验证的工程护栏** | `80` 项引擎测试 + 模块/类型契约 + 回归一致性 + 数据完整性 + 锚点池完整性 + UI 分档 + 780 时辰性能预算 + Playwright E2E |
| 🔐 | **纯前端单文件 + PWA** | `index.html` 内联引擎、样式与数据；无后端、无数据库、无用户上传；支持离线缓存与安装到桌面/主屏 |
| 📊 | **三轨口径与统计校准** | 命局质量分 / 择日分 / 综合分分账；120 例独立留出集；AUC / KS / Spearman / Bootstrap CI 仪表盘 |
| ⚖️ | **影子分先试算、后上线** | R10 相神双轨、R11 路线/合绊/病药负载诊断、R12 用神透藏/方向一致双轨候选、成格质量与相神配合连续影子分；留出集未通过即只作诊断，不改正式总分 |

---

## 设计思想

### 1. 先分口径，再谈分数

同一套命理术语在不同语境里会互相污染：把“择日禁忌”混进命局质量，就会让一个原局结构很好的命例因为日期冲支被大幅拉低；把“岁运好坏”混进原局强弱，也会让静态结构判断失真。

因此系统采用**分账式计分**：

```text
原局基础（54） = 4.1 格局成败(20) + 4.2 格局配合(12) + 4.3 日主适配(12) + 4.4 调候质量(10)
                  + 4.5 整体流通(0 / +3 / +6，额外加分)

岁运影响（25） = 5.2 岁运（每步大运拆前 5 年天干 / 后 5 年地支，按年龄权重合成）

结构补充（18） = 6.1 格局外协调(6) + 6.2 关键干支结构(8) + 6.3 特殊结构保护(4)

辅助与修正     = 神煞（−5 ~ +5） + 择日 B1–B7（独立记账）
否决封顶       = V1 60 / V2 50 / V3 45（可叠加神煞、择日与流通）
最终分         = clamp(0, 100, 以上合计)
```

每一层只回答自己的问题：

- **4.1 格局成败**：成格无破 `20` / 成中有败 `14` / 败中有救 `11` / 真破格 `0`
- **4.2 格局配合**：A 核心格局 / B 相神力量 / C 忌神 / D 完整度，满分 `12`
- **4.3 日主适配**：格局用字根气 + 日主根档，满分 `12`
- **4.4 调候**：季节寒暖燥湿，满分 `10`
- **5.2 岁运**：格局维护 / 日主喜用 / 病药 / 结构变化，满分 `25`
- **6.1–6.3**：过旺、纯阳纯阴、敌对天干结构、通关保护，满分 `18`

> 分数不是为了制造“精确幻觉”，而是让每一次加减都能被定位、被讨论、被修正。

### 2. 喜用不是一句话，而是一条可追溯的推理链

系统不写死“冬木喜火”这种单线结论，而是把三套经典取用逻辑并列：

- **扶抑**：按日主旺衰与根气，身弱先印后比劫，身强先财后官杀食伤；
- **格局相神**：按格局成败与路线，主用 / 次用 / 救应药神分别进入候选；
- **调候**：按出生月令查 121 条调候用神表，冬夏优先、春秋退居次位。

三派候选经过季节主序、结构位、派系交集、内部次序逐层排序，输出**第一 / 第二 / 第三喜用**；岁运按 `1.00 / 0.75 / 0.55` 的顺位权重命中，不把多个喜用简单相加成一锅粥。界面上点击“喜用”，可以看到本造的完整取用过程与每个五行的得分来源。

### 3. 根气、合冲、格局，都落在同一套可计算语言里

- **根气**：`本气 0.60 / 中气 0.30 / 余气 0.10`，叠月令系数、冲折、阴阳偏根 `0.80`，所有分项共用一根标尺；
- **相神力量**：不强制相神在原局天干透出——透干强根记 4，藏支强根（根气 ≥0.60）也按强根档记 4；藏支弱根记 1，无根记 0。大运透出当前只作诊断参考，未作为正式升格条件；
- **合冲刑害**：五合、六合、三合、三会、六冲、三刑、相刑、自刑、六害统一建模；合绊与解冲会进入格局成败、4.2、岁运与 6.2，而不是只做神煞标签；
- **格局**：先定月令与透干取格，再按路线（相神、忌神、救应）推成败；外格（化气 / 从财杀儿 / 从强 / 曲直炎上稼穑从革润下 / 两气成象）有独立筛查门槛与顺势计分；
- **岁运**：大运天干管前 5 年、地支管后 5 年，分别计算四维事件；冲月令、冲格局根 vs 小损刑冲有不同处理，避免“一冲就归零”的粗暴逻辑。

### 4. 用古籍回测约束规则，而不是让规则去迎合直觉

项目维护一个 **474 例**的古籍 / 名人命例回归集：

| 档位 | 含义 | 样本数 | 平均分（当前基线） |
|---|---|---:|---:|
| T1 | 古籍明确的高贵 / 大贵命例 | 106 | 63.9 |
| T2 | 中高 / 小贵 / 富贵命例 | 230 | 64.0 |
| T3 | 贫夭 / 凶败 / 平凡反例 | 138 | 60.7 |

当前基线：全样本 Spearman ρ **−0.093**，假低（T1/T2 < 56）**65** 例、假高（T3 > 64）**54** 例。它们不藏起来，而是作为下一轮规则迭代的入口，被逐例分流、归因和试算。

规则治理流程：

1. **补锚点**：从一手古籍补正例 / 反例，登记原文出处与验证结果；
2. **先试算**：在内存编译副本中对比新旧规则的全样本变动、T1/T2/T3 均分、假高假低与 ρ；
3. **过护栏**：不能误伤高贵锚点、不能只修单例、不能让其他分项失衡；
4. **再落地**：通过护栏的窄规则才进正式引擎，同时补测试与报告；
5. **留决策档案**：被否决的候选、暂缓原因、数据缺陷都写入报告——**知道“为什么不改”和知道“怎么改”同样重要**。

代表性沉淀：

- [`古籍案例对照规则升级总览.md`](./古籍案例对照规则升级总览.md)：每条已落地规则的逻辑、阈值与代码落点；
- [`名人八字评分对照.md`](./名人八字评分对照.md)：474 例逐例评分、格局状态与原文评语；
- [`古籍命例分类评分统计.md`](./古籍命例分类评分统计.md)：按格局 / 旺衰 / 来源 / 档位的统计；
- [`背离分流表.md`](./背离分流表.md)：剩余假高假低的归因分流；
- [`成格质量病药轻重离线试算报告.md`](./成格质量病药轻重离线试算报告.md)：最近一轮试算、被否决候选与 4.3 口径修复记录。
- [`R12影子诊断离线试算报告.md`](./R12影子诊断离线试算报告.md)：用神透藏、三派一致、大运耦合特征在开发集/留出集的判别力与假高假低复核。
- [`R13假高鉴别器离线试算报告.md`](./R13假高鉴别器离线试算报告.md)：病药负载、忌神透藏根气、未消解事件、合绊方向与状态桶对假高样本的区分度复核。

### 5. 隐私优先，算法留在浏览器里

整个应用**没有后端、没有账号、没有埋点、没有网络请求**。所有排盘、规则计算、历史记录保存都在浏览器本地完成：

- 入口是单个自包含 `index.html`；
- 数据表（节气 / 农历 / 调候 / 城市）离线内嵌；
- 本地历史记录仅存当前浏览器 `localStorage`；
- 断网也能打开、计算、查看评分详情。

---

## 应用界面与功能

### 剖腹产择时

- 选择开始 / 结束日期（最长 60 天）或快捷 7 / 15 / 30 / 60 天；
- 选择出生地（34 个省级行政区、392 个城市/地区）、宝宝性别，可选填父母生肖与时间误差；
- 每天 13 个真太阳时时辰逐一评分，给出**最佳前 5 个时辰**；
- 全部时辰按日期分组，标注生肖日最高时辰，点击任意时辰查看评分详情与对应北京时间；
- 结果按近 5 年全部时辰的百分位区间分色：`<34` / `34–60` / `60–70` / `70–75` / `≥75`，避免只看绝对分。

### 八字评分

- 直接输入四柱（年 / 月 / 日 / 时）或通过时间排盘；直接输入四柱时，参考时刻固定按东经 120°E 找代表时刻，出生地仅作记录，不参与四柱与喜用排盘；
- 输出四柱、十神、藏干、星运、自坐、空亡、纳音、神煞；
- 命局要点卡：格局、身强弱、调候、喜用；
- 可展开评分详情：格局成败、格局配合、日主适配、调候、整体流通、岁运半段明细、结构补充、否决原因与择日账本；
- 附带规则说明与当前命例的取用推理，不是只给一个总分。

### 产品体验升级（第 98 轮）

- **候选时辰并排对比**：默认对比 Top2，可从 4 个下拉位选 1–4 个候选并排查看四柱、综合分 / 区间、命局质量分、择日分、百分位与格局；
- **分数区间与百分位**：不完整评分显示区间；色带阈值按近 5 年综合评分分布标定（P20 / P50 / P80 / P90），切换到命局质量分口径时沿用同一阈值仅作同尺对照；
- **报告导出**：择时方案与八字评分均可一键下载 JSON（含 `scores.tracks`、口径标记、参数与偏好），也可调用打印样式导出 PDF；
- **离线 PWA**：`manifest.webmanifest` + `sw.js`，应用外壳与 manifest 网络优先、静态资源缓存优先，断网回退缓存（静态资源离线缺失时返回 503 文本而非误回 HTML），可安装到桌面/主屏并离线使用，同时保证发布新版后能及时更新；
- **移动端 Top3 快捷条**：窄屏底部固定显示前 3 名，点击直接打开评分详情；
- **高级偏好**：评分算法（默认「经典子平基线」，可切换「R12 用神协同候选」离线对照）、排序口径（综合分 / 命局质量分）、分数色带（百分位 / 朴素）、用神流派侧重（三派综合 / 调候优先 / 格局优先 / 扶抑优先）；偏好只存本机，切换流派会真实重算三派候选次序。

---

## 评估口径与校准

正式总分与校准口径严格分账，避免把“择日禁忌”“神煞”与命局结构质量混为一谈：

- **命局质量分** `scores.tracks.mingju_quality_low/high`：原局 + 岁运 + 结构补充 + 流通（否决后，不含神煞与择日）；
- **择日分** `scores.tracks.zeri_score`：B1–B7 独立记账；
- **综合分** `scores.tracks.comprehensive_low/high`：命局 + 神煞 + 择日（正式总分）。

`gen_calibration.js` 在 474 例开发集与 120 例独立留出集上计算均值、中位、四分位、T1/T2/T3 对照、95% Bootstrap CI、AUC、KS、Spearman 与 Top/Bottom 集中度，输出《评分校准仪表盘.md》。当前结果诚实标注：**综合分对 T1+T2 vs T3 的 AUC 约 0.57–0.62，仅具弱判别力**，不应被当作预测准确率；留出集 T1 仅 13 例，粗标存在噪声。

成格质量连续影子分 `scores.ge_quality_shadow`（成格无破 14–20 区间，根气 / 清纯度 / 结构病神 / 稳定性 / 未消解病药五分量）已实现并配有《成格质量影子评分与锚点报告.md》。它在留出集上单独 AUC 约 0.416，未通过泛化验收，因此继续标注 `used_in_total:false`，**只作诊断，不进入正式总分**。

R10 双轨影子口径 `scores.alt_track` 只做离线试算：普通正格输出相神 0–10 影子分、格局核心 A 与忌神状态 C 的影子迁移，外格仅保留相神 0–10 影子分；`used_in_total:false`，正式 `final_low/final_high` 仍走 legacy 4.1/4.2。R11 背离诊断补充 `geju_detail.route_diagnosis`（身弱侧加取、透干/藏支相神、未激活路线）与 `geju_detail.he_direction`（合去忌神 / 合绊相神 / 格相逢合 / 中性逢合，含距离、根气、救神入局）。R12 双轨候选轨道 `scores.r12_track` 将最佳相神、调候、扶抑影子质量折算到 4.2/4.4/4.3，4.1 保留 legacy 结构门槛；默认 `used_in_total:false`，可离线对照并随时回退到正式链路。前端偏好中可在「经典子平基线」与「R12 用神协同候选」之间切换，但 R12 仍是候选轨道，不并入正式总分。`research/anchor_pool.json` 收录 164 例二次锚点候选，用于复核这些背离信号；本池 T1/T2 为 0、T3 31，高档正锚点仍主要依赖既有 120 例留出集。

相神配合诊断字段 `geju_detail.pattern_name`、`geju_detail.xiang_adjacent_to_ge`、`geju_detail.xiang_cooperation_shadow` 记录成局名称（如官印相生、杀印相生、食神制杀）、相神与格神贴邻/隔位，以及 0–10 相神配合影子分。影子分本身未通过提权护栏，因此标注 `used_in_total:false`，**不并入正式总分**；正式口径只采纳离线试算通过的窄规则：藏支强根按强根档计分，不强求原局透干。

---

## 架构

```mermaid
flowchart LR
  subgraph DATA[基础数据 · src/*.json]
    D1[节气 4848 条]
    D2[农历月首 2486 条]
    D3[调候用神 121 条]
    D4[城市经度 392 个]
  end

  subgraph CORE[规则引擎]
    E1[engine.js<br/>排盘 · 旺衰 · 格局 · 岁运 · 神煞 · 择日编排]
    E2[xiyong.js<br/>三派喜用方向融合 + 流派偏好]
    E3[core/chart.js · score.js · calendar.js<br/>四柱解析 · 分档/影子分 · 日期遍历]
  end

  subgraph UI[交互层]
    U1[ui.html<br/>原生 JS · 样式 · 组件 · 对比/导出/偏好]
    U2[manifest.webmanifest + sw.js<br/>PWA 离线缓存]
  end

  subgraph BUILD[构建与验证]
    B1[build.py<br/>内联生成单文件 + site/]
    T1[tests/<br/>引擎/模块/类型/回归/数据/UI/性能/E2E]
    R1[famous_bazi_check.js + holdout_cases + anchor_pool<br/>474 开发集 + 120 留出集 + 164 锚点池]
    R2[gen_report.js · gen_calibration.js<br/>报告 / 校准 / 影子分锚点 / 规则台账]
  end

  DATA --> E1
  E3 --> E1
  E2 --> E1
  E1 --> B1
  U1 --> B1
  U2 --> B1
  D1 --> B1
  D2 --> B1
  D3 --> B1
  D4 --> B1
  B1 --> OUT[index.html + site/<br/>单文件应用 / GitHub Pages]
  E1 --> R1
  E1 --> T1
  R1 --> R2
  R2 --> REPORT[对照报告 / 校准仪表盘 / 规则台账 / 背离分流]
```

### 目录结构

```text
.
├── index.html                        # 已构建的单文件应用（打开即用）
├── build.py                          # 将 src/* 内联构建为 index.html
├── data_bundle.json                  # 构建生成的 Node 测试数据包
├── src/
│   ├── engine.js                     # 排盘 / 旺衰 / 格局 / 岁运 / 神煞 / 择日编排
│   ├── engine.d.ts                   # 手写 TypeScript 类型声明（ComputeInput/Result/Scores/Tracks）
│   ├── xiyong.js                     # 扶抑 × 格局 × 调候 三派喜用融合（支持 schoolPreference）
│   ├── core/
│   │   ├── chart.js                  # 四柱常量、parsePillars、validatePillars
│   │   ├── score.js                  # clamp/round、GE_SCORE、成格质量影子分
│   │   └── calendar.js               # 日期/13 时辰遍历辅助
│   ├── ui.html                       # 前端界面源码（对比/导出/偏好/PWA/移动 Top3）
│   ├── solar_terms.json / lunar_starts.json / tiaohou.json / cities.json
├── tsconfig.json                     # tsc --strict 类型检查配置
├── manifest.webmanifest / sw.js / icon.svg / icon-192.png / icon-512.png  # PWA
├── site/                             # build.py 生成的 GitHub Pages 静态目录
├── tests/
│   ├── test_engine.js                # 79 项引擎规则与边界测试
│   ├── test_core_modules.js          # 核心模块单测
│   ├── test_regression_consistency.js# 474 例回归一致性与词典护栏
│   ├── test_holdout_integrity.js     # 120 例留出集唯一性 / 与开发集零重叠 / 四柱合法 / 口径一致
│   ├── test_anchor_pool.js          # 164 例锚点池唯一性 / 零重叠 / 四柱合法 / 标签合法
│   ├── test_data_integrity.js        # 数据完整性与真太阳时往返测试
│   ├── test_ui_bands.js              # UI 分档与关键结构测试
│   ├── typecheck.ts                  # 编译期类型契约（tsc --strict，不参与运行）
│   ├── perf_zeri.js                  # 60 天 780 时辰性能预算
│   └── e2e_smoke.py                  # Playwright 端到端冒烟
├── scripts/
│   ├── check_types.js                # 无依赖类型/导出契约检查
│   └── rule_impact_ledger.js         # 自动规则影响台账
├── ci/workflows/ci.yml + pages.yml  # GitHub Actions 模板（需 workflow scope 后复制到 .github/workflows）
├── famous_bazi_check.js              # 474 例古籍命例回归入口
├── holdout_cases.js / .json          # 120 例独立留出集
├── gen_report.js                     # 生成《名人八字评分对照.md》
├── gen_calibration.js                # 生成《评分校准仪表盘.md》
├── research/                         # 离线试算脚本、留出集构建、校准 JSON、锚点数据
│   ├── build_anchor_pool.js          # 生成二次锚点池与验收说明
│   └── anchor_pool.json              # 164 例锚点候选（分组 / 诊断 / 原文摘句）
├── docs/
│   ├── DEVELOPMENT_LOG.md            # 完整规则轮次与工程审计记录
│   ├── preview-timing.png
│   └── preview-bazi.png
├── 评分校准仪表盘.md                  # 开发集 + 留出集校准指标
├── 成格质量影子评分与锚点报告.md        # 影子分诊断与成对锚点
├── 锚点验收集说明.md                  # 164 例二次锚点缺口矩阵与候选清单
├── 规则影响台账.md                    # 自动记录每次引擎变化与指标漂移
├── 古籍案例对照规则升级总览.md        # 全部已落地规则与阈值速查
├── 名人八字评分对照.md               # 474 例逐例评分与背离归因
└── 古籍命例分类评分统计.md            # 按格局 / 旺衰 / 来源 / 档位统计
```

---

## 快速开始

### 直接使用

打开 [`index.html`](./index.html) 即可。无需安装依赖、无需启动服务器、无需联网。

### 重新构建

```bash
python3 build.py
# built .../index.html (约 640 KB) + prepared .../site
```

`build.py` 只依赖 Python 标准库，会把 `src/` 下的数据、核心模块、喜用模块、引擎与 UI 内联到单个 `index.html`，并生成 `site/` 供静态托管；GitHub Pages 工作流把 `site/` 产物部署到在线 Demo，地址见顶部徽章。

> CI 说明：`.github/workflows` 模板放在 `ci/workflows/`（当前 OAuth App token 缺 `workflow` scope，无法通过 API 直接写入工作流）。授权后执行 `mkdir -p .github/workflows && cp ci/workflows/*.yml .github/workflows/ && git add .github && git commit -m "ci: enable workflows" && git push` 即可启用；本地等价检查为 `npm test && npm run typecheck && npm run test:perf && npm run test:e2e`（`typecheck` 需先 `npm install` 或全局安装 TypeScript）。

### 运行测试

需要 Node.js 18+（核心测试无 npm 依赖；`typecheck` 需要 TypeScript）：

```bash
npm test                                # 引擎 79 + 核心模块 + 回归 + 留出集 + 锚点池完整性 + UI + 数据 + 无依赖类型契约
npm run typecheck                       # tsc --strict 检查 engine.d.ts 与 tests/typecheck.ts
npm run test:perf                       # 60 天 × 13 时辰 = 780 次 computeAll，预算 25s
npm run test:e2e                        # Playwright 端到端冒烟（需 playwright + chromium）
npm run calibrate                       # 刷新《评分校准仪表盘.md》
npm run ledger                          # 刷新《规则影响台账.md》
npm run report                          # 刷新《名人八字评分对照.md》
npm run category                        # 刷新《古籍命例分类评分统计.md》与分类 JSON
npm run anchor-pool                     # 重建 164 例二次锚点池与《锚点验收集说明.md》
npm run r12-trial                        # 复核 R12 用神影子诊断在开发集/留出集的判别力
npm run r13-trial                        # 复核 R13 假高鉴别器信号在开发集/留出集的区分度
```

重新生成并校验回归报告：

```bash
node famous_bazi_check.js
node gen_report.js
node research/category_stats.js
node research/ge_quality_anchors.js
node research/build_holdout.js
node research/build_anchor_pool.js
```

### Node 侧调用引擎

```js
const { createEngine } = require('./src/engine.js');
const data = require('./data_bundle.json');

const engine = createEngine(data);
const input = {
  dateTime: '2026-12-19T12:00',
  timeType: 'civil',
  longitude: 121.42,
  sex: 'female',
  parentBranches: ['子', '丑'],
  errorMinutes: 30,
};
const res = engine.computeAll(input);

console.log(res.chartText);     // 四柱
console.log(res.geju_detail);   // 格局、成败状态、成局名称与相神贴邻诊断
console.log(res.four);          // 4.1–4.5 分项与证据
console.log(res.scores.tracks); // 命局质量分 / 择日分 / 综合分 三轨
console.log(res.ge_quality_shadow); // 成格质量影子分（诊断用，used_in_total:false）
console.log(res.geju_detail.xiang_cooperation_shadow); // 相神配合影子分（诊断用，used_in_total:false）

// 用神流派偏好：balanced（三派综合，默认）| tiaohou | geju | fuyi
const tiaohou = engine.computeAll({ ...input, schoolPreference: 'tiaohou' });
```

---

## 测试与数据护栏

| 护栏 | 检查内容 | 当前结果 |
|---|---|---|
| `test_engine.js` | 排盘、真太阳时、旺衰、格局、喜用、岁运、神煞、择日、边界命例 | 79 tests passed |
| `test_regression_consistency.js` | 474 例四柱合法、无重复、引擎复算一致、假高假低归因词典双向对应、干支规则白名单 | 474 例 / 假低 65 / 假高 54；466 合规 + 8 白名单 |
| `test_data_integrity.js` | 节气 4848 / 农历月 2486（闰 74）/ 调候 121 / 城市 392 / 真太阳时往返 1680 次 | passed |
| `test_holdout_integrity.js` | 120 例留出集数量与 meta、名称/四柱唯一、与 474 例开发集零重叠、四柱全合法、JS/JSON 判词摘要一致 | passed |
| `test_ui_bands.js` | 百分位分档阈值、UI 关键结构、八字结果卡口径跟随、对比位保序与状态同步护栏、PWA 资源与 Service Worker 网络优先策略、单文件构建产物 | passed |
| `test_core_modules.js` + `check_types.js` | chart/score/calendar 模块、engine.d.ts 导出契约、三派/流派偏好真实分支 | passed |
| `tsc --strict`（`tests/typecheck.ts`） | 用真实 TypeScript 编译器检查公开导出、默认导出、核心入参/返回值、三轨分与喜用结构 | passed |
| `perf_zeri.js` | 60 天 × 13 时辰 = 780 次 computeAll 性能预算（25s） | 约 1.2s（1.5ms/slot） |
| `e2e_smoke.py` | 择时计算 → 候选对比（含保序清空/空态导出同步）→ JSON 导出 → 偏好切换 → 历史重排与零重复 ID → 并发校验复位 → 八字评分 → 城市持久化 → 移动 Top3 → PWA/SW | passed |
| `ci/workflows/ci.yml` + `pages.yml` | 每次 push 跑测试/类型检查/构建/性能/E2E；自动部署 `site/`；模板已随仓库提供 | 本地等价命令全部通过；`site/` 产物经 Pages 工作流部署 |

测试不是装饰：它们曾捕获过节气窗口、农历闰月、回归行陈旧、归因词典孤儿键、假从 4.3 公式复用、历史详情重复 DOM id、对比状态与导出漂移、计算按钮被并发校验锁死等真实问题。

---

## 已知边界与下一步

- **规则与流派边界**：八字本身存在流派差异；本项目把选择写成显式规则与阈值，而不是声称唯一真理。边缘命例（尤其是外格、化气、暗冲遥刑类）会标注“待定 / 暂缓”而不是硬套分数。
- **古籍回测不是“准确率”**：474 例 T1/T2/T3 是规则压力测试集；它帮助我们识别假高假低、避免过拟合，不代表对现实命运的预测能力。
- **择日与命局口径**：正式综合分仍含择日 B1–B7 扣分；已提供命局质量分 / 择日分 / 综合分三轨输出，并可在高级偏好中切换排序口径，避免把日期禁忌与命局结构混为一谈。
- **影子分未上线**：`ge_quality_shadow` 在留出集单独 AUC 0.418，未通过泛化验收；当前只展示/导出为诊断字段，不进入正式总分。下一步需先压缩成格高分段，再做同主格成对锚点复核与独立留出验收。
- **流派偏好边界**：`schoolPreference` 只调整三派候选的排序优先级，不改各派自身取用规则；默认 `balanced` 保持基线完全不变。
- **下一步**：病机级规则（偏枯、财不真、官旺身弱等）的可分性试算、外格锚点补齐、岁运交互的更多古籍对照、规则影响台账的版本化基线。
- **医疗声明**：本项目是传统文化与规则建模工程，不构成医疗建议；剖腹产时机与分娩方式请以专业医生意见为准。

---

## 完整迭代记录

从第一版排盘到后续规则轮次拆分与工程化，完整开发日志保留在：

👉 [`docs/DEVELOPMENT_LOG.md`](./docs/DEVELOPMENT_LOG.md)

其中记录了每轮改动、测试结果、被否决的候选、暂缓原因与基线变化。对想了解“这套规则是怎么长出来的”的读者，那里比 README 更详细。

---

<p align="center">
  <sub>BaziEvaluation · 让每一步推理都有出处，让每一条规则经得起对照。</sub>
</p>