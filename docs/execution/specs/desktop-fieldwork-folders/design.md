---
title: 逻辑目录与浏览移动 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-24
source_of_truth: desktop-fieldwork-folders-spec
depends_on:
  - ./requirements.md
---

# 逻辑目录与浏览移动设计草案

2026-12-24 复核基线 `5a47f154b`，开发格式 54。见[开工审查和实测](../../plans/desktop-1d6c-readiness-2026-12-24.md)。方向已确认，详细技术方案供评审。下列新增接口、表、状态和验收要求尚未进入产品。设计沿用[内容组织研究](../../plans/desktop-project-content-organization-research-2026-12-06.md)和[材料命名研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)中的用户确认项。

## 1. 生产入口与风险

下表为 07ce58681 首轮定位，行号仅供追溯。当前入口以开工审查中列出的函数为准。路径相对于 `src/`。

| 入口和证据 | 目前行为 | 设计切入点 |
| --- | --- | --- |
| `pages/useDesktopDashboardController.ts` → `client.getProjectOverview` → `desktopCall.ts:775` → `projectOverview.ts:148` → `pages/desktopDashboardDisplay.ts` | 概览在事务中读取项目、进度、媒体、稿件等，页面在所有多语标题中查找 | 主页按目录取 ID 和可见稿件投影。保留概览供项目统计、侧栏及导入，不能把全项目统计缩成当前层 |
| `pages/useDesktopProjectAssetsController.ts:24` → `readAssetCatalog` → `desktopCall.ts:690` → `projectAssetContent.ts:246` | 取分类和资料详情后页面筛名称。复用选择器和单项详情也读此接口。另有 `assets.list` 调 `projectAssets.ts:193` | 先筛归属再批读可见资料，不能只改 list。保留单项、回收站及跨目录选择器，保持 `desktopCall.ts:3325` 的媒体资格复核语义 |
| `manuscripts.ts:59`、`projectAssets.ts:100`、`projectCreation.ts:117`、`foreignImport.ts:344`、`projectAssetImport.ts:120`、`projectAssetTimedImport.ts:56`、`attachments.ts:191`、`participantProofImport.ts:105` | 创建与注册可能在同一业务请求产生多个对象，底层字节可共用 | 逐个新对象在 INSERT 写明确位置，发起时冻结目标并绑定回执；无位置上下文用 null。派生用明确用户目标。复用已有对象不调用移动。提交时目标不存在则整次拒绝，按原导入合同处理暂存文件 |
| `desktopCall.ts:3245` → `sessionHistory.ts:102,177` → `editReceipts.ts:196` | 普通桌面契约已有外层历史事务，成功后发布候选历史。回执同 ID 与摘要命中直接返回 | 接入同步业务方法，沿用外层事务。不可先起独立事务包住历史，也不可把文件 I/O 或异步等待放在事务内 |
| `manuscripts.ts:233,362`、`projectAssetLifecycle.ts:95`、`manuscriptPurge.ts:101`、`projectAssetPurge.ts:150`、`projectAssetReferences.ts` | 有效引用、文件持有、回收代次、真实清除分层处理 | c 不提供目录删除。对象回收仍保留目录 FK。移动不触发删除或共享文件解注册。清除对象时纳入涉及该对象的共享历史失效判断 |

## 2. 目录决策提案

[ADR-0202](../../../adr/0202-desktop-logical-folders.md) 已接受，承接 [ADR-0154](../../../adr/0154-workspace-foundation-format-and-coordination.md)、[ADR-0158](../../../adr/0158-project-assets-format-and-file-publication.md) 和 [ADR-0183](../../../adr/0183-desktop-write-history-coverage.md)。

### 背景

研究者需要在同一目录中查看转写稿与项目资料，按一个位置整理独立对象。多稿可用同一资料，多资料可持有同一份字节。[已确认的目录行为](../../plans/desktop-project-content-organization-research-2026-12-06.md)要求移动保留使用关系，任一冲突使整批零变更。项目目前按单库保存，托管文件另有保护与清除规则。

### 已确认的架构方向

1. 每库一棵邻接树，以空外键表示唯一的项目根。目录 ID 稳定。同级唯一作用于目录，保存去首尾空白及 NFC 后的显示名，按其小写键判重，目录名不作标识。
2. 文稿与资料直接持有一个可空目录外键，分别使用位置修订。位置不写入媒体、关联表、文件路径或使用记录。改名或移动目录只修改该目录，不重写后代。目录和对象父引用均限制删除，不级联清除。目录回收批次单独评审。
3. 拖放、菜单、键盘共用同一主进程预览和提交。预览查完整有效子树，提交在历史事务内复核来源、目标、保护、循环与所有涉及修订，条件写入并读回。相同意图沿用回执。一次移动只生成一个共享历史步骤，仅回放自己的位置差异，禁止覆盖后改。
4. 完整交换与备份保留树、空目录及归属，单稿裁切移除来源目录依赖。按实际 DDL 独立登记开发格式，未批准实施或冻结版本。

### 比较

| 候选 | 收益 | 代价和取舍 |
| --- | --- | --- |
| 直接外键（已选） | 两类对象原表各有一个位置，数据库直接阻止悬空引用，根无需虚构实体 | 各表增加同构列，跨类型预览需合并查询，旧整行回放必须审查 |
| 独立成员表 | 通用枚举、以后可扩到多归属 | 类型加对象 ID 无法以普通外键指向两表。双空外键加互斥约束能防双重成员，仍需保证各对象必有一行或定义缺行为根，清除、导入和回放需联动额外行。当前没有多归属需求 |
| 实体根、绝对路径或闭包表 | 实体根统一子节点外键，路径或闭包能缩短部分搜索 | 实体根需额外保护唯一性和不可编辑性。物化路径改名会写后代，闭包表让移动维护祖先乘后代的关系。先按索引递归查范围，实测不足再评估 |

### 后果与复审

单父外键不足以防长环或跨项目重用 ID。主进程必须以当前会话解析对象，拒绝外部项目的移动请求，校验全树可达。整批事务不含磁盘操作。目录内旧回收项仍可能引用父目录，后续清除需先解决这些引用。回退界面开关后仍须读写完整目录格式，不能让旧程序直接打开新库。若未来要多位置、磁盘同步或跨项目直接移动，另行决策。

## 3. 持久化合同

下列 SQL 表达相对增量。产品只在新建受支持数据库的建表定义中合入，禁止对旧项目直接执行。与 b 共用 namingKey 和项目级预设，不重置任何序号。适用格式按[路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)在集成时登记。

```sql
CREATE TABLE project_folders(
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)>0),
  parent_id TEXT REFERENCES project_folders(id) ON DELETE RESTRICT
    CHECK(parent_id IS NULL OR parent_id<>id),
  name TEXT NOT NULL CHECK(length(trim(name))>0),
  name_key TEXT NOT NULL CHECK(length(name_key)>0),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision BETWEEN 1 AND 9007199254740991)
) STRICT, WITHOUT ROWID;
CREATE UNIQUE INDEX project_folders_siblings ON project_folders(ifnull(parent_id,''),name_key);
CREATE TRIGGER folder_no_replace BEFORE INSERT ON project_folders
WHEN EXISTS(SELECT 1 FROM project_folders WHERE id=NEW.id)
  OR EXISTS(SELECT 1 FROM project_folders WHERE ifnull(parent_id,'')=ifnull(NEW.parent_id,'')
            AND name_key=NEW.name_key)
BEGIN SELECT RAISE(ABORT,'folder collision'); END;
CREATE TRIGGER folder_update_guard BEFORE UPDATE ON project_folders
WHEN NEW.id<>OLD.id OR NEW.revision<>OLD.revision+1
  OR EXISTS(SELECT 1 FROM project_folders WHERE ifnull(parent_id,'')=ifnull(NEW.parent_id,'')
            AND name_key=NEW.name_key AND id<>OLD.id)
BEGIN SELECT RAISE(ABORT,'folder conflict'); END;
CREATE INDEX project_folders_children ON project_folders(parent_id,id);
ALTER TABLE manuscripts ADD COLUMN folder_id TEXT REFERENCES project_folders(id) ON DELETE RESTRICT;
ALTER TABLE manuscripts ADD COLUMN location_revision INTEGER NOT NULL DEFAULT 1 CHECK(location_revision BETWEEN 1 AND 9007199254740991);
CREATE INDEX manuscripts_folder ON manuscripts(folder_id,deleted_at,id);
ALTER TABLE project_assets ADD COLUMN folder_id TEXT REFERENCES project_folders(id) ON DELETE RESTRICT;
ALTER TABLE project_assets ADD COLUMN location_revision INTEGER NOT NULL DEFAULT 1 CHECK(location_revision BETWEEN 1 AND 9007199254740991);
CREATE INDEX project_assets_folder ON project_assets(folder_id,deleted_at,id);
```

- 根仅为 null。目录 ID 由主进程生成 UUID，禁空字符串，故表达式索引可覆盖根重名。确认的名称规则为 ECMAScript trim 后 NFC，1–255 Unicode 码点，拒绝 Unicode Cc（含 C0、DEL、C1）和未配对代理项。按 namingKey 生成 name_key，同父忽略大小写，斜线按普通文字显示，路径始终为 ID 与名称组成的节点数组。禁止将名称作为磁盘路径或解析分隔符。name_key 是导入前必须重算校验的冗余字段，SQLite 内建 lower 不能处理全量 Unicode。SQL 只作最低约束，主进程及开库、收包完整性校验必须验证规范形式。
- 写入和读入时要求修订在 JS 正安全整数范围，达到上界拒绝再增。新建为 1，改名和重新归属只递增对应行的修订，防止值改回后旧凭据误用。对象的 metadata_revision、更新时间、语言、文件名、来源、字节、关联都不属于位置写集。
- 完整性从 parent_id IS NULL 的目录向下用 UNION 递归，覆盖数必须等于总数。再检查 FK、名称及修订。不可达孤环、悬空对象和非规范名称使整库或包拒绝，保留原字节。不开自动修复通道。

**增量复核**　从 parent_id IS NULL 起按 ID 递归，比较全树可达数与总数，拒绝两层以上孤立环。完整校验与移动时局部校验分开。影响范围在同一读事务内按目录、文稿、资料集合读取，禁止按目录逐个回表。见[反例与 trace](../../plans/desktop-bc-practices-2026-12-23.md)。

## 4. 读取与导航

建议新增 `projectFolderRead.ts`、`projectFolders.ts`、`projectFolderHistory.ts`，入口由 client、operationContract、desktopCall 显式列入，控制器 `pages/useDesktopFolderController.ts` 管理统一路径与项目类型筛选。表名及字段由静态分支选择，进程外只传 ID 和枚举。

- `folders.browse({parentId,projectType,query,scope,sort,cursor})` 返回 `{breadcrumbs,children,items,nextCursor}`。projectType 默认为 all，可选 manuscripts、assets、folders 或具体资料类型。普通浏览保留子目录入口，文件夹筛选只显示目录。全部模式合并两类轻量行后统一排序分页，不能各截一页再拼接。空查询按 parent_id IS ? 和 folder_id IS ? 查当前层，目录在前，材料只取 deleted_at IS NULL。路径栏上行访问按 ID 去重，遇断链或循环报告完整性失败，不显示伪造根。
- 网格文件夹摘要按页内目录 ID 批量聚合，返回直接可见的活跃子目录数、各类材料数和最近修改材料的可读名及时间。应用访问范围，独立于当前筛选与本页条数，不展开后代。最近项沿用材料时间排序口径，同值按类型与稳定 ID 决定，未知时间不伪造。区分空、仅含子目录、时间未知、读取失败。避免逐卡查询。新建、编辑、移动、回收、恢复及历史回放后刷新受影响的摘要，覆盖移出和移入两端。
- 非空查询初始 project，显式 subtree 含当前目录和所有后代。以当前目录为种子按 parent_id 做递归 UNION，根直接取全项目。搜索返回符合项目类型的匹配项（全部和文件夹可命中目录）和各自父路径。按当前文件名或目录名 trim、NFKC、toLocaleLowerCase 匹配，预设序号按名称文本处理。范围先用索引缩小，不能先截一页再搜索。沿用材料排序，目录按本地化名称再按 ID 排，同值稳定。先读轻量 ID、名称与排序键，页面范围内批取详情及祖先并按目录 ID 缓存，避免每行全库扫描。
- 按键集分页，分区为目录、混排材料。游标携带分区、末行排序键和稳定 ID，绑定项目、会话、目录、项目类型、范围、搜索词、语言、排序及方向。升序比较 (key,kind,id) > (?,?,?)，降序反向，空值显式分桶。目录按名称，材料不设独立编号排序。查询与续页使用相同排序规则，局部化键不可用显示字符串的默认二进制序代替。不得每页对全量有序 ID 求摘要。用 EXPLAIN QUERY PLAN 验证匹配索引；键集本身不保证数据库无需排序。
- 静态结果集可无重漏翻页。跨页改名、移动、插入、删除可能跨越边界。仅相关写入或回放使对应视图失效，记录可见锚点 ID，重读其新排序键并向两侧补页。锚点消失时优先按旧边界取邻项，无邻项才回首屏。切换查询条件重置游标。以查询代次丢弃迟到响应，不维持跨操作事务。首屏、翻页、搜索及 1 万对象冷暖耗时仍需验证。
- 目录条目进入、路径栏返回，切项目类型保留位置、搜索词和范围，清空选择，重置游标，不新增树侧栏。输入法合成时不触发筛选，清空搜索回到原位置。未保存编辑沿现有保护先处理；取消保留旧选择。查询失败可重试，明确区分空目录、无匹配、目录已失效。设计文件和节点按 [ADR-0193](../../../adr/0193-pixso-workspaces-and-node-identity.md) 与台账核准，本轮已采用的范围与待补状态见开工审查。

- 修改时间分页的候选补充索引为两表的 (folder_id,deleted_at,updated_at,id)。隔离计划见开工审查。两路分别按各自实际消费的末项续读，统一按 (时间,类型,ID) 归并。只有排序语义完全相同才可复用该索引。稿件最近活动还依赖层、句段、正文、笔记和回执，不能用稿件行时间替代。目录摘要的可见性、活动聚合、空值与本地化名称须另测。

### 跨页选择

- 选择身份为 (kind,id)。语言、排序、项目、目录、项目类型、范围、规范查询及权限决定视图。控件正在编辑或输入法正在合成时不截获全选。Ctrl/⌘+A 按当前查询完整读取轻量身份与版本，主进程保存有界、会话绑定的选择快照，页面仅保存句柄、总数和显式增减。普通目录中为导航保留但不符合筛选的文件夹不计入匹配结果。Shift 按相同稳定顺序取锚点区间。翻页不清空选区，切换项目、目录、类型、搜索范围或关键词才清空。排序改变时保留身份、重置区间锚点并重取游标。
- 在提交前重新验证全选的结果成员及选中版本。新增匹配、旧成员消失、被保护或版本变化时停下，显示范围已变化，用户重新核对后才可继续。不得仅按计数比较、隐式追加、丢掉隐藏成员或只操作当前页。仅在全选与操作核验时取完整集合，平常翻页不用整集摘要。显式取消某项后如祖先文件夹仍被移动，该项是间接受影响成员，必须在预览单列。
- 同类材料的批量编辑保留原有开关、权限和限制。批量移动独立于田野面板开关。命中任何原命令的容量限制须说明并阻止提交，不静默拆批。选中数、目标原地项、实际移动根、后代及筛选外受影响数分开显示。受限项不泄露名称或路径。

## 5. 操作、冲突与重试

所有方法按现有 desktopCall 传 sessionId，校验当前窗口和会话归属，主进程以该会话的 db、projectId 和 epoch 为准。跨窗口拖动不接收外部路径或裸 ID，仅允许同一会话已登记的应用内选择。方法参数均经操作合同严格解析。

| 方法 | 输入与正常返回 |
| --- | --- |
| `folders.create` | operationId、projectId、parentId、expectedParentRevision（根为 null）、name → 新 ID 和 revision |
| `folders.rename` | operationId、projectId、id、expectedRevision、name → ID 和新 revision |
| `folders.previewMove` | projectId、来源会话绑定的显式选择或全选快照句柄及排除项、目标目录 ID 或 null → previewId、有效根、去重数、未变化数、两种材料和目录计数、来源与目标路径、逐项冲突。选择由目录／文稿／资料判别标签、ID、原父 ID、预期修订组成 |
| `folders.move` | operationId、projectId、previewId、选择凭据与目标 → 根变更数和受影响计数。只按主进程已登记的快照授权首次写入 |

**状态。** 选择 → 预览中 → 有冲突时留在预览，可改选目标并重算 → 无冲突且有变化时可确认 → 提交中 → 成功后读回。全无变化不提交、不记历史。提交前取消释放预览且零写入，提交中阻止重复提交，失联进入待核对。切换项目、窗口销毁或新预览替换旧预览时废止首次写入资格。新建和改名在单事务内直接校验，重名保留输入，不合并、不覆盖。

**预览。**

1. 以项目、窗口、会话代次和本次随机 previewId 绑定只读快照。先将主进程持有的全选快照展开为带类型身份并复核排除项，禁止将客户端传来的查询直接当作提交集合。输入按类型和 ID 去重，拒绝同一项携带不一致预期。先核验全部显式选择，保证已删或失效对象不会被当作重复项吞掉。根不可选作来源。
2. 将所有选中目录作为种子，用集合递归 UNION 求有效后代，取两类未回收对象，不受类型筛选限制；识别已选祖先，消除被覆盖后代，余下才是写入根。已在目标内的根计入未变化。对有效影响范围逐个检查状态。项目只读、跨项目、显式选择已回收或撤回、清除中、已有保护禁止该对象编辑、目标失效均阻断整批。既有使用关系本身不阻止位置变化。回收中的旧成员不计作活跃移动，保留其原父 ID。
3. 目标不能是源目录本身或其后代。检查目标中现有目录及批内所有迁入目录的规范名，名称碰撞整批拒绝。迁入的文稿和资料按目标中全部有效材料和批内新成员的完整名称键判重，禁止新增冲突，不套用预设、不消耗序号。被搬目录内部成员保留各自父目录，不展平判重。结果需显示两类内容，不得只报告当前筛选结果。快照保存排序后源、后代和目标祖先链的类型、ID、原父、目录修订或位置修订、生命周期代次、元数据修订、涉及的保护状态及目标占名校验结果。源路径的祖先也纳入快照。预览只有内存句柄，不接受调用方自报“通过”。
4. 在现有 `withHistoryTransaction` 下调用 `withEditReceipt`，写方法要求非空 operationId。先执行原合同的摘要和项目校验，回执命中直接返回，无需仍持有预览；首次执行在回调内重取快照并重算完整集合。新增后代、修订不符或任一失败即抛错。项目恢复、撤销重做及重新登记对象后作废相关未提交预览，防止相同 ID 和位置重新出现后沿用旧授权。事务中不让出事件循环，SQLite 锁竞争或快照过期回滚后重新预览。
5. 目录按 `id, revision, parent_id IS ?` 条件更新，材料按 `id, location_revision, folder_id IS ?, deleted_at IS NULL` 更新，每行影响数必须为一。复查根位置和递增值，确认树仍可达并校验影响范围。任何一行、历史登记、回执或读回失败整批回滚。提交后按数据库重读列表，刷新失败仅重试读取。
6. 回执登记须同步扩展 editReceipts、desktopCall 方法映射和 inspectEditReceipt 校验。项目级结果的 manuscriptId 为 null，不记材料名称和路径。未知时用原 operationId、方法及完整原载荷核对。已提交只读回，仍未知禁止新意图重投。明确未提交且预览失效才重新预览。会话重开不重建历史帧，不由列表是否刷新推定写入结论。

**c 的已知限制。** 沿 ADR-0202，c 不提供独立删除命令。误建后可立即撤销新建，条件见下节。会话结束或历史不再可用时只能改名、移动或复用。新建入口和帮助须说明“此版本暂不支持删除文件夹。刚创建的空文件夹可通过撤销移除。” d 再交付目录回收、整批恢复与永久清除，避免先引入绕过回收的永久删除路径。

### 目录内命名

- 按实际发起位置固定目录 ID 与祖先修订。搜索不改变当前目录。无上下文落根。关联来源不隐式改变目标，复用已有记录不移动。新建、单份导入、手改名、移动和重做必须共用同一占名查询。手改排除自身 (kind,id)，同名历史记录未改名时可继续编辑其他字段。占用项不可见时只报冲突，不返回其详情。
- 资料与稿件的名称键沿用 b 的 NFC 加 toLowerCase，保留扩展名，按当前父目录检查。不得使用 SQLite NOCASE 或搜索的宽松折叠规则。预设下限和同源稿件计数仍按项目。撤重也检查目标；选稿包归根、既有同名和旧回收引用按身份保留，禁止用全局约束让旧记录不可读。回收恢复新增策略归 d。界面关闭时仍按真实位置保护改名，不能使用全局占名集合。
- 首次写入以主进程已授权的本库实例、会话和窗口为限。回执绑定原库实例和规范化请求，含来源、目标、位置版本及范围凭据，排除临时授权句柄。重开仅核对原操作，恢复副本不可代答。查询明确未提交也不得由客户端自动再写，必须重验预览。

## 6. 历史回放与回收边界

- 新增目录领域 SessionEdit，一次意图仅登记一个共享帧，始终含 project/项目ID，连同受影响的有效文稿作用域，含目录后代。文稿作用域仅保护回放顺序。在 `sessionHistory.ts` 的登记和移动帧两处避免 touchActivity 将目录操作算作文稿内容活动。补齐历史摘要、跳转、清除和撤重分发，不扩大 preserve 例外。
- 帧记录各根的前后父、名称差异、预期位置修订及影响集合保护摘要。撤销和重做先走 `requireHistoryFrame` 核验所有作用域栈顶和版本，再核验行身份、闭包、目标可用与同名冲突。反向移动按各自原父分组，但在同一事务中统一预检和写回。新建的逆操作仅允许删除本次创建且无任何子项或引用（含回收项）的目录。重做沿用原 ID 且写入比删除前更大的修订。建稿撤销会软删除，仍引用目录，故可阻止撤销新建目录。提示“文件夹还包含回收中的材料，无法撤销新建”。不得清空回收成员或移回根。资料注册等撤重重新插入同一 ID 时，需从历史携带的上次位置戳继续递增，避免对象复现后旧预览再次有效。后改阻断整步，不覆盖或擅自改回根。
- 修订单调递增。只有已验证成功的回放才能在候选历史中把相邻帧对同一对象的预期旧修订校准为新值，校准前核验逻辑身份、位置及旧戳，禁止普遍放宽验证。测试连续 A→B→C 双撤双重做、移动→改资料→撤改→撤移动、移入新目录→撤移动→撤建及后加隐藏成员。会话关闭只保留持久结果和回执。
- **整行回放风险**。`projectAssets.ts:80` 读星号快照，`projectAssetHistory.ts:214–242` 按 Object.keys 更新整行。既有资料回放应保留当前归属和位置修订，仅在恢复注册实体时核验原父并重建位置。不得把旧快照直接覆盖到已移动行。`manuscriptCreationHistory.ts:23,100` 的稿件和媒体资料星号指纹会纳入位置修订。保留位置身份，按独立守卫核对位置戳，仅在已验证撤重中校准，防止撤销移动后无法撤销创建，或未撤移动就被误删。
- **目录清除留给 d**。旧回收对象可能仍指向拟清除目录，RESTRICT 会阻止物理删行。d 需单独设计可保留身份的已清除父占位或原父记录与显式缺失状态，不能级联清除旧回收成员，也不能通过静默改根掩盖恢复冲突。届时按删除态调整同级唯一索引，使回收名不占用有效目录。现有整批恢复、先恢复跳过、外部使用、文件共享/持有和物理失败要求延续到[生命周期规格](../desktop-fieldwork-folder-lifecycle/requirements.md)。

## 7. 交换、发布与验收

- 未选稿的 JYT、普通整库 JYM 和完整备份包含全部目录、空目录、父关系、两类对象位置和修订。先按拓扑顺序导入目录，再导入引用行。选稿 JYT 与视频选稿包（含 JYM）在选稿闭包中清空目录集，两类携带对象的 folder_id 投影为 null，location_revision 置 1，裁去目录回执。不得改写源库。跨项目提交留给 g，新对象落目标当前位置，无上下文落根，复用保持原位。另见[交换调查](../../plans/desktop-fieldwork-bc-exchange-2026-12-23.md)。
- 提议沿用 featureFlags 增设默认关闭的 desktopProjectFolders，独立于命名预设。关闭时不开放目录写入口，已存在的目录和材料均要可读，列表显示全项目材料，无上下文新材料落根，不能降级数据库或丢弃归属。按既有自用周期和另行批准切换。
- 需在产品环境覆盖：空目录与同名、循环与损坏包、跨项目同 ID、预览后目标改名或新增成员、回执重投、最后项失败、撤重交叉、关库重开、混排分页、跨类型同名与同 ID、类型筛选和定位、菜单／键盘／拖放等价、源文件与引用不变、JYT 裁切和 JYM 完整恢复。隔离 SQL 探针不代表 desktopCall、实际历史、界面或真实文件系统已验收。验证入口见[任务](tasks.md)。
