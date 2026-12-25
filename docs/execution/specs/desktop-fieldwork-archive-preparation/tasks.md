---
title: 档案准备公共流程 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-fieldwork-archive-preparation-spec
depends_on:
  - ./requirements.md
---

# 档案准备公共流程任务

所属阶段：后续第二程 #285 扩展导出之后：档案准备公共流程。本片不独立排期。依赖：[metadata-panels](../desktop-fieldwork-metadata-panels/requirements.md)、[export-common](../desktop-fieldwork-export-common/requirements.md)、[exchange-closure](../desktop-fieldwork-exchange-closure/requirements.md)。任务全部未开始；每条按半天内审阅单元拆提交，超过半天继续分解，不因表短而合并大任务。

## 设计与开工

- [ ] 解除 design.md 逐项阻断，补本片具体 DDL／接口／状态机与 ADR；归属占位不可直接实施。

- [ ] 复核 design 的真实入口与候选落位，列新增／复用接口 → 证据：输入到读回的调用链。
- [ ] 明确本片边界、取消／冲突／未知及持久合同，相关 ADR 获批 → 证据：可审阅合同。
- [ ] 补 Pixso 对应区域与完整交互，经确认更新非 draft UI 对照 → 证据：画板、节点、截图及对照。

## 实施（尚未授权）

- [ ] 落实验收 1：按 ELAR／PARADISEC／AILLA 保存独立配置、馆号、分组、专用字段和公开描述；基础事实共用。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 2：根据文稿与资料关系建议分组，用户调整确认，目录不直接等于 bundle／item／set，不从分组推断许可或派生。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 3：缺必填项允许未就绪草稿及报告；只有必填齐全且检查通过才称本地校验通过，不冒充馆方接收。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 4：资料／配置／规则改变使旧校验过期；用户显式敏感文档按目标要求单独受限目录输出。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 5：仅本地材料准备，由用户投递；无登录上传／断点续传／回执自动跟踪。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 如有新增持久字段，同提交贯通快照／过滤／插入／完整性 → 证据：写→关连接／进程→重开读回。
- [ ] 装配业务入口与结果报告 → 证据：从真实入口操作，无悬空或不可达接口。
- [ ] 边界复核：配置重开、共享录音多稿、不同公开条件、缺号草稿与过期校验 → 证据：实际业务结果及读回／独立输出核对。
- [ ] 边界复核：全项目备份恢复保留配置，成果导出排除敏感、目标目录分开且无公开链接 → 证据：实际业务结果及读回／独立输出核对。

## 验证与交付

- [ ] `npx vitest run src/db/desktop/projectExchangePayload.test.ts src/db/desktop/projectMetadata.test.ts` 与本片新增同名业务测试通过。
- [ ] `npm run typecheck`、`npm run check:architecture-guard`、`npm run check:changed`；schema 改动补 `npx vitest run src/db/desktop/schema.test.ts`。
- [ ] 补本片命名的定向 desktop-flow；本机只跑 `npm run test:e2e:desktop-project -- --grep "本片实际用例名"`，并记录 en-US／zh-CN 结果。
- [ ] `npm run check:docs-governance`、任务范围 workflow verify、`git diff --check`；三平台 CI 通过且记录实际 head。
- [ ] 提交附入口、业务结果、重开范围和失败分支证据；尚未验证项明确保留。
- [ ] 不适用：未获用户明确要求，不设 feature flag。任务全完成按 ADR-0051 删除本规格。
