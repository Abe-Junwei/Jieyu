---
title: 桌面项目素材使用实施与验收
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-07
source_of_truth: desktop-project-material-use-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# 桌面项目素材使用实施与验收

## 实施前决定与核对

- [x] 规格分支已 rebase 到包含 #732 的本地 main `a1051007`，实施起点 `086f2a38`；保留确认的规格决定，回收差异按下述口径实现。
- [x] 已确认换源锁：仅未赋时段不锁；可恢复软删内容含时间时锁；撤销能恢复时间时锁。清栈／重开仅在相关历史失效时重判。实现及重开验证已完成，见[验收矩阵](./design.md#25-换源锁验收矩阵已确认)。

- [x] 旧阶段曾确认 0.5 秒门槛；该决定与对应容差验证已由 ADR-0170 退役，当前时长差仅提示、按实际音轨边界校验，现行证据见末节。
- [x] 用户确认保留主动永久清除的提前清除例外；自动清理采用 30 天及实际提醒后 7 天两道门槛。实现、日期组合及主动清除保护已验证。

## 实施

- [x] 第三批：已检查媒体接通短媒体峰值／PCM、视频音轨按模型分片解码、取消及源文件身份核对；本机中英 Electron 验证视频静音播放时钟、非零波形／PCM、受控模型候选接受及完整进程重开时间读回。延迟音轨夹具验证静音前缀。真实模型识别质量、三平台打包及视频画面仍未验收。

- [x] 用户确认调整格式队列，媒体资格先行冻结；新增 ADR-0167 与格式 40，后续 1d-3／1d-4 重新协调。转写源 `asset_id` 后续已由 ADR-0168 完成；图片顺序继续后移词典阶段。
- [x] 第二批：候选检查接入真实 FFmpeg，资格状态与可用媒体身份同事务保存。候选取消、会话失效、失败回滚、重复内容、复用附件提升及撤销／重做、项目包与日备份读回均通过定向测试；四类真实媒体经中英 Electron 导入并完整进程重开读回。仅本机 macOS，其他平台及打包验收保留。

- [x] 首批有界媒体探针与可复现夹具脚本；macOS 仓库构建 FFmpeg 验证 WAV、有声 MP4、无音轨 MP4 和损坏文件。此项不包含导入接线、持久化或完整解码，证据见设计末节。

- [x] 补齐资料状态、开稿、空稿选源、无音轨入库、检查中取消及窄窗英文暗色六张候选精稿（评审组 216:413），已 MCP 实读并逐帧截图检查，见设计对照。
- [x] 用户确认六张精稿，授权资料状态、开稿预选、媒体选择器与写后重开。普通换源锁、同录音换版本及词条用途的后续精稿不在本组六帧中。
- [x] 媒体资格、转写源 `asset_id` 及关系退役分别按 ADR-0167／0168／0169 冻结至格式 42；人工 DDL 和交换合同同步。图片顺序留到词典阶段，不预占格式。
- [ ] 并行 1d-3／1d-4 分支集成时，从届时主线重新协调格式编号及合同；本机验收不替代集成验收。
- [x] 本批按 ADR-0168 固定格式 41、稿件唯一 `asset_id` 与派生媒体读模型，人工 DDL 合同、完整包／稿件闭包及日备份源身份往返通过；关系退役后续已由 ADR-0169 完成；图片顺序继续后移词典阶段。
- [ ] 用有声 MP4、纯音频、无音轨视频和损坏文件跑三平台媒体探针。第一批覆盖视频的入库资格、波形与自动转写音轨，保留格式失败和未知结果证据。
- [x] 实现资料行开稿预选，同资料多稿与相同字节不同资料记录的真实写后重开。取消后正文、时间、资料使用和自动转写状态都可核对。
- [x] 补齐普通换源／锁因／版本明确确认／音轨越界拒绝／待核实／完成反馈及英文暗色 960／140% 八张候选精稿（旧稿已由 ADR-0173 工作区流程替代并清除），已逐帧截图检查，设计对照与后续验证计划已写入。
- [x] 用户确认本组最终顶栏布局及标准换源菜单并授权执行；更短但已有或可恢复时间越界时拒绝替换，保留原时间。
- [x] 接通普通换源和同录音其他版本独立入口。覆盖确认／取消、同字节切换、普通换源锁、早期容差边界（后由 ADR-0170 音轨边界替代）、前后资料历史与撤销恢复；中英各三种写后进程重开通过。
- [x] 从稿件页添加和移除各类型附件，按加入时间展示；不修改转写源。覆盖确认／取消、撤销／重做、写后重开、JYT 关系闭包及完整包／日备份原件往返。
- [ ] **后移至词典阶段（用户 2026-12-06 明确要求）：** 词条图片从资料库／本机入库插图，独立排序、撤销及重开；词条附件仅收非图并按加入时间展示。当前不设计、不实施，不提前冻结图片顺序格式。
- [x] 退役项目／句段通用关系和入口；稿件附件拒绝用途备注与追加限制。删除拆分／合并的 `DesktopAssetAllocationFields`、`projectAssetAllocation.ts` 及对应输入、预览、回执、历史、专属字典键和旧分配测试，回归真实语段录音。词条兼容字段和编辑路径继续留到词典阶段。
- [x] 非词条使用位置按资料身份往返；共享资料组合覆盖换版本后旧资料留库、其他稿、附件、同字节独立资料及删除保护，撤销／重做与进程重开保持一致。
- [x] 自动清理执行软删满 30 天且实际提醒满 7 天；6 组日期／未显示组合经实际提醒入口、清理及重开读回验证。主动提前清除、原件持有及未知结果保护回归通过；中英提示与指南同步。
- [x] 非词条 JYT 所选稿闭包、完整项目包、每日备份恢复、撤销持有及重开验证完成；指南同步。附件覆盖 1440／960 × 100%／140% × 中英明暗和键盘，换源、选源及拆合按相关实际流程回归。
- [x] **独立视频子批（本机 macOS Electron）：** 视频同步画面开关默认关闭。开启态验证画面与音轨同步、播放／暂停、跳段、循环、变速和切稿；关闭态回归第一批音轨流程。

## 完成门槛

- [x] 运行 `npm run typecheck`、`npm run check:changed`、`npm run check:architecture-guard`、`npm run check:desktop-selectors`、`npm run check:agent-evals:smoke`。
- [x] 运行 `npx vitest run src/db/desktop/schema.test.ts src/db/desktop/operationContract.test.ts src/db/desktop/projectAssetImport.test.ts src/db/desktop/attachments.test.ts src/db/desktop/projectExchange.test.ts src/db/desktop/projectExchangePayload.test.ts src/db/desktop/dailyBackup.test.ts`，加本片媒体锁与共享资料组合专项；词条排序留到词典阶段。
- [x] 运行本片媒体选源／换源／附件／拆合退役、`1d2 asset library UI` 和 `Dashboard browse` 的相关 Electron 用例，完成中英文实际操作、保存、重开及使用位置定位。三平台打包单列待办，不随本机结果勾选。
- [x] 运行 `npm run check:docs-governance`，记录结果、截图命令与格式冻结证据。
- [ ] 独立发布阶段复核既有资料开关的自用观察与正式发布条件；不由本批自动发布。

## 本批执行证据：普通换源与同录音版本

- 2026-12-06：最终精稿已执行。顶栏时间码右侧为媒体名与 FileHeadphone 图标，复用标准 ContextMenu；普通换源与明确确认的同录音版本共用选择器、回执和现有历史事务。成功反馈使用公共结果 Toast，不增常驻成功面板。
- `npm run check:changed -- --base HEAD`：12 个测试文件、121 项通过，CSS architecture／a11y／手动核对后的哈希基线、桌面选择器通过。另运行 schema／项目包／日备份／导入组合 81 项通过；补齐原有日备份测试中格式 40 的旧路径断言为已冻结的格式 41，不改生产备份格式。
- `npm run test:e2e:desktop-project -- --grep 'material source change:'`：6 项通过，中英文分别覆盖替换、撤销、重做后关闭全部 Electron 进程并重开读回；源资料身份及使用位置、正文和时间保持正确。早期用例覆盖同字节取消／提交、0.501 秒拒绝、0.500 秒明确勾选、960 暗色 140%、菜单键盘开关和焦点返回、Toast 整窗居中／底距 64 px。截图只留测试输出，未入 git。
- `node --experimental-strip-types scripts/probe-desktop-media.mjs .tmp/desktop-ffmpeg/ffmpeg /opt/homebrew/bin/ffmpeg`：真实 WAV／有声视频／无音轨／坏文件及 2.499／2.500／2.501 秒精确端点通过，静音前后缀与音轨解码回归通过。早期源比较曾按 16 kHz 样本容差；该准入算法已由 ADR-0170 退役，当前按音轨边界验证，不再用 0.5 秒判定。
- `npm run typecheck`、完整 architecture guard、docs governance、workflow verify 和 smoke evals 7/7 通过。证据限本机 macOS；未把三平台打包、真实模型识别质量、视频同步画面及完整规格的附件后续任务标为完成。


## 2026-12-06 稿件附件准备批

- 已记录词条图片、词条附件及排序留到词典阶段；稿件附件六帧精稿见设计文档；该准备批后用户已确认，实施证据见下文。
- 复用现有附件写入口，不新增格式。补充真实会话回归：资料同时用于两稿，仅解除其中一稿；撤销恢复原关系身份和加入时间，重做后重开读回；另一稿使用、原件字节、转写源空值保持；原操作回执可重试。
- 验证：`projectAssetImport.test.ts` 16 项通过（含既有稿件附件导入共享历史及 JYT 往返）；`npm run typecheck`、`npm run check:docs-governance`、`npm run check:dev-agent-workflow-verify` 及 `git diff --check` 通过。此批没有实施附件 UI，也未声称 Electron 附件流程已验收。


## 本批执行证据：稿件附件与使用位置

- 用户确认六张精稿，词条相关继续后移到词典阶段。入口为首页稿件更多菜单「附件…」；列表、全类型选择、原子导入并加入、预览和移除确认接通。加入时间及关系 ID 稳定排序，转写源独立，缺失原件保留可见附件且可移除；提交新关系时重查原件存在与路径安全。
- 新增 `assets.manuscriptAttachments` 按稿件索引读取，公开输入校验拒绝越界字段及不存在／已删除稿件，不增加格式字段。写操作复用原回执与共享历史；响应丢失后冻结选择并核实同一回执，不重复提交。
- 使用位置在资料库中只读，撤除资料侧通用新增／编辑关联菜单；转写源打开稿件，稿件附件打开对应列表并聚焦资料。项目／语段旧入口、旧关联字段和拆合分配的完整退役仍为下一批；词典代码和交互保持原有行为，未借本批实现词条专用附件。
- `check:changed -- --base HEAD`：9 文件 90 项通过，CSS architecture／a11y／基线／桌面选择器通过；之后补充的完整包与日备份附件回归与该文件其余测试共 17 项通过。独立 schema、attachments、projectExchange、projectExchangePayload、dailyBackup 另 46 项通过。合计当前相关定向测试 137 项。
- 8 项 Electron 流程通过：中英 × 附件保留／移除后关闭整个进程重开，共 4 项；媒体选择器与旧关联兼容／拆合回归中英各 2 项。覆盖导入原子加入、重复添加禁选、取消、撤销／重做、关系身份和加入时间、真实使用位置定位、原转写源不变、原件可读；960 深色／140% 按钮实测 44.8 px、字号 18.2 px，截图核对 ghost 按钮与无横向溢出。
- 运行命令：`VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 JIEYU_DESKTOP_TEST_FFMPEG_PATH=<已有打包 FFmpeg 路径> npm run test:e2e:desktop-project -- --grep 'manuscript attachments:|1d2 asset associations UI|material source picker:'`。运行截图留在 `test-results/`，不入 git。此前失败分别为测试入口定位／关闭等待、未提供探针环境及旧通用编辑断言，已修正并完整重跑通过；备份新增夹具补齐稿件语言角色后通过。
- `npm run typecheck`、完整 architecture guard、docs governance、dev-agent workflow 通过；agent evals smoke 7/7。公开指南及场景登记已同步，CSS 基线仅在实读截图后更新。本机验收为 macOS Electron，不代表 Windows／Linux 打包验收。


## 本批执行证据：项目／句段通用关系退役

- 按已确认范围退役项目标题及句段通用关联入口、`project_id`／`unit_id` 关系、拆分／合并资料分配 UI、输入、预览及历史负载；公开输入与项目包导入拒绝旧分配字段和旧关系列。稿件附件拒绝用途备注／追加限制；词条既有兼容字段及编辑路径留到词典阶段，不新增词条能力。
- ADR-0169 冻结格式 42，人工列合同、DDL 约束、交换闭包及日备份同步；按既有无迁移合同拒绝格式 41／未来格式／同号异构且不改变原字节。真实 `unit_text_audios` 的身份、文件持有、合并数量上限与取舍保留。清除回归发现软删媒体被误判为未核实，改复用允许软删的现有文件状态检查，播放授权和未知清除仍阻止永久清除。
- `npm run check:changed -- --base HEAD`：20 文件 254 项通过；额外 formatFreeze、attachmentHold、attachments、projectExchangePayload、recordingTarget、sessionHistory 共 41 项通过。覆盖真实公开录音写入、拆合、撤销／重做、重开、原件字节及完整包读回；一万资料／两万关系与一千真实录音消费者反查通过。合并预览陈旧时仍禁提交，结果未知时保留核实按钮，补充定向回归。
- 本机 macOS Electron 共 15 项通过：中英 × 合并／拆分／恢复原状三种进程重开 6 项，稿件附件中英保留／移除 4 项，资料信息和引用生命周期 4 项，真实录音超过数量上限的取舍 1 项。界面截图核对拆合不再显示资料分配；原件读取与写后重开均走实际会话接口。录音上限用例使用其既有 Dashboard 关闭夹具，其他 14 项使用 Dashboard 开启夹具；不跳过测试。
- 复现命令：`VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 JIEYU_DESKTOP_TEST_FFMPEG_PATH=<已有打包 FFmpeg 路径> npm run test:e2e:desktop-project -- --grep 'asset relation retirement:|manuscript attachments:|1d2 asset information and association contract|1d2 asset lifecycle reference'`；录音上限：`VITE_DESKTOP_DASHBOARD_V1_ENABLED=0 npm run test:e2e:desktop-project -- --grep 'merge boundaries recordings-cap'`。截图位于 `test-results/`，不入库。本批不代表 Windows／Linux 打包验收。
- 完整 architecture guard、docs governance、dev-agent workflow、CSS architecture／a11y／基线／桌面选择器通过；agent evals smoke 7/7（含 typecheck）。公开指南与场景登记同步，指南构建／检查 37 场景通过。


## 非词条整体验收收口（2026-12-06）

- 新增 `manuscriptSource.test.ts` 组合：两稿共用同一资料作源且都把它加入附件，第三稿选同字节独立资料。换版本只改变目标稿源用途；旧资料、其他稿、附件关系身份／加入时间、原时间及删除保护在撤销、重做、关闭重开后均保留。完整 JYM 及实际 `restoreDailyBackup` 恢复入口核对三稿和两份原件字节；所选稿 JYT 只含自身源／附件关系，不带其他稿和无关独立资料。
- `material-source-change.spec.ts` 中英 × 替换／撤销／重做三种进程重开，新增共享稿、同字节独立资料、附件及原件可读／删除保护断言；打开项目选择器限定主内容区，适配现行壳层重复入口。
- 附件中英实际流程补 1440／960 × 100%／140% × 明／暗共 16 个组合。逐一核对弹层无横向溢出、Enter 进入选择、搜索无匹配、Tab 在弹层内、Escape 取消后关系 ID 不变；已实读英文宽亮／窄暗 140% 截图。资料库取消原生导入的焦点恢复曾早于忙碌状态提交，修正为状态提交后的 UI effect；现有中英公开流程保留焦点断言并复验。
- 定向 Vitest：schema、operationContract、projectAssetImport、attachments、projectExchange、projectExchangePayload、dailyBackup、manuscriptSource、attachmentHold、projectAssetRetirement 共 10 文件 92 项通过。`check:changed -- --base HEAD` 通过，包含媒体源 16 项及 CSS architecture／a11y／哈希基线／桌面选择器；完整 architecture guard、typecheck、agent evals smoke 7/7、docs governance 和 workflow verify 通过。
- Electron 非词条整组 21 项通过（Dashboard、资料库、选源、共享换源、附件、真实录音拆合），另真实媒体导入资格中英 2 项通过。首轮换源旧定位和资料库焦点失败后修正复验；媒体夹具首轮误用解码专用 FFmpeg 生成 `lavfi`，按已有双路径合同显式指定生成器；媒体用例的首次打开与重启也适配当前项目入口／自动恢复合同后重跑，不扩大产品解码器能力。
- 复现：`VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 JIEYU_DESKTOP_TEST_FFMPEG_PATH=<打包解码器> JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH=<夹具生成器> npm run test:e2e:desktop-project -- --grep 'manuscript attachments:|material source change:|material source picker:|asset relation retirement:|1d2 asset library UI|Dashboard browse|project material use:'`。截图留在测试输出，不入库；指南构建及 37 场景检查通过。三件套按本机证据拆分销账，没有将整份规格标为全完成。
- 仍保留：视频同步画面下一批先补精稿；词条图片／附件／排序及兼容关系清理留词典阶段；跨平台打包、真实模型视频音轨、并行分支格式集成和独立发布条件待相应阶段验收。本批无新格式、无新增依赖、不发布。


## 视频同步画面准备批（2026-12-06）

- [x] 核对现有媒体 URL／WaveSurfer／控制器和成熟原生媒体模式；实读 Pixso 基准与公共组件，现行视觉统一为 V2 六帧，过期 V1 画布已清除。实施落位与固定验证矩阵写入 design.md。
- [x] 用户已随 V2 确认视频开关、双布局／左右换边／拖拽、隐藏重开及画面回退，外观以 V2 为准。
- [x] 确认后已实现默认关闭的独立视频开关、同一播放时钟与受限视频识别，回归关闭态音轨路径。
- [x] 完成播放／暂停／跳段／循环／变速／切稿、实际帧时间及中英宽窄明暗键盘验证；保留已有项目数据与词典后移边界。

准备批仅新增设计与计划，不把视频任务勾成已实现；不以精稿证明运行同步。


## 视频布局精稿修订批（2026-12-06）

- [x] 按用户要求两种模式都能主动切换、都能拖动边界；正常、拖拽和窄窗左右态以现行 V2 精稿及运行验证承接，已清除被替代的 V1 画板索引。
- [x] 记录各模式独立比例、尺寸保护、重置、取消拖拽和键盘调节；复用既有分隔线交互，保持单一播放时钟及词典后移边界。
- [x] 随 V2 确认后已实现并验证模式切换、拖动、键盘、边界夹取及播放状态不变。


## 左右位置与居中精稿修订批（2026-12-06）

- [x] 用户要求左右模式可将视频放左或右，并纵向居中；左右位置、宽度和居中合同由现行 V2 三项布局选择及运行证据承接，已清除被替代的旧帧。
- [x] 规格记录换边保持视频比例、标题固定顶部、实际画面在剩余区域 contain 居中及分隔线方向换算；词条继续后移。
- [x] 随 V2 确认后已实现并实测双位置、双画幅、拖拽、窗口变化与播放状态不变。


## 布局入口图标化准备批（2026-12-06）

- [x] 将全部视频布局文字入口换成公共 IconButton／Lucide PanelsTopLeft，记录 tooltip、可访问名称与菜单键盘规则；核对宽亮、窄暗及 28／39.2 px 实读尺寸。
- [x] 随 V2 确认后已实现；保留上下／左右、视频左／右、拖拽与居中行为，词条继续后移。


## 布局菜单图标选项准备批（2026-12-06）

- [x] 按用户要求将三个排列选项及重置动作改为图标，保留标准菜单表面、当前项勾选与分隔线；补深色 140% 菜单和悬停提示。
- [x] 记录 PanelTop／PanelLeft／PanelRight／RotateCcw、tooltip、可访问名称和菜单键盘语义；截图与三组尺寸 readback 通过。
- [x] 随 V2 确认后已实现并实测横向图示选择器的鼠标／键盘操作及选中状态，取代 V1 细长菜单。


## 标准播放器 V2 准备批（2026-12-06）

- [x] 按用户要求重做控制栏与布局选择：研究原生 video／Premiere 监视器，复用现有媒体元素、actions 和公共控件，不新增播放器依赖。
- [x] 新建 `221:5617` 六帧，旧 V1 外观及 14 帧现已清除，共用图标主件迁至组件页；截图核对底部进度和播放控制、横向布局图示、宽窄明暗、循环倍率及失败回退，读回尺寸与 contain 比例。
- [x] 用户确认 V2 六帧、标准控制栏、横向布局选择及全屏入口，授权默认关闭开关实施。
- [x] 增补双处控制同步、进度寻址、音量、图示键盘、全屏及窄窗两行验证；保留原视频测试矩阵、默认关闭和词典后移范围。


## 视频同步画面 V2 实施与本机验收（2026-12-06）

- 默认关闭 `VITE_DESKTOP_VIDEO_SYNC_V1_ENABLED`，没有新增依赖或格式。开启时以原件的原生 video 作为 WaveSurfer 唯一媒体实例，媒体元数据经现有令牌协议限界读取；关闭时不创建视频元素、不发视频事实查询，视频原件仍可走音轨工作流。上下／左右、左右换边、独立比例、拖拽／取消／夹取／键盘／重置均只改变会话视图。
- 复现开启态：`VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 VITE_DESKTOP_VIDEO_SYNC_V1_ENABLED=1 JIEYU_DESKTOP_TEST_FFMPEG_PATH=<本工作树打包解码器> JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH=<系统 FFmpeg 夹具生成器> npm run test:e2e:desktop-project -- --grep 'video sync V2'`。窗口保持脚本默认隐藏。关闭态去掉视频开关，同一中英用例回归原音轨播放与无画面入口。
- 合成 H264＋AAC 横／竖视频、MPEG4 不支持画面和纯 WAV，经真实导入／开稿入口验证。中英开启 2 项及默认关闭 2 项通过；包含实际帧回调与媒体时钟、暂停位置稳定、进度寻址及句段跳转、至少三次范围循环、0.75×／1.5× 实际速度、音量、布局节点身份不变、隐藏重显、全屏进入／退出／能力缺失及焦点返回、菜单图标键盘和 Esc、两轴键盘与指针拖拽、取消恢复、1440／960、100%／140%、明暗、双画幅居中、视频→视频／音频切稿、MPEG4 显式回退音轨并恢复位置，完整进程重开读回原句段时间与可播视频。
- 修正验收发现的交互问题：拖拽取消不依赖当前焦点，菜单 Esc 优先于图标 tooltip；三个图示使用互斥 radio 与漫游焦点，重置独立。视频底部倍率菜单向上展开；音量滑条在图标悬停或键盘焦点内显示，窄窗保留两行。公共图标提示进入当前原生全屏表面，避免提示被全屏遮掉。
- 定向 Vitest 33 项、公共 IconTip 14 项及视频流事实 6 项（共 53 项）通过；路径检查、typecheck、CSS architecture／a11y／哈希、桌面选择器、完整架构守卫、docs governance、workflow verify、smoke 7/7 通过。哈希在核对实际合成媒体截图后更新。截图位于本机测试输出，未进入版本库。
- 视频流事实排除音频内嵌封面，且不读取 null 输出流作为原件事实；取消前后都核对信号。纯音频及失败状态不会误报视频可用。
- 指南影响：本片默认关闭，不将试用开关写入正式操作指南；新增媒体 token 不改变现有语义变量值，既有正式教学图不受影响。默认启用与正式指南更新保留独立发布门槛。
- 尚未覆盖 Windows／Linux 打包和真实用户视频／真实模型质量，保留跨平台与发布阶段待办；词条图片、附件、排序和兼容关系清理继续留到词典阶段。


## 审查后重新开启验收（2026-12-06）

非词条主线暂缓验收完成。旧批次证据不覆盖以下组合，须逐项补回归并重新读回验证：

- [x] P1：重开后移动句段，再改长度，较短版本预览与提交均保护可撤销的原始终点。
- [x] P1：同字节独立资料不能绕过换源历史对资料 ID 的持有。
- [x] P1：视频非空短音轨尾部不能截断媒体时间轴，导入后重开保持合法静音尾段。
- [x] P2：损坏但存在的原件不能新增稿件附件关系。
- [x] P2：换源预览异步校验原件，复用单次预览相同文件结果，保持身份与并发校验。
- [x] P2：两个媒体选择器按 100 条递增展示，并覆盖第 101 条、搜索及选择。
- [x] P3：产品现状入口更新为当前能力，区分词典兼容范围。

### 本批修复验证记录

- 先复现后修复：原生产路径的定向测试得到历史终点 4500／5000、共享资料允许清除、视频 1.25／2 秒及损坏附件仍可新增四个失败；选择器 101 条首屏与同步预览另各有失败回归。修复后逐项转绿，旧批次数据不累计到本批。
- 扩展数据回归：`npx vitest run src/db/desktop/{manuscriptSource,projectAssetOperations,projectAssetPurge,unitEdges,sessionHistory,projectAssetFiles,schema,operationContract,projectExchange,projectExchangePayload,dailyBackup,attachments}.test.ts electron/{mediaProbe,mediaVideo}.test.ts src/pages/DesktopMediaPicker.test.tsx`，15 文件 176 项通过。覆盖移动再缩短、预览与实际提交、共享身份持有及重开解除历史、损坏拒写后重开、并发改字节／会话失效、不同描述共用路径及回执重放。
- `npm run check:changed -- --base 50da696fd` 通过，11 文件 142 项（与上项有重叠，不相加），CSS architecture／a11y／89 文件哈希零变化、桌面选择器零违规。512 MiB 原件实测：15 文件组总耗时 483 ms、事件循环最大间隔 7 ms；路径检查重跑为 526／10 ms，均低于 200 ms 阻塞门槛。总摘要读取耗时仍随文件大小增加。
- 打包 FFmpeg 实测：`node --experimental-strip-types scripts/probe-desktop-media.mjs .tmp/desktop-ffmpeg/ffmpeg /opt/homebrew/bin/ffmpeg` 通过。画面 2 秒／音轨 1.25 秒时探针保持 2 秒，最后 0.5 秒为静音；纯音频 2.499／2.500／2.501 秒精确边界保持。Electron 导入用例显式核对完整进程重开后的 `media.duration`、波形总长与静音尾段。
- 本批 macOS Electron 已验证中英文：附件 4 项、普通／同版本换源及撤销重做重开 6 项、既有换源选择器 2 项、101 条分页 2 项、真实媒体导入 2 项、视频 V2 开启 2 项／默认关闭 2 项、项目概览 2 项，共 22 个独立用例。首轮分页中文定位误用“更换”而实际标题为“更改”，修正测试定位后中英重跑通过；补截图后再跑分页 2 项通过。分页 WAV 夹具按真实采样率计算时长，不再硬编码 16 kHz。
- 桌面复现：`VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 VITE_DESKTOP_VIDEO_SYNC_V1_ENABLED=1 JIEYU_DESKTOP_TEST_FFMPEG_PATH=<打包解码器> JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH=<系统夹具生成器> npm run test:e2e:desktop-project -- --grep 'media picker paging:|project material use:|material source change:|material source picker:|manuscript attachments:|video sync V2|1d-1 project overview snapshot'`；关闭态去掉视频开关，仅跑 `video sync V2`。测试窗口保持默认隐藏。已实读分页中英文运行截图，图片留本机测试输出，不入库。
- 三份规格与产品现状入口已同步。修复项勾选表示上述本机回归通过，**非词条整体验收仍待复核**；词条保持词典阶段，Windows／Linux 打包、真实用户视频与真实模型质量、正式发布仍单列。

- 最终工程门禁：typecheck、修改源文件 ESLint 零警告、完整 architecture guard、docs governance、workflow verify、agent evals smoke 8/8 通过。新增组合保护 eval 固定本批回归入口；生成的 smoke 运行报告不纳入本次提交。


## 二次审查跟进（2026-12-07）

- [x] 核实“重连被旧源校验阻断”：`attachMedia` 确有此限制，但实际修复入口是资料预览的 `assets.reconnect`。新增已赋时来源缺失／损坏各一例，经主进程使用的公开调用入口重连后重开，资料身份、稿件、句段原值和可用性均不变。两个新增回归在修改生产代码前已通过，没有放宽换源与版本替换的原源校验。
- [x] 消除验收状态歧义：requirements.md 的产品标准不再使用实施勾选；新增独立、未勾选的非词条整体验收复核项。之前的修复和本机证据仍在 tasks.md，整体继续待复核。
- [x] 复现并修复实测边界：5／5.50003 秒原实现误放行；取消采样取整后两个方向均拒绝，并保留恰好半秒、浮点尾差与历史时间保护。
- [x] 时间历史 switch 显式列举无时间影响类型，未知分支以 never 约束；后续新增类型未分类将使 typecheck 失败。
- 风格判断项本批不扩大成通用重构；没有新增控件、状态管理抽象、错误协议或依赖。

### 本次运行证据

- 红测试：`npx vitest run src/db/desktop/manuscriptSource.test.ts`，修改生产代码前 26 项通过／1 项失败；两个原件重连新增用例均通过，唯一失败为 5／5.50003 秒被错误放行。修复后加反方向，`npx vitest run src/db/desktop/manuscriptSource.test.ts src/db/desktop/projectAssetContent.test.ts` 为 2 文件 44 项通过。已有 `desktop-material-history-and-timeline-protection` eval 覆盖本文件新增回归。
- macOS Electron：`VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 JIEYU_DESKTOP_TEST_FFMPEG_PATH=<打包解码器> JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH=<系统夹具生成器> npm run test:e2e:desktop-project -- --grep 'material source change:|1d2 managed image audio preview diagnosis and identical reconnect'`。换源／撤销／重做／完整进程重开中英 6 项通过；重连旧用例 2 项在已恢复字节后因旧的“音频时长未知”断言失败，当前导入探针实际保存 0.1 秒。按现行资格规格更新为保存时长 0.1 秒，单独重跑重连中英 2 项通过。共 8 个独立桌面用例，不累计前批数量，默认隐藏窗口。
- typecheck 通过；`npm run check:changed -- --base db9f2c95` 通过（28 项；与 44 项重叠不相加），桌面选择器零违规；完整 architecture guard、docs governance、workflow verify 通过。本批不改 UI 外观或 CSS。

- 最终 smoke 8/8 通过，含 typecheck、历史／时间保护和本次新增回归；运行生成报告不提交。整体验收继续待复核，词典、跨平台和发布范围不变。


## 非词条整体验收复核与准入修订（2026-12-07）

本轮用户确认取消 0.5 秒硬门槛，并明确三个前提：新版按实际音轨终点保护时间（相等允许）；突出时长差和开头剪切导致全文错位的提示；旧源摘要／时长读数据库，原件失效不阻断恢复和换版本。当前决定见 ADR-0170，旧批次容差与“先恢复旧原件才允许换版本”的记录只作历史，不再是准入。

- [x] 完整桌面组合：已赋时来源缺失／损坏，原生文件选择取消、错误字节拒绝、同内容重连、完整进程重开；普通同字节换源及撤销／重做；旧源再次失效仍可换到显著更长的版本，恢复历史目标后撤销／重做，三种结果各自完整重开。同步核对正文／时间、共享消费者、附件、使用位置和实际原件字节。
- [x] 媒体边界：实际音轨 1250 ms／画面 4000 ms，标注到 1250 允许、到 1251 拒绝；候选改变不提交；重开仍保留原视频媒体时长。打包 FFmpeg 实测画面 8 秒／音轨 1.25 秒，普通导入与换源音轨终点分别测量。
- [x] 非词条回归：资料 UI／开稿／101 条分页、附件、真实语段录音拆合、交换与日备份、回收／持有；视频开关开／关回归。
- [x] 工程门禁及中英文暗色 960／140% 确认面板检查，三份规格和产品现状同步为与证据相符的本机范围。

本机验收不代替 Windows／Linux 打包、真实用户媒体和真实模型质量、开关自用与正式发布。词条相关仍留到词典阶段；自动声音平移比对本次不实现。

### 本轮验证证据与结论

- **本机范围通过。** macOS Electron 合成流程的非词条整体验收复核通过；本轮 27 项开启态定向流程全部通过，另默认关闭视频开关 2 项通过，共 29 个独立用例，不加前批数量。6 条完整重连／换源组合覆盖中英文及提交／撤销／重做三种重开结果。新候选 8 秒对旧记录 2 秒，差 6 秒显著显示且仅提示；实际越界 0.1 秒音轨被拒绝。缺失／损坏原件可从资料预览重连，旧源再次失效也能直接选择合格新版。
- 开启态复现：`VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 VITE_DESKTOP_VIDEO_SYNC_V1_ENABLED=1 JIEYU_DESKTOP_TEST_FFMPEG_PATH=<打包解码器> JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH=<系统夹具生成器> npm run test:e2e:desktop-project -- --grep 'material source change:|manuscript attachments:|asset relation retirement:|project material use:|material source picker:|media picker paging:|1d2 asset library UI|Dashboard browse|video sync V2'`；关闭态去掉视频开关，仅跑 `video sync V2`。窗口保持默认隐藏。
- 桌面整组包括 Dashboard 1、稿件附件 4、完整换源组合 6、开稿选源 2、101 条分页 2、真实语段录音拆合 6、资料库 UI 2、真实媒体资格导入 2、视频同步开启 2。首条组合测试曾把重启会清空的内存 held 状态误作持久结果比较，及在重开未选稿时点击转写导航；修正测试为比较持久关系／身份，并从首页打开稿件，未修改产品绕过失败。
- 数据／媒体回归：21 文件 216 项通过，覆盖资产持有与回收、附件、真实录音、格式、编辑回执、交换、每日备份和恢复、历史、异步文件并发及音轨端点。实际命令：`npx vitest run src/db/desktop/{manuscriptSource,projectAssetOperations,projectAssetPurge,unitEdges,sessionHistory,projectAssetFiles,projectAssetContent,desktopCall,schema,operationContract,projectExchange,projectExchangePayload,dailyBackup,attachments,projectAssetRetirement,attachmentHold}.test.ts electron/{mediaProbe,mediaSourceDuration,mediaVideo}.test.ts src/pages/DesktopMediaPicker.test.tsx src/desktop/transcriptionAudio.test.ts`。
- 新规红测试先得到 6 项旧容差拒绝失败；修复后用越界准入代替旧半秒边界。公开调用测试明确覆盖：画面／持久媒体时长 4 秒而音轨 1.25 秒，1250 ms 相等允许、1251 ms 越界拒绝；补 0.29 秒恰好容纳 290 ms，以及 1.249999 秒不得向上取整放过 1250 ms。写后重开媒体仍为 4 秒。旧原件缺失／损坏时读数据库旧事实，目标自身真实核验；撤销目标缺失则拒绝并保留历史，重连恢复后可撤销及重做并重开。
- 真实打包解码器：`node --experimental-strip-types scripts/probe-desktop-media.mjs .tmp/desktop-ffmpeg/ffmpeg /opt/homebrew/bin/ffmpeg` 通过，画面 8 秒／PCM 音轨 1.25 秒分别得到 8 秒媒体轴与 1.25 秒音轨终点；既有视频前后静音和非空短尾保留。本机 512 MiB 候选校验总耗时 626 ms、事件循环最大间隔 10 ms；路径门再测 470／8 ms，均不阻塞主线程超过 200 ms。
- `check:changed -- --base 19df008fa` 通过（4 文件 48 项，与上项重叠不相加），CSS architecture／a11y／89 文件哈希零变化、桌面选择器零违规；typecheck、完整 architecture guard、docs governance、workflow verify 和 smoke 8/8 通过。新实际音轨／失效旧源回归并入既有 `desktop-material-history-and-timeline-protection` eval。
- 已实读中英文 960／140% 暗色运行截图，检查粗体时长差、剪头错位说明、确认框与按钮、无横向溢出。Pixso 三帧与运行图对照；截图只保留本机，不入库。旧时长事实刷新写入已移除，版本验证不再改短 `media.duration`，无新格式和依赖。
- **继续留待后续：** 词条图片／附件／排序及兼容清理属于词典阶段；Windows／Linux 打包、真实用户视频／真实模型质量、自用开关与发布门槛仍未签收；自动声音平移比对未实现。
