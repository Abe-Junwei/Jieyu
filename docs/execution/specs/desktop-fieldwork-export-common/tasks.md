---
title: 成果范围映射与安全发布 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-fieldwork-export-common-spec
depends_on:
  - ./requirements.md
---

# 成果范围映射与安全发布任务

所属阶段：后续第一程切片 6：既有 ExportPlan／ExportReport 公共流程的细化。本片不独立排期。依赖：[folders](../desktop-fieldwork-folders/requirements.md)、[identifiers](../desktop-fieldwork-identifiers/requirements.md)、[metadata-model](../desktop-fieldwork-metadata-model/requirements.md)、[exchange-closure](../desktop-fieldwork-exchange-closure/requirements.md)。任务全部未开始；每条按半天内审阅单元拆提交，超过半天继续分解，不因表短而合并大任务。

## 许可授权与发布分享

- [ ] 按 [ADR-0195](../../../adr/0195-defer-fieldwork-permissions-to-export.md)，在第一程切片 6 开始导入导出设计时，结合实际入口重新确定许可、授权、敏感内容、发布分享及云端处理的适用限制。区分普通交换、视频分享、成果发布与完整备份。届时再审是否需要调整界面、格式和验收，不沿用原五批方案作为实施决定。

- [ ] **已知缺口 · 视频分享包可在来源访问限制未核实时生成。** 审查已报告复现。来源资料已有非空访问说明且其他现行检查通过时，可能仍可成包。按 [ADR-0195](../../../adr/0195-defer-fieldwork-permissions-to-export.md) 留至切片 6，不在 1d-6 增加临时拦截。用合成项目对照无约束样例，覆盖仅标注、原件、代理和保存对话框期间限制变化。从[视频入口](../../../../electron/videoExchangeIpc.ts#L39)核对到[媒体资格](../../../../src/db/desktop/projectExchange.ts#L340)和[最终成包](../../../../src/db/desktop/projectExchange.ts#L400)，逐路径记录复现结果。按届时确认的规则验证未解决的适用限制不会被绕过，受阻时不写出分享包，完整备份仍可恢复。

## 设计与开工

- [ ] 解除 design.md 逐项阻断，补本片具体 DDL／接口／状态机与 ADR；归属占位不可直接实施。

- [ ] 复核 design 的真实入口与候选落位，列新增／复用接口 → 证据：输入到读回的调用链。
- [ ] 明确本片边界、取消／冲突／未知及持久合同，相关 ADR 获批 → 证据：可审阅合同。
- [ ] 补 Pixso 对应区域与完整交互，经确认更新非 draft UI 对照 → 证据：画板、节点、截图及对照。

## 实施（尚未授权）

- [ ] 落实验收 1：选目录及后代全部文稿／资料，不受筛选影响；补目录外依赖，目录内用原位置，目录外放关联资料。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 2：同对象一次输出，多稿共用；同字节不同资料保留独立身份名称与声明。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 3：以当前文件名为基础，保留中文和扩展名，处理非法字符、过长与重名；预览项目名称到输出名称的映射。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 4：按本阶段确认的发布范围排除证明、身份对应信息及禁止或未确认共享项，列出原因，不能安全排除则阻止输出；缺文件默认阻止，显式确认才输出不完整成果及报告。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 落实验收 5：每次新目录，冲突建议名由用户确认，不覆盖已有成果；README／资料声明／身份路径映射与校验清单，不成为完整备份。 → 验证：真实业务输入／结果及对应负例，细分提交。
- [ ] 如有新增持久字段，同提交贯通快照／过滤／插入／完整性 → 证据：写→关连接／进程→重开读回。
- [ ] 装配业务入口与结果报告 → 证据：从真实入口操作，无悬空或不可达接口。
- [ ] 边界复核：并发目标占用、大小写／Unicode／路径长／保留名、磁盘满、链接逃逸与源中途改变 → 证据：实际业务结果及读回／独立输出核对。
- [ ] 边界复核：验证每条输出链接、hash、排除项、缺失清单，失败不报告完整完成 → 证据：实际业务结果及读回／独立输出核对。

## 验证与交付

- [ ] `npx vitest run src/db/desktop/exportSafety.test.ts src/db/desktop/projectAssetFiles.test.ts` 与本片新增同名业务测试通过。
- [ ] `npm run typecheck`、`npm run check:architecture-guard`、`npm run check:changed`；schema 改动补 `npx vitest run src/db/desktop/schema.test.ts`。
- [ ] 补本片命名的定向 desktop-flow；本机只跑 `npm run test:e2e:desktop-project -- --grep "本片实际用例名"`，并记录 en-US／zh-CN 结果。
- [ ] `npm run check:docs-governance`、任务范围 workflow verify、`git diff --check`；三平台 CI 通过且记录实际 head。
- [ ] 提交附入口、业务结果、重开范围和失败分支证据；尚未验证项明确保留。
- [ ] 不适用：未获用户明确要求，不设 feature flag。任务全完成按 ADR-0051 删除本规格。
