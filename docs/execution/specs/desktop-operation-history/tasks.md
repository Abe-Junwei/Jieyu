---
title: 1d-5 操作历史面板与跳回 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-13
source_of_truth: desktop-operation-history-spec
---

# Tasks — 1d-5 操作历史面板与跳回

按 [主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md#项目工作区五片执行与销账)和 [ADR-0154](../../../adr/0154-workspace-foundation-format-and-coordination.md)推进。2026-12-12 用户授权执行，使用独立分支 codex/1d5-implementation。

## 基线记录（2026-12-12，main 87858265f）

- [x] 对照 [D10／D11](../../governance/project-workspace-forwarded-scope.md)、前四片和主进程调用链，更新[设计](./design.md)。项目／独立稿件、跨对象共享、操作后位置、原子跳回已定。D11 移交查询协调。
- [x] `npm run typecheck` 通过。运行 `npx vitest run src/db/desktop/{sessionHistory,sessionHistory.fuzz,editReceipts,projectMetadata,projectAssetOperations,layerStructure,textLanguages,unitTextUndo}.test.ts`，8 文件 121 项通过，覆盖既有稳定身份、分组、单步回执失败、共享阻断、拆合与重开等。
- [x] `npm run test:e2e:desktop-project -- --grep "1d-1 input history grouping"` 在独立依赖齐备后运行两次，单用例断言均通过。两次均记录两次未处理的 `desktop:call → text draft conflicts`。该用例覆盖延迟保存回复、连续输入、合成组词事件和撤销重做，未断言未处理拒绝，单步路径由 [#771](https://github.com/Abe-Junwei/Jieyu/issues/771) 独立跟踪，不阻塞 1d-5。
- [x] 临时 Vitest 探针复用 projectMetadata.test.ts 的 SQLite 夹具，从 callDesktopSession 写项目与甲乙两稿，含乙稿 redo。messages.append 缺会话和 AFTER INSERT 触发器 RAISE(ABORT) 均保留完整历史及修订，消息列表仍空。成功发消息、analysis.apply 改词性、attachments.finishCleanup 读到已有 cleanup_unknown 各自清空三栈，逐例重新建历史确认。运行时枚举 69 项 clear，探针已移除。

## 首批实施证据（2026-12-12，基于 1786728e4）

- 前置核对：1d-4 [#768](https://github.com/Abe-Junwei/Jieyu/pull/768) 已合并。gh pr checks 768 显示 10 项通过，包括 [desktop-flow](https://github.com/Abe-Junwei/Jieyu/actions/runs/48959681259/job/150585841349) 和 Chromium。真实中文选词、Esc、回车及重开沿用 [1d-4 手验记录](../desktop-multilingual-text-marking/tasks.md)。旧账本 D08／D09 未勾，本批不代销账。
- 写者入口：原 69 项拆为 36 项保留与 33 项按业务结果判定。operationContract.test.ts 独立枚举。项目与两稿、乙稿重做、发消息成功／失败、重复分词、分析改词性、备注及外层提交失败在 projectMetadata.test.ts 实测。两类清理验证等待期间的新编辑。其余领域仍需逐项核对，特别是定义引用与空修改。
- history.readSummary、history.jump、history.drop 已接主进程与客户端。测试覆盖共享步骤第二步阻断、独立短路径、已提交重放与换目标冲突、三范围附件改名丢回复、回执失败、数据库重连代次与关闭会话重开。manuscriptSource.test.ts 验中间源缺失、探测期间重连及双向换源。旧转写入口见下轮核验。
- 定向 Vitest 30 文件 362 项通过，另加中间源用例通过。随机拆合、单步和跳回复用 sessionHistory.fuzz.test.ts 的固定种子与 40 组序列。Apple M3 Pro 单次临时 Vitest 探针在真实 SQLite 项目反复切换同一语段跳过状态，502 行摘要 0.24 ms／64797 字节，跳回 500 步 137.65 ms，结果 JSON 178 字节。未含 IPC、渲染、媒体探测，未作为性能验收。临时探针已移除。
- `npm run test:e2e:desktop-project -- --grep "1d-1 input history grouping|1d-5 writer IPC"` 两项通过。后者经 Electron 实际写者 IPC 发消息、跳回两步及重做，未操作新面板。前者仍有两次 #771 未处理拒绝。P3 精稿、菜单、面板与实机验收未实施，D10 未退出。

## 旧入口与候选稿核验（2026-12-12）

- 旧转写入口在撤销／重做冲突回滚后取得原帧、会话代次与所有关联范围修订，显式放弃走 history.drop。editReceipts、desktopTranscriptionEdgeActions、DesktopTranscriptionWorkspacePage.selection 共 61 项通过。新编辑插入和撤销新编辑回到同一帧后，原提示均无法放弃，核对数据库回读。
- Electron 两条历史用例断言通过，#771 仍复现。首页临时探针初次漏处理保存确认超时，修正后独立运行通过。开启 dashboard v1，以合成项目走查继续编辑、放弃、改名保存、撤销时注入一次 IPC 拒绝、重做及进入转写，观察 1280×820 与 960×680。探针已移除，未运行新增面板。
- projectMetadata.test.ts 37 项通过，含双向第二步共享受阻的全量回滚，以及单独重做安全一步后核对甲乙稿标题。扩展 `npm run test:e2e:desktop-project -- --grep "1d-5 writer IPC"` 通过，真实 IPC 收到阻断稿件、共享帧、零安全步与空目标，重读项目历史、资料名称和后改正文均保留。
- Pixso 294:1 已按用户确认改用图标入口并采用，见[设计](./design.md)。

## P0 进入条件与既有缺口

- [x] 核实 1d-4 的 D08/D09 实际退出、真实输入法和 CI 证据。1d-1 至 3 按已销账范围做回归。核对各域 frame、分组、回执、后改、持有与 clear 操作，发现缺口回所属域。
- [x] 按[清栈策略表](./design.md#12-p0-清栈操作逐项策略)在 operationContract、historyInvalidation 和 desktopCall 逐项落地。在 operationContract.test.ts 比对运行时操作集与独立预期，新增或改类须显式选择策略，禁止未知操作默认清全会话。
- [x] 先覆盖 useDesktopConversations → messages.append 和 useDesktopAnnotationWords → analysis.apply。经 UI 发消息后项目、甲乙稿与重做均保留。改甲稿分析只中断甲稿，乙稿与项目独立步骤仍可执行。另验 retime 使用 manuscriptId，带配置导入、缺配置拒绝和备注各宿主。
- [x] 同步写走 callDesktopSession → withHistoryTransaction → runContract。保留外层候选机制，变更前解析宿主，失败抛出丢弃候选。用 sessionHistory.test.ts 固化上述失败探针，另验有 viewScope 的拒绝、局部清栈后外层提交失败、重放、空改动和重开读回。
- [x] 外部协调单独处理。移除 finish 对两类清理的无条件失效。mediaCleanup.test.ts、attachments.test.ts 分别覆盖拒绝、failed／unknown、cleanup_pending／cleanup_unknown、已完成重放、成功及异步等待时新增编辑。保留清理状态记录，断言无误清、无悬空文件及旧会话污染。
- [x] 在 sessionHistory.ts 按范围保存最近一次中断的原因、受影响对象与修订，随候选提交发布。按改动前后依赖确定范围，清栈同步处理共享帧，在关联栈标明边界，阻止跨缺口回放；独立可达步骤保留。空改动、失败及回执重放均不产生中断。
- [x] 分域复核其余策略，含词条、字段宿主、来源、模型候选、投递与文件清理。运行 `npx vitest run src/db/desktop/{operationContract,sessionHistory,messages,analysis,mediaCleanup,attachments}.test.ts`，保留每类成功、拒绝、无变化与共享依赖证据。
- [x] 确认[需求 §2、§5](./requirements.md)的入口及共享确认，单独确定[备注适配](../../plans/desktop-note-history-adaptation-2026-12-11.md)的先后。用户确认普通点击直接跳回，跨范围先确认，菜单与页面按钮并存。备注先按宿主局部中断，完整撤销另做。面板成稿另验。
- [x] 实际核对首页和转写单步、快捷键、取消／失败／恢复，记录 revision、截图或 trace。确认行为后可与 P1、P2 并行完成 Pixso 候选、用户确认与采用，先于 P3 实施。

## P1 写者摘要与路径（先只读）

- [x] 在 operationContract、desktopCall 和 client 注册 readSummary。校验项目、会话代次和范围，单次给出轻量行与修订表，空栈读取无副作用。核对软删稿可达及标题缺失。
- [x] 实现纯路径计算，覆盖空、起点、当前、双向、旧目标、重做后分叉以及清栈。主进程拒绝多传／漏传范围；无关编辑允许继续。
- [x] 对每个范围投影共享记录，确认不泄露载荷且不受筛选影响。回归 Dashboard、转写、对齐栏与视频现有单步接口。用 `sessionHistory.test.ts`、新增 `historyJump.test.ts` 验证。

## P2 一次提交与安全恢复（先经业务入口验证）

- [x] 复用 historyCommands 单步内核，接 history.jump、historyJump 回执及 inspect 映射。对照连续单步的最终内容、身份、修订和文件持有。跳回只留一条命令回执。
- [x] 项目＋甲乙共用附件：资料改名→乙改正文→项目另一次编辑→项目跳回改名前。验证乙阻断时最后一次项目编辑也保留；点「跳到阻断前」仅撤最后一次项目编辑，再处理乙稿后可越过原阻断，三个范围共享帧只移动一次。反向重做同验。另测项目后改阻断稿件、首步受阻、提示过期及新请求再次失败。
- [x] 异步核验中间源、端点、文件戳和会话代次，事务内逐步检查待对齐、后改、代际和权限。覆盖探测中换源、缺失文件、完成对齐后双向跳回、待对齐文字保留与即时清除保护。
- [x] 注入第 N 步 stale、回执插入失败及最外层提交失败。对比全部栈、文件持有、活动时间、修订和数据库读回，保证失败无残留。关闭连接重开核对。
- [x] 验证丢回复查证、同号同载荷、换目标冲突、查证不可达及迟到响应。独立 drop 拒绝过期提示与中间帧。经真实 IPC 核实阻断定位信息可达。
- [x] 运行基线 Vitest 及 `npx vitest run src/db/desktop/{historyJump,projectAssetPurge,projectSession}.test.ts electron/mediaSourceDuration.test.ts`，扩展随机拆合回放，测量长历史列表、深跳及回执大小，记录机器、规模、摘要和回执大小、主进程耗时。优先检查整会话复制和重复扫描，保留单次提交语义。

## P3 入口和反馈（精稿已采用，分项验证中）

- 2026-12-12 在 f60e61584 上接入默认关闭的 `VITE_DESKTOP_OPERATION_HISTORY_V1_ENABLED`。首页标题旁、转写工具栏首位与编辑菜单共用面板。暂不在已发布教程中宣称默认可用。原窗口最小化和撤销／重做菜单行为保留。
- 产品首页使用 `VITE_DESKTOP_DASHBOARD_V1_ENABLED=1`。开关 true 和 false 分别运行 `npm run test:e2e:desktop-project -- --grep "1d-5 writer IPC|1d-1 input history grouping"`，两项均通过。1d-1 仍记录 #771。开启时验证菜单注册、菜单回调、图标、Esc 焦点、确认取消、关联文稿定位、方向键和 Enter、正文撤销和重做、SQLite 与时间轴读回。未模拟实际系统组合键。
- 另用临时中文探针在 960×680 深色运行相同流程并核对截图，英文亮色对照通过。已移除探针，保留英文开关回归。段号按记步时顺序记录，撤回创建之后重做仍保留原号。DesktopOperationHistoryPanel.test.tsx 验证安全前缀只交相关修订、查证原请求及刷新失败只读重试。
- P3 首轮 check:changed 16 文件 201 项通过，类型、架构、CSS、pre-commit 与完整评估 26 项通过。D10 不销账，继续核实长历史、真实输入法、在途保存、撤销创建后视图、媒体及完整关项目重开。

- 2026-12-12 f0b598b2 上复现时间编辑未提交就读取历史。DesktopTranscriptionWorkspacePage.selection.test.tsx 注入延迟，原顺序 move → read → saved，修正为 move → saved → read。写入未完成时间草稿失败时保留输入、不打开面板。转写复用离开守卫，等当前时间写入并释放正文编辑槽后再打开。
- 2026-12-12 在 b6e19bde8 上从首页创建无录音稿，跳至起点后，原稿定位失效导致刷新报错、无法重做。按当前会话摘要识别已撤销的创建，重做恢复原稿和层。useDesktopProjectReadQueries.test.tsx 覆盖无剩余稿后重做、普通删除及带层定位不回退。
- Electron 开启 Dashboard 和历史，运行 `--grep '1d-5 writer IPC|material source change: .* redo$'`。中英媒体用例验证损坏时拒绝且不切源，重连后撤销、重做，播放按钮均恢复可用，重连至重做期间无波形加载拒绝，重开核对来源、片段和原件字节。播放就绪不代表已实听。默认配置单跑 `1d-5 writer IPC`。两态均关应用再启，核对正文、层、语言目录、资料名、录音哈希和会话栈清空。开启时还验证重做后继续编辑、连续切换 101 次处理标记、Home／End 聚焦首尾且目标可见、从末尾跳回最近正文并读回标记。CI 将开关开启的三项独立运行，原快捷键路径保留。
- [x] 接默认关闭的 UI 开关、原生编辑菜单和两页入口，验证可用性、窗口焦点、菜单监听清理及快捷键互斥。保留输入控件原生编辑。
- [x] 分开接 useDesktopHistorySummary 和 useDesktopHistoryJump，逐个检查复杂度。接模态面板、本次可回退的起点、历史中断、跳到阻断前、范围切换、动作与对象标签、跨范围确认、键盘和焦点。实现空、加载、执行中、阻断、显式放弃、结果未知及刷新失败恢复。
- [x] 接录音、草稿和队列守卫。核实跳回后缓存、播放、选区、当前稿被撤销创建、旧回调与继续输入。运行 `npx vitest run src/pages/DesktopOperationHistoryPanel.test.tsx src/pages/DesktopTranscriptionWorkspacePage.selection.test.tsx`。
- [x] 扩展 `tests/e2e-desktop/session-history.spec.ts`，执行 `npm run test:e2e:desktop-project -- --grep "1d-5"`。覆盖首页与转写、切稿、两向跳转、冲突取消、故障查证及完整关项目重开，核对正文、层、语言、资料和文件哈希。
- [x] 实测中英、亮暗、窄窗、键盘顺序、错误恢复、真实 IME 及开关两态，记录运行证据。
- [ ] CI 核完整 desktop-flow 和仍适用的 Chromium 门。

## 本地收尾（2026-12-12，基线 4c697afc5）

- `projectMetadata.test.ts` 新增项目与稿件两种宿主。改字段后再改标题，重复写同值曾令撤销报 `metadata undo is stale`。现在先校验宿主、定义版本、字段类型和引用，再跳过同值写入。核对修订与快照不变、撤销后字段仍在、乙稿仍能重做。独立词条保存、清空不存在的词条关联保留历史，实际关联只中断甲稿。
- 使用一次性 jsdom 探针把 DesktopConversationPanel 接到真实 SQLite 会话。由界面创建对话、发送合成消息，项目与甲乙稿的历史及乙稿重做不变；随后 analysis.apply 改甲稿，乙稿重做与项目撤销成功。该对话组件仅由测试用的 LegacyProjectReadHarness 装配，生产首页未新增对话入口。另跑 DesktopAnnotationPage 和 DesktopConversationPanel 的正式入口组件测试。
- textLanguages.test.ts 经写者连续改正文、标记语言及修改语段记录，按稳定步骤标识一次跳回三步、再前进三步，核对两端正文、语言范围及记录，关闭会话重开后再次读回。
- DesktopOperationHistoryPanel.test.tsx 覆盖点击当前行无写入、已删除无标题稿件显示标识、备注导致空历史时说明中断。历史读取只接受会话与范围，不传转写筛选。读回与播放沿用现有守卫，不在录音或范围切换期间新开面板。
- macOS 27.0、Electron 44.11.5，一次性本地测试窗口用原生 AppKit 按键事件驱动系统简体拼音。输入框内 ⌘Z 撤回末尾新增的 x，库内正文保持 one。输入 ni 时按 ⌥⌘Z，未弹窗、库内仍为 one；继续输入 hao 并选词后，读回 one你好。⌥⌘Z 打开面板，撤销到 one，重做读回 one你好。Esc 后 ⌘Z／⇧⌘Z 双向读回通过。退出探针恢复原输入源。属于系统输入法和窗口事件验证，未使用物理键盘。
- 开启 Dashboard 和操作历史后，Electron 定向执行 `1d-5 writer IPC|material source change: .* redo$|1d-1 input history grouping`，四项通过。中英换源重连后分别在撤销和重做后播放，实际音频时间推进，打开面板后 audio.paused 为真。合成音频没有实听结论。1d-1 延迟回包的两次未处理拒绝仍由 [#771](https://github.com/Abe-Junwei/Jieyu/issues/771) 跟踪。
- 另用独立合成项目重复 101 步回退，提交后强制结束测试主进程。立即重启提示项目占用，确认原进程退出并等待既有 10 秒锁期限后从「打开项目」重开。未手工清锁。读回处理标记、正文、层、语言目录、资料名和录音哈希，两个范围会话历史均为空。此次未改锁策略。
- 1d-4 依赖证据见首批实施记录，D08／D09 原表状态仍由该片维护。[#621](https://github.com/Abe-Junwei/Jieyu/issues/621) 仅在本地回填对应的 D10、主路线图及旧台账 undo-history-panel，未改远端工单、D11 或其余 E04 项。默认关闭，保留规格。

## 入口位置调整（2026-12-13）

- 按用户要求将操作历史移至首页列表下方右端、转写状态栏语段计数右侧。沿用编辑菜单与快捷键。独立 Electron 窗口在 1280×820、960×680 下验证两页按钮均为 28×28，距窗口右边 16px、下边 2px，点击打开，Esc 关闭后焦点返回按钮。手测窗口使用独立配置，正式默认值不变。

- 2026-12-13 对照 Pixso 294:2、294:50 和 294:100 核实标题、关闭按钮、范围选择、行高、共享标记及确认区。按用户新决定反向展示，按稳定步骤身份跳回。Electron 独立测试窗口在 1280×820 亮色和 960×680 深色各显示五行，含当前行和起点，尺寸分别为 536×382、416×402。标题 20px，关闭按钮 28px，范围框 32px，普通行 40px，当前行 38px。保留键盘焦点框，共享标记沿用亮暗主题的 mark-secondary。

## 退出

- [x] 跑 `npm run typecheck`、上述定向测试、`npm run check:changed`、`npm run check:architecture-guard`、`npm run check:desktop-selectors`、`npm run check:docs-governance`、`npm run check:dev-agent-workflow-verify` 和 `npm run check:agent-evals:smoke`。触及 src/ai 时执行 `npm run check:agent-evals:full`。
- [x] 本地回填 D10、旧台账 undo-history-panel、#621 对应范围和主路线图。定向 Vitest 三组分别为 56 文件 557 项、6 文件 109 项、5 文件 66 项；check:changed 20 文件 243 项，存在交集，不相加。pre-commit 含类型检查通过，冒烟评估 8/8；本轮未改 src/ai，完整 26 项见 P3 首轮。
- [x] 2026-12-13 三项手测通过后，用户决定立即默认开启操作历史，取消本功能的一周等待期。保留显式关闭选项。
- [ ] 远端核验后同步工单。全部通过后按 ADR-0051 清理规格，证据留权威入口。

## 中断策略门禁（2026-12-13）

- [x] 保留 33 项独立 clear 名单，解析器逐项穷尽。修复前 analysis.future 和 lexicon.future 绕过拒绝，修复后三种未知方法均拒绝。内存中向契约注入前两项 clear，未补策略时触发 TS1360。
- [x] SQLite 验证分词、无变化、无关稿件和无链接保存，补语素链接的宿主中断回归。typecheck 通过，定向 Vitest 18 文件 194 项通过。
- 完整迁移移交[独立任务](../desktop-history-coverage/tasks.md)，不计入本片退出条件。

## 桌面补充手测（2026-12-13，38977ec72）

使用独立配置与测试项目副本，开启操作历史，关闭重开后进入「1d-5 手测」。以下三项由用户在可见 Electron 窗口操作确认，代理另核对界面和写者读回结果。默认开关未改。

- [x] 倒序跳回。首次点最上两行都显示「第三版」，逐行读回确认仅差一个尾随空格。改在第 3 行「调整语段端点」与第 2 行「修改正文」间往返，用户确认正文依次为「第二版」「第三版」，与读回一致。
- [x] 物理键盘与系统拼音。输入 ni 组词时按 ⌥⌘Z 未弹窗，继续输入 hao 选「你好」，保存后快捷键正常打开操作历史。界面和写者均读到「第三版 你好」。
- [x] 换源实听。取同一真实录音的 7.2 秒片段及其低通版。代理经历史面板撤销、重做来源对齐，核对资料 ID、名称、正文及 542–3174 ms 语段范围。用户通过播放、⌘Z、⇧⌘Z 确认低通版 B → 原音 A → 低通版 B 的标题和听感一致，三次播放正常。

## 默认开启回归（2026-12-13）

- 未设置操作历史环境变量，使用产品首页运行 Electron 的 1d-5 写者 IPC 和中英换源重做，3 项通过。首页、转写入口、原生菜单、共享历史与跳回均走开启路径。
- 显式设为 false 后，Electron 写者 IPC、英文换源重做和建稿流程 3 项通过。关闭时首页入口和菜单项隐藏，原快捷键可用。开关矩阵与相关页面 5 文件 62 项通过，完整代理评估 26/26 通过。
- 默认开启后建稿流程的亮暗焦点检查发现历史图标覆盖了公共轮廓间距。移除覆盖，首页和转写页按钮保持 28×28，距右侧 16px、距下边 4px，取代此前的 2px 底距。1280×820 亮色与 960×680 暗色下核对 2px 焦点间距和 Esc 还焦。建稿、历史跳回、播放倍率与有声／纯文本空层场景复验通过。

## PR 验证跟进（2026-12-13）

- 修复 Electron 工作流命令中冒号导致的 YAML 解析失败，校验工作流后重新运行。
- PR #775 已补全 UI1–UI3，关联 Pixso、设计章节和实际 Electron 亮暗焦点截图。CI 重跑沿用旧事件正文，需由新提交触发以读取更新后的清单。
