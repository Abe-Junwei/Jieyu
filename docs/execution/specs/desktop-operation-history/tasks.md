---
title: 1d-5 操作历史面板与跳回 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-12
source_of_truth: desktop-operation-history-spec
---

# Tasks — 1d-5 操作历史面板与跳回

按 [主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md#项目工作区五片执行与销账)和 [ADR-0154](../../../adr/0154-workspace-foundation-format-and-coordination.md)推进。下列为建议合并顺序，规划阶段仅记录已核实的基线。

## 基线记录（2026-12-12，main 87858265f）

- [x] 对照 [D10／D11](../../governance/project-workspace-forwarded-scope.md)、前四片和主进程调用链，更新[设计](./design.md)。项目／独立稿件、跨对象共享、操作后位置、原子跳回已定。D11 移交查询协调。
- [x] `npm run typecheck` 通过。运行 `npx vitest run src/db/desktop/{sessionHistory,sessionHistory.fuzz,editReceipts,projectMetadata,projectAssetOperations,layerStructure,textLanguages,unitTextUndo}.test.ts`，8 文件 121 项通过，覆盖既有稳定身份、分组、单步回执失败、共享阻断、拆合与重开等。
- [x] `npm run test:e2e:desktop-project -- --grep "1d-1 input history grouping"` 在独立依赖齐备后运行两次，单用例断言均通过。两次均记录两次未处理的 `desktop:call → text draft conflicts`。该用例覆盖延迟保存回复、连续输入、合成组词事件和撤销重做，未断言未处理拒绝，冲突来源及影响待查。以上只验证既有行为。

## P0 进入条件与既有缺口

- [ ] 核实 1d-4 的 D08/D09 实际退出、真实输入法和 CI 证据。1d-1 至 3 按已销账范围做回归。核对各域 frame、分组、回执、后改、持有与 clear 操作，发现缺口回所属域。
- [ ] 在 `tests/e2e-desktop/session-history.spec.ts` 定位上述拒绝，按请求种类、草稿基准和回复顺序追踪，补未处理拒绝与重开读回断言。在正文保存域处理后复验。
- [ ] 确认[需求 §2、§4](./requirements.md)的入口、模态交互及共享确认，单独确定[备注适配](../../plans/desktop-note-history-adaptation-2026-12-11.md)的先后。记录批准范围并转 active，实施与精稿分别按授权推进。
- [ ] 实际核对首页和转写单步、快捷键、取消／失败／恢复，记录 revision、截图或 trace。确认行为后可与 P1、P2 并行完成 Pixso 候选、用户确认与采用，先于 P3 实施。

## P1 写者摘要与路径（先只读）

- [ ] 在 operationContract、desktopCall 和 client 注册 readSummary。校验项目、会话代次和范围，单次给出轻量行与修订表，空栈读取无副作用。核对软删稿可达及标题缺失。
- [ ] 实现纯路径计算，覆盖空、起点、当前、双向、旧目标、重做后分叉以及清栈。主进程拒绝多传／漏传范围；无关编辑允许继续。
- [ ] 对每个范围投影共享记录，确认不泄露载荷且不受筛选影响。回归 Dashboard、转写、对齐栏与视频现有单步接口。用 `sessionHistory.test.ts`、新增 `historyJump.test.ts` 验证。

## P2 一次提交与安全恢复（先经业务入口验证）

- [ ] 复用 historyCommands 单步内核，接 history.jump、historyJump 回执及 inspect 映射。对照连续单步的最终内容、身份、修订和文件持有。跳回只留一条命令回执。
- [ ] 项目＋甲乙共用附件：资料改名→乙改正文→项目另一次编辑→项目跳回改名前。验证乙阻断时最后一次项目编辑也保留；先撤乙后再跳回成功，三个范围共享帧只移动一次。反向重做同验。
- [ ] 异步核验中间源、端点、文件戳和会话代次，事务内逐步检查待对齐、后改、代际和权限。覆盖探测中换源、缺失文件、完成对齐后双向跳回、待对齐文字保留与即时清除保护。
- [ ] 注入第 N 步 stale、回执插入失败及最外层提交失败。对比全部栈、文件持有、活动时间、修订和数据库读回，保证失败无残留。关闭连接重开核对。
- [ ] 验证丢回复查证、同号同载荷、换目标冲突、查证不可达及迟到响应。独立 drop 拒绝过期提示与中间帧。经真实 IPC 核实阻断定位信息可达。
- [ ] 运行基线 Vitest 及 `npx vitest run src/db/desktop/{historyJump,projectAssetPurge,projectSession}.test.ts electron/mediaSourceDuration.test.ts`，扩展随机拆合回放，测量长历史列表、深跳及回执大小，记录机器与数据规模。

## P3 入口和反馈（P2 与精稿采用后）

- [ ] 接默认关闭的 UI 开关、原生编辑菜单和两页入口，验证可用性、窗口焦点、菜单监听清理及快捷键互斥。保留输入控件原生编辑。
- [ ] 接公共面板、范围切换、动作与对象标签、跨范围确认、键盘和焦点。实现空、加载、执行中、阻断、显式放弃、结果未知及刷新失败恢复。
- [ ] 接录音、草稿和队列守卫。核实跳回后缓存、播放、选区、当前稿被撤销创建、旧回调与继续输入。运行 `npx vitest run src/pages/DesktopOperationHistoryPanel.test.tsx src/pages/DesktopTranscriptionWorkspacePage.selection.test.tsx`。
- [ ] 扩展 `tests/e2e-desktop/session-history.spec.ts`，执行 `npm run test:e2e:desktop-project -- --grep "1d-1 input history grouping|1d-5"`。覆盖首页与转写、切稿、两向跳转、冲突取消、故障查证及完整关项目重开，核对正文、层、语言、资料和文件哈希。
- [ ] 实测中英、亮暗、窄窗、键盘顺序、错误恢复、真实 IME 及开关两态，记录运行证据。CI 核完整 desktop-flow 和仍适用的 Chromium 门。

## 退出

- [ ] 跑 `npm run typecheck`、上述定向测试、`npm run check:changed`、`npm run check:architecture-guard`、`npm run check:desktop-selectors`、`npm run check:docs-governance`、`npm run check:dev-agent-workflow-verify` 和 `npm run check:agent-evals:smoke`。触及 src/ai 时执行 `npm run check:agent-evals:full`。
- [ ] 提交附真实运行结果，回填 D10、旧台账 undo-history-panel、#621 与具名路线图条目，保留 D11、其余 E04 及未完项。自用至少一周后评估放量。全部通过后按 ADR-0051 清理规格，证据留权威入口。
