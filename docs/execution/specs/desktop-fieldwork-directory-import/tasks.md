---
title: 整目录导入与失败重试 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-fieldwork-directory-import-spec
depends_on:
  - ./requirements.md
---

# 整目录导入与失败重试任务

所属阶段：当前规划批次 1d-6e：整目录导入。本片不独立排期。依赖：[folders](../desktop-fieldwork-folders/requirements.md)、[identifiers](../desktop-fieldwork-identifiers/requirements.md)。任务全部未开始；每条按半天内审阅单元拆提交，超过半天继续分解，不因表短而合并大任务。

## 设计与开工

- [ ] 解除 design.md 逐项阻断，补本片具体 DDL／接口／状态机与 ADR；归属占位不可直接实施。

- [ ] 复核 design 的真实入口与候选落位，列新增／复用接口 → 证据：输入到读回的调用链。
- [ ] 明确本片边界、取消／冲突／未知及持久合同，相关 ADR 获批 → 证据：可审阅合同。
- [ ] 补 Pixso 对应区域与完整交互，经确认更新非 draft UI 对照 → 证据：画板、节点、截图及对照。

## 实施（尚未授权）

- [ ] 落实验收 1：预览层级、数量、资格问题与冲突，复制导入并保留源目录，拒绝越界链接，不建立磁盘同步。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 2：根目录重名建议新名称并确认，保留两者不合并；同字节创建独立资料与独立元数据、底层字节复用。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 3：允许部分成功；预检问题先确认，执行新失败保留成功项，报告成功／失败／未执行，取消不伪称全成功。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 4：重试使用原任务及逐项身份，只处理未成功项，不能重复登记、消耗命名预设序号或复制已完成文件。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 如有新增持久字段，同提交贯通快照／过滤／插入／完整性 → 证据：写→关连接／进程→重开读回。
- [ ] 装配业务入口与结果报告 → 证据：从真实入口操作，无悬空或不可达接口。
- [ ] 边界复核：同名／同字节、源中途改变、磁盘满及中断重开后重试不重复 → 证据：实际业务结果及读回／独立输出核对。
- [ ] 边界复核：成功／失败／未执行数量一致，源字节未变 → 证据：实际业务结果及读回／独立输出核对。

## 验证与交付

- [ ] `npx vitest run src/db/desktop/projectAssetImport.test.ts src/db/desktop/projectAssetFiles.test.ts` 与本片新增同名业务测试通过。
- [ ] `npm run typecheck`、`npm run check:architecture-guard`、`npm run check:changed`；schema 改动补 `npx vitest run src/db/desktop/schema.test.ts`。
- [ ] 补本片命名的定向 desktop-flow；本机只跑 `npm run test:e2e:desktop-project -- --grep "本片实际用例名"`，并记录 en-US／zh-CN 结果。
- [ ] `npm run check:docs-governance`、任务范围 workflow verify、`git diff --check`；三平台 CI 通过且记录实际 head。
- [ ] 提交附入口、业务结果、重开范围和失败分支证据；尚未验证项明确保留。
- [ ] 不适用：未获用户明确要求，不设 feature flag。任务全完成按 ADR-0051 删除本规格。
