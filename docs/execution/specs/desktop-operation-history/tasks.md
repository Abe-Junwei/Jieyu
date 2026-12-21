---
title: 1d-5 操作历史面板与跳回 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-21
source_of_truth: desktop-operation-history-spec
---

# Tasks — 1d-5 操作历史面板与跳回

逐项记录与原始验证命令见提交 af0e6724d 中的本文件。

按 [主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md#项目工作区五片执行与销账)和 [ADR-0154](../../../adr/0154-workspace-foundation-format-and-coordination.md)推进。2026-12-12 用户授权执行，使用独立分支 codex/1d5-implementation。

- [x] P0 已核实退出证据、事务与清理策略、共享确认、入口及快捷键。逐项结果和命令见 be1d70221 的本文件第 16–26 行，策略见[清栈策略表](./design.md#12-p0-清栈操作逐项策略)。

## 退出

- [x] 跑 `npm run typecheck`、上述定向测试、`npm run check:changed`、`npm run check:architecture-guard`、`npm run check:desktop-selectors`、`npm run check:docs-governance`、`npm run check:dev-agent-workflow-verify` 和 `npm run check:agent-evals:smoke`。触及 src/ai 时执行 `npm run check:agent-evals:full`。
- [x] 本地回填 D10、旧台账 undo-history-panel、#621 对应范围和主路线图。定向 Vitest 三组分别为 56 文件 557 项、6 文件 109 项、5 文件 66 项；check:changed 20 文件 243 项，存在交集，不相加。pre-commit 含类型检查通过，冒烟评估 8/8；本轮未改 src/ai，完整 26 项见 P3 首轮。
- [x] 2026-12-13 三项手测通过后，用户决定立即默认开启操作历史，取消本功能的一周等待期。保留显式关闭选项。
- [x] [PR #775](https://github.com/Abe-Junwei/Jieyu/pull/775) 最终提交 19cc3bc6a 的 [desktop-flow](https://github.com/Abe-Junwei/Jieyu/actions/runs/49064555800/job/150923694650) 和 [Chromium](https://github.com/Abe-Junwei/Jieyu/actions/runs/49064555726/job/150923694191) 均通过。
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

## 第 5 批 · 操作历史（2026-12-20）

- [x] 专项 04 按已采用稿实施。基线 da9f4f8ff。复用默认开启的历史入口。合成人物项目另开人物、会话人与批量编辑开关。[双语桌面用例](../../../../tests/e2e-desktop/participant-history.spec.ts)覆盖保存、回退、重做、撤销新建后关闭并重开面板、权限变化、140% 窄窗和长列表。普通列表在身份暂隐、恢复时仍逐行等位。方向键只浏览，Esc 归还焦点。
- [x] 故障注入只在隔离的 Electron 测试项目暂缓回读、丢失答复或拒绝一次读取。核实原请求后只读刷新，项目与文稿修订符合预期。关闭并重启 Electron 读回同一项目，档案与最后一次保存一致，第 1 段未指定说话人，第 2 段保留 P003，两个范围历史均为空。[原入口回归](../../../../tests/e2e-desktop/session-history.spec.ts)另验共享操作、后改阻断、连续跳回、正文读回和媒体校验。
- [x] 独立数据与 UI 复核通过。主进程对当前实名、联系字段、授权文本与备注做规范化比对，编号不安全则回退通用操作。合成项目另测敏感证明、共享资料在项目与两份文稿间的回退、重做及数据库重开。面板打开时收到同会话权限变更的失效测试使用组件环境。未做系统读屏人工验收。关闭项目交互另见专项 05 候选。

## 2026-12-21　A04 跨页回归

以 be1d70221 为起点，原手测记录保留。Node 22、macOS、隔离 Electron 合成项目。用 VITE_DESKTOP_DASHBOARD_V1_ENABLED=1、VITE_DESKTOP_PARTICIPANTS_ENABLED=1 定向执行 desktop-project，参与者为候选开关环境。

- [x] project-info-history.spec.ts 两个独立方向在修复前均于项目语言页失败。修复后在语言、正字法、分布、人口与使用、参与者、基本信息各自触发同一项目改名帧，检查反向栈顶、修订加一、数据库值及基本信息读回。含自定义键位、丢回包与首次查证失败、提交后详情重读失败。
- [x] 中文真实表单改名为东岸甲，脏草稿拦截，取消后同帧撤销与重做。完整退出 Electron 后重启，名称与对象、工作语言关系读回，历史为空。未覆盖同名双记录的全量标签组合。
- [x] ProjectHistorySession.test.tsx 验证读栈期间卸载、切会话、弹窗不写入。session-history.spec.ts 校验键盘与悬停步数、实际跳回结果。参与者历史中英文、转写正文分组回归通过。
- [x] A 方案。首页、项目信息、转写三处检查顶部按钮与历史时钟，英文和中文信息页在 800×600、140% 下检查可达。另核对首页稿件焦点与键盘交替，转写结果未知时查证原请求。亮暗与焦点指纹见 panel-acceptance.json。
- [ ] 各页独立业务操作完整双向矩阵、系统原生编辑菜单、其他平台、真实输入法、Pixso 同步与联合验收另验。
