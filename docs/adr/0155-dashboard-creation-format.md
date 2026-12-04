---
title: ADR 0155 - 1d-1项目语言关系、默认语言与项目回执格式
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-04
source_of_truth: decision-record
depends_on:
  - ./0154-workspace-foundation-format-and-coordination.md
  - ./0086-desktop-release-scope-and-format-freeze.md
---

# ADR 0155：1d-1精确DDL与格式合同

格式决定已进入实施：正式`schema.ts`与冻结记录切为37，采用本文唯一DDL和hash，不保留36运行分支或候选schema替换。用户明确没有历史数据、没有向后兼容需求；没有迁移器，固定36样本只用于拒绝／原字节保留反例。桌面旧JYB入口原已拒绝，按ADR-0086清除仅测试调用的批量建库残留；不将它另排为兼容功能。

设计阶段的SQL探针已由正式schema／formatFreeze及业务合同测试接替并删除，原实验可从git历史读取，不保留第二份运行时DDL。公开打开在取得身份前核项目唯一、名称、双角色非空、默认／正字法FK与回执项目归属；项目包在插入事务内复用同一业务核验，失败回滚。私有暂存库允许尚未填写的中间态，不从公开打开路径初始化它。产品退出证据见本文实施补记与前移销账账本。

## 1. Research与选择

复用当前SQLite及既有项目包，不加依赖。[SQLite复合外键与延迟约束](https://www.sqlite.org/foreignkeys.html)能在提交时保证默认成员存在；父键需唯一，复合键任一NULL会免除该引用检查，因此语言身份另有独立FK、文本层默认另有非空CHECK。[CHECK不允许子查询](https://www.sqlite.org/lang_createtable.html)，不伪造可延迟的“列表非空”CHECK。
选专用关系表＋默认复合外键，不用settings_json、语言数组或单字段过渡。不以触发器重复推导语言集合；每角色至少一项、活动目录资格、名称语义、递增revision等跨行／业务规则由单一领域事务验证，导入及打开后的业务完整性核验也必须执行。

## 2. 精确DDL与合成方式

基线为当前格式36完整DESKTOP_PROJECT_SCHEMA_SQL，SHA-256为`9c3e1e3e3024f48fbb808f4f2b0c93d24b1efbd7bdae59a5a752caeacc7a33c7`。下面唯一sql块是权威改动：已有project、manuscripts、layers、edit_receipts的整段CREATE TABLE以同名块原位替换，其余语句按下列顺序逐条追加到基线末尾，前后换行固定为探针算法；其余表、触发器／索引保持不变。只合成新库DDL，**不是ALTER迁移脚本**。

```sql
CREATE TABLE project (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  title_json TEXT NOT NULL CHECK (json_valid(title_json) AND json_type(title_json) = 'object'),
  settings_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings_json) AND json_type(settings_json) = 'object'),
  metadata_revision INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(metadata_revision) = 'integer' AND metadata_revision BETWEEN 0 AND 9007199254740991
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE manuscripts (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  title_json TEXT NOT NULL,
  media_id TEXT REFERENCES media(id),
  export_timeline_mode TEXT CHECK (
    export_timeline_mode IS NULL OR export_timeline_mode IN ('document', 'media')
  ),
  tier_roles_json TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(tier_roles_json) AND json_type(tier_roles_json) = 'object'
  ),
  generation INTEGER NOT NULL DEFAULT 0 CHECK (generation >= 0),
  lifecycle_generation INTEGER NOT NULL DEFAULT 0 CHECK (lifecycle_generation >= 0),
  deleted_at TEXT CHECK (deleted_at IS NULL OR length(deleted_at) > 0),
  retain_until TEXT CHECK (retain_until IS NULL OR length(retain_until) > 0),
  reminder_shown_at TEXT CHECK (reminder_shown_at IS NULL OR length(reminder_shown_at) > 0),
  metadata_revision INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(metadata_revision) = 'integer' AND metadata_revision BETWEEN 0 AND 9007199254740991
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((retain_until IS NULL) = (deleted_at IS NULL)),
  CHECK (reminder_shown_at IS NULL OR deleted_at IS NOT NULL)
);

CREATE TABLE layers (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  manuscript_id TEXT NOT NULL REFERENCES manuscripts(id),
  key TEXT NOT NULL,
  name_json TEXT NOT NULL,
  tier_type TEXT NOT NULL CHECK (tier_type IN (
    'time-aligned', 'time-subdivision', 'symbolic-subdivision', 'symbolic-association'
  )),
  content_type TEXT NOT NULL CHECK (content_type IN (
    'transcription', 'translation', 'gloss', 'pos', 'note', 'custom', 'point'
  )),
  language_id TEXT REFERENCES languages(id),
  parent_id TEXT,
  sort_order INTEGER NOT NULL,
  modality TEXT NOT NULL DEFAULT 'text' CHECK (modality IN ('text', 'audio', 'mixed')),
  lane_height INTEGER CHECK (
    lane_height IS NULL OR (lane_height > 0 AND lane_height = CAST(lane_height AS INTEGER))
  ),
  display_font TEXT CHECK (display_font IS NULL OR length(display_font) > 0),
  display_font_size INTEGER CHECK (
    display_font_size IS NULL OR (
      display_font_size >= 8 AND display_font_size <= 36
      AND display_font_size = CAST(display_font_size AS INTEGER)
    )
  ),
  display_bold INTEGER CHECK (display_bold IS NULL OR display_bold = 1),
  display_italic INTEGER CHECK (display_italic IS NULL OR display_italic = 1),
  deleted_at TEXT CHECK (deleted_at IS NULL OR length(deleted_at) > 0),
  retain_until TEXT CHECK (retain_until IS NULL OR length(retain_until) > 0),
  reminder_shown_at TEXT CHECK (reminder_shown_at IS NULL OR length(reminder_shown_at) > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (manuscript_id, key),
  UNIQUE (id, manuscript_id),
  FOREIGN KEY (parent_id, manuscript_id) REFERENCES layers (id, manuscript_id),
  FOREIGN KEY (id, language_id) REFERENCES layer_languages (layer_id, language_id)
    DEFERRABLE INITIALLY DEFERRED,
  CHECK (modality = 'audio' OR content_type = 'point' OR language_id IS NOT NULL),
  CHECK ((retain_until IS NULL) = (deleted_at IS NULL)),
  CHECK (reminder_shown_at IS NULL OR deleted_at IS NOT NULL)
);

CREATE TABLE edit_receipts (
  operation_id TEXT PRIMARY KEY NOT NULL CHECK (length(operation_id) > 0),
  kind TEXT NOT NULL CHECK (length(kind) > 0),
  digest TEXT NOT NULL CHECK (length(digest) = 64),
  project_id TEXT NOT NULL REFERENCES project(id),
  manuscript_id TEXT CHECK (manuscript_id IS NULL OR length(manuscript_id) > 0),
  result_json TEXT NOT NULL CHECK (json_valid(result_json)),
  committed_at TEXT NOT NULL
);

CREATE UNIQUE INDEX orthographies_id_language ON orthographies (id, language_id);

CREATE TABLE project_languages (
  project_id TEXT NOT NULL REFERENCES project(id),
  role TEXT NOT NULL CHECK (role IN ('object', 'working')),
  language_id TEXT NOT NULL REFERENCES languages(id),
  orthography_id TEXT,
  sort_order INTEGER NOT NULL CHECK (
    typeof(sort_order) = 'integer' AND sort_order BETWEEN 0 AND 9007199254740991
  ),
  PRIMARY KEY (project_id, role, language_id),
  UNIQUE (project_id, role, sort_order),
  FOREIGN KEY (orthography_id, language_id) REFERENCES orthographies (id, language_id)
);

CREATE INDEX project_languages_language ON project_languages (language_id);

CREATE INDEX project_languages_orthography ON project_languages (orthography_id, language_id);

CREATE TABLE manuscript_languages (
  manuscript_id TEXT NOT NULL REFERENCES manuscripts(id),
  role TEXT NOT NULL CHECK (role IN ('object', 'working')),
  language_id TEXT NOT NULL REFERENCES languages(id),
  orthography_id TEXT,
  sort_order INTEGER NOT NULL CHECK (
    typeof(sort_order) = 'integer' AND sort_order BETWEEN 0 AND 9007199254740991
  ),
  PRIMARY KEY (manuscript_id, role, language_id),
  UNIQUE (manuscript_id, role, sort_order),
  FOREIGN KEY (orthography_id, language_id) REFERENCES orthographies (id, language_id)
);

CREATE INDEX manuscript_languages_language ON manuscript_languages (language_id);

CREATE INDEX manuscript_languages_orthography ON manuscript_languages (orthography_id, language_id);

CREATE TABLE layer_languages (
  layer_id TEXT NOT NULL REFERENCES layers(id),
  language_id TEXT NOT NULL REFERENCES languages(id),
  orthography_id TEXT,
  sort_order INTEGER NOT NULL CHECK (
    typeof(sort_order) = 'integer' AND sort_order BETWEEN 0 AND 9007199254740991
  ),
  PRIMARY KEY (layer_id, language_id),
  UNIQUE (layer_id, sort_order),
  FOREIGN KEY (orthography_id, language_id) REFERENCES orthographies (id, language_id)
);

CREATE INDEX layer_languages_language ON layer_languages (language_id);

CREATE INDEX layer_languages_orthography ON layer_languages (orthography_id, language_id);

CREATE INDEX edit_receipts_scope ON edit_receipts (project_id, manuscript_id);
```

## 3. 数据与事务约束

- 项目／稿件的object与working列表均至少一项；两角色可用同一语言，各自排序。创建时整份提交，修改时整份校验，不能清空一组。语言无需ISO，使用languages稳定ID，沿name_json／source_type等既有目录约束，不给无代码语言造und／ISO事实；title_json继续承载显示名及可选英文备用名，非语言关系。
- 起始文本层即写所有选定对象语言、每语言可空正字法和唯一默认。默认必须是集合成员；非音频且非point层不能无默认，音频／point不强造默认，有默认时同样必须属于集合。1d-4直接沿此表补完整设置／正文范围，不再重塑层语言模型。
- layers.orthography_id移除，默认正字法从layer_languages按默认语言联接读出。对象／工作语言行和层行可选择同语言的不同正字法，不以项目后续变化静默覆盖稿件／层；同语言绑定多个正字法不在本轮合同内。
- 外键删除／更新采用默认NO ACTION；软删不触发级联，永久清除显式处理成员与依赖。删除默认成员只能在同事务换默认、删层或清理后提交；不能暂时提交无默认。排序唯一是即时约束，重排先移入不冲突临时整数段再落最终位置，超安全整数拒绝，不用负数／小数绕过。
- project／manuscripts.metadata_revision从0起，每次信息／列表修改及undo/redo单调加1；回执重放不加1，溢出拒绝。快照恢复字段值不恢复旧revision，继续维护既有generation／lifecycle_generation各自合同。层集合后改由层操作基准保护，不拿project revision假代所有对象版本。
- edit_receipts新增必填project_id；manuscript_id为空代表项目级操作（项目创建／信息、跨对象协调），非空代表所属稿件。保留全项目唯一operation_id，digest必须纳入项目、作用域、全部目标与基准，不能换稿重放。manuscript_id继续不设FK，允许被永久清除稿件的去重回执留存；提交时由领域验证归属，不写假稿件ID。项目FK保证引用存在的项目；打开／导入须另核单库恰好一条项目，稿件归属由领域保证；旧回执助手、inspection与所有调用方同片适配。
- 会话frame／栈revision／分组不建持久历史表；项目回执不是跨重启撤销栈。表单内最小语言登记与项目／稿件、成员、回执一次事务提交；失败全回滚，文件发布阶段不算SQLite事务原子。

## 4. 交换、备份和导入闭环

完整JYM携全部新表、metadata_revision及新回执列；JYT按选中稿保manuscript_languages、layer_languages，project／project_languages和当前共享目录策略保留。JYT不携带manuscript_id为空的项目级回执，防止跨对象操作结果泄露未选稿信息；稿件回执按选稿过滤，导入开启新会话空栈。目录共享策略不因本片扩大。
现projectExchange.insertOrder把所有FK都当拓扑依赖，会因layers↔layer_languages报循环。本片只对已知的layers→layer_languages延迟默认引用忽略排序边（不是忽略约束），先layers后成员；保持unit_texts→layer_links触发器依赖，未知循环仍拒绝，不引通用图框架。insertPayload外层事务保持foreign_keys=ON，延迟检查到commit，显式foreign_key_check及业务核验通过才发布；不得关闭FK或用NULL默认绕过。
包的formatVersion保持当前桌面外层2，manifest与payload的userVersion均为37。解析同时要求精确表集合、逐表列集合、SQL约束和业务不变量；缺空表也拒绝，不能靠DEFAULT补齐缺失关系或revision。JYM／JYT中的project身份必须与回执一致，JYT单稿过滤不得留下另一稿的层成员。
dailyBackup继续走JYM导出／导入，备份在项目外；恢复旧版本包同样拒绝且不覆盖目标。新格式日备份写入既有项目外备份根的format-37/YYYY-MM-DD.jym，仍在该组内保3份；旧根目录平铺日期包及其他格式目录不移动、不覆盖、不清扫，未知版本原件保留。列出旧包须标不兼容、不得静默选作当前恢复，避免同日覆盖或新版本挤掉唯一可读旧备份。本片不提供跨格式恢复转换。

## 5. 拒绝矩阵与发布

| 读取方 | 文件／包 | 结果 |
| --- | --- | --- |
| 当前36构建 | 36原库／36桌面包 | 沿既有合同；不是本轮升级 |
| 当前36构建 | 本候选37库／37包 | 现有版本门拒绝；不补列、不降版 |
| 实施后的37构建 | 36或更旧／未来38+、非本产品application_id | 明确拒绝；原文件／包保留，不创建正式目标 |
| 实施后的37构建 | 37但缺表／列、篡改DDL／索引／触发器 | 拒绝，不能仅信user_version或空表默认值 |
| 实施后的37构建 | 精确37结构但缺必需语言、错误默认／正字法／回执归属 | DB约束或业务核验拒绝，不把“能开SQLite”当合法项目 |
| 实施后的37构建 | 精确37、数据和字节完整 | 读取／交换／恢复；新会话不恢复旧撤销栈 |

当前next版本定37；若其他切片先占版本，必须重基线、重算完整hash并补新的修订决定，不静默复用37。application_id、journal_mode=delete、migrator=false及既有拒绝字符串保持；界面另以字典解释格式不兼容。开发仅新目录重建合成样本，真实项目升级仍按ADR-0154另开迁移门。
以下json为本次格式决定的冻结记录；实施已同步schema.ts、formatFreeze.record.json、人工审阅schema.test清单、交换／备份和所有读写入口。后续格式按ADR-0154另立决定，不将本历史记录当运行时配置。前述合成SQL一字变化须重算记录并重验。

```json
{
  "userVersion": 37,
  "applicationId": 1247367242,
  "schemaSha256": "e3d492bf41e92b9780a0f2de696bb92256b1fe2e69b9333ffdb02d2827dbb50c",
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
    "attachment_links",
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
    "layer_languages"
  ]
}
```

## 6. 验证边界与后续

2026-12-03设计探针11组验证完整DDL、约束反例、提交边界、关闭重开、SQLite快照与原件hash保护。Node内置SQLite只作设计证据，不冒充产品入口。实施后临时探针及创建协议实验均删除，由真实better-sqlite3合同测试与原生进程故障测试接替；包往返测试直接使用生产schema，不再从ADR重建候选版本。ADR保留决策与DDL，原始hash只定位本设计基线。


## 实施验证补记（2026-12-04）

正式37已随PR [#717](https://github.com/Abe-Junwei/Jieyu/pull/717)合并（dfa94c2b，最终提交e014a6b2），没有历史迁移。真实better-sqlite3写入／重开、包与备份、跨对象基础历史、创建发布与中断恢复通过；[CI质量门](https://github.com/Abe-Junwei/Jieyu/actions/runs/47394228402)为8848项通过／62项既有条件跳过，项目文件脚本亦通过。本地额外含纵向视图组的全量8894项通过／60项条件跳过；旧网页包体积探针在其legacy产物前提下实测通过，之后恢复默认桌面构建。

[完整Electron CI](https://github.com/Abe-Junwei/Jieyu/actions/runs/47394228391)为223项通过／6项条件跳过，Dashboard开启组7项通过；Windows／macOS／Linux各通过中英创建和15停点进程恢复。[Chromium常规与审计组](https://github.com/Abe-Junwei/Jieyu/actions/runs/47394228413)通过。最终产品代码ab86dfd3的macOS arm64未签名目录包中，真实app.asar／原生模块的中英创建、未知关闭与重开，以及口译目标多工作语言／必填值0／取消还焦点，共3项通过（18.9s）；后续仅调整真实刷盘集成测试预算。没有增加跳过或重试，不承诺断电及Windows／Linux安装包验收。

独立UI Finish-Gate已审范围PASS。D01／D02及旧路径按[销账账本](../execution/governance/project-workspace-forwarded-scope.md)退出，完成SDD依ADR-0051删除；共享双视图规则留在[设计系统](../../design/jieyu-paper/DESIGN.md#项目内容双视图)。UI flag默认false，放量仍按自用观察规则；格式与业务准入不随flag回退。层完整元数据、正文语言范围及历史面板仍属后续片，不以基础表／历史内核冒充交付。
