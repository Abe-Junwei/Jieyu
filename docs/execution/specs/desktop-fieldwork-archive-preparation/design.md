---
title: 档案准备公共流程 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-fieldwork-archive-preparation-spec
depends_on:
  - ./requirements.md
---

# 档案准备公共流程设计草案

## 设计成熟度与开工阻断

**本文件是归属占位，不是技术定稿，不可据此开工。** 以下共用数据流、ADR、flag 文案只是约束背景；候选路径不是已批准接口。文档行数／治理通过不证明设计完整。

- [ ] 定义按馆配置／分组／字段覆盖／校验依据的持久模型，区分基础事实与馆方输出，明确数据或规则改变后的过期凭据。
- [ ] 明确建议分组与人工确认、未就绪草稿及敏感文档分交的状态和 UI／包接口，配置同片纳入备份。
- [ ] 将本片具体方案、被拒方案与理由、准确 DDL／接口／状态机、事务与读回、交换／备份、测试及适用精稿写实；相关 ADR 审阅并冻结后，方可改为可开工设计。

## 1. 成熟方案扫描 / Research

[综合研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)与[目录研究](../../plans/desktop-project-content-organization-research-2026-12-06.md)记录官方来源、版本、分歧及已确认选择。

- 复用／适配／新增：复用对象关系、元数据回执及公共导出清单，新增有目标版本的配置、分组与检查状态；不建通用插件／可编程模板平台。
- 使用既有 SQLite、事务／回执、Node 文件能力及格式模块；本片无新增依赖提案，若确有缺口另说明维护、体积、许可及集成成本。
- 避免将旧网页 Dexie／Blob 入口当桌面能力；避免以哈希合并对象来源、以逻辑移动触发物理改名。

## 2. 数据流与落位

真实 UI／业务入口 → client 及 operationContract 校验 → 主进程领域操作／受保护读快照 → 持久状态或受控输出 → 返回读回结果 → controller 更新界面。未保存、冲突、取消和结果未知分别处理。纯格式器只接明确输入，不读数据库。

- 候选 src/db/desktop/archivePreparation.ts：配置、分组、校验依据。
- 候选 src/services/archive/：各目标纯规则及表格转换。
- 候选 src/pages/useDesktopArchivePreparationController.ts：人工预览确认。

候选名称尚不存在，不是当前能力；落地时复核热点边界。页面仅装配，单 hook ≤300 行／12 hooks，不引 src/features，也不复制一套保存运行时。

## 3. UI 精稿对照

尚未审批本片精稿。遵循 DESIGN.md 与 tokens，实施前通过 Pixso MCP 读取文件 va44BZLBUSYRQ7KoiO3PJw 对应画板，补名称／节点／截图与逐项对照；MCP 不通停 UI 实施。当前不改设计稿。

## 4. 数据合同、失败与发布

沿 ADR-0085／0158 保持单库与托管路径。目录、文件命名、基础元数据及档案配置等难逆持久合同先另写 ADR，不改已接受 ADR 结论。具体格式增量和依赖只见[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)的本批格式冻结节。schema／格式不预占版本号；不兼容旧项目／包明确拒绝且保护原字节，无旧对象无编号过渡模式。文件异常不得覆盖可信基线，不能把物理失败包装为事务全回滚。

适用的新界面／高风险能力沿既有 feature flag 注册表默认关闭，自用至少一周后另切默认；flag 名与组合在开工设计确认，不新增独立配置框架。

## 5. 验证矩阵

- 配置重开、共享录音多稿、不同公开条件、缺号草稿与过期校验。
- 全项目备份恢复保留配置，成果导出排除敏感、目标目录分开且无公开链接。
- 既有回归：`npx vitest run src/db/desktop/projectExchangePayload.test.ts src/db/desktop/projectMetadata.test.ts`；新增业务测试按候选模块同名落位，不能仅断言 mock 调用。
- 实施门槛：typecheck、schema 合同（如触及）、architecture-guard、check:changed 与定向 vitest；UI 按 tasks 的定向 Electron 用例，三平台 CI 核验。
- 本轮只核查源码和文档，以上产品验证尚未执行。
