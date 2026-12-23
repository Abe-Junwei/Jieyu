---
title: 稳定可读编号 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-fieldwork-identifiers-spec
depends_on:
  - ./requirements.md
---

# 稳定可读编号设计草案

2026-12-23 对照 `07ce58681`，数据库开发格式 53。首批数据库逻辑已接入，DDL 仍为候选，未分配格式号。产品及架构方向已确认，技术细节与精稿待验。以下源码路径相对 [src/db/desktop](../../../../src/db/desktop)，便于在上述提交逐项复核。

## 1. 已确认方向 · 项目内按类型单调发号

**状态**　[ADR-0201](../../../adr/0201-desktop-readable-numbers.md) 已接受。接续 [ADR-0154](../../../adr/0154-workspace-foundation-format-and-coordination.md)、[既有产品决定](../../plans/desktop-automatic-file-naming-research-2026-12-11.md#编号稳定性与协作)及[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)。

**短码建议的实现选择**　沿用[前期对标](../../plans/desktop-bc-practices-2026-12-23.md)的本地词典 pinyin-pro 3.29.5（MIT，无运行时依赖）。锁定版本，升级需复跑多音词及产物体积对照。仅遇汉字时动态加载。Rolldown 单入口浏览器压缩构建得到 604 字节入口、290,895 字节异步块（gzip 141,815 字节）。五次独立 Node 进程从动态导入到首次转换“重庆银行”用时 32.0–36.8 毫秒，不能推算桌面冷启动时间。英文按词取首字母，数字不参与建议，超长、不支持的书写系统或词典加载失败留空。手改和主动清空均保留。拼音可能误读，最终以用户确认的值为准。接入表单时须丢弃晚于改名或手改的异步结果。

**背景**　同一媒体可以有多个登记对象，导入和历史回放还会暂时创建或移除资料行。若以文件哈希发号，独立对象会共用编号。若用当前最大号加一，清除最高编号或撤销创建后会复用已发号。UUID 继续承担外键及跨表身份，编号只在项目内唯一。

**架构方向**　每库一个项目，短码随项目，每个类型保存不可回退的高水位。每个文稿或资料直接持有不可变序号，展示时以短码、类型、十进制序号拼接，至少四位补零。如 `KLYKSCL_aud_0001`。独立对象采用自己的序号，可保存多条直接来源快照。完整编号不再重复存一份；单独的多态登记表会引入双向完整性和清除同步问题。人员已有计数与发号语义独立，不能挪用。

**影响**　高水位和五个计数槽随包读回；高水位超过存活最大值合法，不能“修复”为当前最大号。各项目短码可重名，来源以项目和对象身份核对。逻辑移动、改名、共享媒体、播放资格变化和绑定变更均不改变原编号。分叉项目同 ID 不同内容交给 g 检查冲突，禁止静默合并。无旧项目迁移，发布前按实际 DDL 逐片登记。不得通过 UI 开关生成缺号库。

**D1、D2 已确认**　按名称建议，中文取拼音首字母，英文取单词首字母，不可靠留空。无固定默认码。保留手填大小写，创建确认，首号前在项目信息可改。全部正式资料含证明均发号，保持既有披露范围。建议时不联网，不把名称或短码写进遥测。详见[对标及验证](../../plans/desktop-bc-practices-2026-12-23.md)。

## 2. 写入口与资格调查

| 入口与证据 | 实际分支与拟接入点 |
| --- | --- |
| `projectCreation.ts:60–94`、`projectIdentity.ts:19–48`、`projectSession.ts:94,120` | 配置建项目只写项目、必填值及语言；117 行属单独的文稿创建。显式创建时在同一事务插入短码和五个零值。会话 ensure 另有按目录名隐式建项目分支，须分离初始化与打开，打开时缺身份拒绝，不得猜短码或补号。 |
| `desktopCall.ts:2716–2761`、`projectCreation.ts:117`、`openProject.ts:190` → `manuscripts.ts:59` | 配置、纯文字、普通及底层创建共用 doc。解析素材成功后、INSERT 前分配；必填值、语言、历史及回执失败一起回滚。绑定旧资料不重发资料号。 |
| `exchangeCommands.ts:39–65` → `foreignImport.ts:239,344,536,541,1009,1043` | 标注导入按实际新增的文稿、来源文件资料、音频资料分别分配；仅保留来源也发 res。LIFT 原件 res，词项图片另按实际登记发 img。已登记来源或活动媒体复用不占号。以最外层导入请求为重试边界。 |
| `projectAssetImport.ts:51–121` → `projectAssetTimedImport.ts:56,62`、`projectAssets.ts:100–153` | new 无论同字节还是新字节，最终新增的每个资料各取一号。reuse 只更新原对象。注册活动媒体和来源前检查是否已有对象。并发检查放在同一写事务。 |
| `media.ts:58–78`、`mediaReregister.ts:29`、`openProject.ts:204`、`desktopCall.ts:2527` | 创建媒体隐式登记资料。重新登记产生新对象才取新号，choose、restore 不发。底层 API 只能在已确认项目和可重试外层内调用。 |
| `projectAssetImport.ts:88,282–304` | **反例**：复用升级和恢复资格可能先注册临时资料再删除。将底层写媒体与创建正式资料分开，前者只返回 mediaId；这两条路径只更新原资料，不创建临时资料，不消耗或锁定任何新号。禁止先插 NULL 再回填。 |
| `participantProofImport.ts:84,105`、`attachments.ts:157–212` | 新增证明原件、词项附件实际登记项目资料，按原件大类发号。已有证明、已有链接不发；仅 `storeAttachmentFile` 或单元音频持有文件行不发。复用链接不能改变目录和编号。 |
| `projectAssetHistory.ts:212,242`、`projectAssetPurgeSensitivity.ts:64`、`manuscriptCreationHistory.ts`、`annotationImportHistory.ts:113` | 资料撤销可能物理删行，重做动态 INSERT 必须带回序号、原类型和全部来源。文稿删除恢复、导入撤回均保留原行身份。清除不调低计数。 |
| `projectExchange.ts` 快照及重建 | 同版整库或单稿独立恢复按包写回原值，不走发号入口。将来 g 导入已有项目才按目标库发号。 |

候选分类由主进程从原件证据确定。`projectAssetCandidates.ts` 的 kind 没有 video，`DesktopMediaProbe` 的 ready 也不能区分音频和含声视频。复用既有格式识别和可信 MIME，明确视频含静音视频归 vid，音频归 aud，图片归 img，文献、标注来源和无可信分类者归 res。冲突时在预览展示待核对类别，提交时复查，材料类型变化须重新预览。禁止按可编辑标题、时长、转写资格或底层存储表推断。旧的低层 media.create 只有路径和时长时须补格式识别，不能让 renderer 直接指定号码池。

## 3. 候选格式

以下片段分别并入新库建表语句，不在旧库执行 ALTER。所有写连接启用外键。

```sql
-- project
short_code TEXT NOT NULL CHECK(length(short_code) BETWEEN 1 AND 16
  AND short_code NOT GLOB '*[^A-Za-z0-9]*' AND instr(short_code,char(0))=0)

-- manuscripts
serial INTEGER NOT NULL UNIQUE CHECK(typeof(serial)='integer' AND serial BETWEEN 1 AND 9007199254740991)

-- project_assets
number_kind TEXT NOT NULL CHECK(number_kind IN ('aud','vid','img','res')),
serial INTEGER NOT NULL CHECK(typeof(serial)='integer' AND serial BETWEEN 1 AND 9007199254740991)
```

```sql
CREATE UNIQUE INDEX asset_numbers ON project_assets(number_kind,serial);
CREATE TABLE identifier_counters(
  kind TEXT PRIMARY KEY NOT NULL CHECK(kind IN ('doc','aud','vid','img','res')),
  high_water INTEGER NOT NULL CHECK(typeof(high_water)='integer' AND high_water BETWEEN 0 AND 9007199254740991)
);
CREATE TABLE identifier_origins(
  asset_id TEXT REFERENCES project_assets(id) ON DELETE CASCADE,
  manuscript_id TEXT REFERENCES manuscripts(id) ON DELETE CASCADE,
  relation TEXT NOT NULL CHECK(relation IN ('derived','imported')),
  source_project_id TEXT NOT NULL CHECK(length(trim(source_project_id))>0),
  source_domain TEXT NOT NULL CHECK(source_domain IN ('asset','manuscript')),
  source_object_id TEXT NOT NULL CHECK(length(trim(source_object_id))>0),
  source_number TEXT NOT NULL,
  CHECK((asset_id IS NULL)<>(manuscript_id IS NULL)),
  UNIQUE(asset_id,relation,source_project_id,source_domain,source_object_id),
  UNIQUE(manuscript_id,relation,source_project_id,source_domain,source_object_id)
);
CREATE TRIGGER identifier_doc_bound BEFORE INSERT ON manuscripts
WHEN NOT EXISTS(SELECT 1 FROM identifier_counters WHERE kind='doc' AND high_water>=NEW.serial)
BEGIN SELECT RAISE(ABORT,'doc serial exceeds counter'); END;
CREATE TRIGGER identifier_asset_bound BEFORE INSERT ON project_assets
WHEN NOT EXISTS(SELECT 1 FROM identifier_counters WHERE kind=NEW.number_kind AND high_water>=NEW.serial)
BEGIN SELECT RAISE(ABORT,'asset serial exceeds counter'); END;
CREATE TRIGGER identifier_origin_check BEFORE INSERT ON identifier_origins
WHEN NOT EXISTS(SELECT 1 FROM project WHERE
  (NEW.relation='derived' AND id=NEW.source_project_id AND NOT (
    (NEW.source_domain='asset' AND NEW.asset_id IS NEW.source_object_id) OR
    (NEW.source_domain='manuscript' AND NEW.manuscript_id IS NEW.source_object_id)
  )) OR (NEW.relation='imported' AND id<>NEW.source_project_id))
BEGIN SELECT RAISE(ABORT,'invalid identifier origin'); END;
CREATE TRIGGER identifier_origin_fixed BEFORE UPDATE ON identifier_origins
BEGIN SELECT RAISE(ABORT,'immutable identifier origin'); END;
CREATE TRIGGER identifier_project_once BEFORE INSERT ON project
WHEN EXISTS(SELECT 1 FROM project)
BEGIN SELECT RAISE(ABORT,'project already initialized'); END;
CREATE TRIGGER identifier_project_keep BEFORE DELETE ON project
BEGIN SELECT RAISE(ABORT,'project identity required'); END;
CREATE TRIGGER identifier_lock BEFORE UPDATE OF short_code ON project
WHEN NEW.short_code<>OLD.short_code AND EXISTS(SELECT 1 FROM identifier_counters WHERE high_water>0)
BEGIN SELECT RAISE(ABORT,'short code locked'); END;
CREATE TRIGGER identifier_counter_once BEFORE INSERT ON identifier_counters
WHEN EXISTS(SELECT 1 FROM identifier_counters WHERE kind=NEW.kind)
BEGIN SELECT RAISE(ABORT,'counter exists'); END;
CREATE TRIGGER identifier_counter_guard BEFORE UPDATE ON identifier_counters
WHEN NEW.kind<>OLD.kind OR NEW.high_water<OLD.high_water
BEGIN SELECT RAISE(ABORT,'counter regression'); END;
CREATE TRIGGER identifier_counter_keep BEFORE DELETE ON identifier_counters
BEGIN SELECT RAISE(ABORT,'counter deletion'); END;
CREATE TRIGGER identifier_doc_guard BEFORE UPDATE OF serial ON manuscripts
WHEN NEW.serial<>OLD.serial BEGIN SELECT RAISE(ABORT,'serial change'); END;
CREATE TRIGGER identifier_asset_guard BEFORE UPDATE OF serial,number_kind ON project_assets
WHEN NEW.serial<>OLD.serial OR NEW.number_kind<>OLD.number_kind
BEGIN SELECT RAISE(ABORT,'asset number change'); END;
```

两张对象表在 INSERT 前按实际类型检查上限。缺槽、错槽、越界均拒绝，允许恢复小于或等于上限的原号。发号先递增再插入，两者必须由同一事务提交。恢复通过 insertOrder 的 TRIGGER_DEPENDENCIES 明确声明两个对象依赖 identifier_counters、来源依赖 project 和宿主。延迟外键不会延迟触发器。整库还须校验五行齐全、含回收态的最大号和来源合法性。数值上界不能证明某个空号曾否使用，普通创建不得手填序号。计数表首次建槽和空库恢复用普通 INSERT，重插已有类型由 identifier_counter_once 拒绝。DELETE 守卫在关闭递归触发器时不能防止替换。禁止 REPLACE、用普通创建接口接受序号、清库重插计数器或从可见行推算下一号。序号上限取 JS 最大安全整数。对来源逐条校验非空、无 NUL、合法项目与对象身份、规范完整编号，校验 source_domain 与来源编号的类型一致（doc 对应 manuscript，其他对应 asset）。来源快照没有指向原件的强外键，删除原件不反向删除派生对象。只保留直接来源的身份和编号，不复制原路径、人员及标题。

### 直接来源身份

- derived 表示本项目内派生。例如从录音切出新片段，片段取得新编号，指向原录音。同项目合法，禁止同一项目、对象域和对象 ID 三者都相同的自引用。创建时从可信原件读取 ID 和规范编号，先复核权限与源修订。来源行不可原地改写。
- imported 表示来自另一项目的新对象，保留来源项目、对象域、原 ID 和原编号。跨项目 ID 字符串相同不自动视为同一对象。项目 ID 相同的离线分叉需在 g 判定，当前不伪造 imported。跨项目导入后再派生，派生指向本地导入对象，不递归抄写上游。
- 恢复时原件可能已清除或不在选稿范围，直接来源仍可作为快照。对同项目派生，核对当前短码、来源类型及计数上限，若原件仍在则精确比对其编号。不可仅凭快照反向查出未获授权内容。校验存在的本地派生链无环，缺失的源端停止追溯。普通选稿需确认来源可披露，视频省略。与原件的关联不使用级联外键。

## 4. 命令、回执和历史

新增候选模块 `projectIdentifiers.ts` 位于主进程数据库域。仅服务端创建函数内部调用发号。客户端只提交确认后的短码、操作号、原业务参数及预期修订。运用现有 client、operationContract、desktopCall、领域层与读模型，页面不接触数据库。

| 候选接口 | 入口、守卫及返回 |
| --- | --- |
| `host.createConfiguredProject(grantId,{...fields,shortCode})` | 校验短码，复用建项目回执摘要。写项目及五行并读回；没有对象则 locked=false。 |
| `project.updateShortCode({projectId,operationId,expectedMetadataRevision,shortCode})` | 复核项目身份、修订及五项均为零，条件更新并提升项目元数据修订，项目历史回放使用同一锁码校验。首号提交后旧修改不能回放改码。 |
| `readNumberState(db)` | 返回 `{shortCode,locked}`，与项目快照同读。首号提交后刷新项目信息；其他窗口的旧编辑保存时必须重查锁。 |
| `takeSerial(db,kind)` | 必须在调用方写事务内。校验五行后执行下列 SQL，缺行或耗尽中止。对象 INSERT 后按 ID 回读 `{id,kind,serial,number}`、来源与关联值，不允许返回预估号。 |
| `readIdentifiers(db,targets)` | 只为当前允许查看的结果附加编号。列表分页批读，完整编号按 ASCII 大小写不敏感解析短码和类型，显示、复制、保存始终保留确认短码原样。校验正安全整数及至少四位的规范十进制表示。编号排序使用类型及数值 serial，末键为稳定 ID，9999 位于 10000 之前。查询先核对短码，再按 doc.serial 或 (number_kind,serial) 查询，保持目录及可见范围。不得以查号突破敏感原件过滤。 |

```sql
UPDATE identifier_counters SET high_water=high_water+1
 WHERE kind=? AND high_water<9007199254740991
 RETURNING high_water;
```

**建库恢复。** `src/pages/useDesktopProjectCreationController.ts:164` → `electron/preload.ts:94` → `src/desktop/skeleton/projectCreationDatabase.ts:144` 已有项目创建协调、暂存库及 BEGIN IMMEDIATE。确认值贯穿字段校验、私有创建记录、摘要和回执。五行只能在创项目事务内插入，不能在空 schema 初始化时预填，否则 `inspectCreationDatabase` 的未提交空库检查会失败。暂存重读另核对短码与五个零值，拒绝半写。已发布项目后续允许改短码或发号，不再要求等于创建时的快照。

**事务。** 文件预检、候选暂存先行。最外层业务事务取得写锁（候选 BEGIN IMMEDIATE），已有 `withHistoryTransaction` 由该层持锁，不另开连接抢写。查回执 → 复核修订、权限、项目及输入 → 固定顺序逐对象分配 → 写对象、来源、历史并读回 → 写回执并读回 → 提交 → 刷新。单个导入含多个对象时按确定的输入位置关联结果。目录导入后续按项目内逐项操作号重试，成功项不重放。写锁忙或校验拒绝时不发布新的编号；回滚不承诺已复制字节同步消失，沿用原文件清理及未知状态处理。

**投递。** `editReceipts.ts:196–255` 的 `withEditReceipt` 缺 operationId 时直接执行；`desktopCall.ts:2730–2761` 可在宿主临时补号或传未定义；`attachments.ts:162–167` 在无 session 时跳过回执。因此新增对象的最外层请求必须在客户端首次提交前持有稳定操作号。内部子调用归入同一父请求，不能仅靠文件摘要代替意图。保留现有 edit_receipts 与 fieldDelivery 互斥，同库同号同摘要返回原结果，同号异摘要拒绝。需要将新增对象身份和编号放入适用结果或通过已存 ID 读回。多个对象用有序的 `{id,kind,serial,number}` 集合，不能只返回数量。检查和回执脱敏逻辑同步扩展，禁止向日志写入证明内容、候选路径或私人字段。

**结果未知。** `projectAssetImport.ts:51–57` 将 ownerWindowId 计入摘要；外部导入还消耗 grantId。重开不能使用新窗口号包装旧提交再发。复用并扩展 `inspectEditReceipt`，调用方保留项目 ID、operationId、原始请求摘要及业务种类用于重连核对；摘要由宿主对原请求生成，核对原项目和当前读取权限后仅回报已提交对象的编号及现状，不复用过期文件授权。命中则停止分配；已撤销、清除或回执已脱敏时提示结果已不可用，保留操作号，禁止复活。无回执须确认仍是原库、原事务已结束且回执未裁切，才允许按原请求重试；候选丢失或已换库时保留待核对，重新选择文件属于新的显式意图。进入实施前要用真实断连、跨窗口及重开验证摘要流转和授权。

**历史。** `projectAssetHistory.ts:84–95,192–244` 维护项目及关联文稿作用域。资料变化的 before/after、证明导入嵌套快照及其等价性判断均纳入编号、来源。撤销先核实后加的依赖；重做校验原号仍空闲且不高于高水位，只能从可信历史恢复，不得再次分配。任一冲突整步回滚。重做恢复的目标存在后再插来源。高水位不进历史差异；退回首个对象后短码依然锁定。项目短码编辑的历史帧在首号写入时按既有历史失效策略处理，避免成为无法越过的撤销项，须补跨作用域回归。清除时保持 `fieldHistoryPurge.ts` 一类已脱敏操作号不可再用的约束。

## 5. 交换、发布与验收

- 备份保留项目短码、五类实际高水位、对象字段和直接来源。JYM 保留短码、计数与对象字段，按交换披露范围保留直接来源。JYT 独立恢复保留原短码、高水位及选中闭包的对象，只允许导出宿主已选且来源可披露的直接映射；来源受限或无法证明可披露时排除，匿名视频单稿排除全部来源，不为来源快照夹带未选材料。无现存对象的类型仍保留其计数。不得复用单稿交换包内的会话权限或普通投递回执。g 合并已有项目时不覆盖目标的计数器与短码，目标重发并追加 imported 直接映射。
- 恢复顺序为项目、计数器、按原外键顺序的对象、来源。构包前、解包到隔离库后和项目重开时验证列集、约束、对象范围、来源和高水位；异版或同版坏包拒绝并保护原字节。失败后不回退到 UI 标题兜底。开发版本按实际 DDL 独立审阅，无旧库升级。首发前统一冻结。
- 桌面标题主、编号辅。新建项目预览确认短码，项目信息展示锁定原因，列表、详情、搜索及导入结果显示实际持久号。功能开关只控制新入口展示；未启用时不得让用户在未确认短码的情况下创建新格式项目。精稿与交互须先核验 Pixso 对应文件 `va44BZLBUSYRQ7KoiO3PJw`，未批准 UI 实施。
- 探针与真实业务测试分开记录。隔离探针应包含并发、重复投递、同字节新建、回滚、首号后撤销、清除后发号、9999 跨界、安全整数耗尽、坏包和重开。触发器及跨行校验分别测试，避免把唯一索引等同于不回收证明。
- 实施时以 `editReceipts.test.ts`、`projectAssetImport.test.ts` 为起点，补两类初始化、来源导入、证明、资格恢复、历史回放、接近计数上限及 Electron 持久化测试。真实 JYM、JYT、备份、跨平台、系统输入及辅助功能仍需另验；门禁见[任务](./tasks.md)。

## 6. 首批实施与验证

2026-12-23，评审前提在 d8ca7cd7b 落地后启动 b。当前变更不能单独发布。格式 53 不生成编号。测试从本文提取候选 DDL，正式建库未执行它。projectIdentifiers.ts 在现有事务内预留号码，manuscripts.ts 插入并读回。两表四列只出现一部分时拒绝操作，正式切换时须由格式合同强制要求完整结构。

| 复核入口 | 已观察结果 | 适用范围 |
| --- | --- | --- |
| `npx vitest run src/db/desktop/projectIdentifiers.test.ts` | 配置文稿写入文件、关闭重开后核对两种语言角色及编号。同请求重投仍为 1，异参冲突。构造回执失败后下次成功取 2。恢复上限 12 后续发 13。 | 真实写入与完整性函数，候选库由测试初始化 |
| `node scripts/probe-1d6bc-exchange.cjs` | 两类对象缺槽和越界共四例回滚，五种投影恢复重开成功。 | 模拟载荷，未走桌面完整导出 |
| `python3 scripts/probe-1d6bc.py` | 同项目派生、跨项目导入、自指拦截及备份读回通过。万目录范围读取为三次。 | 隔离 SQL 约束，不能推算产品性能 |
| 定向 Vitest 23 文件 648 项，Electron 两项创建回归 | 均通过。独立静态复审通过。 | 包含既有回归，Electron 使用格式 53，不证明新编号在界面可用 |

资料登记见第 8 节。后续须贯通导出、恢复、历史与界面。启用前须一次性验证完整格式和真实包往返。

## 7. 项目初始化与锁码验证

- 候选库通过 createConfiguredProject 事务插入确认短码及五个零值，短码参加原始请求摘要。ensureProjectIdentity 打开缺身份的编号库时拒绝操作。暂存检查要求初始状态，发布后只复核合法状态，重投不改现值。当前格式 53 在占用目录前拒绝编号创建请求。
- projectIdentifiers.test.ts 在临时 SQLite 文件创建 Fn8 后关闭重开，按原操作重投，改为 New，创建文稿后拒绝改码，再次重开读到 New 且已锁定。手工注入语言写入失败时，项目、语言、计数器及回执全部为空。旧修订无法覆盖短码修改，项目语言成员撤销与重做保留编号状态。
- 独立审查复现 SQLite 替换项目行绕过 UPDATE 锁码。候选库只允许空库首次插入身份，禁止删除身份。递归触发器开关两种模式都拒绝替换与删除。两项探针复跑，五种恢复投影均能重开。
- 静态历史登记按项目元数据读取与成员编辑关联。候选库的初始化、旧修订拒绝及成员回放由编号专项另验。短码写入函数由外层事务调用，本阶段后续的独立命令、回执和改码历史见第 10 节。建议函数与桌面表单尚未连接。正式启用前还需核对宿主请求白名单、格式与创建恢复流程，复跑真实发布和桌面重开。

## 8. 资料登记与证明材料

### 登记边界

主进程从原件签名和轨道确定类别。已接受的候选短码、类型计数及真实登记语义见 [ADR-0201](../../../adr/0201-desktop-readable-numbers.md)。候选库在 registerProjectAsset 中分配并核对 number_kind、serial。一次正式登记取一个号，同字节独立登记取不同号。媒体行、附件行、重复链接和已登记来源复用不发号。新建正式证明按原件分类，沿用证明的可见性与复用限制。旧格式不写新列。

- 新建计时资料先经 importTimedMedia 得到 mediaId，再由导入方登记一次。直接创建媒体和证明仍使用 createMedia，在事务内写媒体和登记资料。非计时资料、词项附件和来源登记共用正式登记函数。
- 显式复用升级与后台资格恢复只在缺媒体时调用 storeMediaRow。两条路径都不能新建或删除资料行。失败清理仅针对本次新发布且文件身份、时间戳等仍一致的副本。预存目标保留。候选编号库的普通附件在提交前保留私有暂存文件，失败后可重试。格式 53 的普通附件维持原有重试合同。
- describeAssetCandidate 返回候选池并在主进程保存预览结果。新增资料与证明保存时比对落库类别，冲突整批回滚。复用保持旧号。预览接口的媒体授权范围未扩大。正式界面尚未展示编号类别。
- 资料物理撤销前核对所有直接来源，变更则拒绝。私有历史帧保存来源，重做按原号重插并逐一恢复、核验来源，普通资料快照不携带来源明细。单稿裁切与真实交换包仍须另验。

### 可复核证据

| 入口 | 结果与边界 |
| --- | --- |
| projectAssetIdentifiers.test.ts | 文件库新建、同字节独立号、回执重投、媒体及附件失败后同候选重试、类别冲突、撤销重做。复用升级和资格恢复各测新副本、预存副本、既有媒体，触发器禁止临时登记并注入更新失败，检查原件、副本、计数和重开结果。 |
| proofIdentifiers.test.ts | 混合图片、音频、视频及文本证明各获首号。合成文件头、受控时长。预览冲突和回执故障整批回滚，重试、复用、历史回放、关闭重开后核对编号、证据关系与文件字节。 |
| assetNumberHistory.test.ts | 底层附件不发号，重复来源与活动媒体不占号。私有多来源撤销恢复及后加来源阻断均通过，文件重开核对。 |
| projectAssetNumber.test.ts | 有界读取媒体头与容器轨道，未知归 res。独立 FFmpeg 样本 19 份与 ffprobe 流类别一致。其中 15 份通过 createMedia 写入候选文件库，重开读回 vid 1–6 和 aud 1–9。Theora 仅合成页头。RAW 原件及全平台解码未验。 |

本批文件清理覆盖上述事务失败。进程被强制终止后的回收、外部导入及词项附件既有文件发布行为不在本批清理验收内。候选 DDL 由 src/test/projectIdentifierFixture.ts 载入，正式格式仍为 53。静态历史登记只记录入口关联，实际证据以专项运行结果为准。

## 9. 交换、备份与恢复验证

候选库保留短码原始大小写及全部五类发号上限。选稿不得按可见行重算上限。普通交换仅保留两端都在范围内且可披露的项目内派生关系，排除跨项目、不可核实、已删除或撤回、受保护资料及其同内容副本涉及的来源。视频选稿不带来源。私有备份保留完整映射。

安装前在内存校验完整载荷，包括格式 53。选稿清单必须非空、无重复且与活动文稿一致，整库清单的 manuscripts 为 null。编号库还核对内部选稿标记。提前校验增加了处理成本，大库峰值内存和耗时待测。

| 用例 | 实际读回或失败保护 |
| --- | --- |
| identifierSelection.test.ts | 普通单稿 JYT、视频标注 JYT 和含原件 JYM 重开，保留文稿 1，上限 12 后续发 13。篡改范围或用选稿冒充备份被拒。视频使用合成轨道头，未验解码。 |
| identifierBackup.test.ts | 对比交换与每日备份的来源和媒体，恢复后读回 MiX4，音频从 128 续发 129。缺槽、上限过低、非法数值及坏来源在创建目标前被拒。 |
| identifierAlignmentBackup.test.ts | 在线备份后原库视频续发 56，恢复库仍为 55，读回私有来源及媒体字节。删除未用槽并重算文件摘要仍无法复用或恢复。 |
| openProject.test.ts | 非空暂存库缺身份被拒。事务中断留下热日志后，缺槽导致打开失败，原数据库和日志字节保持不变。 |

测试由 src/test/identifierSchema.ts 装载候选结构。正式格式仍为 53，导出界面披露与目录功能未验收。

## 10. 跨窗口结果核对与短码历史

### 资料与外部导入

候选编号库的 assets.import、assets.reconnect、exchange.importFile 共用 imports.reconcile。宿主按原命令校验输入并计算摘要，保留原窗口或授权对请求身份的约束。同一桌面配置和同一来源的窗口通过 localStorage 保留项目 ID、操作号、方法、库身份摘要和核对指纹。凭据不含文件路径、授权、候选、标题或请求正文。保存失败时不提交，确认成功清理匹配项，连接中断时保留。格式 53 的准备查询返回 null。

读回必须在当前已打开的项目会话内。先核对项目和库文件身份（设备号、文件号、创建时间的摘要），再匹配原回执。缺回执或换库为 pending，同库请求不符为 conflict，撤销、清除、脱敏、敏感资料或绑定失效为 unavailable。已提交仅回报编号，不返回旧回执正文。外部导入在同一事务按发号上限增量记录新建对象，任一对象不可用则整项不展示。复用资料还检查保存时的关联、媒体绑定及资格，后来移除无关旧关联也会保守地返回不可用。

跨窗口只读核对不触发重投。客户端 reconcilePendingImports 按当前项目列出核对结果，收到确认后可用 acknowledgeImportOutcome 清理相应凭据。清空本地存储、切换用户配置或开发服务器来源会失去本地线索，换盘或复制数据库应回到原库核对。文件身份是本机辅助判断，不能证明同一文件从未被原位覆写。

### 项目短码

项目快照在候选库返回 numberState。独立命令核实项目、当前元数据修订和未发号状态，回执与修订同步提交。历史沿用项目作用域，摘要只显示动作，撤销和重做再次校验锁及修订。首号事务成功时仅移除短码步骤，内层回滚不失效。首号撤销不退号，不解锁。重开保留数据与回执，沿用会话历史不跨重开的规则。

### 复核入口

- projectShortCode.test.ts、historyCoverage.shortCode.ts 覆盖旧修订、冲突、回执注入失败、首号失效及前后历史。改码 Fn → fN4、撤销、重做、跳回初始分别得到修订 1–4，各自关闭会话再开库核对，重复操作不重写。
- importOutcome.test.ts、importOutcomeForeign.test.ts 覆盖同 ID 副本、损坏凭据隔离、复用关联撤销与重做、外部 EAF 导入后切换窗口身份。合成文件读回 MiX4_doc_0001、MiX4_res_0001、MiX4_aud_0001，同文件新授权与原请求不匹配。
- 在仓库根目录执行 `node scripts/probe-1d6b-import-window.mjs`。隔离 Electron 配置下窗口 1 改码 Tx7，资料提交后关闭窗口阻断回包，关闭项目会话后重开，窗口 2 从真实 localStorage 核对 Tx7_res_0001，写入一次，短码锁定。探针通过 Playwright 接入 Node 宿主命令和候选 DDL，未覆盖正式 preload、整进程重启或待核对界面。
