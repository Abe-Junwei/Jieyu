---
title: 使用说明与视觉化教程持续维护 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-13
source_of_truth: desktop-user-guide-sync-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# 使用说明维护 · 首轮试行任务

[需求](./requirements.md) · [设计](./design.md) · 首轮已批准。未勾选项含已部分验证、仍待真实交付复核的任务。

## P0 · 评审边界

- [x] 选型通过，按内容使用原生 SVG 与语义 HTML。无需增加绘图工具。
- [x] 确认只试行影响识别、提交消息独立行和开发责任。记录启用前的主线 SHA，再开始试行。保留现有 R10 的提醒策略。

## P1 · 试行顺序

- [x] **先做场景精确开关键（R2）**。逐项核对 guide.json 中指向 featureFlags.ts 的场景，改用 flagKeys；移除整文件共享匹配并校验映射。
- [x] R2 仅切换一个默认值，验证只命中相关教程；覆盖键删除、重命名、旧映射丢失、未映射、仅注释与解析失败。
- [x] R2 保持注册表字节不变，分别只改 sourceAlignmentFlag.ts 和 sqliteStoragePortFlag.ts，预期只报告各自消费键。共享或缺失模块报待核。仅改 CI 的 VITE_* 不推断实际开关值。
- [x] R1 识别 ADR 与 spec 两侧状态，验证启用前不追补、启用后修改旧文件、重号、改名、删除、所有 ADR 变更分类、spec 草稿转正和同一规格三文件合并。
- [x] R1 用显式测试起点回放 `f87cabd67^..f87cabd67`，应列出 0183、0184 与变更规格。用处置行示例表达局部替代，不能由脚本推定整篇失效。
- [x] R3 接入 Guide-Impact 全文扫描。覆盖多对象、全局 none、缺项、占位、同批补记、冲突、计划目标缺失、错误锚点、仅改清单与文章删除。
- [x] R3 将两条原生解析漏检做成回归：处置行与 Co-authored-by 之间空一行仍读到该行；COMMIT_MESSAGES 拼接两段，正文中间与末尾记录均读到。缩进、引用、两种围栏内的示例不计；未闭合报待核。
- [x] R3 以 transcription-layers#text-languages 为目标，改本节内容通过；只改其他节、空白、维护日期、标题或注释均不通过。覆盖多目标缺一、锚点增删、未解析及整页增删。
- [x] R6 用隔离 Git 历史分别模拟本地、PR 实际 head、直接推送和 pre-push。固定同一 B/H 对照报告，覆盖基线截断、旧记录越界、工作区未提交、多提交、真实合并、squash 删除处置行与缺历史。
- [ ] R4、R5 将同步责任写入开发规范和手册 README。演练一条关闭到开放的变更，区分独立 draft 和现有文章。核对入口、异常、读回、等价文字与已确认更新批次。PR 描述只展示证据。

## 本地试行证据（2026-12-13）

- 真实历史回放 `npm run check:user-guide-impact -- --replay --base f87cabd67^ --head f87cabd67` 报两项 ADR 缺记录、四个草案待复核。历史样本不计入试行误报率。
- 以主线 S 建隔离仓库，仅切换 desktopTextLanguagesEnabled 并改 text-languages 节，命中 transcription-layers 一篇。本地、PR 环境模拟、push 环境模拟和 pre-push 传入相同区间，报告逐字相同。真实合并保留记录，squash 删除记录后报缺项，旧记录不能抵消后续回退。缺项、冲突、错误章节均退出 0。未推送或运行远端 CI。
- 只改来源对齐模块命中转写工作区与项目资料。SQLite 默认值模块、空白、注释、缺锚点及丢失映射有定向反例。改环境变量未推断开关。原开发分支不包含 S，命中不完整提示。在 S 上建立独立试行分支后，默认命令识别已提交的处置记录。
- 本地门禁 27 项、手册 13 项、smoke 8 项通过。网页与桌面构建检查 20 篇登记、43 个场景，打印和 PDF 各 12 篇中文。未修改读者正文，未重跑 Electron、读屏或整本视觉验收。R7 的同一短语仍入索引四次。
- 主线回放中操作历史开关缺少映射，已补至转写工作区。内存中只切换该开关命中 operation-history 场景，未改真实默认值。
- 试行验证通过后仍须以一次真实功能交付核对责任落实与成本，不能用上述隔离提交代替。

## 验证与复审

- [ ] R7 复现内联 SVG 与相邻段落的重复索引，检查章节文本中同一测试短语仅一次、搜索可达、原图无障碍信息保留。现有重复记为未通过，另审修复，不用命中条数代替词频。
- [x] 运行 `npm run check:docs-governance`、`npm run check:dev-agent-workflow-verify`、`npm run typecheck`、`npx vitest run scripts/check-local-gates.test.ts`、`npm test --prefix user-guide`。
- [x] 比较 `npm run check:changed`、`npm run check:user-guide-impact -- --base HEAD^` 与相同基线的 CI 报告，确认新增提示不改变现有失败条件。
- [ ] 若试行改动实际文章，用 `npm --prefix user-guide run docs:build`、`docs:build:desktop`、`docs:build:print`、`guide:pdf` 复核草稿隔离、导航、搜索、打印及版面。按场景定向运行 `npm run test:e2e:desktop-project -- --grep "<场景名>"`。
- [ ] R8 跟完一次真实功能变更。按对象列出命中总数、经复核误报数及比例，另记抽查漏报、无法判断与维护耗时。无命中不计算比例。不能用历史回放代替试行。
- [ ] 汇报证据及未验项，复审是否保留或调整。强制门禁、待办集合、章节草稿和巡检均须另批。试行结束后按 ADR-0051 处理规格及长期规则。
