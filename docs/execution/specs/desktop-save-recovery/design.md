---
title: 保存回执、草稿、撤销及窗口协调规格
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-save-recovery-spec
depends_on:
  - ../../../adr/0100-desktop-engineering-contract.md
---

# 保存与会话协议（目标接口，尚未实现）

复用ADR-0085单库事务、ADR-0091字段修订与诊断补交；不跨对话框持数据库事务，不把renderer回执当真值。下列存储字段是下一次格式设计输入，不是授权改schema或迁移用户库。

## 1a 正文故障收口（2026-11-17，用户已确认执行）

本片修复沿用既有 `units.updateText` 同事务回执、`units.inspectTextSave` 和 Electron IPC，不新增依赖、格式或全项目协调平台。主进程业务调用是同步 SQLite 事务；renderer 在原 invoke 已结束后发 inspect，当前宿主串行执行，核实期间不再发送该正文的新写入。通用异步执行器的 epoch/attempt 栅栏仍属于后续规格。

落位：`useDesktopDraftGuard` 管正文版本、未知请求与保存；`src/hooks/desktop/useDesktopDraftLeaveGuard.ts` 管待执行导航、重试及卸载拦截，避免单 hook 超过 300 行；controller 负责回执查询。未知期间只保留最新草稿，不重写未知操作、不放弃、不关闭。核实 committed 后沿成功基线保存最新输入；not-submitted 后才允许重新提交。放弃必须等待草稿删除确认，主进程仅接受本窗口的关闭回复。

验证：guard 定向测试覆盖未知请求隔离与两种核实结果；Electron `project-flow.spec.ts` 在测试侧包装真实 IPC handler，分别注入事务前失败、提交后回执丢失和回执核实失败，通过实际正文输入、关窗选择、SQLite generation 与重开读回断言业务结果。测试侧私有 handler map 只用于故障注入，不进入生产实现。

## 侧栏导航草稿保护修复

原因：转写工作区同时注册正文和录音两个 `useBlocker`；当前 React Router 的 shouldBlockNavigation 只选择最后注册者，录音空闲返回 false 会绕过正文保护。复用原生 proceed/reset 合同，将录音 holding/leave 通过既有 ref 交给正文离开守卫，单一 blocker 先处理录音、再处理正文。保存/核实/放弃仍走原业务接口，不改格式与 UI。

落位：`useDesktopDraftLeaveGuard` 负责统一路由和 beforeunload；`useDesktopDraftGuard` 透传录音 gate，草稿持久化行的既有推导下沉到 `desktopTextDraft.textDraftRow` 以保持 hook 上限；工作区只装配现有 oralGate，移除孤立录音路由 hook。官方 useBlocker 的 proceed/reset 模式与当前安装包实现均已核对，不新增依赖。

验证：先在修复前用真实侧栏跳词典复现无确认；guard 测试覆盖录音空闲/录音单独阻断/录音后正文依次确认及取消；manual-recovery 的三条故障场景验证留下、情境帮助往返、重试/放弃继续原导航，关闭后新进程读回；结果未知禁止放弃。不会把上述测试替代真实录音设备或系统关机验收。

## 业务写入与回执

请求封套`{operationId,projectSessionEpoch,attempt,kind,targetRefs,expectedRevisions,payload}`，operationId由宿主签发/登记，重试不换id；下一版新编辑另取id。主进程规范化后计算digest（kind＋完整身份＋预期修订＋载荷），相同id不同digest报OPERATION_ID_CONFLICT。日志不记录payload正文。

项目内回执`{operationId,digest,kind,status:committed,commitRevision,resultRefs,fieldRevisions,committedAt}`与业务数据、必要来源/补交依据同事务提交。失败回滚不伪造committed回执。读回接口`operations.inspect(operationId,digest)`返回`committed(result)|not-submitted|unknown(reason)`；只有所属执行任务已结束且数据库可可靠读取、无committed记录时才可判not-submitted，IPC断连本身不是证据。inspect判未提交前须在宿主调度临界区排空该operation，并提升attempt栅栏，使旧传输副本即使迟到也不能执行；返回绑定digest/epoch的新attempt一次性重试许可。重启作废旧epoch，不能仅查“表中没有回执”就允许旧请求与新请求竞跑。

重复committed请求只返回原结果，不重放副作用；自动保存A未知期间可以继续编辑内存B，但B不得排进同对象事务。inspect确认A成功后更新成功基线，再提交最新B；确认未提交则可用原A封套重试，但有更新B时优先封存未执行A并给最新B新id，不先重放过时A。原A再发送必须被attempt栅栏拒绝，不能改A载荷冒充同一请求。

重试起始计划为失败后1s、2s、4s共3次，仅确认未提交且属于瞬时错误可自动重试；校验、权限、格式、不存在目标、冲突和损坏均不自动重试。退避中有新输入保留最新草稿；原操作未执行时可取消原排队条目并创建新操作。显示失败直到最新版本成功，所有时间用单调时钟排程，系统时钟变动不连发。

回执首发不按时间自动清理，防止迟到客户端重放旧操作；体积计入历史/容量验收。项目复制按包模式映射身份，但旧回执只作历史，不给新会话执行权限。技术日志pending按既有交付id补交，不重写研究内容。外部副作用不能仅靠数据库回执认成功，文件发布另走files协议。

## 草稿载体及保存状态

草稿`{draftId,targetRef,fieldSet,baseFieldRevisions,rawInput,parsedPatch?,validationIssues,updatedAt,kind:edit|definition-change|review}`存项目，与正式值分离；rawInput可容纳`00:01:`而不写非法时间。操作id及所需版本属于草稿恢复资料，不写Key/运行时指针。

同一窗口会话同一目标字段最多一个活跃草稿，其他域仅通过协调接入；业务批量操作不直接覆盖草稿。合法普通patch在事务中校验并发布，成功同事务删除对应已提交草稿；不合法则只保存草稿。不要先删草稿再试正式写入。已保存草稿再次编辑后显示有未保存变更，旧草稿在盘上不等于当前输入已保存。

UI分别读`persistence=dirty|queued|writing|saved|failed|unknown`和`publication=active|inactive-draft|conflict`；不把saved和active合并。项目保存汇总：任一unknown优先、其次failed、writing/dirty，全部最新输入持久才saved；另显示尚未生效草稿数。队列timer不负责改变数据库资格。

500ms从最后输入计时；5s从最早尚未入队的未保存输入计时，只在对应版本入队后推进基线，不能每次按键/重排timer都重置上限，不从组件重挂载重置；IME compositionstart暂停提交该字段，compositionend重建最新patch并flush到已到期队列。原文合法变化每次仍执行失效/历史事务，不以合并队列跳过首个有效分析历史。

## 离开、放弃和退出

离开意图先冻结本次目标导航，收集涉及的对象/字段，结束IME后flush，等回执明确。成功执行原导航一次；失败显示留下/重试/明确放弃，不能用户点两次就双重离开。草稿持久且未生效允许离开，但内存比盘上新仍须处理。

放弃前不取消已经在事务中的写入假装回滚，先inspect所有在途结果；已提交内容保留。只移除尚未提交输入/草稿patch并回到最后成功基线；对本来合法但未生效的持久草稿明确放弃时以独立事务删除草稿。unknown不能安全放弃时提示先核实/安全重开，另存抢救不自动满足原项目保存。

close/reopen/切项目均有宿主退出协调，不能仅靠renderer beforeunload。顺序：进入closing阻新普通工作→取消现有查询并确认停/解除查询锁→等待IME结束→以closing专用许可保存输入→停止AI/文件任务并以同许可保存已生成候选→完成并核实必需事务→关闭全部写连接→释放写者锁。closing只允许本次协调token登记的flush/核实/任务收尾，不误拒这些必要写入；查取消失败不能继续保存或释放占用。失败恢复可安全恢复的准入，已经成功保存/停止的效果不倒退，不暗排离开。

## 撤销与历史记录

内存UndoEntry=`{operationId,groupId,targets,changedFields,before,after,expectedAfterRevisions,inverse,linkedHistoryIds}`；redo记录另有预期撤销后修订。合并输入组只合并可连续同字段输入，不跨IME、粘贴、导航或结构操作；debounce不是撤销边界。

跨对象操作在各对象栈引用同一Entry。undo检查全部受影响对象后续栈位置和字段修订，全部通过才逆操作一次事务；redo同理，不能重跑原AI或导入器。新编辑清理其对象的redo，并同步使共享Entry的redo不可用，其他对象不残留可点击假重做。堆栈仅本会话，当前版本/历史另持久。

## 单写者与只读会话

宿主协调`{projectIdentity,writerOwner,sessionEpoch,commitRevision,queryLease,closing}`。projectIdentity由规范路径及文件身份确定，别名路径/符号链接不能绕占用；进程占用核OS存活及持有身份，不能仅过期时间强解锁。writer是一个协调主体，不是让两个进程各自认为自己持有同一锁。

只读窗口读只读连接或宿主只读快照接口，成功提交广播revision，界面整体切换；加载中再次更新仅发布完整最新版本，不让旧异步返回覆新。独立第二进程若无法连原宿主协调，只能报占用，不能擅自直接进入会自动刷新的“半只读”模式；通过owner转交只读窗口或失败返回。

关闭编辑窗口不等于销毁项目协调宿主：仍有只读窗口时宿主保留其只读会话并释放编辑者资格；最终关宿主才关全部连接。写者关闭时让只读窗口保留最后一致数据，不授权限；申请编辑重新取得写锁，升epoch并重新加载，旧执行/审批凭据全部无效。只读查询统一走宿主准入，协议见专业查询execution；不同项目不共用该锁。持久草稿载体也受全项目查询写锁。

## AI协议及诊断最小集

候选记录`{suggestionId,taskId,targetRef,inputDependencyRevisions,model,provider,createdAt,body,editedBody?,reviewState,provenance}`，提交`{suggestionIds,expectedTargetRevisions,chosenPatches}`。对齐 EF-014 双路分流与 ADR-0099 R08：目标位置已有任意人工内容（不缩窄为仅保护「已确认」人工内容）时原样保留、仅显式接受后写入；目标位置无人工内容时在工作层轨道原位呈现并标「待确认」（可就地编辑或确认转正），底层仍与正式有效语料隔离、确认前默认不进入有效查询、统计或普通导出。依赖变化项过期，批次任一冲突整笔不写；重新对应生成当前版本的人工操作，不修改旧生成凭据以伪称原任务有效。

运行合并键为目标复合身份＋类型＋输入digest＋配置digest＋provider/model，不包含密钥；未知云结果不以取消本地等同远端已停。query锁时候选仅内存，限额达到显示暂停/拒收未保存新候选，绝不绕锁落盘；不丢已有候选并假称全部完成。

诊断封套仅operationId/taskId、时刻、版本、错误代码、阶段和技术计量；路径/项目名默认脱敏，研究正文与凭据禁止。恢复副本不复活任务/清除执行资格；项目中的来源与接受事实按领域数据保留，不能当技术日志清掉。

审查反例：A提交回执丢失且旧请求晚到→inspect/attempt栅栏后只允许一次提交；A未提交而B已输入→重试最新B；查询持锁时关闭→先确认取消再flush；关闭编辑窗口但只读仍开→协调宿主不消失。这些是实现必须新增的故障断言，非已运行结果。

## 5a／5b 阶段衔接（2026-12-04）

本节细化现有 E11，不改变唯一执行队列。5a 开工前按 ADR-0154 先提交本片格式 ADR，锁定候选／依赖／审核与采纳回执的表及约束、格式版本、schema 哈希、交换备份载荷和拒绝矩阵，同次更新冻结记录；本规格不授权先建表或打开时补列。

现有 desktop-model-candidates 仅内存保存待审正文、卸载放弃，不能当作持久候选已交付。5a 将现有模型候选、录音阶段 A 与未来 5b 助手建议合并为同一套候选、依赖校验与原子采纳合同；保留录音卡片就地草稿确认和现有待确认呈现，不强制统一面板，也不让录音推理进入助手循环。复用 desktopOperations、业务 edit_receipts 与会话历史，候选采纳回执与业务变更同事务；具体载荷在格式 ADR 冻结，避免新增互不兼容的候选真源。

查询锁期间仅内存暂存、未保存状态与解锁后的依赖重核遵守 [查询执行交接](../desktop-query-execution/design.md#切片-4--5a-候选交接验收)。5a 以真实持久路径验证锁中不写、解锁才存、候选重开可审阅、任一冲突整批不写、重复采纳不重复提交及撤销不盖后改。

5a／5b 定稿前先测拟接入口的值导入／动态导入图，遵守 ADR-0131；旧工具不能经 hooks/ai 或执行器把桌面接回旧区。按需拆出可复用纯逻辑与桌面适配层，不搬入旧存储链、不新开运行时。旧分支的静态检查记录只作为调研背景；实施时必须重跑当前导入图检查和实际运行验证，不能据旧结果宣称完整运行时／工具装配已经接入或验收。

5b 按只读查询／导航 → 产出 5a 候选 → 有界多步任务顺序接入，其余已接受功能仍须交付。只读第一步就落实 E11 按项目、服务商、数据类别的云授权及撤销，并接 A9 防护；读取项目数据与允许外发分别判定，数据、工具结果和外部文献不能成为执行授权。验证未授权不发送、扩大上下文重新授权、撤销阻止新请求、注入不越界；已发送请求不可收回必须明确。5b 退出必须通过完整桌面导入图与实际 Electron 流程，并按既定一周自用规则将助手功能开关切到默认开启；仅显式开启或关闭状态下通过测试不算交付。

外部 MCP 数据交付授权按 [ADR-0180](../../../adr/0180-external-mcp-access-and-authorization.md) 的客户端／项目／数据类别边界执行，与本节内置助手的服务商授权分开；对外服务沿 [CLI／MCP 后续规格](../desktop-cli-contract-access/requirements.md) 另排，不属于 5b 连接外部证据工具的验收。
