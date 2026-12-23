---
title: 新增数据的交换与备份闭包 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-fieldwork-exchange-closure-spec
depends_on:
  - ./requirements.md
---

# 新增数据的交换与备份闭包设计草案

## 设计成熟度与开工阻断

**本文件是归属占位，不是技术定稿，不可据此开工。** 以下共用数据流、ADR、flag 文案只是约束背景；候选路径不是已批准接口。文档行数／治理通过不证明设计完整。

- [ ] 逐表列出 a／b／c／d／e 的快照、单稿过滤、引用闭包和插入拓扑；按每个冻结版本建立项目／JYM／JYT 的接受／拒绝矩阵。
- [ ] 定义独立恢复读回场景和源格式拒绝时原字节保护；g 承担合并及整合回归，不能代替各 DDL 片同次维护包合同。
- [ ] 将本片具体方案、被拒方案与理由、准确 DDL／接口／状态机、事务与读回、交换／备份、测试及适用精稿写实；相关 ADR 审阅并冻结后，方可改为可开工设计。

## 1. 成熟方案扫描 / Research

[综合研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)与[目录研究](../../plans/desktop-project-content-organization-research-2026-12-06.md)记录官方来源、版本、分歧及已确认选择。

- 复用／适配／新增：复用 snapshot→filterManuscripts→pack→assertCurrentProjectPayload→insertProjectPayload 与每日独立恢复；新表不会自动正确进入单稿过滤，字段和配置需要显式接入。
- 使用既有 SQLite、事务／回执、Node 文件能力及格式模块；本片无新增依赖提案，若确有缺口另说明维护、体积、许可及集成成本。
- 避免将旧网页 Dexie／Blob 入口当桌面能力；避免以哈希合并对象来源、以逻辑移动触发物理改名。

## 2. 数据流与落位

真实 UI／业务入口 → client 及 operationContract 校验 → 主进程领域操作／受保护读快照 → 持久状态或受控输出 → 返回读回结果 → controller 更新界面。未保存、冲突、取消和结果未知分别处理。纯格式器只接明确输入，不读数据库。

- 适配 src/db/desktop/projectExchange.ts 与 projectExchangePayload.ts。
- 适配 dailyBackup.ts 及新表完整性检查，保留备份份数与完整性合同。

候选名称尚不存在，不是当前能力；落地时复核热点边界。页面仅装配，单 hook ≤300 行／12 hooks，不引 src/features，也不复制一套保存运行时。

## 3. UI 精稿对照

本片需另审合并入口、来源与目标目录、同码冲突选择、损失说明、人物编号重分配和材料重名、取消、冲突、结果未知和成功定位的 Pixso 对照。

## 4. 数据合同、失败与发布

沿 ADR-0085／0158 保持单库与托管路径。目录、文件命名、基础元数据及档案配置等难逆持久合同先另写 ADR，不改已接受 ADR 结论。具体格式增量和依赖只见[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)的本批格式冻结节。schema／格式不预占版本号；不兼容旧项目／包明确拒绝且保护原字节，无旧对象无编号过渡模式。文件异常不得覆盖可信基线，不能把物理失败包装为事务全回滚。

适用的新界面／高风险能力沿既有 feature flag 注册表默认关闭，自用至少一周后另切默认；flag 名与组合在开工设计确认，不新增独立配置框架。

### 4.1 跨项目单稿合并

1. 保留 [现有安装入口](../../../../src/db/desktop/projectExchange.ts) 的空目录保护。新增目标项目操作 merge.preview，主进程只读解析已授权的单稿包，校验格式、精确列集、文件摘要和引用。返回包摘要、目标项目与目录基线、拟新增对象、角色与方案差异、缺失字节和阻断清单。多稿、损坏、因引用不全无法独立恢复的包拒绝。预览不占编号、不写项目。
2. 依 [语言映射](../desktop-fieldwork-metadata-model/design.md#113-单稿导入映射) 逐个消解 Glottocode 冲突。明确复用不覆盖目标节点，清码另建须说明损失。按源 ID 分配稿件、资料、人物、层、语段及方案新 ID，同名不合并。项目内新分配人物匿名编号，材料不发号，目标同名需处理。保留业务来源，禁止把来源权限升级为目标许可。逻辑目录仅用选中目标或根。
3. merge.commit 提交 operationId、包摘要、目标基线和明确映射。确认写权限后查同号回执；同号异意图拒绝。新请求先将必要字节验哈希暂存至目标受管位置，取得单写锁后重核会话、目录、目标修订、占号及映射。变更则放弃本次新增暂存并重做预览。不得复用空目录安装的覆盖路径。
4. 按映射写依赖和宿主，按实际引用重写关联，完整性通过后同一事务提交映射摘要、回执和业务记录。受管文件发布使用现有文件写入保护，禁止覆盖旧字节。失败只清理本次新增且无人引用的文件。清理失败和崩溃残留要可识别、可重试。失联先查原号，不能猜测回滚并删除已提交文件。
5. 一次合并一帧。撤销前检查后改、复用对象和共享文件，禁止移除目标原有节点或其他引用。重做按原映射及持有字节恢复。重开按回执读回新文稿。正式接口名、文件发布与崩溃恢复探针、格式影响仍须在 g 审阅，不列入 a2a 开工条件。

## 5. 验证矩阵

- 新建项目写入新字段→导出→独立目录恢复→重新查询／播放读取。
- 新字段缺失／损坏、关系悬空拒绝；失败备份不淘汰旧可用副本。
- 既有回归：`npx vitest run src/db/desktop/projectExchange.test.ts src/db/desktop/projectExchangePayload.test.ts src/db/desktop/dailyBackup.test.ts`；新增业务测试按候选模块同名落位，不能仅断言 mock 调用。
- 实施门槛：typecheck、schema 合同（如触及）、architecture-guard、check:changed 与定向 vitest；UI 按 tasks 的定向 Electron 用例，三平台 CI 核验。
- 本轮只核查源码和文档，以上产品验证尚未执行。
