---
title: ADR 0158 - 项目资料格式与文件发布合同
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-05
source_of_truth: decision-record
depends_on:
  - ./0153-project-workspace-five-slices-and-multilingual-assets.md
  - ./0154-workspace-foundation-format-and-coordination.md
  - ./0155-dashboard-creation-format.md
---

# ADR 0158：项目资料身份、引用与发布

项目资料回收站期限、清除准入与 UI 开关默认值已由 [ADR-0163](./0163-project-asset-trash-retention.md) 接替。

按用户授权执行P0，本篇固定技术合同；完整流程精稿待用户审阅，不代表生产schema或UI已交付。基线为正式37、schema hash `e3d492bf41e92b9780a0f2de696bb92256b1fe2e69b9333ffdb02d2827dbb50c`。本片候选38；若其他片先改变基线，探针须停止，重定版本并重算完整DDL，不能复用旧hash。

## 1. 选择与范围

复用现有media、attachments与sources物理目录、操作回执及sessionHistory。放弃重排目录、hash兼任来源身份、引用计数和第二套undo栈。资料记录独立于字节及四类对象关联；同字节可以有多条资料、不同来源／许可。
`sources`现表是来源身份而非原件字节目录；新增`project_source_files`登记已存在的`sources/<hash>.<ext>`原件，不另复制。资料可指media、attachment_files、project_source_files之一。`source_text`是来源说明，不是文件路径授权；外部路径仅线索。
2026-12-05用户明确只有可重建合成项目，无需保留的自用／试用项目。本次不建migrator；旧库、旧包、旧备份原字节保留并拒绝，在新目录重建。发现需保留数据时先另定转换及恢复ADR。UI flag仅管资料新界面，关闭态格式与保护照常生效；一周自用从新格式合成项目可用UI开始。

## 2. 精确DDL候选与生成合同

全量候选由上述**精确37 SQL**移除`attachment_links`整表、仅将`attachment_files.kind`的CHECK增加`other`，再追加下列SQL；在全新合成库建表，不是对既有库运行DROP／ALTER的迁移脚本。其余37 DDL逐字保留。探针读取本节唯一sql块，输出全量hash与表清单；生产冻结记录本轮不变。
名称唯一真源为`project_assets.display_name`。A批同时切词条publish/list/read/remove及最小回执／历史；旧link API可适配为投影，但不得继续写旧表。语段口译音频仍由`unit_text_audios`决定位置／顺序，使用位置查询去重合并，不伪造第二套口译关联。

```sql
CREATE TABLE project_source_files (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
  extension TEXT NOT NULL CHECK (length(extension) BETWEEN 1 AND 16 AND extension NOT GLOB '*[^a-z0-9]*'),
  relpath TEXT NOT NULL UNIQUE CHECK (relpath = 'sources/' || sha256 || '.' || extension),
  byte_size INTEGER NOT NULL CHECK (typeof(byte_size) = 'integer' AND byte_size >= 0),
  mime_type TEXT NOT NULL CHECK (length(trim(mime_type)) > 0),
  state TEXT NOT NULL CHECK (state IN ('ready', 'cleanup_pending', 'cleanup_unknown')),
  created_at TEXT NOT NULL,
  UNIQUE (sha256, extension)
);

CREATE TABLE project_assets (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  media_id TEXT REFERENCES media(id),
  file_id TEXT REFERENCES attachment_files(id),
  source_file_id TEXT REFERENCES project_source_files(id),
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
  description TEXT CHECK (description IS NULL OR length(trim(description)) > 0),
  source_text TEXT CHECK (source_text IS NULL OR length(trim(source_text)) > 0),
  license_text TEXT CHECK (license_text IS NULL OR length(trim(license_text)) > 0),
  access_text TEXT CHECK (access_text IS NULL OR length(trim(access_text)) > 0),
  metadata_revision INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(metadata_revision) = 'integer' AND metadata_revision BETWEEN 0 AND 9007199254740991
  ),
  lifecycle_generation INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(lifecycle_generation) = 'integer' AND lifecycle_generation BETWEEN 0 AND 9007199254740991
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  retain_until TEXT,
  reminder_shown_at TEXT,
  CHECK ((media_id IS NOT NULL) + (file_id IS NOT NULL) + (source_file_id IS NOT NULL) = 1),
  CHECK ((deleted_at IS NULL) = (retain_until IS NULL)),
  CHECK (deleted_at IS NULL OR (length(deleted_at) = 24 AND length(retain_until) = 24 AND retain_until >= deleted_at)),
  CHECK (reminder_shown_at IS NULL OR (deleted_at IS NOT NULL AND length(reminder_shown_at) = 24 AND reminder_shown_at >= deleted_at))
);

CREATE INDEX project_assets_media ON project_assets(media_id) WHERE media_id IS NOT NULL;
CREATE INDEX project_assets_file ON project_assets(file_id) WHERE file_id IS NOT NULL;
CREATE INDEX project_assets_source ON project_assets(source_file_id) WHERE source_file_id IS NOT NULL;
CREATE INDEX project_assets_listing ON project_assets(deleted_at, updated_at DESC, id);

CREATE TABLE project_asset_links (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  asset_id TEXT NOT NULL REFERENCES project_assets(id),
  project_id TEXT REFERENCES project(id),
  manuscript_id TEXT REFERENCES manuscripts(id),
  unit_id TEXT REFERENCES units(id),
  lexeme_id TEXT REFERENCES lexemes(id),
  purpose_note TEXT CHECK (purpose_note IS NULL OR length(trim(purpose_note)) > 0),
  additional_restriction TEXT CHECK (additional_restriction IS NULL OR length(trim(additional_restriction)) > 0),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(revision) = 'integer' AND revision BETWEEN 0 AND 9007199254740991
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((project_id IS NOT NULL) + (manuscript_id IS NOT NULL) + (unit_id IS NOT NULL) + (lexeme_id IS NOT NULL) = 1)
);

CREATE UNIQUE INDEX project_asset_links_project ON project_asset_links(project_id, asset_id) WHERE project_id IS NOT NULL;
CREATE UNIQUE INDEX project_asset_links_manuscript ON project_asset_links(manuscript_id, asset_id) WHERE manuscript_id IS NOT NULL;
CREATE UNIQUE INDEX project_asset_links_unit ON project_asset_links(unit_id, asset_id) WHERE unit_id IS NOT NULL;
CREATE UNIQUE INDEX project_asset_links_lexeme ON project_asset_links(lexeme_id, asset_id) WHERE lexeme_id IS NOT NULL;
CREATE INDEX project_asset_links_asset ON project_asset_links(asset_id);
CREATE INDEX unit_text_audios_file ON unit_text_audios(file_id);
CREATE INDEX manuscripts_media ON manuscripts(media_id) WHERE media_id IS NOT NULL;
CREATE INDEX sources_media ON sources(media_id) WHERE media_id IS NOT NULL;
CREATE INDEX unit_texts_source_relpath ON unit_texts(json_extract(provenance_json, '$.relpath'));
CREATE INDEX lexemes_source_relpath ON lexemes(json_extract(provenance_json, '$.relpath'));

CREATE TRIGGER project_asset_links_active_insert
BEFORE INSERT ON project_asset_links
BEGIN
  SELECT RAISE(ABORT, 'asset is missing or deleted')
  WHERE NOT EXISTS (SELECT 1 FROM project_assets WHERE id = NEW.asset_id AND deleted_at IS NULL);
END;
CREATE TRIGGER project_asset_links_active_update
BEFORE UPDATE ON project_asset_links
BEGIN
  SELECT RAISE(ABORT, 'asset is missing or deleted')
  WHERE NOT EXISTS (SELECT 1 FROM project_assets WHERE id = NEW.asset_id AND deleted_at IS NULL);
END;
CREATE TRIGGER project_assets_delete_blocked
BEFORE UPDATE OF deleted_at ON project_assets
WHEN NEW.deleted_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'asset is still linked')
  WHERE EXISTS (SELECT 1 FROM project_asset_links WHERE asset_id = NEW.id);
END;
```

**DDL外同等硬门**：日期必须是可回读的UTC ISO毫秒串；retain_until恰为本次deleted_at＋90天，首次实际显示提醒才写reminder_shown_at，不因刷新推后；恢复清三列并递增生命周期generation，再次删除开始新周期。所有revision单调递增，undo也不倒拨版本。关联新增／修改／解除也递增所属asset.metadata_revision（updated_at仍只反映资料信息修改）；请求同时带assetExpectedRevision与现存linkExpectedRevision。删除再重建关联、undo恢复旧关联ID也不能绕过父资料版本，防止ABA。CHECK只拦部分坏状态，业务入口与打开／包导入完整性核验必须查剩余条件。
一库只有一个project，由既有完整性门核验；四类目标均在该库，跨项目ID缺失即拒绝。目标文稿／语段宿主层／词条须可用，lexeme.kind只能entry；不能用resource词条。资料文件身份不可patch；重连同hash只修字节，不换资料ID或文件行。枚举other允许任意托管字节，但不执行附件或内嵌主动内容。
来源／许可／访问未声明用NULL，空白输入归NULL；不存“公开”默认值。访问标记和局部限制均为文本：有效限制是基础＋追加两段的合取，局部不能覆盖基础；未声明始终显示“未声明”。本片不实现自动文本语义比较或发布授权系统。
文件大小：attachment/source来自复制校验后的字节计数，media由受控根内lstat得到，缺失时未知；录音时长沿已知media.duration（不将估算改称测量），图片尺寸由受控解码／可重建缓存取得，未解码未知，不加重复元数据列。信息修改时间只在领域信息提交／撤销提交时更新，关联时间独立。

## 3. 写、回执与历史

所有写经operationContract封闭载荷；共用edit_receipts，kind为`assets.import/patch/link/unlink/delete/restore/reminder/purge`，project_id当前库、manuscript_id仅单稿操作填写，多稿共享操作为NULL。digest覆盖规范化载荷、目标、expectedRevision／generation及源候选token；同号先查原回执再校验当前状态，同载荷返回原结果、异载荷拒绝。回执查询不执行写、不恢复旧会话历史。
资料／关联／回执与对应候选历史在一次外层SQLite事务；DB提交后同步发布内存frame。patch/delete/restore/import/link/unlink支持undo/redo，提醒不单独进可撤销栈，purge不可撤销。frame保存前后态、受影响关联ID、文件身份、预期版本与所有scope；项目scope始终参与，文稿／语段目标加入对应稿件scope，词条维持其既有领域保护。改共享资料名影响的全部关联稿件scope同时参与；任一后改整个undo拒绝。
撤销import保留已被后续使用的资料／字节，不能删新使用；无法安全撤销则明确拒绝。事务／回执失败不移动栈；redo不换frameId。软删的名称编辑禁用，恢复后可改；取消预览不登记资料、不改关联，已发布未登记字节保留为可核查孤儿，不按零引用自动扫。

| 操作 | 输入／提交点 | 冲突与失败 |
| --- | --- | --- |
| 导入 | 宿主生成候选token，绑定window/sessionEpoch、hash、类型、私有临时文件；确认复用assetId或新建资料，事务重查候选与目标；资料＋可选关联＋回执同事务 | 复用保原资料元数据；新资料来源／许可独立。候选过期／切项目拒绝，未知查原号，不生成新号重试 |
| 关联／解除 | assetId、封闭目标、expectedRevision；变更含关联revision及全部受影响scope | 不同资料共享hash不合并；同资料同目标唯一；解除不触发文件清理 |
| 软删／恢复 | 删除预览列直接关联、文稿media、口译及来源原件真实消费者；确认带metadataRevision＋generation并在事务重查 | 真实使用未处理就阻断；不靠缓存预览准入；restore遇文件清理在途或unknown不报成功 |
| 永久清除 | 已软删即可在确认后主动清除，30 天到期随项目打开清理，准入详见 [ADR-0163](./0163-project-asset-trash-retention.md) | 逻辑资料清除与物理文件清理分开；共享文件留存。需要移字节时先持久不确定状态、调用垃圾箱，明确移走后才能移除身份；unknown保记录不自动重试 |

## 4. 全消费者与清理准入

| 入口／消费者 | A批必须接的保护与读回 |
| --- | --- |
| attachments／DesktopLexiconAttachments／desktopCall／client | publish/list/read/remove统一资料投影；旧display_name写路径消失；finishCleanup不得由解除关联直接授权 |
| media／importRecordingFile／electron main录音导入及已有录音建稿 | 新导入media同事务建资料；同字节可复用物理身份，文稿仍是独立对象；mediaCleanup须查资料及保留行 |
| foreignImport的TextGrid／EAF等和LIFT／图片 | 原件发布后登记project_source_files＋资料；引用中的provenance_json.relpath／sha256是保护消费者；不能因导入零条词条／语段自动丢已明确导入的资料；未知原件保留 |
| recordingClips／unit_text_audios | 片段仍是独立真实消费者，显式导入库时才另建资料，普通口译录制不自动产生重复关联；文件在用即阻断删资料／清字节 |
| unitSplit／unitMerge／unitMergeTexts／units删除／manuscriptPurge／层清除／词条删除 | 关联FK不CASCADE；对象消失前显式预览解除或分配；拆分选左／右／两边，合并同资料备注冲突先解决，取消零写；同一步记录关联及对象前后态，undo重建原ID |
| sessionEdit／sessionHistory及录音撤销快照 | 统一三种物理身份hold；资料前后态和被删关联也在undo／redo持有集合；清栈后仅重新评估，不直接删除资料 |
| projectSession关闭／sweep、所有垃圾箱入口 | 项目锁下执行统一准入；trash await前置持久unknown，任何新引用／恢复／导入复用均拒绝该文件身份；结束后重查，不能只靠引用数或路径消失 |
| projectExchange／projectExchangePayload／dailyBackup | 同一同步SQLite读事务中完成表快照和三类登记文件／来源消费者闭包读取（现JYM同步路径不跨await），项目会话级文件持有覆盖打包发布；若清理已在途则拒绝本次完整备份，不读取不确定字节。异步化复制必须另加覆盖整个读取窗口的lease，不用事务外裸snapshot冒充一致性。，覆盖零关联／软删保留资料，逐hash校验；在途snapshot持有与清理互斥，失败不发布包、不轮换旧备份 |

统一查询返回**使用位置**与**持有原因**两组：前者可导航到真实项目／稿件／语段／词条及来源，后者列保留、共享资料、undo／redo、在途备份。对fileId／mediaId／sourceFileId用索引反查全部资料，按assetId查全部关联；来源消费者以unit_texts／lexemes的json_extract(provenance_json, '$.relpath')表达式索引反查，必须与登记sha256一致；事务内查询，不依赖缓存或尚不存在的全库revision。非来源型provenance不被误解为文件。登记缺失或路径／hash不符由打开与包导入业务完整性门拒绝。
独立sources.media_id关系先视为保护，必须明确解除／处理来源后才能清media，不再在clearRegistration里静默置NULL。保留对象也算使用。物理相同以规范相对路径＋hash识别，不把跨目录同hash视为一个可随便删的文件。

## 5. 文件发布与安全根

复用1d-1 `src/desktop/skeleton/projectCreation.ts`已采用的link排他发布模式；该协调类绑定项目创建凭据与恢复记录，不作为资产存储调用入口，仅提取其适用的安全原语到资产共用模块。选**同卷私有临时文件＋link不覆盖发布**，不选exists→rename，也不选copyFile直接写最终路径（Node明确不保证复制原子性）。[Node fs](https://nodejs.org/api/fs.html)的wx／COPYFILE_EXCL用于独占临时创建，link建立最终名称，已存在报错后核现目标hash再复用；不支持link或非本地文件系统时明确失败、保原件，不回退覆盖rename。本机探针不替代Windows／Linux或断电证据。
先校验每级父目录及最终文件：根内、非符号链接、普通文件；外部输入可为多硬链接源但只复制字节，项目内预置多链接目标拒绝。发布瞬间自身tmp与final是预期的两个链接，校验同inode后移除自己tmp，完成后目标nlink=1；EEXIST路径只读校验，不删除别人的目标或tmp。复制、fsync／close、hash、link、unlink顺序固定；发布后不再打开tmp写入。原件变化使复制后hash与候选hash不符即拒绝。
目录identity或inode变化拒绝；校验不是对恶意本机进程的防篡改边界，不宣称阻止外部直接写项目目录。源／目标同路径、穿越、软链接、磁盘满、读取失败、源变化、两请求交错均须有定向测试。foreignImport记created清理时只删自身临时文件，不能回滚删除可能被另一成功操作复用的正式hash文件。

## 6. 交换、恢复与拒绝矩阵

完整JYM与每日备份包含全部新表、三目录登记字节、关联及删除保留状态；文稿JYT只带所选稿／段关联及其资料／文件闭包，加仍保留的词条关联闭包，不混入未选稿关联；纯项目关联和零关联资料只进完整项目包。不因hash相同合并资料元数据。回执只带有完整目标闭包的项，不能把项目级共享回执按单稿误带入；重开不恢复会话undo。
包恢复清reminder_shown_at，保留原deleted_at／retain_until；恢复后实际提醒重新起7天，沿ADR-0087既有口径。包插入时临时清生命周期再恢复的逻辑须扩到project_assets；FK拓扑加入新表，无任意关闭约束。来源文件清单为project_source_files与既有provenance_json.relpath／sha256的并集，缺失／hash错阻断完整成功。

| 读者／输入 | 结果 |
| --- | --- |
| 正式37构建／候选38 | 拒绝，不改源字节 |
| 新格式构建／37及更旧、未来版本、错application_id | 拒绝，不补列、不重建原目录、不覆盖目标 |
| 新格式构建／版本正确但DDL／索引／触发器／表列hash不符 | 拒绝；不只信user_version |
| 精确新格式／跨项目目标、resource词条、坏日期、非法保留、脏文件身份 | 打开／导入完整性门拒绝，文件缺失可诊断但不能误报完整备份 |
| 精确新格式／完整记录与字节 | 打开、重开、交换及恢复；UI flag两态均相同格式准入 |

备份根按新格式独立分组，保三份；旧格式组不移动、不覆盖、不轮换删除。完整项目关闭后搬目录重开，外部来源路径无效不影响托管字节。

### 完整冻结记录候选

A批切换生产schema时逐项同步此记录及人工审阅表列清单；当前运行时冻结记录仍为37。本JSON只固定本技术合同，不作为运行时开关。

```json
{
  "userVersion": 38,
  "applicationId": 1247367242,
  "schemaSha256": "e43c53ce7c44b05349c6edf1bc11e0f1e71255782ac76a9a8b32a3b08ee3809d",
  "journalMode": "delete",
  "migrator": false,
  "rejection": "project.sqlite is not a Jieyu project library",
  "tables": [
    "project",
    "media",
    "media_cleanups",
    "speakers",
    "manuscripts",
    "languages",
    "language_display_names",
    "language_aliases",
    "language_catalog_history",
    "orthographies",
    "orthography_bridges",
    "layers",
    "layer_links",
    "units",
    "points",
    "layer_lane_locks",
    "unit_span_maps",
    "unit_texts",
    "tokens",
    "morphemes",
    "lexemes",
    "attachment_files",
    "unit_text_audios",
    "token_lexeme_links",
    "notes",
    "analysis_candidates",
    "custom_field_definitions",
    "custom_field_options",
    "custom_field_values",
    "sources",
    "diagnostic_deliveries",
    "conversations",
    "bibliography",
    "messages",
    "model_runs",
    "transcription_acceptances",
    "reception_batches",
    "local_id_map",
    "text_save_receipts",
    "unit_text_drafts",
    "unit_time_drafts",
    "edit_receipts",
    "project_languages",
    "manuscript_languages",
    "layer_languages",
    "project_source_files",
    "project_assets",
    "project_asset_links"
  ]
}
```

## 7. P0证据与边界

P0探针在规划提交55c8f82d中留有设计证据。A批由真实better-sqlite3及公开入口回归接替后删除脚本；生产实现与检查证据见下节实施验证补记，原P0结果不作为产品验收替代。

## 8. 实施验证补记（2026-12-05）

范围仅1d-2及销账账本D03–D05；实现与验收见[PR #721](https://github.com/Abe-Junwei/Jieyu/pull/721)，实现提交`7209f505`、回归补记`78386faf`、焦点修正`dc1bfc8a`、启动夹具修正`ead74de9`。以下补记不改变上述已接受的决策。

### 已交范围

- 资料记录与托管文件、对象关联分层。项目／文稿／语段／词条均有选择已有资料、导入、查看和编辑信息的真实入口；四类关联各自保留用途和追加限制。相同字节可有独立身份、来源和许可；解除最后关联仍保留资料及文件。
- 录音、导入来源原件及附件统一登记与保护。独占随机临时文件、复制后hash复核、link不覆盖发布；并发导入、源变化、SQL失败与重试不损坏已发布内容。渲染层不能提供原件路径。
- 图片／音频轻预览、其他文件信息与不支持预览、缺失／损坏及同内容重连。保留错误原件与资料身份，未知结果查原operationId，不能盲重试或丢弃未决草稿。
- 资料信息、关联、软删及恢复进入既有共享项目／稿件历史。拆分明确选择左／右／两边；合并明确协调重复关联信息，结构和关系在同一事务与共享撤销步骤提交。子段原关联、备注、限制与版本不被合并根覆盖；撤销重做保稳定身份和单调版本。
- 引用中删除先列真实使用并阻断。软删保留、恢复、90天及实际提醒后7天守卫；查询不算实际提醒。永久清除重查资料／旧消费者／历史／备份／在途持有，垃圾箱失败或未知保留安全状态。永久清除不可撤销；已持久证明的清除未知可关闭提示，但禁止恢复或重复清除。
- 现有完整项目包、所选稿闭包及每日备份包含资料／关联／保留状态及所需字节；关项目、移动目录及重开读回验证。来源／许可／访问标记可未声明，不是权限系统。
- 内容自适应面板，公共组件及设计合同同步；保留最大高度与内容滚动。资料列表、使用位置和选择器按100条递增展示，无静默截断。词条旧附件入口通过唯一domain event刷新资料名称和预览。

### 运行证据

本地只使用可重建合成项目，不读取真实研究材料。

| 检查 | 实得 |
| --- | --- |
| 桌面领域与UI回归 | 98文件820通过，1项既有环境seed跳过；后续拆合与子段66通过；最后改动选择186通过 |
| 原号查证／故障 | 生命周期UI4、表单12；含丢回复、已提交查证、持久清除未知、损坏重连、SQL回滚和后改拒绝；断会话后重开读回；录音兼容清理与独立资料保护61项回归通过 |
| 本地原生Electron，开关关闭 | 中英文信息／原生候选／预览／生命周期10/10；旧词条实际图片流程1/1 |
| 本地原生Electron，开关开启 | 中英文资料库／四对象关联与Dashboard5/5；扩展四对象信息、直接导入与拆合2/2 |
| 静态与工程门 | typecheck、architecture、desktop-selectors、docs、workflow、check:changed通过；51个改动源文件ESLint零发现；agent smoke7/7 |
| 使用说明 | guide测试与构建通过；13篇交付文章、35场景映射；新增资料库文章及2条实际场景 |
| 合成容量／索引 | 1万资料／4万关联；13条EXPLAIN使用SEARCH索引，无SCAN；完整列表五次约0.87–0.93秒，1004使用位置约30–33毫秒 |

最终验收提交`ead74de9`，合入main为`365af957`。以下检查全部通过：

| CI | 实得／证据 |
| --- | --- |
| 全量质量 | [CI 47497682054](https://github.com/Abe-Junwei/Jieyu/actions/runs/47497682054)：1266文件、9021项通过；5文件／62项既有条件跳过；项目文件脚本24/24，typecheck、strict lint、结构和契约门全通过 |
| 完整桌面 | [Electron 47497682033](https://github.com/Abe-Junwei/Jieyu/actions/runs/47497682033)：关闭态233通过、10条件跳过；Dashboard／资料开关开启补测12/12，无重试。关闭态7项UI由开启态覆盖；其余为真Whisper及2项安装包场景，不属于本片退出 |
| 三平台原生 | 同上：macOS／Windows／Linux各通过原生资料／文件生命周期10/10＋开启态资料UI4/4，含原生选择、重连、删除恢复、四对象及拆合；没有资料流程skip |
| Chromium | [47497682042](https://github.com/Abe-Junwei/Jieyu/actions/runs/47497682042)：121通过、3项既有跳过，独立只读会话审计2/2，无重试；跳过为两项外部语料夹具及Firefox专用场景 |
| 使用说明 | [47497682069](https://github.com/Abe-Junwei/Jieyu/actions/runs/47497682069)：检查与构建通过；PR部署按工作流跳过 |

完整CI曾发现文本输入排除radio时增加选择器优先级，压过原焦点边框；已改`:where`条件保持原优先级，焦点及中英未知操作3/3、资料关联与拆合1/1通过并核图。未知流程测试限定到本操作的内联提示／按钮，避免与toast及正文保存条歧义。旧网页EAF T12按“提交后还有异步快照刷新”的实际链补等待弹窗结束，禁重试连续3/3、完整来源文件2/2通过；最终完整CI结果以本段上表为准。macOS另暴露共用启动夹具在显示窗口模式提前返回；统一等待首窗创建，利用生产registerIpc先于openWindow的顺序保证所有原生夹具安装前IPC就绪。候选中英与创建进程恢复3/3通过；未增加固定sleep、重试或skip。

Windows CI实看短确认框、窄窗暗色拆分及亮色合并截图，正文滚动和页脚可见，短内容自然收缩。

UI精稿来自Pixso `va44BZLBUSYRQ7KoiO3PJw`、193:1「1d-2 · 项目资料库」86帧。现行稿件附件选择器见 `217:23246`，转写媒体选择器见 `216:1020`。缺失193:20343、清除结果未知见 `264:64313`、`264:64316`。原拆分／合并资料分配稿随后按[项目与句段通用资料关系退役决定](0169-project-unit-asset-link-retirement.md)清退。中英、明暗、720×640、140%字号、单选尺寸及方向键已跑实际流程并核图，CI截图由`project-assets-*`与`desktop-flow-screenshots` artifact保留。人工截图核验后更新唯一受改样式的CSS基线。

### 格式与开放状态

正式项目格式38，无迁移器。用户明确没有需要保留的1d-1自用／试用数据，只有可重建的合成测试项目；旧目录保留原字节并拒绝打开，不补列或放宽校验。若此事实变化，先另定转换与备份恢复ADR。

`VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED`保持默认关闭；试用构建还需已有Dashboard入口开关。开关只管UI，格式与文件保护始终生效。真正自用一周后的默认开放另核，本记录不宣称已完成一周观察或生产发布。

词典完整编辑、发音／例句专用媒体及表单融合仍归3；完整版权传播与分受众／网络发布仍第二程；全部交换格式、ZIP64、安装包与整个项目垃圾箱发布终验仍6/7。合成容量数据不代替首发硬件、三平台P95、冷启动或长期实用性能证据。没有关闭上述父范围或父issue。

### 独立复审修正

拆分预览、提交及重做只分配实际拆开的语段关联。合并发现用途或追加限制冲突时，须明确确认该资料的合并值。可撤销从已保留对象解除既存关联。单稿回执随所选稿包保留前仍核对闭包。若系统垃圾箱尚未调用就已发现原件缺失或损坏，记录为预检失败，允许重连及后续备份。此前已持久化的清除未知继续按原安全规则保留。
