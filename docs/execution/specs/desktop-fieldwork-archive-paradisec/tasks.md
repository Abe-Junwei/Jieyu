---
title: PARADISEC 专用输出 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-fieldwork-archive-paradisec-spec
depends_on:
  - ./requirements.md
---

# PARADISEC 专用输出任务

所属阶段：后续第二程 #285 档案准备：PARADISEC 专用适配。本片不独立排期。依赖：[archive-preparation](../desktop-fieldwork-archive-preparation/requirements.md)、[export-eaf](../desktop-fieldwork-export-eaf/requirements.md)、[export-textgrid](../desktop-fieldwork-export-textgrid/requirements.md)、[export-text](../desktop-fieldwork-export-text/requirements.md)、[export-html](../desktop-fieldwork-export-html/requirements.md)。任务全部未开始；每条按半天内审阅单元拆提交，超过半天继续分解，不因表短而合并大任务。

## 设计与开工

- [ ] 解除 design.md 逐项阻断，补本片具体 DDL／接口／状态机与 ADR；归属占位不可直接实施。

- [ ] 复核 design 的真实入口与候选落位，列新增／复用接口 → 证据：输入到读回的调用链。
- [ ] 明确本片边界、取消／冲突／未知及持久合同，相关 ADR 获批 → 证据：可审阅合同。
- [x] 不适用：本片不直接设计 UI；新增 UI 时先撤销此项并补精稿。

## 实施（尚未授权）

- [ ] 落实验收 1：本片交付 collection／item／content file 三段名、分组、元数据表与提交材料。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 2：集合号由用户填写已确认值，缺失输出未就绪；不能以项目短码冒充已注册集合。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 3：通用与具体指南的长度及大小写口径需按现行目标合同核定，保留映射，不强改内部标题。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 如有新增持久字段，同提交贯通快照／过滤／插入／完整性 → 证据：写→关连接／进程→重开读回。
- [ ] 装配业务入口与结果报告 → 证据：从真实入口操作，无悬空或不可达接口。
- [ ] 边界复核：字符／长度／段分隔符、单文件 part、多文件 item、未知集合号 → 证据：实际业务结果及读回／独立输出核对。
- [ ] 边界复核：文件名与表格逐项对应，实际模板验证与人工投递演练报告 → 证据：实际业务结果及读回／独立输出核对。

## 验证与交付

- [ ] `npx vitest run src/db/desktop/exportSafety.test.ts` 与本片新增同名业务测试通过。
- [ ] `npm run typecheck`、`npm run check:architecture-guard`、`npm run check:changed`；schema 改动补 `npx vitest run src/db/desktop/schema.test.ts`。
- [ ] 领域读回／输出独立读取验证；联合桌面验收由整体计划指定，不把纯函数测试当 UI 证据。
- [ ] `npm run check:docs-governance`、任务范围 workflow verify、`git diff --check`；三平台 CI 通过且记录实际 head。
- [ ] 提交附入口、业务结果、重开范围和失败分支证据；尚未验证项明确保留。
- [ ] 不适用：未获用户明确要求，不设 feature flag。任务全完成按 ADR-0051 删除本规格。
