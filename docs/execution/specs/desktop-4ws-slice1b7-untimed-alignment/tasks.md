---
title: 1b-7 无录音文稿与逐段补时间 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-11-30
source_of_truth: desktop-4ws-slice1b7-untimed-alignment-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 1b-7

> 行为、实施和 Pixso 精稿已在本聊天获用户确认。本轮在独立工作树逐项实施 A0–F2；代码与本地验收证据见文末。CI、用户抽验和合并后观察期单列，不以本地通过替代。实施顺序、每小片验证和完整 E2E 矩阵见[计划](../../plans/1b-7-无录音文稿与逐段补时间-实施规划-2026-11-29.md)。每条控制在半天内，超过先拆，不合并成巨型任务。

## 准入

- [x] G0 评审 P01–P14／V01–V03、正式方案、Pixso 画板／组件及反馈状态对照，并获用户实施确认。
- [x] G1 审计 schema／payload／持久回执／exchange／会话内撤销帧；决定格式与 ADR，先补合同失败测试。
- [x] G2 留存现状 focused 基线，按真实职责释放 page／lane／split／merge／draft 热点空间，不提高阈值或压行。
- [x] G3 拟注册 desktopTranscriptionUntimedEnabled 默认 false，补关闭路径兼容测试。

## 可独立验证的小片

每个 B/C/D/E 新业务操作同片完成 operationContract、VIEW_*／host 方法分类和领域完整 scope 登记及拒绝测试，未完成不开 UI；F1 只验跨操作整合。撤销／重做均指会话内，重开只验最终提交状态；不新增持久 undo。

- [x] A0 null 消费者审计与合同失败测试：listUnits 同层顺序、corpus 游标分页、读视图／标注分析、modelRuns／recordingTarget 的 timed 边界、.jyt/.jym 往返先于 A1/B1。
- [x] A1 完整结构顺序读模型与无时间布局纯函数（含零空隙组），补纯函数／组件测试。
- [x] A2 无录音文稿／现有建层空态、紧凑卡与可展开组，补隐藏 Electron 真实选择／编辑。
- [x] B1 批量建段事务／回执／undo，全量多选目标与插入锚点首轮即完整，注册失败／未知结果回归。
- [x] B2 独立粘贴预览入口，空行切分与段内换行，普通粘贴隔离，补双语实际操作。
- [x] B3 多行编辑／Enter 下一段／Shift+Enter／IME／Esc，补多行改一字 blur 与重开。
- [x] C1 双端原子赋时／全影响预览／view scope／会话内 undo，补同说话人重叠拒绝、不同说话人合法重叠、起点同序及媒体／父子范围测试。
- [x] C2 临时补时模式、波形仅预览、手输确认／取消及焦点还原，补真实鼠标／键盘。
- [x] C3 父及全部子孙解除时间，对照完整后态、未知提交与重开，补 UI 确认影响。
- [x] D1 无时间拆分领域适配、明确连续子段分界与既有依赖生命周期，保留原拆分与 timed 创建回归；未赋时细分创建是领域有意扩展，flag=false API 也须合法。
- [x] D2 混合／全无时间 N 段合并、混合时子孙清时间，预览损失／取消／undo／redo／重开。
- D3 已撤销：用户手测决定移除调序功能，取消对应入口、命令、预览及新写入；旧回执与会话撤销兼容保留。
- [x] E1 主录音关联／解除业务操作，范围预览、文件保留、回执与撤销；running 任务整次拒绝，绑定与 undo/redo 单调增代际、旧候选失效，不借 media.delete。
- [x] E2 文稿菜单／空态接线及无录音既有点列表，只复用既有点编辑／删除操作，补无录音不新建点及录音文件哈希读回。
- [x] F1 新方法全面接 6b 客户端／领域作用域与操作回执，补隐藏依赖、迟到、切稿、重试矩阵及已评审 ADR-0116 反馈／常驻恢复入口。
- [x] F2 用户项目只读备份副本与合成项目跑完整行为矩阵，中英／亮暗／长段／窄窗逐项留证。

## 完成门

- [x] npm run typecheck；触及域 Vitest（新 untimed/alignment/media 文件及旧 split/merge/notes/recordings/view scope）。
- [x] npm run check:architecture-guard；npm run check:changed；npm run check:all；npm run check:docs-governance。
- [x] npm run check:desktop-selectors；npm run check:dev-agent-workflow-verify；flag 位于 src/ai/config 时跑 check:agent-evals:full。
- [x] 本机仅 npm run test:e2e:desktop-project -- --grep "1b7"，所有新增用例标题含 1b7 前缀且须断言匹配数非零，默认隐藏；完整 desktop-flow／Chromium 与三平台 smoke 交 CI。
- [x] 原 flag=false 路径通过；精稿实运行截图复核；失败不 force、不 skip，不以模拟麦克风／模型代表真实模型验收。
- [x] 每个提交记录命令／结果，PR 分别列实际通过、失败、既有跳过、用户抽验，不拼接轮次为单次全绿。
- CI 门：完整 desktop-flow／Chromium／三平台 smoke 须对最新 head 通过；对应 SHA 和最终结果记录于 [PR #672](https://github.com/Abe-Junwei/Jieyu/pull/672) 的动态检查，不以本地结果或旧 head 代替。
- [ ] 用户项目副本最终逐项手测通过，#584 才关闭；#604/#567 与安装包／真实模型保持各自边界。
- [ ] 默认 false 合并后自用至少一周另决放量；稳定一 cycle 再清 flag；全部勾完按 ADR-0051 删除完成规格和计划。

## 2026-11-30 续接开始时的审计（历史基线）

以下表格记录本轮开始时的缺口，保留用于核对前后差异；当前状态以文末逐项验收为准。

用户已在本聊天确认 Pixso 精稿通过；前一轮“六项修复通过”仅证明既有路径的局部修复，不能作为本规格整体完成或进入收口的证据。此次在最新主线 dca2307d 的独立工作树承接旧检出未提交实现，保留 #671 的父子说话人和视图重试改动；原主检出不移动、不覆盖。

| 合同／工作片 | 当前落地证据与缺口 | 判定 |
| --- | --- | --- |
| P01/P02，B1/B2 | 没有独立粘贴预览、批量插入事务与完整插入锚点入口；普通正文编辑不等于批量建段 | 未实现 |
| P03，A2 | 有既有建层组件，但没有验证从无录音文稿开始的完整用户流程；不能以 API 合成项目代替 | 未完成 |
| P04，A1/A2 | 有字数布局和显示投影；没有零／负空隙可展开待对齐组。无录音保留真实时间须以本轮回归为准 | 部分实现 |
| P05/P06，B3 | TimelineAnnotationItem 仍沿单行输入；未接多行编辑、Enter 下一段与关联层隔离矩阵 | 未实现 |
| P07，C1/C2 | 手输双端补时间及撤销已接；父子／顺序／重叠验证本轮修补；临时拖选只预览、确认／取消恢复与焦点矩阵未实现 | 部分实现 |
| P08，C3 | 无独立解除时间对齐操作及完整子孙确认流程 | 未实现 |
| P09，D1 | 无时间叶段可按光标拆分；有子段仍拒绝，连续子段分界与全部依赖生命周期未落地 | 部分实现 |
| P10，D2 | 已有混合／无时间合并；本轮修补完整子孙清时、损失预览及撤销；其余完整矩阵仍需补验 | 部分实现 |
| P11，D3 | 没有同锚点区间单／多段调序业务操作和界面 | 未实现 |
| P12/V03，E1/E2 | 只有解除主录音路径；本轮补确认、草稿守卫、running 拒绝、代际和撤销范围校验；主录音关联／换录音的范围预览未实现 | 部分实现 |
| P13，F1 | 旧 1b-6 scope 可复用；新赋时／媒体解除分类此前遗漏，本轮补齐。其余尚不存在的操作没有完整 scope／未知结果矩阵 | 未完成 |
| V02，A0 | listUnits 仍按有时间优先／start_ms 排序；corpus 排序与游标仍用时间；未完成 null 交换往返和所有消费者审计 | 未完成 |
| G3/F2/完成门 | 没有独立 untimed 默认 false flag；没有完整用户项目、中英亮暗长段窄窗验收；部分 Electron 合成流程不代表整片交付 | 未完成 |

当时结论：部分实现，不能勾选整片。随后按用户确认的规划完成下述实施；没有将 Bugbot 六项修复当成整片验收。


### 本轮 Bugbot 修补证据

以下只对应报告中的缺陷，不勾选上述整片工作项：有时间段拒绝省略 time 的拆分；解除主录音后保留真实显示几何和可编辑标记；running 任务拒绝／绑定及 undo/redo 单调增代际／旧候选失效／恢复录音前检查完整范围；混合合并预览并清除全部子孙时间、一步撤销和重做；补时间在领域层检查父段、全层顺序与同人重叠；解除录音先经过草稿离开守卫及明确保留时间的确认框，冻结基准并拒绝过期确认。解除录音没有时间损失，完整时间损失清单属于混合合并，两种动作不混淆。

- 修复前：`npx vitest run src/db/desktop/untimedReview.test.ts src/pages/desktopUntimedPlacement.test.ts` 固定复现 7 个失败；修复后新增领域与确认 UI 检查 10 项通过，包含重开、旧候选失效、过期预览拒绝。
- 整合：`npm run check:changed` 20 文件 168 项通过，CSS architecture/a11y/哈希与桌面选择器通过；typecheck、完整 architecture guard、docs governance、workflow verify 与 smoke evals 4/4 通过。
- 桌面：`npm run test:e2e:desktop-project -- --grep "1b-7 untimed"` 英文／中文 2 项通过（包含确认、保存拒绝与重试、混合合并与撤销、解除录音后的时间保留／缩放／关联行对齐、无时间扩展字符拆分、重开读回）；不代表未实现工作片通过。
- 基线：工作树 `codex/1b7-bugbot-fixes` 基于 dca2307d，#671 的 client 重试保护和 sessionEdit 父子说话人历史逻辑保留；原 main 未提交改动保持原样。本轮仍为未提交改动，没有 PR／CI 通过结论。


## 本轮逐项验收（2026-11-30）

本轮代码范围 P01–P14 已落地；以下列出业务结果及其检查，最终完成门仍分别记录 CI、用户抽验和观察期。历史失败日志不拼入最终通过轮次。

| 合同／工作片 | 实施与验证入口 | 业务后态 |
| --- | --- | --- |
| P01/P02，B1/B2 | `unitUntimedCreate` 注册事务；`untimedReview.test.ts`；Electron `1b7 text manuscript…` 中英 | 原生正文粘贴只改本段；独立入口按空行预览、保留段内换行；结构最后选择后插入；失败全回滚、同编号重放返回原身份；整批一步撤销／重做 |
| P03，A2 | Electron 从“文稿→新建文字稿→新建转写层”完整点击 | 初始无自动层或段，建层仍为空，随后粘贴才创建语段 |
| P04，A1/A2 | `desktopUntimedPlacement.test.ts`；Electron `1b7 pending group…` | sort_order 决定结构；真实毫秒保持；零／负／不足空隙进入可展开组，可选中、编辑、补时；关联行沿宿主几何，显示几何不进库 |
| P05/P06，B3 | Electron 原生粘贴、Esc、Shift+Enter、Enter、空 Enter、重开；`DesktopTranscriptionUntimedEditor.test.tsx`、`useDesktopUntimedCommands.test.tsx` | 常态紧凑，多行修改不丢行；Enter 正文保存与下一段同事务；保存或未知期间冻结编辑；关联／已赋时行不走下一段；IME 事件沿用原生行为，未声称实机输入法验收 |
| P07，C1/C2 | 原子赋时与领域同人重叠／异人合法重叠、同序、父及媒体边界；Electron 拖选、取消、拒绝后修正、键盘撤销 | 拖选仅预览；确认写两端；小于 10ms、超范围、逆序、父未赋时整次拒绝；退出恢复普通事件路径和当前目标焦点；预览框有波形内坐标断言 |
| P08，C3 | `unitAlignment` 整树预览／快照；`unitViewScope.test.ts`；Electron 真实确认与丢回包 | 父和全部子孙清时间，正文等内容及点保留；完整隐藏依赖阻断；一步 undo／redo／重开 |
| P09，D1 | `untimedReview.test.ts`，原 `unitSplit.test.ts`；Electron `1b7 caret split…` | 光标严格在文字中间且不切代理对；明确连续子段分界，可 0 或全数；整子树改挂；子段不被猜测或切开；原拆分依赖回归通过 |
| P10，D2 | 原 `unitMerge.test.ts` 及递归混合合并；Electron 兼容菜单 | N 段身份及全部子孙保留；混合结果和子孙时间清空；确认显示层名、正文和完整损失区间；一步还原原身份与毫秒 |
| P11，D3 | `unitReorder`；多选逆点击顺序、同锚点、非法层／父／非连续／已赋时／过期／no-op／容量测试；Electron 调序 | 内部按结构顺序稳定；整层排序一次写入／一步撤销；动态暂存安全，无固定百万偏移碰撞；no-op 无历史 |
| P12，E1/E2 | 文稿菜单和无录音空态；Electron `1b7 recording bounds…` | 隐藏语段／点越界列明并拒绝；原生导入不额外建稿；解除关联保留文件、所有时间及点；已有点可编辑／删，无录音不新建点层 |
| P13，F1 | `unitViewScope`、完整视图延迟命令、真实客户端回执八类矩阵和确认恢复测试 | 创建前等待全部说话人已渲染；隐藏影响整次阻断；未知保持原载荷／编号及恢复入口，切稿后不刷新或抢新稿焦点；反复确认不重复创建 |
| V02，A0 | corpus 新旧游标分页；null 分词分析重开；跨层录音转写拒绝缺失 span；JYT/JYM 往返含 null／高 sort_order／多行／点／指向未赋时段引用 | 编辑、语料查询与交换保留同层结构顺序；文字分析和宿主录音转写不凭空造时间；需要时间跨度的跨层路径明确拒绝 |
| V03，E1 | running 拒绝、媒体绑定／撤销／重做单调代际、旧候选拒绝；Electron 重开和媒体哈希 | 只影响当前稿；不删除共享媒体；新绑定前全范围复查，undo 不恢复旧代际 |
| G3/P14 | 默认关闭的独立 flag；Electron `1b7 flag false…` 中英 | 已赋时编辑／播放／撤销保持；不扩展自动对齐、VAD、ASR、导出或安装包范围 |
| F2 | 合成短录音及用户项目只读备份的独立副本，每例重开；中英、亮暗、900px 窄窗、长文截图 | 原用户库和媒体未用于写测试；真实模型／麦克风／用户最终抽验未冒充自动通过 |

### 格式与消费者审计

本轮沿用现有 format 36 的 null/null、sort_order、层／父／说话人及 lifecycle_generation 列，没有新增表、修改触发器或自动迁移旧项目。`edit_receipts.kind` 是非空文本而非数据库枚举；新增操作名与 kind 同步进入 operationContract、EDIT_METHODS、EDIT_RECEIPT_KINDS、sessionEdit、VIEW_*／host 分类和作用域。payload/result 仍走既有 JSON 回执，重开按原编号及载荷核实；撤销帧仍仅在会话内。JYT/JYM 快照读写已实际往返，不由“列已存在”推断兼容。

listUnits 按层／sort_order／id；corpus 新游标以稿／层／sort_order／id 排序，旧游标通过 unitId 回查结构序号，过期时明确拒绝。波形／播放只拿真实 timed 投影；关联正文沿宿主结构。标注分词可处理 null 语段并重开读回；recordingTarget 在写宿主／关联正文时不需要捏造 span，跨层按时间寻找宿主时必须有真实 span；modelRuns 保留原媒体范围校验及 lifecycle 候选隔离。

### 帮助内容影响

已复核 `user-guide/src/{index,getting-started,save-recovery,recording,updates,update-history}.md` 及英文入口。此能力默认关闭，本轮不在已发布手册宣称全面开放；原已赋时路径继续回归。下方试用步骤和本表用于本片抽验；正式开放时另更新手册和截图。

### 本地运行证据

- Electron 最终轮次：`JIEYU_1B7_USER_BASELINE=<只读备份路径> VITE_DESKTOP_TRANSCRIPTION_UNTIMED_ENABLED=true npm run test:e2e:desktop-project -- --grep "1b7"`，列出 14 条、实际 14 条全通过；无新增 skip／force。包含丢失回包、inspect 不可用后恢复、原生剪贴板粘贴、Esc、多行、子段分界和全部最终状态重开。运行日志与用户副本截图留本机测试产物，不提交用户材料。
- 既有依赖专项：notes／recordingTarget／unitEdges／merge controller／正文选择与草稿 5 文件 78 项通过；新 IME 事件与拆分未知切稿恢复 2 文件 2 项通过。
- full agent evals：21/21，通过阈值与审计轨迹；不是只跑 smoke。最终路径门禁及类型检查结果在完成门记录。

### 用户抽验入口

`npm run dev` 只启动桌面渲染器，不能当作 Electron 已启动。按已验证的 `scripts/desktop-project-flow.mjs` 准备主进程、preload 和原生 SQLite；在本工作树终端一执行：

```sh
npx vite build --config electron/vite.config.ts
npx vite build --config electron/vite.preload.config.ts
node node_modules/@electron/rebuild/lib/cli.js -f -w better-sqlite3
VITE_DESKTOP_TRANSCRIPTION_BATCH_EDITING_ENABLED=true VITE_DESKTOP_TRANSCRIPTION_UNTIMED_ENABLED=true npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

上述同时显式开启既有 1b-6 批量编辑与本片未赋时编辑两个试用开关，才能抽验多选插入／调序及 N 段合并；不修改任何生产默认值。终端二仍在同一工作树，用独立 profile 打开真正的桌面窗口：

```sh
env -u ELECTRON_RUN_AS_NODE JIEYU_VITE_DEV_SERVER=http://127.0.0.1:5173 JIEYU_DESKTOP_USER_DATA=/tmp/jieyu-1b7-manual npx electron electron/dist/main.js
```

只打开项目副本。手测后若切回 Node Vitest，先 `npm rebuild better-sqlite3`；Electron 与 Node 的原生模块重编译不要并行。依次操作：文稿菜单新建文字稿→建转写层→粘贴含空行和段内换行的三段→在正文普通粘贴→Shift+Enter／Enter／空 Enter／Esc→拆分并指定子段分界→混合合并看全部损失→一步撤销→关联录音看越界列表→补时拖选后先取消再确认→解除整树时间→解除录音后编辑已有点→撤销→正常关闭重开。分别切英文／中文、亮／暗和窄窗检查。此段是抽验步骤，不代表用户已手测。


最终本地门禁：`npm run check:changed` 33 文件 254 项全过（含 33k 单位语料分页、JYT/JYM null 引用往返）；`npm run typecheck`、`npm run check:all`（含 architecture／CSS／a11y／哈希／docs／选择器／R1–R8／精稿／格式边界）、`npm run check:dev-agent-workflow-verify` 全通过。用户原库和媒体的 SHA-256 与备份前清单再次一致。既有 docs 路由 WARN 及架构接近上限的 WARN 仍由门禁原样报告，没有提高阈值或新增 skip。原主检出保持原样。


跨层续核：Electron 的连续子段用例同时验证细分层 Enter 后新段确实获得编辑焦点，再从工具栏粘贴到该细分层／同一父段，主层数量不变。命令按完整选中对象的实际归属解析目标，混层不静默降为主层追加；迟到响应也核对完整选择，防止旧回复覆盖新选段。页壳和卡片的 editRequest 各按 nonce 只消费一次，不在后续刷新时抢回焦点。

补充交付门禁：`npm run lint:ci` 零错误／零警告；`npm run check:knip:ci` 通过（既有配置提示保留）；`npm run check:acceptance-1` 通过，其既有 9 项跳过明确保留，未计入本片通过数；`npm run gate:timeline-phase1` 的 3 文件 48 项及 legacy build 通过。

拆分全集续核：除主层以外，细分层的独立语段也进入同一拆分入口；关联正文的光标携带自己的文字层和正文，即使译文比宿主长也不会被误判越界。补充光标来源回归与中英文真实细分段拆分，依然不产生毫秒切点。

最后的显示边界：已关联媒体但整层尚无已赋时锚点，30 段过密时同样收为可展开组；纯文字轴继续独立卡。中英文 Electron 展开及存库 null 读回已验证，最终完整轮次 14/14、退出码 0；分组后补时按钮按目标组限定，未用宽选择器混取其他段。整片 check:changed 最终一轮 33 文件 254 项全通过。

调序拒绝反馈：跨锚点、非法连续同父选择及过期预览已有明确中英文原因。真实 Electron 的 IPC 错误前缀同片处理；中英文实际确认后断言具体原因及数据库零写入，并保留表单取消入口。最终这一轮 Electron 14/14、退出码 0；整片 check:changed 33 文件 254 项、check:all、typecheck、严格 lint、docs/workflow 均通过。

CI 回归续核：完整 desktop-flow 暴露旧录音翻译菜单在窄窗口重开后越界；未跳过或强制点击。复用共用视口定位后，组件 2 文件 28 项通过，真实 Electron 窄窗录音全流程及全部 1b-7 合计 15/15 通过，退出码 0。完整 CI 以 PR 最新提交为准，既有跳过单列，不以本地定向结果替代。

菜单回归后的最终本地门禁：check:changed 35 文件 282 项全通过；typecheck、严格 lint、check:all、dev-agent-workflow-verify 均通过。额外窄窗截图轮次 1/1 通过并复核菜单完整位于 800×600 视口内；此前整片加旧录音流程 15/15 通过。无新增 skip／force，最新 CI 结果单独记录在 PR。

用户手测回归：短文编辑框实际 190px，原高度断言失败；滚轮单测同时复现 textarea 无条件吞掉横向手势。取消强制 200px 后恢复原层行高；无录音提供原生横向滚动条，长文纵向滚动和横向时间轴平移分开。新增真实 Electron 紧凑编辑／滚动／末段焦点用例已通过，补充共用滚轮 8 项通过。完整复验和最新 CI 在 PR 分别记账，旧提交全绿不替代本修正。

### 无录音起步空态验证

用户指出新建文字稿不应弹文件夹选择器；已取消该接法，首次确认标题后自动分配新项目，现有项目内直接新增。中英文 Electron 从无会话启动，明确使文件夹选择器抛错以确认创建不会调用它；标题取消、启动回包丢失后同编号重试、仅一份文稿、零媒体／零自动层及关闭重开读回均通过。含本项与编辑滚动、旧录音流程的最终整轮 18/18、退出码 0。桌面窗口已更新原生主进程供用户继续抽验。

本次手测修正最终本地门禁：check:changed 36 文件 290 项全通过；typecheck、严格 lint、check:all、dev-agent-workflow-verify 全通过。真实 Electron 最终整轮为 18/18（17 项 1b7 加旧录音全流程），包含用户项目副本；未 force／skip。编辑滚动与首次直接新建分别有回归和精稿／用户确认对照；最新 head 的完整 CI 另见 PR。

### 用户逐项手测（进行中）

- 第 1 项：直接新建文字稿，用户明确反馈符合，已通过。
- 第 2 项：新建转写层后误回导入／新建文稿起步空态，用户截图判定失败。已修正为零语段空态并热更新；中英文真实 Electron 4/4 验证两个入口、创建 null 语段与重开读回。此项等待用户在窗口回验，不以自动化通过代替用户确认。

第 2 项进一步修正：用户要求建层后显示真实空层，未接受整页零语段空态。Electron 先复现实际层数 0（预期 1），再修正 lane 显示条件及页壳空态条件；中英文 4/4 验证真实空层／轨道、添加及粘贴、同层写入、重开读回。用户回验仍待确认。

空层显示复验补充：中英文真实层头名称与轨道已断言，等待侧栏布局过渡结束后断言层头未被侧栏遮挡并截图复核；2/2 通过。typecheck、严格 lint 与 architecture guard 通过。并行的 control-primitives／dialog-shell／input-focus 变更保留原样，本轮 CSS 哈希仅更新工作区样式。

### 框外加号与统一 Header（用户已批准落地）

已接空层加号和文字语段右侧框外加号，沿用原新增确认；显式目标不受另一选段影响，草稿保存后再插入。新真实 Electron 用例验证 8px 外侧间距、邻段位置保持、取消零创建、正确插入顺序、Tab／Space、真实 null 读回及重开。中英新用例 2/2 通过；旧解除录音缩放路径曾暴露底部无选段缺失与 pointer-events 未转接，已修正后中英兼容加新入口整轮 4/4 通过。失败轮次不计为最终通过。最终回归结果随后单列，用户第 3 项仍待手测。

框外加号最终真实 Electron 整轮：21/21、退出码 0；包含全部 19 项 1b7、旧录音流程及窄段重叠控件专项，用户只读备份副本中英重开读回。未新增 skip／force。新版中英宽窗／暗色窄窗截图已复核；字段外 8px、邻段位置保持、草稿先保存、取消零创建、Tab／Space 均在新用例中断言。用户第 3 项尚待确认。

本版提交前本地门禁：typecheck、严格 lint、check:all、CSS／architecture／workflow guard 通过；`check:changed -- --base origin/main` 的当前增量为 4 文件 13 项通过（origin/main 已合入原 1b7，故不沿用旧整片计数）。第 2 项用户反馈「看到了」，确认空层显示；第 3 项添加第一段等待用户操作，不计为人工验收通过。

### 第 3 项手测未通过后的修正

用户指出加号错误弹出粘贴面板、两个字铺满视口且后段不可达，本项记为未通过。控制器回归先观察直接创建空正文断言失败；修正后加号创建、行内编辑请求、旧批量粘贴与媒体视口等 5 文件 32 项通过。真实 Electron 正在复核直接输入、空态无顶栏、第二段宽度、滚轮与重开；在本节最终证据前不宣称用户验收通过。

本轮最终核验：用户进一步澄清只有未建层起步页隐藏 Header，建立层后立即显示（无需等待输入）。中英文真实空层截图已复核。生产代码最终版本相关桌面用例分两批通过：旧录音／控件／兼容／粘贴／边界流程 14 项，紧凑编辑／起步／框外加号／用户项目副本重开 7 项，合计 21 项，未新增 skip／force。期间旧滚轮断言假设首次缩放即溢出视口，在新紧凑宽度下失效；修订为逐次验证实际缩放数值，再验证横向溢出、平移和末段编辑，最终 7/7 退出 0。此前失败轮次不计为整轮通过。

typecheck、严格源文件 lint、`check:changed -- --base HEAD`（5 文件 32 项）、architecture guard、workflow guard、smoke evals 4/4 均通过。两个空轨道宽度表达式保留零跨度的本征宽度，经运行复核后仅更新现有几何白名单印章，无新增债务额度。仅纯文字稿采用内容宽度基准；解除录音后含已存时间的稿保持原时间轴比例，兼容中英已验证。用户第 3 项依旧等待人工确认，不将自动化结果当作用户通过。

用户逐项手测续记：已有段后加号新增、顺序、宽度与再次编辑，用户反馈「通过」。用户随后指出单行输入默认两行且贴顶，新增真实 Electron 先复现 rows=2（期待 1），本轮修正一行起步及垂直居中；该外观修正需单独回验，不覆盖之前已通过项。

单行居中最终验证：真实 Electron 中英新增空段实际 rows=1、输入高度 <35px、输入与卡片中心差 <2px；连同多行／Enter／滚轮整轮 5/5、退出 0，截图复核通过。类型检查、共用输入组件 2 文件 5 项、严格 lint、check:changed（1 文件 3 项及 CSS 门禁）、smoke 4/4 通过。根因为至少两行设定、聚焦高度覆盖，以及桌面未加载旧版编辑表面的 Flex 规则；桌面局部补齐布局，不依赖旧网页样式。用户外观回验仍待反馈。

加号状态手测修订：默认沿用原 hover 浅灰底；新 hover 增加细描边与深墨符号，空层／框外入口统一。默认／hover 实际截图已并排复核；中英 Electron 2/2、命令 Vitest 7/7、check:changed（含 CSS／a11y／哈希／选择器）、smoke 4/4（含 typecheck）通过。没有新增动画或改变点击区、插入语义。当前窗口已热更新，外观仍由用户继续手测确认。

Esc 手测说明纠正：用户指出输入已自动保存，Esc 不回退。核对 ADR-0100 E01（500ms／IME 提交）和 guard → save → refresh → restoreBody 后，确认此前把「Esc」说成「撤销已保存修改」是代理测试说明错误，不是应取消自动保存的产品缺陷。新增真实 Electron 覆盖：未保存输入 Esc 恢复最近保存值；轮询数据库确认自动保存后 Esc 保留保存值；退出输入后 Cmd/Ctrl+Z 恢复上一正文，数量不变且关闭重开一致，1/1 通过。人工下一项改测已保存正文的撤销；不将这项自动化结果记为用户通过。

上述 Esc 边界续核：草稿／按键 Vitest 2 文件 47 项、typecheck、check:changed 与 workflow guard 通过；本轮只补回归及纠正手测说明，应用保存与按键实现保持当前合同。

### 用户移除调序功能

用户认为「调整语段顺序」不实用，明确要求移除，P11／D3 不再属于当前范围。删除 Header 动作、调序表单、控制器状态与客户端创建命令，移除预览接口和新调序算法。旧调序方法仅允许回读已经提交的同编号回执，新的写入一律拒绝；历史撤销／重做保留。手测继续覆盖已保留功能，不再安排调序。

移除调序最终核验：编译新 Electron 主进程后，中英文实际 Header 无入口、新 IPC 调序请求拒绝且正文／顺序不变，连同粘贴／Enter／补时／撤销整轮 6/6、退出 0。旧回执与旧帧撤销、重做、关闭重开保留由领域测试验证。typecheck、严格 lint、architecture／workflow guard、smoke 4/4、check:changed（5 文件 53 项）通过；独立含 view scope 的定向轮次为 4 文件 52 项。没有数据迁移，不重排既有文稿。已正常重启手测窗口，恢复最近手测文稿并核对 14 个语段与入口缺席。

此前用户逐项反馈「通过」已记账：第一段／后续加号新增、Enter 连续建段与空段保护、Shift+Enter、保存后撤销、重做及切稿回读、普通粘贴不拆段、空行批量粘贴三段。调序为用户撤销的需求，不记为未通过或待测。其余手测继续逐项进行。

手测启动环境修正：用户全屏后发现工作区右侧和底部灰块。现场读回原生窗口 1728×1084，但 renderer 被手测启动脚本 `setViewportSize` 锁在 1440×940、DPR=1。删除两个临时手测启动器的固定视口设置，并通过原生 webContents.disableDeviceEmulation 解除当前窗口仿真；读回 renderer／app-shell／原生窗口均为 1728×1084、DPR=2。保留当前文稿与交互状态，无需改产品 CSS 或重开项目。此问题属于手测启动环境，不将原截图算作应用自适应验证通过；拆分一步撤销仍待用户明确反馈。

相邻无时间段多选合并手测回归：用户选中同层、同父、未指派说话人的结构第 4／5 段，却被提示需要同说话人连续段，记为未通过。现场只读核对均为 null/null、speaker_id=null、sort_order=3/4；公共 mergeTargetIds 的多选分支错误调用 timedUnits，直接丢弃无时间目标。新增 3 项回归先失败，再改为按完整结构顺序解析多选，逐对保留原有说话人／已赋时区间约束；同时补齐未指派无时间段不能跨过已指派段的单选边界。界面已热更新，真实中英文合并／取消／撤销／重做／重开仍在核验，用户手测不提前记通过。

多选无时间合并最终验证：中英文真实 UI 反向点击选中两段、菜单可用、取消零写入、合并正文顺序与 null 时间、邻段身份／内容保留、一步撤销恢复原身份／排序、重做与关闭重开，2/2、退出 0。同一最终产品代码的原有已赋时批合并及混合时间兼容流程先行 4/4 通过；不把失败的测试轮次拼成单轮全绿。早期新测试把两段标题误当三段批合并标题，并误要求存活段 sort_order 数字不连续化，已按实际既有合同改为验证结果和相对顺序，未改产品迎合错误断言。纯函数／controller 与菜单 2 文件 23 项、typecheck、严格 lint、check:changed（21 项）、workflow guard、smoke 4/4 通过。用户需重新手测确认本项；拆分及一步撤销此前已有用户明确反馈通过。


### 2026-11-30 三张关联录音精稿落地

- [x] 用户批准弹窗 `157:4`、全待对齐 `157:157`、混合状态 `157:902`。
- [x] 弹窗复用原生命周期与越界预览，紧凑导入按钮、录音占位与保留说明接入双语字典。
- [x] 有录音时全部未赋时段归入宿主队列，不随缩放混回时间轴；关联层在所选宿主段下展示，不重复生成待对齐列表。层菜单仍可通过队列标题打开，已赋时宿主的关联内容仍可编辑。
- [x] 波形 144px、列表独立滚动，真实时间卡和进度共同承载混合状态；沿用正文草稿、补时间、撤销与重开路径，不新增写操作或时间插值。
- [x] 最终产品代码定向 Electron 中英 8/8、退出 0；涵盖新三态与原补时／解除关联／点保留、撤销重做、重开及 flag=false 旧时间轴。宽窗、窄窗暗色截图已核对。卡片时间读数补齐前景层级后，原生用户手测窗口截图确认可见；未制造时间或更改语料。
- [ ] 用户继续逐项手测；自动化结果不代替用户确认。

Research 沿用 design 中 ELAN Text Viewer／WAI Disclosure 结论。正式帮助页仍针对默认发布范围；本轮保持 1b7 flag 关闭的合并合同，没有把实验样态或真实项目截图写入已发布教学图。后续默认开放时再更新对应教学章节。


本轮组件／几何／媒体定向测试 6 文件 27 项通过；路径门当前工作区 7 文件 50 项通过（含其他聊天正在修改的菜单测试，不据此计入本轮源码改动）。typecheck、严格源文件 lint、architecture guard、workflow guard、docs governance 与 smoke evals 4/4 通过。CSS 哈希只更新本轮工作区样式项，保留其他聊天菜单样式基线；本轮运行截图不入库。最终 check:changed 在实际截图复核后重新执行，结果单列。

桌面已重新启动到原手测项目「1b7测试」，原生 renderer 不设固定仿真视口；当前 2 段已赋时、11 段待对齐，待用户逐项确认。

最终 `check:changed -- --base HEAD`：CSS architecture／a11y／哈希（77 文件零变化）／桌面选择器全部通过，7 文件 50 项通过。手测原生窗口已最大化，读回内容区 1728×1052、visible=true、focused=true；不使用固定 renderer viewport。
