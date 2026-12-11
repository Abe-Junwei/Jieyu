---
title: 基础元数据字段与保存合同 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-fieldwork-metadata-model-spec
depends_on:
  - ./requirements.md
---

# a1／a2 字段与保存技术设计

## 1. Research 与复用结论

产品方向及外部资料见[综合研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)；逻辑项目组织、独立资料身份和物理去重并存，不重排磁盘。日期／时区及坐标依据见[技术附件 §2](../../plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md#2-数据表达与准确输入约束)。复用现有 SQLite、业务 StoragePort、单写者事务、回执和会话历史，无新依赖／属性平台。

a1 技术决定已按用户附条件接受路径记入 [ADR-0178](../../adr/0178-fieldwork-single-item-metadata-and-lifecycle.md)，a2 仍待审。a1 精确 SQL 已在真实 schema 隔离运行，不是旧项目迁移脚本；a2 累计 SQL 未执行。本规格不批准实现。

## 2. 两步存储与字段归属

| 对象／数据 | a1 | a2 |
| --- | --- | --- |
| 项目 | 标题单 und、说明；现有语言／custom 同事务 | 不加项目采集表 |
| 文稿 | 自有采集日期／时刻／时区／地点／坐标；来源只读，不复制 | 参与者／多角色、体裁／关键词 |
| 资料 | 同类独立自有采集值；保留来源／许可／访问 | 同类集合及显式敏感类别 |
| 持久增量 | project／manuscripts.description，单 fieldwork_metadata 表及约束／修订触发器 | 类别列＋terms／term_links／participants／participant_roles 四表及关系触发器 |

唯一准确合同见[附件 §3.1／§3.2](../../plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md#31-两步格式增量与读写入口)，a1 实际 SQL 见 §9.4＋§9.5。两步分别冻结版本及维护 JYM／JYT；不提前创建第二步空表／列。宿主 FK 互斥、可空坐标成对、有限及范围约束在 DB；Unicode 空白、完整 capture JSON、时区能力由 C/I 补齐。

## 3. a1 真实调用链与改动落点

| 链路 | 复用及必改点 |
| --- | --- |
| 项目／文稿保存 | controller→client→desktopCall→operationContract→projectMetadata→metadataSnapshot→readMetadata；校验原文标题／新字段、文稿生命周期，语言／custom 一次事务不拆 RPC |
| 资料保存 | asset controller→client→desktopCall→projectAssetOperations.patch→资产快照读回；扩展采集纯写助手，保留原文件可用性与回执／历史外壳 |
| 所有创建／导入 | title 校验独立于 configuredName；项目／稿件创建只写 und，语言／正字法／层名称仍保留原合同；旧多键新请求明确拒绝 |
| 显示／查询 | controller 读写、dashboardTitle、metadata／资产读回、历史和交换均适配；旧网页 pickTextTitle／pickProjectTitle 不全局改变，桌面不能依赖其 locale／trim |
| 完整性与包 | projectIntegrity／projectExchange.keepRow／projectExchangePayload／包头格式与 freeze 同片适配，未知新表默认全保留不可接受 |

具体输入及读回在[附件 §5.7](../../plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md#57-a1-单项生产合同补充待正式审阅非已实现-api)：项目仅单项，文稿／资料新增必需 lifecycle 基线。公开请求只含业务字段，不暴露表名／事务回调。a1 沿既有单项入口，不增加 fieldwork.updateMany。

## 4. a1 事务、修订与回执

请求白名单／纯值校验→按原 operationId 查回执→事务内查活动态、revision／generation→合成最终值及差异→写主字段／采集行→读回最终状态→同事务回执及候选历史→提交后发布历史。SQL 内不 await，任何异常必须向外抛。

文稿 description 加入回收态 UPDATE 守卫；采集表 INSERT／UPDATE 拦回收宿主、DELETE 保持可行。辅助表 INSERT／实际 UPDATE／DELETE 触发器递增宿主 revision，程序主字段更新也可增号；令牌严格单调但不要求 +1。读取最终值写回执及历史，不能按旧值推算。上限失败整事务回滚。原意图相同的已提交重试先返回旧回执，不被新 revision 拒绝；UI 再读当前值，避免旧结果盖掉后改。

规范化后无差异不建 metadata 空行、不改 updated_at、不增历史；允许一个 no-op 回执。原有采集行清空可保留 ID。复合日期子字段动作按实际当前值合成，range=false 不暗清非空结束值；准确规则和错误路径见附件 §2／§5.2。

## 5. a1 历史与生命周期

metadata 和资产现有 kind 扩展 before／after 自有采集快照、说明及 metadata 行身份，不加 fieldworkBatch。指纹不含源投影／渲染标签；空行存在不当用户内容差异。undo／redo 全量前检、写辅助行、读最终修订再更新 expected；首次行创建撤销后可删、redo 原身份重建，冲突整步拒绝。

真实接线清单见[附件 §5.8](../../plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md#58-a1-既有历史载荷适配清单)：write／read snapshot、replay、fingerprint、retarget 必须同时覆盖。新字段的实际历史尚未实现，隔离候选状态不能替代它。既有资产 file hold 保持，软删保留采集行，永久清除显式先删采集行再删宿主。

用户已接受会话历史边界；P11 提交／发布之间 SIGKILL 后数据及回执保留，撤销历史可丢，安全重试不补造历史。实验证据见附件 §10；不新增持久历史服务。

## 6. a1 交换及受控恢复

全量包包含唯一新表，单稿 metadata 按 selected manuscriptIds＋既有 scope.assetIds 显式过滤；不带无关宿主。完整性使用同源 C/I 校验，不把 SQLite CHECK 当读入校验。表／列集、SQL digest 及格式 ADR 串行冻结，旧包／旧库拒绝且不改原字节。

新增触发器使“先插最终 revision 的宿主，再插辅助行”错误增号，最大值会溢出。受控新目录安装应将宿主 revision 暂存 0，全部辅助行后恢复 payload 原 revision／updated_at，再校验发布；仅新库构建可用，不给活动项目编辑开放。实际 projectExchangePayload 的阶段化落点、删除态延后及失败路径见附件 §11；SQL 模型验证不代表包链已通。

## 7. a2 保留设计与依赖

附件 §3 累计五表及 §5.1–§5.6 的 readMany／updateMany、临时身份、集合动作、独立词项维护和 fieldworkBatch 均归 a2。角色预置／自定义均可维护，体裁与关键词无预设；引用／回收态／历史持有保护。a2 单独补关系触发器探针、真实混合历史／file hold／清除及五表交换，再与 f2 验收，不反向阻塞 a1。

## 8. 成熟度、flag 与验证

a1／f1 联合待正式审阅，a2 未定稿；用户仅批准隔离探针。证据：首轮 33 项、补充 25 项、既有回归 57 项分别记录，见附件 §9／§10；三平台 P04 尚未执行。a1 ADR 已接受但生产格式记录未改；三平台 P04、适用 Pixso 精稿及产品实施批准仍缺，产品不可开工。

新面板按仓库规则默认 flag=false；具体 key 待精稿／实施落位确认，不新增第二套字段模型。flag 只控制新 UI 开放，不能关闭格式检查／数据校验或让旧表单写回多键标题；关闭态的既有 controller 也须同片适配。

生产验证顺序：主进程输入／事务负例→真实单项保存与历史→JYM／JYT 独立恢复→flag 两态与 f1 Electron／中英文。a1 与 f1 联合退出，不以领域测试独立宣称用户功能交付；详见 tasks。
