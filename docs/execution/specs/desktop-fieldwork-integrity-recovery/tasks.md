---
title: 手动完整性检查与逐项恢复 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-fieldwork-integrity-recovery-spec
depends_on:
  - ./requirements.md
---

# 手动完整性检查与逐项恢复任务

所属阶段：后续第一程切片 6：文件保管与备份恢复；切片 7 仅复用诊断结果。本片不独立排期。依赖：P0 技术核查与相应产品／数据合同确认。任务全部未开始；每条按半天内审阅单元拆提交，超过半天继续分解，不因表短而合并大任务。

## 设计与开工

- [ ] 解除 design.md 逐项阻断，补本片具体 DDL／接口／状态机与 ADR；归属占位不可直接实施。

- [ ] 复核 design 的真实入口与候选落位，列新增／复用接口 → 证据：输入到读回的调用链。
- [ ] 明确本片边界、取消／冲突／未知及持久合同，相关 ADR 获批 → 证据：可审阅合同。
- [ ] 补 Pixso 对应区域与完整交互，经确认更新非 draft UI 对照 → 证据：画板、节点、截图及对照。

## 实施（尚未授权）

- [ ] 落实验收 1：本片交付可手动检查托管文件缺失、大小及 SHA-256，展示范围／进度／结果，可取消，取消不报全部通过。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 2：异常保留原基线，不自动修复或重算覆盖；导入／导出／备份／恢复各自必要检查不取消。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 3：逐项选择替代文件，仅原大小与 hash 匹配才恢复，保留对象 ID、名称及引用，完成后读回核验。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 4：共享字节恢复需明确全部受影响资料，保持 leases、历史持有与状态保护；本片不增加定时巡检或云复制。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 如有新增持久字段，同提交贯通快照／过滤／插入／完整性 → 证据：写→关连接／进程→重开读回。
- [ ] 装配业务入口与结果报告 → 证据：从真实入口操作，无悬空或不可达接口。
- [ ] 边界复核：截断／位翻转／缺失／取消／检查中源变动不更新原基线 → 证据：实际业务结果及读回／独立输出核对。
- [ ] 边界复核：不匹配原件拒绝；匹配恢复后播放读取、共享影响、失败与进程重开验证 → 证据：实际业务结果及读回／独立输出核对。

## 验证与交付

- [ ] `npx vitest run src/db/desktop/projectAssetContent.test.ts src/db/desktop/projectAssetFiles.test.ts src/db/desktop/projectAssetImport.test.ts` 与本片新增同名业务测试通过。
- [ ] `npm run typecheck`、`npm run check:architecture-guard`、`npm run check:changed`；schema 改动补 `npx vitest run src/db/desktop/schema.test.ts`。
- [ ] 补本片命名的定向 desktop-flow；本机只跑 `npm run test:e2e:desktop-project -- --grep "本片实际用例名"`，并记录 en-US／zh-CN 结果。
- [ ] `npm run check:docs-governance`、任务范围 workflow verify、`git diff --check`；三平台 CI 通过且记录实际 head。
- [ ] 提交附入口、业务结果、重开范围和失败分支证据；尚未验证项明确保留。
- [ ] 不适用：未获用户明确要求，不设 feature flag。任务全完成按 ADR-0051 删除本规格。
