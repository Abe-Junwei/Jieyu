---
title: desktop-professional-query tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-professional-query-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — desktop-professional-query

> 切片 4 开工前再拆；产品语义按ADR-0100已确认，正式语法和技术设计尚未定稿。

- [x] 按ADR-0100整理JQ1文法／算子审阅稿，区分AQL覆盖与ELAN时间关系→ 验证：design §1 更新
- [ ] AST + 文本／构建器往返测试 → 验证：vitest
- [ ] 执行器 + 跨窗全项目写入锁／5秒取消升级／迟到结果拒收 → 验证：并发用例
- [ ] Electron 有界跨段命中 UI → 验证：合成项目
- [ ] 旧页台账关账（[S7 对照](../desktop-legacy-isolation/tasks.md#s7-台账关账对照)）：`features` 中 `analysis`、`corpus` 改为 `ported`，填桌面测试与决定；`AnalysisPage.test.tsx`、`CorpusLibraryPage.test.tsx` 的业务断言在桌面测试里有对应 → 验证：`npm run check:old-path-exit`
- [x] 不适用：本门阶段不改产品代码

## 切片 4 消费资格合同

- [ ] 复用切片 2–3b 的领域资格／依赖判断，固定答案集核对正式版本、草稿排除、局部待复核与关系资格；同一套无 UI 耦合查询供后续 5b 只读工具使用。验证：领域预期与查询结果一致，UI 与查询服务同链；不以旧网页工具测试替代。
- [ ] 协调及候选交接验收按 [查询执行任务](../desktop-query-execution/tasks.md) 执行，含 D11、writer/observer 及查询锁期间 AI 候选仅内存暂存。
