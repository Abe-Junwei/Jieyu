---
title: 稳定可读编号 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-fieldwork-identifiers-spec
depends_on:
  - ./requirements.md
---

# 稳定可读编号任务

所属阶段：当前规划批次 1d-6b：稳定可读编号。本片不独立排期。依赖：P0 技术核查与相应产品／数据合同确认。任务全部未开始；每条按半天内审阅单元拆提交，超过半天继续分解，不因表短而合并大任务。

## 设计与开工

- [ ] 解除 design.md 逐项阻断，补本片具体 DDL／接口／状态机与 ADR；归属占位不可直接实施。

- [ ] 复核 design 的真实入口与候选落位，列新增／复用接口 → 证据：输入到读回的调用链。
- [ ] 明确本片边界、取消／冲突／未知及持久合同，相关 ADR 获批 → 证据：可审阅合同。
- [ ] 补 Pixso 对应区域与完整交互，经确认更新非 draft UI 对照 → 证据：画板、节点、截图及对照。

## 实施（尚未授权）

- [ ] 落实验收 1：创建／导入分配持久编号，项目短码由系统建议用户确认，首个编号后锁定。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 2：格式为项目短码_类型码_至少四位流水号，doc／aud／vid／img／res 独立计数；超过四位自然扩展。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 3：编号固定、不回收，允许失败取消空缺，重试不重复分配；目录、标题、语言修改不改编号。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 4：独立派生对象取新编号并记来源；跨项目导入分配当前项目编号并另存来源映射，无旧项目迁移。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 如有新增持久字段，同提交贯通快照／过滤／插入／完整性 → 证据：写→关连接／进程→重开读回。
- [ ] 装配业务入口与结果报告 → 证据：从真实入口操作，无悬空或不可达接口。
- [ ] 边界复核：并发、同 operationId 重试、回收清除后新建、9999 溢出与重开 → 证据：实际业务结果及读回／独立输出核对。
- [ ] 边界复核：同字节独立对象不同编号，跨项目源编号映射持久可查 → 证据：实际业务结果及读回／独立输出核对。

## 验证与交付

- [ ] `npx vitest run src/db/desktop/editReceipts.test.ts src/db/desktop/projectAssetImport.test.ts` 与本片新增同名业务测试通过。
- [ ] `npm run typecheck`、`npm run check:architecture-guard`、`npm run check:changed`；schema 改动补 `npx vitest run src/db/desktop/schema.test.ts`。
- [ ] 补本片命名的定向 desktop-flow；本机只跑 `npm run test:e2e:desktop-project -- --grep "本片实际用例名"`，并记录 en-US／zh-CN 结果。
- [ ] `npm run check:docs-governance`、任务范围 workflow verify、`git diff --check`；三平台 CI 通过且记录实际 head。
- [ ] 提交附入口、业务结果、重开范围和失败分支证据；尚未验证项明确保留。
- [ ] 适用 flag 自用后另获准切默认；稳定后清理。任务全完成按 ADR-0051 删除本规格。
