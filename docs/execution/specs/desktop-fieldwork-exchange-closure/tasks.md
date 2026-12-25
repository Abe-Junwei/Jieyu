---
title: 新增数据的交换与备份闭包 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-fieldwork-exchange-closure-spec
depends_on:
  - ./requirements.md
---

# 新增数据的交换与备份闭包任务

所属阶段：当前规划批次 1d-6g：新增数据交换与备份闭包整合。本片不独立排期。依赖：[folders](../desktop-fieldwork-folders/requirements.md)、[identifiers](../desktop-fieldwork-identifiers/requirements.md)、[metadata-model](../desktop-fieldwork-metadata-model/requirements.md)。任务全部未开始；每条按半天内审阅单元拆提交，超过半天继续分解，不因表短而合并大任务。

## 设计与开工

- [ ] 解除 design.md 逐项阻断，补本片具体 DDL／接口／状态机与 ADR；归属占位不可直接实施。

- [ ] 复核 design 的真实入口与候选落位，列新增／复用接口 → 证据：输入到读回的调用链。
- [ ] 明确本片边界、取消／冲突／未知及持久合同，相关 ADR 获批 → 证据：可审阅合同。
- [ ] 审阅合并预览、冲突选择、人物编号重分配和材料重名、结果与恢复界面，补 Pixso 对照。

## 实施（尚未授权）

- [ ] 对照 [§4.1](design.md#41-跨项目单稿合并) 先验普通打开拒绝非空目标，再验独立合并预览与取消，源包、目标数据库及目录均不变。
- [ ] 同 Glottocode 复用、清码另建、同 ISO 不同节点、同名人物、人物编号碰撞及材料重名，验证完整引用重写和读回。目标后改及包替换须重新预览。
- [ ] 注入文件暂存、发布、事务末尾、响应丢失、崩溃重启和清理失败；确认无覆盖、无双份记录，重试同号返回原映射。
- [ ] 验整步撤销重做、共享字节与原有节点保护、后改阻断、关闭重开和导出再恢复。

- [ ] 落实验收 1：目录、文件命名、基础元数据按各自落地片同步维护快照和插入依赖，不能等本片才修包合同。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 2：全项目 JYM／备份保存完整可恢复状态；JYT 与单稿交换沿既有字节合同，不冒充完整备份。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 3：单稿跨项目导入当前目录，无上下文根，不恢复来源文件夹祖先，保留必要语言祖先，按显式映射处理同名节点；映射对象 ID 并保留来源。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 4：三馆准备配置落地时同样加入全项目备份；单稿应携带哪些公共事实／引用闭包须按已批准字段明确。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 如有新增持久字段，同提交贯通快照／过滤／插入／完整性 → 证据：写→关连接／进程→重开读回。
- [ ] 装配业务入口与结果报告 → 证据：从真实入口操作，无悬空或不可达接口。
- [ ] 边界复核：新建项目写入新字段→导出→独立目录恢复→重新查询／播放读取 → 证据：实际业务结果及读回／独立输出核对。
- [ ] 边界复核：新字段缺失／损坏、关系悬空拒绝；失败备份不淘汰旧可用副本 → 证据：实际业务结果及读回／独立输出核对。

## 验证与交付

- [ ] `npx vitest run src/db/desktop/projectExchange.test.ts src/db/desktop/projectExchangePayload.test.ts src/db/desktop/dailyBackup.test.ts` 与本片新增同名业务测试通过。
- [ ] `npm run typecheck`、`npm run check:architecture-guard`、`npm run check:changed`；schema 改动补 `npx vitest run src/db/desktop/schema.test.ts`。
- [ ] 领域读回／输出独立读取验证；联合桌面验收由整体计划指定，不把纯函数测试当 UI 证据。
- [ ] `npm run check:docs-governance`、任务范围 workflow verify、`git diff --check`；三平台 CI 通过且记录实际 head。
- [ ] 提交附入口、业务结果、重开范围和失败分支证据；尚未验证项明确保留。
- [ ] 不适用：未获用户明确要求，不设 feature flag。任务全完成按 ADR-0051 删除本规格。
