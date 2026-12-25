---
title: 目录批次回收恢复与清除 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-fieldwork-folder-lifecycle-spec
depends_on:
  - ./requirements.md
---

# 目录批次回收恢复与清除任务

所属阶段：当前规划批次 1d-6d：目录批次生命周期。本片不独立排期。依赖：[folders](../desktop-fieldwork-folders/requirements.md)。任务全部未开始；每条按半天内审阅单元拆提交，超过半天继续分解，不因表短而合并大任务。

## 设计与开工

- [ ] 解除 design.md 逐项阻断，补本片具体 DDL／接口／状态机与 ADR；归属占位不可直接实施。

- [ ] 复核 design 的真实入口与候选落位，列新增／复用接口 → 证据：输入到读回的调用链。
- [ ] 明确本片边界、取消／冲突／未知及持久合同，相关 ADR 获批 → 证据：可审阅合同。
- [ ] 补 Pixso 对应区域与完整交互，经确认更新非 draft UI 对照 → 证据：画板、节点、截图及对照。

## 实施（尚未授权）

- [ ] 落实验收 1：非空目录及后代按同次删除批次回收，外部有效使用阻断整批；不能循环调用单对象删除而留下部分变更。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 2：整批恢复只恢复该批次，较早独立删除保持；可先单项恢复，后续整批跳过且不改其新位置。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 3：原父不可用时选位置默认根，重名先改名或选位置再整批恢复，取消零恢复，不合并覆盖。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 4：永久清除仅该批次仍回收成员，排除已恢复及更早删除；保持现有使用／共享字节／历史持有与 failed／unknown 文件状态。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 如有新增持久字段，同提交贯通快照／过滤／插入／完整性 → 证据：写→关连接／进程→重开读回。
- [ ] 装配业务入口与结果报告 → 证据：从真实入口操作，无悬空或不可达接口。
- [ ] 边界复核：外部使用、运行任务、预览过期整批阻断 → 证据：实际业务结果及读回／独立输出核对。
- [ ] 边界复核：单项先恢复后整批、父删除、冲突取消、清除失败未知及重开读回 → 证据：实际业务结果及读回／独立输出核对。

## 验证与交付

- [ ] `npx vitest run src/db/desktop/projectAssetLifecycle.test.ts src/db/desktop/projectAssetPurge.test.ts src/db/desktop/manuscriptDeletion.test.ts` 与本片新增同名业务测试通过。
- [ ] `npm run typecheck`、`npm run check:architecture-guard`、`npm run check:changed`；schema 改动补 `npx vitest run src/db/desktop/schema.test.ts`。
- [ ] 补本片命名的定向 desktop-flow；本机只跑 `npm run test:e2e:desktop-project -- --grep "本片实际用例名"`，并记录 en-US／zh-CN 结果。
- [ ] `npm run check:docs-governance`、任务范围 workflow verify、`git diff --check`；三平台 CI 通过且记录实际 head。
- [ ] 提交附入口、业务结果、重开范围和失败分支证据；尚未验证项明确保留。
- [ ] 不适用：未获用户明确要求，不设 feature flag。任务全完成按 ADR-0051 删除本规格。
