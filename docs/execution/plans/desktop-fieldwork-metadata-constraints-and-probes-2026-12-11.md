---
title: 1d-6a／f 精确约束与隔离事务探针方案
doc_type: execution-plan
status: draft
owner: repo
last_reviewed: 2026-12-14
source_of_truth: execution-plan
---

# 1d-6a／f 精确约束与隔离事务探针方案

**范围修订**　[ADR-0184](../../adr/0184-manuscript-creation-time-and-asset-capture.md) 生效后，本文采集动作、范围、地点、时区校验及历史仅适用于资料。原双宿主 SQL、触发器和探针保留作历史对照，不是新方案的实施脚本。

**2026-12-13** 恢复 a1／f1 联合设计，暂不实施。下文 12 月 11 日的运行与授权记录保留为历史，三平台结果以 §13.1 为准。

本页保留原两步设计与探针记录。并片后的 a2a、a2b、a2c 增量和冻结边界以[分片合同](../specs/desktop-fieldwork-metadata-model/design.md#83-每次冻结的退出条件)为准。

本页是 [a 数据设计](../specs/desktop-fieldwork-metadata-model/design.md)／[f 面板设计](../specs/desktop-fieldwork-metadata-panels/design.md)的详细技术附件，不另排产品队列。新增数据按主路线图 a1／a2 分别冻结，f1／f2 无 DDL 不升版本；a 本身未引入 b 的编号字段，编号完整性只在 b 对应格式实施后生效，不能把 a 的正常新项目误报为缺号旧项目。a1 技术决定现已接受为 ADR-0178；生产格式记录及完整 schema 摘要未改，a2 未冻结。用户当前授权补设计和探针方案，用户后续已批准仅 a1 隔离探针：已运行下述子集并清理临时原型，见 §9；产品代码、正式测试及精稿未改。

本页保存准确 DDL、约束责任和探针预期的单一文本；规格只链接，不复制另一份 SQL。P0 探针实施须先审阅本方案；探针通过只证明所覆盖的设计假设，不能替代生产入口、完整 SessionEdit 接线或 Electron 验收。字段与角色等产品选择沿综合研究已确认项，不新增语言设置、共享采集实体或通用属性平台。

## 已确认的两步交付边界

用户已选 A：第一步 a1／f1 仅交单项标题、说明、采集日期／时刻／时区、地点／坐标及对应面板；保留现有语言／自定义字段原子保存，复用并扩展现有单项回执与历史载荷，不引入 fieldworkBatch。第二步 a2／f2 再交参与者／角色、体裁／关键词、敏感类别集合、词项维护、草稿新人物／词项、同类批量编辑及整批撤销。顺序 a1→f1→a2→f2，每步数据与入口联合验收；各自新增数据的交换／备份／完整性随当步交付。

下文集合、批量、五表全量 DDL 和新历史类型属于第二步或累计合同，不是第一步开工清单。两步 DDL 子集、接口边界及探针分配见 §3.1／§7.3.1，a1 子集证据见 §9，剩余校验与集成仍待补齐；不得将完整提案直接作为 a1 实施规格。P11 已由用户确认 A：保留已提交数据与回执，接受进程中断后该步可能无法撤销；不新增持久撤销日志。用户已批准 a1 隔离探针，执行记录见 §9；后续 a2a、[a2b](../specs/desktop-fieldwork-metadata-model/design.md#20-a2b-冻结前复审) 和 [a2c](../specs/desktop-fieldwork-metadata-model/design.md#22-a2c-冻结前复审) 技术设计均已接受，生产格式未冻结，未批准 UI 探针及产品实施。

## 1. 本轮源码证据与需要适配的边界

- [operationContract.ts](../../../src/db/desktop/operationContract.ts)的 configuredName 当前 trim／NFC 并保留多语键；新标题不能复用它改写原文。只替换项目／文稿标题校验，语言／正字法／层名称仍按原合同。
- 标题消费者清单：桌面 useDesktopMetadataController 的读键／保存转换、desktopDashboardDisplay.dashboardTitle、项目／稿件创建与 foreignImport、metadataSnapshot 读回／历史重放及交换完整性都须适配单文本。旧网页 pickTextTitle（homeTranscriptionRecordProgress→projectOverview／projectRoster）和 pickProjectTitle（useImportExport.archiveHandlers）属于旧路径，不全局改变其多语合同；若桌面复用它们，先在桌面适配层显式读 und 原文，不让 locale／trim 改显示。此清单是已核查入口，正式实现还须搜索所有 title_json／title 消费者防漏。
- [metadataSnapshot.ts](../../../src/db/desktop/metadataSnapshot.ts)写标题／语言／custom values 并递增 revision；[projectMetadata.ts](../../../src/db/desktop/projectMetadata.ts)可返回多对象 undo 载荷，但公共更新仅单项。新增批量入口不能串调各自带回执和历史的 public patch。
- [desktopCall.ts](../../../src/db/desktop/desktopCall.ts)统一包 withHistoryTransaction；[editReceipts.ts](../../../src/db/desktop/editReceipts.ts)在同事务保存 digest／结果；[sessionHistory.ts](../../../src/db/desktop/sessionHistory.ts)在 SQL 提交后发布候选历史。
- [sessionEdit.ts](../../../src/db/desktop/sessionEdit.ts)和 [projectAssetHistory.ts](../../../src/db/desktop/projectAssetHistory.ts)对具体 edit.kind 分派重放／retarget／file hold；新 kind 必须逐处接入，既有 metadata union 不支持直接塞入资产快照。
- [projectExchange.ts](../../../src/db/desktop/projectExchange.ts)的 keepRow 对未识别新表默认保留全部，必须为五张新表显式过滤；installPackage 目前只装入空目录，没有“合并入活动项目”的现成入口。不能将新目录包读回当作活动项目合并验收。
- 当前单稿包还保留项目级 speakers、lexemes 及既有词典关联闭包；本片不冒充整包最小披露工程。新增采集表按实际保留宿主过滤，不扩展无关字段；既有人物池的交换范围与后续馆方公开输出分开，不在本片静默改变。

技术依据：[SQLite CHECK](https://www.sqlite.org/lang_createtable.html#check_constraints)允许 NULL 结果且不支持子查询，[复合 FK](https://www.sqlite.org/foreignkeys.html#fk_composite)需匹配父唯一键，[ABORT](https://www.sqlite.org/conflict.html)只回退语句而非整个外层事务；因此所有失败必须向外抛，不能捕获后继续提交。本文不引新库，使用现有 SQLite／better-sqlite3／Vitest 的已用能力。

## 2. 数据表达与准确输入约束

约束层：C=主进程输入校验；D=列／FK／触发器；I=打开、包读入／导出前以及写后同源业务完整性检查。renderer 仅给即时反馈，不是可信边界。所有公开入口必须经过 C；包和磁盘数据必须经过 I，不能认为 CHECK 在读取时会自动验证。

| 项目 | 精确规则 | 层与错误代号（拟定） |
| --- | --- | --- |
| 主体 | kind 为 project／manuscript／asset；id、operationId、draftId 为非空白且无 NUL 的字符串，不限制为 UUID，以兼容现有受支持格式内的合法 ID；不同命名空间分别比较，ID 映射用 Map／显式 own-key，不把 __proto__ 等字符串当对象原型属性 | C/I，INVALID_TARGET／INVALID_ID |
| 标题 | JS 字符串、无 NUL、trim 后非空，保存原字符串，不 trim／NFC 改正文；项目／稿件编码严格 `{"und":原文}` 一个键，资料沿 display_name。说明可 null；空／纯空白说明归 null，非空说明原样保留且允许换行 | C/D/I，INVALID_TITLE／INVALID_TEXT；SQL 只拦其可表达的空值／类型，Unicode 空白由 C/I 判定 |
| 修订 | expectedRevision 为 0..MAX_SAFE_INTEGER 整数；项目 expectedGeneration 必须 null，稿件／资料为安全非负整数。选中主体任一过期整批拒绝；实际变更对象修订严格单调递增，可因多条关联变更跳号；达到上限且需递增时整批拒绝 | C/D/I，REVISION_CONFLICT／LIFECYCLE_CONFLICT／REVISION_EXHAUSTED |
| 可写范围 | project 仅单项。每批只含同一项目的 manuscript 或只含 asset，按该类型校验自有字段。来源投影、物理路径、编号、全局人物字段和授权不可批量写入 | C，FIELD_NOT_EDITABLE |
| 日期 | 四位公元年 0001..9999；year YYYY、month YYYY-MM、day YYYY-MM-DD，精度必须匹配且公历有效（含闰年），不填造日月、不取 mtime／导入日期 | C/I，INVALID_CAPTURE_DATE |
| 时刻 | null 或 HH／HH:mm／HH:mm:ss，小时 00..23、分秒 00..59，保留小时／分钟／秒精度，不补分秒；不提供闰秒／24:00 简写的时间戳解析，此处是可空民用钟表描述 | C/I，INVALID_CAPTURE_TIME |
| 时区 | null、可识别 IANA 标识，或明确 ±HH:mm 偏移（小时 00..23，分钟 00..59）；+00:00 是已知 UTC，-00:00 不当作 UTC，界面选未知存 null。输入 IANA 以桌面可识别集合校验；跨平台读到尚不可识别但语法完整的已存 ID，保留并标不可解析，不猜测／改写／因运行时时区库漂移毁数据 | C/I，INVALID_TIME_ZONE；当前不可解析是能力状态，不是自动转换许可 |
| 日期范围 | start 必有对象，end 可 null；date／time 各自可 null。end=null 表单点记录，end 对象允许端点部分未知；可推断的最晚 end 仍早于最早 start 才拒绝，不用假日期判倒置。仅钟表时间无日期时不猜跨日，也不求时长 | C/I，CAPTURE_RANGE_REVERSED；不确定范围可保存并显示精度限制 |
| 地点 | description 文本和坐标独立可空；WGS84 十进制度、纬 -90..90、经 -180..180，坐标必须成对、为有限数。0/0 是有效坐标，不表示未知，不从小数位推断准确度；语言地理分布列不能当采集地点真源 | C/D/I，INVALID_LOCATION |
| 词项 | genre／keyword／role 分命名空间；label 非空白、无 NUL，name_key=`label.trim().normalize('NFC')`，区分大小写，唯一(kind,name_key)。label 原样显示；新建同 key 复用同一身份，改名撞 key 拒绝，不隐式合并。身份／kind／is_builtin 不可变，预置只是一次初始化来源 | C/D/I，TERM_NAME_CONFLICT／TERM_KIND_MISMATCH |
| 集合 | 按稳定 ID 去重。genre／keyword 仅可连相应 kind；participants 按 speakerId 去重，角色必须 role。空角色是合法零行，不制造名为“角色未注明”的词项 | C/D/I，INVALID_TERM_REFERENCE／INVALID_PERSON_REFERENCE |
| 敏感类别 | 资料专有，无序去重集合，取值仅 consent／identity／confidential-agreement；用户显式设置；文稿记录该集合必须为空，不从许可、文件名、化名或参与关系推断 | C/D/I，INVALID_SENSITIVE_CATEGORY |
| 未知键 | 请求、动作、JSON 值的额外键全部拒绝。capture JSON 按固定序列化器输出，禁止重复键／非规范对象混入包；不接受默认显示语言、translations 或 source 写入键 | C/I，UNSUPPORTED_FIELD／NONCANONICAL_CAPTURE |

capture_period_json 的值形状固定为 `{start:{date:null|{value,precision},time:null|string},end:null|同start,estimated:boolean,timeZone:null|string}`，精度枚举 year／month／day，键顺序固定如上。非空值先验证类型及已知键，再按固定序列化器输出；I 要求该序列化与原串完全一致，可拒绝重复键／多余空白等非规范内部载荷，不靠 JSON.parse 静默取最后一键。仅单点、全部未知、estimated=false 且 zone=null 时规范存 SQL NULL；显式未知范围不强行压成单点。sensitive 集合固定按上述枚举顺序序列化。

范围比较只计算临时“可能最早／最晚”公历日／时刻界，不把界限写回用户值。仅小时覆盖该小时、无秒覆盖该分钟，各自保留不确定区间；未知时刻覆盖整日，年／月覆盖其实际日数，已知 start 最早大于 end 最晚才确定倒置。没有共同日期依据时不比仅钟表时间；保留当地时间、不推算 UTC，所以夏令时重叠不会被强行解析成一个瞬间。

## 3. 原双宿主 DDL（历史对照）

以下增量对隔离合成基线表达；正式生产新格式应整合到原 CREATE TABLE／trigger，不对旧用户库运行 ALTER。a1 子集已隔离执行，完整五表尚未执行，均未冻结。基础列 CHECK 保留；两个旧 project_title_nonempty 触发器由下述同名更强合同替换，不叠加两套项目标题触发器；新字段／辅助关系的更强业务校验见 §2／§4。

```sql
ALTER TABLE project ADD COLUMN description TEXT
  CHECK (description IS NULL OR (typeof(description)='text' AND length(description)>0 AND instr(description,char(0))=0));
ALTER TABLE manuscripts ADD COLUMN description TEXT
  CHECK (description IS NULL OR (typeof(description)='text' AND length(description)>0 AND instr(description,char(0))=0));
CREATE TABLE fieldwork_metadata (
  id TEXT PRIMARY KEY NOT NULL CHECK (typeof(id)='text' AND length(trim(id))>0 AND instr(id,char(0))=0),
  manuscript_id TEXT UNIQUE REFERENCES manuscripts(id) CHECK (manuscript_id IS NULL OR (length(trim(manuscript_id))>0 AND instr(manuscript_id,char(0))=0)),
  asset_id TEXT UNIQUE REFERENCES project_assets(id) CHECK (asset_id IS NULL OR (length(trim(asset_id))>0 AND instr(asset_id,char(0))=0)),
  capture_period_json TEXT CHECK (capture_period_json IS NULL OR
    CASE WHEN json_valid(capture_period_json) THEN json_type(capture_period_json)='object' ELSE 0 END),
  location_text TEXT CHECK (location_text IS NULL OR
    (typeof(location_text)='text' AND length(location_text)>0 AND instr(location_text,char(0))=0)),
  latitude REAL CHECK (latitude IS NULL OR (typeof(latitude) IN ('integer','real') AND latitude BETWEEN -90 AND 90)),
  longitude REAL CHECK (longitude IS NULL OR (typeof(longitude) IN ('integer','real') AND longitude BETWEEN -180 AND 180)),
  sensitive_categories_json TEXT NOT NULL DEFAULT '[]' CHECK (
    CASE WHEN json_valid(sensitive_categories_json) THEN json_type(sensitive_categories_json)='array' ELSE 0 END),
  CHECK ((manuscript_id IS NOT NULL)+(asset_id IS NOT NULL)=1),
  CHECK ((latitude IS NULL)=(longitude IS NULL)),
  CHECK (asset_id IS NOT NULL OR json_array_length(sensitive_categories_json)=0)
);
CREATE TABLE fieldwork_terms (
  id TEXT PRIMARY KEY NOT NULL CHECK (typeof(id)='text' AND length(trim(id))>0 AND instr(id,char(0))=0),
  kind TEXT NOT NULL CHECK (kind IN ('genre','keyword','role')),
  label TEXT NOT NULL CHECK (typeof(label)='text' AND length(trim(label))>0 AND instr(label,char(0))=0),
  name_key TEXT NOT NULL CHECK (typeof(name_key)='text' AND length(name_key)>0 AND instr(name_key,char(0))=0),
  is_builtin INTEGER NOT NULL DEFAULT 0 CHECK (typeof(is_builtin)='integer' AND is_builtin IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (typeof(revision)='integer' AND revision BETWEEN 0 AND 9007199254740991),
  UNIQUE(kind,name_key), UNIQUE(id,kind), CHECK (is_builtin=0 OR kind='role')
);
CREATE TABLE fieldwork_term_links (
  metadata_id TEXT NOT NULL REFERENCES fieldwork_metadata(id),
  term_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('genre','keyword')),
  PRIMARY KEY(metadata_id,term_id),
  FOREIGN KEY(term_id,kind) REFERENCES fieldwork_terms(id,kind)
);
CREATE INDEX fieldwork_term_links_reverse ON fieldwork_term_links(term_id,metadata_id);
CREATE TABLE fieldwork_participants (
  metadata_id TEXT NOT NULL REFERENCES fieldwork_metadata(id),
  speaker_id TEXT NOT NULL REFERENCES speakers(id) CHECK (length(trim(speaker_id))>0 AND instr(speaker_id,char(0))=0),
  PRIMARY KEY(metadata_id,speaker_id)
);
CREATE INDEX fieldwork_participants_reverse ON fieldwork_participants(speaker_id,metadata_id);
CREATE TABLE fieldwork_participant_roles (
  metadata_id TEXT NOT NULL, speaker_id TEXT NOT NULL, role_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'role' CHECK (kind='role'),
  PRIMARY KEY(metadata_id,speaker_id,role_id),
  FOREIGN KEY(metadata_id,speaker_id) REFERENCES fieldwork_participants(metadata_id,speaker_id),
  FOREIGN KEY(role_id,kind) REFERENCES fieldwork_terms(id,kind)
);
CREATE INDEX fieldwork_participant_roles_reverse ON fieldwork_participant_roles(role_id,metadata_id,speaker_id);
CREATE TRIGGER fieldwork_owner_immutable
BEFORE UPDATE OF id,manuscript_id,asset_id ON fieldwork_metadata
WHEN NEW.id IS NOT OLD.id OR NEW.manuscript_id IS NOT OLD.manuscript_id OR NEW.asset_id IS NOT OLD.asset_id
BEGIN SELECT RAISE(ABORT,'fieldwork owner is immutable'); END;
CREATE TRIGGER fieldwork_term_identity_immutable
BEFORE UPDATE OF id,kind,is_builtin ON fieldwork_terms
WHEN NEW.id IS NOT OLD.id OR NEW.kind IS NOT OLD.kind OR NEW.is_builtin IS NOT OLD.is_builtin
BEGIN SELECT RAISE(ABORT,'fieldwork term identity is immutable'); END;
CREATE TRIGGER fieldwork_categories_insert
BEFORE INSERT ON fieldwork_metadata
BEGIN
  SELECT RAISE(ABORT,'fieldwork categories are invalid') WHERE
    CASE WHEN json_valid(NEW.sensitive_categories_json) THEN json_type(NEW.sensitive_categories_json)<>'array' ELSE 1 END;
  SELECT RAISE(ABORT,'fieldwork category is invalid') WHERE EXISTS (
    SELECT 1 FROM json_each(NEW.sensitive_categories_json)
    WHERE type<>'text' OR value NOT IN ('consent','identity','confidential-agreement'));
  SELECT RAISE(ABORT,'fieldwork category is duplicated') WHERE EXISTS (
    SELECT value FROM json_each(NEW.sensitive_categories_json) GROUP BY value HAVING count(*)>1);
END;
CREATE TRIGGER fieldwork_categories_update
BEFORE UPDATE OF sensitive_categories_json ON fieldwork_metadata
BEGIN
  SELECT RAISE(ABORT,'fieldwork categories are invalid') WHERE
    CASE WHEN json_valid(NEW.sensitive_categories_json) THEN json_type(NEW.sensitive_categories_json)<>'array' ELSE 1 END;
  SELECT RAISE(ABORT,'fieldwork category is invalid') WHERE EXISTS (
    SELECT 1 FROM json_each(NEW.sensitive_categories_json)
    WHERE type<>'text' OR value NOT IN ('consent','identity','confidential-agreement'));
  SELECT RAISE(ABORT,'fieldwork category is duplicated') WHERE EXISTS (
    SELECT value FROM json_each(NEW.sensitive_categories_json) GROUP BY value HAVING count(*)>1);
END;
DROP TRIGGER project_title_nonempty_insert;
DROP TRIGGER project_title_nonempty_update;
CREATE TRIGGER project_title_nonempty_insert BEFORE INSERT ON project
BEGIN
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    CASE WHEN json_valid(NEW.title_json) THEN json_type(NEW.title_json)<>'object' ELSE 1 END;
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    (SELECT count(*) FROM json_each(NEW.title_json))<>1 OR
    json_type(NEW.title_json,'$.und') IS NOT 'text' OR length(trim(json_extract(NEW.title_json,'$.und')))=0 OR
    instr(json_extract(NEW.title_json,'$.und'),char(0))>0;
END;
CREATE TRIGGER project_title_nonempty_update BEFORE UPDATE OF title_json ON project
BEGIN
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    CASE WHEN json_valid(NEW.title_json) THEN json_type(NEW.title_json)<>'object' ELSE 1 END;
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    (SELECT count(*) FROM json_each(NEW.title_json))<>1 OR
    json_type(NEW.title_json,'$.und') IS NOT 'text' OR length(trim(json_extract(NEW.title_json,'$.und')))=0 OR
    instr(json_extract(NEW.title_json,'$.und'),char(0))>0;
END;
CREATE TRIGGER fieldwork_manuscript_title_insert BEFORE INSERT ON manuscripts
BEGIN
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    CASE WHEN json_valid(NEW.title_json) THEN json_type(NEW.title_json)<>'object' ELSE 1 END;
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    (SELECT count(*) FROM json_each(NEW.title_json))<>1 OR
    json_type(NEW.title_json,'$.und') IS NOT 'text' OR length(trim(json_extract(NEW.title_json,'$.und')))=0 OR
    instr(json_extract(NEW.title_json,'$.und'),char(0))>0;
END;
CREATE TRIGGER fieldwork_manuscript_title_update BEFORE UPDATE OF title_json ON manuscripts
BEGIN
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    CASE WHEN json_valid(NEW.title_json) THEN json_type(NEW.title_json)<>'object' ELSE 1 END;
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    (SELECT count(*) FROM json_each(NEW.title_json))<>1 OR
    json_type(NEW.title_json,'$.und') IS NOT 'text' OR length(trim(json_extract(NEW.title_json,'$.und')))=0 OR
    instr(json_extract(NEW.title_json,'$.und'),char(0))>0;
END;
```

五张新表的全部 FK 子列非空；互斥宿主的两个可空 FK 必有一个有效值。复合 FK 的父 `(id,kind)` 唯一，不能省略；反向索引用于词项／人物消费者检查。PRAGMA foreign_keys=ON 必须在连接建立时设置并核实，事务内临时切换不当作保护。本片不引 STRICT 表或 CASCADE，不改旧表物理文件路径。

SQLite 列亲和性可能将数字转为文本、驱动也可能把 NaN 绑定为 NULL；D/I 无法追溯原输入类型，C 必须在绑定前拒绝错误类型和非有限数，探针须区分输入负例与存储负例。

SQL 仅约束其能可靠表达的结构，不试图在 CHECK 中写子查询或依赖自定义 Unicode／IANA 函数。完整捕获 JSON、NFC key、Unicode 空白、未识别时区能力状态由同一验证器在 C/I 负责；包完整性即使 D 层曾被绕过也逐行核查，不通过改 SQL 开关自动修坏数据。


### 3.1 两步格式增量与读写入口

a1 增加项目和文稿说明，保留文稿 description 回收态守卫及标题约束。fieldwork_metadata 采集行仅以资料为宿主，修订、历史、回收和单稿包过滤随资料，不创建文稿采集行。原 §9.4／§9.5 不直接执行。a2 的文稿参与者、体裁和关键词不依赖采集值；集合关联的宿主约束另审。

a1 使用现有单项 projectMetadata.updateMetadata／assets.patch 外层回执与历史，扩展纯写助手和各自 before／after 快照，捕获采集字段；不提前开放 updateMany、newPeople、newTerms 或词项管理。旧入口与新面板都走同一主进程校验；a1 的历史 fingerprint／重放／包过滤同片识别新标量，不能因复用 kind 漏保存它们。f1 提供单项编辑及当前来源只读展示，隐藏第二步未交付控件。a2 才开放 §5 的批量协议和 fieldworkBatch；f2 接集合、管理与批量面板。新增采集行身份也进入历史快照，重建沿现有单调修订规则，不因 undo 重置 revision。

### 3.2 数据库修订兜底（两步均须验证）

选择辅助表 AFTER 触发器递增宿主 metadata_revision，复用现有整数上限 CHECK；不新增计数表或只凭完整性扫描猜测历史变化。修订号为不透明并发令牌，不承诺每次保存恰好 +1。辅助表每次实际行变化都可递增，事务最终读回的 revision 写入回执／历史；中间值不返回 UI。发生上限溢出时异常必须向外抛，整个业务事务回滚，不能部分保留集合。

以下是待由隔离探针展开的精确触发器规则；生成的完整 SQL 必须留在探针报告中审阅，不认为这段规则已经执行：

| 表／事件 | WHEN 与宿主解析 | 动作 |
| --- | --- | --- |
| metadata INSERT／DELETE | NEW／OLD 的 manuscript_id 或 asset_id | 对存在的宿主 revision=revision+1 |
| metadata UPDATE | capture_period_json、location_text、latitude、longitude 任一 NEW IS NOT OLD；a2 加 sensitive_categories_json | 对原宿主 revision=revision+1；owner_immutable 禁止换宿主 |
| term_links、participants、participant_roles INSERT／DELETE | NEW／OLD.metadata_id→metadata→宿主 | 对宿主 revision=revision+1 |
| 三种关联表 UPDATE | 任一键列 NEW IS NOT OLD | 对 OLD、NEW.metadata_id 对应宿主按稳定身份去重，各递增一次；同宿主只一次 |

宿主更新 SQL 固定按实际 FK 选择 manuscripts 或 project_assets，不接受调用方表名；不更新 metadata 自身，避免递归链。词项 label／人物化名只改变显示，不触发宿主修订。无变化 UPDATE 不递增；集合写助手先求差集，不以删除重插整组伪造变化。SQL 事务内所有前置 expectedRevision／generation 检查先于任何写入；同事务自己引发的后续增号不当成外部冲突。

关键负例：绕过纯写助手直接修改每张辅助表，再用旧 expectedRevision 从真实旧单项入口提交，必须冲突且零覆盖；直接辅助变更与主字段一起回滚后 revision 恢复。清除先删关联再删 metadata 再删宿主，期间可能多次增号；上限阻断也必须原子失败。a1 三个触发器已按 §9 验证；a2b 隔离验证已覆盖词项链接、人物名单与角色的部分修订及冲突场景，完整关联表触发器矩阵仍待验证，正式生产 DDL 仍为提案。

## 4. 完整性与生命周期：入口责任矩阵

| 路径 | 必须调用／校验 | 不允许的替代 |
| --- | --- | --- |
| 创建项目／稿件／资料及 foreignImport | 标题单文本适配、当前宿主空元数据语义；仅项目初始化时填角色预置（在 createConfiguredProject 的新身份创建事务，不是 openProject／installPackage）。人物身份复用现有表，重名不合并 | 继续用 configuredName 改标题原文；每次 open 重置角色 |
| 全部更新入口，含旧 metadata.update／assets.patch | 新纯写入核心统一字段校验和 revision；旧 public 操作保留原回执／历史方式，新批量不调用其 public wrapper | 只有新弹窗校验；旧 API 仍可写多键标题／坏字段 |
| 项目／稿件语言与自定义字段保存 | 项目独立页／文稿弹窗各自一个保存动作保持原子；用已提取的 editMetadataBatch／snapshot 纯写助手适配新说明，批量核心只登记一个外层 frame；宿主 revision 同事务单调递增，读回最终值 | 标题说明与语言／custom 分两次 RPC 独立提交；通过新入口绕过语言在用保护 |
| 打开／reopen、包完整性检查、导出前 | 同一 fieldwork 验证器读五表、父标题／说明、FK、规范 JSON 与 key；检查新关联人物／词项存在，文稿敏感集为空 | 只跑 PRAGMA integrity_check 或只查 json_valid |
| metadata 自有值变化 | 使宿主 revision／updated_at 在原事务增加，集合变化也算；metadata 行的有无本身不作用户内容差异 | 改辅助表不触碰宿主 revision，致旧面板覆盖 |
| 原人物名／化名或词项 label 变化 | 影响显示但不写宿主采集事实；UI 按人物／term revision 刷新显示，fieldworkBatch 指纹只比身份和自有值。对新建身份的撤销另核其最新字段修订 | 把渲染后的化名／标签纳入宿主快照，或把改名当成参与者变更 |
| 软删／恢复 | 保留 metadata 与集合，以宿主 lifecycleGeneration 阻止旧草稿；恢复不预置新词项 | 因软删清采集数据或恢复时补回已删角色 |
| 永久清除宿主 | 先删 roles→participants／term_links→metadata，再走既有宿主清理；新字段持有纳入 shared frame／purge kind 扫描 | CASCADE 跨去重文件清除；丢掉新历史引用后强行 purge |
| 删除词项／人物 | DB 当前引用（含回收态）加有效会话历史持有检查；有引用列使用位置。词项无引用后删除，人物沿已有删除合同及 FK 保护 | 只数活动列表；为通过 FK 静默清引用或清历史 |

## 5. 业务接口与动作的精确协议

### 5.1 读取

候选 `fieldwork.readMany({kind,ids})` 每次指定一个对象类型，一次短读事务返回：each target 的 `own`、`revision`、`generation`（project 为 null）、自有引用 ID、渲染用人物／词项摘要与其 revisions；文稿额外 `source:{assetId,revision,displayName}|null` （只读名称，不包含采集事实）；每次读取对选中行执行值验证，未识别已存时区不用于计算。来源是当前 assetId 的只读投影，不是 own 的默认值；页面只读刷新不能覆盖编辑草稿。

### 5.2 保存

候选 `fieldwork.updateMany({operationId,kind,targets,patch,newTerms,newPeople,expectedTermRevisions,extensions?})`。kind 指定本次唯一对象类型。targets 唯一且排序固定，数量至少 1；每项带 id、expectedRevision、expectedGeneration。`extensions` 仅单项 project／manuscript 可用，严格复用已有语言、变体改名和 custom values 输入型（排除重复 title），仍核消费者；批量禁用。返回 `changedTargets`、各目标提交时 revision、`draftId→persistedId` 映射、`frameId|null` 和已提交摘要，不返回绝对磁盘路径。

| 字段动作 | 值规则与结果 |
| --- | --- |
| 缺省／keep | 不修改；不将空框／多个值转换为 clear，不触碰未选择字段 |
| set | 标量的完整字段值；coordinates 是 `{latitude,longitude}` 一起设／清，capturePeriod 的日期／时刻／时区按下文子字段动作应用到各目标当前值，再整组校验，不能拿一份模板覆盖所有目标未修改的时间信息 |
| clear | title 禁止；可空标量存 null，集合清为零关联／[]。不创建无意义空 metadata 行 |
| add | genre／keyword IDs 去重并集；participants `[{speakerRef,roleRefs}]` 按人物去重，角色并集；已有人物未指定角色保持旧值，新人物角色可空 |
| remove | genre／keyword ID 差集；participants 是移除指定人物及该宿主角色关联，不删全局人物或其他材料关系；不存在项 no-op |
| replace | 完整替换该集合；participants 保留提供的人物及其准确角色集，未提供的关联移除。先验证完整集合，再写，绝不先删后遇错提交 |

引用值精确形状为 `Ref={id:string}|{draftId:string}`，必须恰有一个键；participant add/replace 的项为 `{speakerRef:Ref,roleRefs?:Ref[]}`。add 缺 roleRefs 表保持已有人物角色／新关联零角色；replace 必须显式 roleRefs（[] 为清角色），重复 speakerRef 合并角色集合而非最后值覆盖。remove 只接已存 ID，不将字符串内容或姓名当身份。UI 组装请求前清理不再被任何动作引用的新草稿，C 仍拒绝蓄意多带的未引用身份。

复合采集 API 不做一份 capture JSON 的整批覆盖。`patch.capturePeriod` 内允许 `startDate/endDate/startTime/endTime/timeZone/estimated/range`，各子项缺省 keep、可 set／clear；日期 set 是 `{value,precision}`，时刻及 zone set 用各自合法字符串，estimated set 为 boolean、clear 为 false；range 是明确 boolean，仅其 false 表示结束端不存在。清日期保留时刻／zone，清时刻保留日期；逐目标先合成最终值再作范围／格式校验，未知／空只按已选字段改变。

range=false 只在结束日期／时刻本已为空或本请求显式清空时合法，不能隐式删掉仍有值的结束信息；设置非空 endDate/endTime 时必须最终 range=true（UI 在用户建立结束端时明确带该动作）。range=true 可表示结束日期／时刻都未知；整组清空由 UI 明示摘要并发送全子字段清空＋range=false，不以清某一个框代替清组。因同批对象旧值不同而有一项不合法，整批冲突／校验失败，原草稿保留。

每字段只接受一个动作；想同时追加和移除可在客户端由基线形成 replace，expectedRevision 保护，协议不引入有顺序的任意动作脚本。当前没有另立“单独批量改某人角色”的 API；单项编辑可提交完整 participants replace，已确认的批量 add 角色并集不被暗改为替换。

newTerms 为 `{draftId,kind,label}`，newPeople 为 `{draftId,name,pseudonym?,fieldValues,definitionRevisions}`，仅当前保存目标的 patch 引用者才可带入，未引用草稿拒绝。人物只允许姓名／化名及现有人物定义所需 fieldValues／definitionRevisions，不接受全局 role／权限字段；人物姓名不作唯一键。最小新增仍执行 createSpeaker 的 required custom-field 合同，缺必填字段在人物草稿显示并阻止整批保存，不能用新入口绕过。新人物化名在创建纯写入助手同事务写入，不调用带 fieldDelivery／外部诊断投递的 patchSpeaker public wrapper；初始各字段修订读回进同一 batch 结果，后续修改仍走原人物接口。词项同类 key 已存在时将 draftId 映射到既有身份，不插重复；人物草稿不同 ID 即不同人物。角色选择只接受 role，所有 ID／draftRef 判别明确，不把未识别 ID 当成“新建”。

`expectedTermRevisions` 只包含动作提到的既有词项（含 remove 项），要求键集准确，无漏项／多余项；可显示但未修改字段的词项不无端阻断无关保存。参与者保存只使用身份，不凭旧姓名改全局档案；人物身份若被删则拒绝。新建／角色／词项映射全部写进同一回执，重复 operationId 不重分配。

请求对象、extensions 和各动作都用已知键白名单；需要值的 set/add/replace 必须带 value/items，keep/clear 禁带值，remove 禁带草稿身份。纯 JSON 源输入不能以 undefined 作为清空，动作组合或类型不符报 INVALID_PATCH。错误结果为稳定 code＋target(kind/id)＋fieldPath＋可读信息参数，按目标和字段排序，不把 SQL 异常原文作为 UI 文案。

### 5.3 纯写入适配：事务内单调修订与数据库兜底

project／manuscript 的 title、description、语言／custom 及新采集字段先形成最终目标，再由复用／提取的 metadataSnapshot 写助手在同事务写入宿主 revision；辅助表触发器还可继续递增，返回最终读回值；已有 editMetadataBatch 的变体改名／语言消费者守卫保留，不能省略或在第二次 RPC 补写。资料对应纯 apply 信息助手保留现有逻辑文件可用性保护，但不为改说明去重新 hash、播放或重资格；旧 assets.patch 和新 batch 共用校验，只有各自外层登记 receipt／frame。

角色初始化在真正创建项目身份的事务，与项目创建 receipt 一起提交；导入包恢复使用包内实际词项，不调用种子填充。新人物通过创建纯助手完成姓名／化名和 required custom fields，再完整读回，不能串调 patchSpeaker：后者已有 fieldDelivery／诊断投递阶段，不是本批单事务内部写原语。metadata 保存不会发送人物投递／外部诊断消息。

### 5.4 事务与错误

1. 校验纯请求形状并冻结意图，进入现有 withHistoryTransaction；校验 session 的项目身份。
2. 先按 operationId 查既有 receipt。同 digest／项目返回原结果，不能在 revision 已变化时拒绝一个已提交重试；不同 digest 报 OPERATION_ID_CONFLICT。旧 committed 结果不再执行写或生成第二个 history frame。
3. 无回执才查全部宿主 revision／generation／活动态、本批对象类型及可写字段、词项 revision／kind、人物存在、必要自定义定义与语言消费者；先形成 before 快照和拟定 after。任一问题抛出，不能捕获后按项继续。
4. 解析临时身份，同一事务写词项／人物→metadata→participants／term_links→roles，保证每个真正改变宿主的 revision 严格递增（触发器可多次增号）。值相同／add 已有项／remove 不存在项不算内容变化；若无整体变化且无新身份，仍可记 no-op 回执但 frame=null，不改 updated_at／revision。
5. 写后调用同源验证器并重新读回，形成精确 before／after／identity deltas，登记一个 fieldworkBatch 候选 frame（所有相关 project／manuscript scopes 去重），写原 operationId 的 receipt，提交 SQL；提交失败或回调抛错候选历史不发布。
6. 提交后发布既有 candidate history；发布和 DB 提交之间没有 await。进程在该间隙退出，DB／receipt 已提交而会话历史可丢，重开查回执，不回滚既有 DB 或伪造一份持久撤销栈。
7. UI 以回执确认“是否提交”，再 readMany 取得当前数据；旧回执快照不能盖掉之后另一次修改。明确 failed 才允许处理冲突后生成新提交号；unknown 只能查原号／安全重试冻结请求，不能让被编辑过的草稿复用旧号。

SQLite ABORT 只回退失败语句，所有约束错误须抛到最外 db.transaction；禁止 `OR IGNORE`／`OR REPLACE` 掩盖字段／唯一名失败，禁止在外层事务里 await、调用独立 public patch 登记多 frame，或在 catch 中报告部分成功。busy／锁占用按既有协调错误处理，不切第二个写连接绕过锁。

### 5.5 撤销／重做

fieldworkBatch 保存受影响宿主的 before／after 自有值与关联 ID、单调 expectedRevision／generation、metadata 行身份、newTerms／newPeople 的创建前后及字段修订，不存源录音显示副本／人物化名渲染快照／二进制。修改资料的历史载荷另存 before／after 的 `assetFiles:[{assetId,file:{kind,id}}]` 作为文件持有凭据，仅身份不含磁盘路径；不能靠重放时才查询一个可能已被清除的资料找回文件身份。`frameId` 在所有参与 scope 中一致；scopes 至少含项目和被改稿件；修改资料再纳入 projectAssetUsage 的直接稿件／对齐原源、稿件附件及 unitText／unitAudio 归属稿件，词条／全局来源的影响保持项目 scope，按稳定 ID 去重。要求共享 frame 是各 scope 的当前可操作步骤，任一后改／历史修订冲突整步拒绝。

重放全量检查→显式按依赖顺序改行／关联→单调递增 revision→同事务读回→候选历史换向，任一步故障全回滚。删除本操作创建身份前检查本步预期以外的 DB 引用、人物字段修订及 custom 值／定义引用、词项 revision 和其他有效 frame 持有；有新引用／改名／人物后改则整步阻止。redo 重建原 ID，修订沿该 frame 的 lastRevision／人物各字段 lastRevisions 继续增加，不重置为 0；名称被占整步拒绝。当前 frame 对自身待撤销对象的持有不构成自锁，其他 frame 仍保护。

retarget 仅在成功历史重放后基于内容指纹更新，不能把任意普通后改当成安全旧基线。asset 信息／metadata／fieldworkBatch 三类摘要及 scope retarget 协调适配，不因代码仍能撤销旧 frame 就认为它理解新字段。重放期间同步保护 fileIdsOf、bindAssetHistoryHolds、sessionHeldAssetId／purge 按 kind 检索；不将新增元数据解除既有字节持有。

### 5.6 已确认的独立词项维护／父草稿边界

用户选择 A：共用词项维护独立保存，父信息弹窗保持未保存草稿。维护操作先按已定合同预览影响，明确保存成功后立即生效；父弹窗取消只丢其未提交字段草稿，不回滚已经明确提交的共用词项变更。新词项／人物在父表单内新增仍是该表单草稿，不因进入管理界面变成已保存数据。

1. 打开管理时冻结父表单 target 列表／字段动作／临时身份／滚动与焦点；不调用 updateMany、不更新父宿主 revision。管理的 request／operationId／busy／unknown 与父保存分别持有，防止复用提交号。
2. previewRename 返回 termId、termRevision、候选名称、引用宿主 kind/id 与关联集合的稳定摘要；提交用同基线重检 revision、目标唯一 key 与引用摘要，变化则预览过期，不静默扩大影响。rename 与 delete 各自一事务／一个回执／独立历史步骤，按项目和已知消费者 scope 登记；不把结果塞进父表单待保存 patch。
3. 改名只更新 term label／name_key／revision，不改引用 ID 或父自有字段；返回后刷新显示标签及该操作确认过的 term revision，不覆盖父字段草稿或偷偷刷新其宿主 expectedRevision。其他人造成的词项修订变化仍由正常冲突检查处理，不能借“刷新”把所有 stale 基线当有效。
4. 删除依然重查实际引用、回收态和有效历史持有，有则拒绝。若一个词项只被父未保存草稿选中，数据库允许删除后父草稿不静默删值；保留一个“词项已不存在”的可定位错误，父保存被阻止，用户明确移除／替换才继续。不得偷偷按名字重建相同标签或换 ID。
5. 管理保存失败／冲突保留管理草稿和父草稿；管理结果 unknown 先查其原回执，不能以退出管理当失败、重新执行另一号或混进父保存。管理已有提交时，返回处显示“共用词项已保存”，父摘要只列仍未提交的资料字段动作。
6. 返回恢复父焦点／滚动及草稿；资料已被别的操作修改仍按宿主 revision 冲突处理。父取消不自动 undo 独立管理步骤；如需撤销共用改名，走其独立历史步骤及后改保护。来源资料跳转则沿原未保存离开保护，不因此获得隐式保存许可。

### 5.7 a1 单项生产合同补充（待正式审阅，非已实现 API）

累计 §5.1–5.6 的 updateMany／词项协议属于 a2；a1 不新增泛化批量服务，扩展现有单项入口如下：

| 入口 | a1 请求／读回变更 | 保留的边界 |
| --- | --- | --- |
| project.metadata.get／update | 更新仍用 id／expectedRevision／operationId；patch.title 改为 string，新增 description:string或null；既有 objectLanguages／workingLanguages／newLanguages／newOrthographies／fieldValues／varietyRenames 保留各自合同 | 项目没有采集字段，传 capturePeriod 拒绝；语言／自定义字段一个外层保存 |
| manuscripts.metadata.get／update | 标题、说明、既有语言和 custom，必传 expectedGeneration。读回只读 createdAt 和适用的来源资料标识、名称 | 拒绝写入 createdAt、capturePeriod、locationText、coordinates；复核活动态、修订及生命周期 |
| assets.get／patch | 沿 assetId／assetExpectedRevision／operationId，新增 required assetExpectedGeneration 对比 lifecycle_generation；patch 保留 displayName／description／sourceText／licenseText／accessText，增加 capturePeriod／locationText／coordinates | 保留五个文本字段及 sharingAllowed（0／1，省略不改，禁止由许可或访问文本推断）；保留文件可用性保护，不公开 categories／参与者／词项 |

上述 patch 普通标量缺省 keep、显式 null 清空可空值；title／displayName 禁 null／空白。capturePeriod 子字段显式动作仍按 §5.2；coordinates 一个原子字段。现有客户端／controller、契约校验、所有创建／导入入口和调用方测试必须同片适配，不支持旧 title map 或缺失必需 generation 的过渡请求；内部 title_json／历史 title 容器仍是单 und map，语言／层名称继续其多语合同。

文稿读取 manuscripts.created_at，显示当前来源资料名称，均不进入编辑 patch 或内容指纹。仅资料读取 capturePeriod、locationText、coordinates 及采集行身份。仍按宿主核对 lifecycleGeneration，项目为 null。

主字段与采集字段合成最终目标→值验证／生命周期及修订复检→实质差异判定→同事务写主字段和辅助行→读回触发器全部增号后的最终快照→回执／候选历史。差异为零只允许一个幂等 no-op 回执，不建 metadata 空行、不改 updated_at、不建 frame。description 的规范空值处理在比较前完成，不把空白变体当成实质变化。实际字段变更保留行 ID，清空可保留已存在行；不存在且全空时不建行。

### 5.8 a1 既有历史载荷适配清单

projectMetadata 的 metadata kind 与资产现有 kind 各自扩展，不新增 fieldworkBatch。metadataSnapshot 纳入说明，仅 asset snapshot 纳入采集值；before／after 另记 metadata 行有无及身份以恢复创建前状态。内容指纹不含来源渲染、人物标签或空行存在本身；修改保护仍核宿主最终 revision／lifecycle。首次创建采集行后 undo 可删该行、redo 重建原 ID；已被其他状态占用时整步拒绝，不能覆盖。

writeMetadataSnapshot、资产纯写助手和 replay 必须写新标量及辅助行；replay 校验完再写，所有触发器增号完成后重读最终 revision 写 expectedRevisions／expectedRevision，不以旧值 +1 推算。undo／redo 单调增号，不将 before 的旧计数器写回。候选载荷仅 DB 提交后发布，P11 已接受的进程中断丢失历史边界保持。

retargetMetadataHistory、资产指纹／retarget 与所有引用快照的摘要同步扩展；字段存在但不参与 fingerprint 不能算接线完成。a1 不新增外部人物／词项持有，不改变 fileIdsOf 的身份语义；资产现有文件持有保持。实际新增字段历史的写→undo→redo→冲突拒绝必须实现后从真实入口验，不以本次临时 adapter 代替。

## 6. 完整性与交换的接受／拒绝矩阵（累计合同）

| 输入／场景 | 决定 |
| --- | --- |
| 当前新格式全项目 JYM／JYT | 五表和新说明列齐全，空表也必须在 table set；写后与包读入都执行 I |
| 当前格式单稿 JYT | 显式构造 `metadataIds`（所选稿件＋既有 scope.assetIds）、termLink／participant／role 集合和 termIds；五表 keepRow 各有明确分支，无匹配返回 false；不靠默认 true |
| 单稿 receipt | 同类批量操作的 receipt manuscript_id=null，单稿包不携带，避免包含另一稿结果；全量备份仍保留幂等回执。单稿导入到新目录不是原会话操作重试 |
| 同一字节的两个资料记录 | 分别保留 metadata、类别、词项与人物关联，不按 hash 合并；物理文件仍沿原闭包和去重 |
| 旧 user_version／旧 schema／少表或列 | 拒绝并保护原字节，无补列／无编号／多键标题过渡模式；旧包不是 migrator |
| 坏 FK／错 kind／非规范 JSON／name_key 不符 | I 明确拒绝，不在导入后“修正”并丢失语义；不能只验证 ZIP／DB 结构 |
| 有效但当前时区运行时不识别的已存 IANA ID | 保留原标识和本地时刻，标不可解析；不改时区或猜 UTC；不把运行时名单当永久数据真源 |
| 单稿并入活动项目 | 当前 installPackage 不支持，g／b 的受控合并与身份映射合同另实现；本轮探针只验空目录装入，不伪称活动项目合并已通 |

**a1 专用闭包**：仅新增说明列与 fieldwork_metadata；全量包包含该表（允许空），单稿按所选 manuscriptIds 与现有 scope.assetIds 过滤 metadata，不带无关宿主，terms 等四表不存在。a2 才扩成上表五表闭包；精确 table／column set 必须按各实际格式冻结，不能 a1 就要求尚未交付的表。创建或重开只认可对应版本，不能“补列再读”。

**恢复时修订触发器的冲突**：直接按包内最终 revision 插入宿主，再插关联会增号，revision=MAX_SAFE_INTEGER 的合法包甚至无法装入。本次 §10 以真实 SQL 证实此风险。受控空目录包安装应在不可见的新库构建事务中先将宿主 revision 暂存为 0，装入全部辅助行，最后按已验证 payload 写回原 revision／updated_at，再完整性校验、读回比对后发布目录。这是恢复原快照，不是活动项目编辑；不得给业务 RPC 开放重置修订号，也不得在真实已打开项目关闭触发器。发生任何失败整库安装失败并清理自有新目录，原包不变。

该恢复顺序须同时适配实际 payload 插入拓扑、精确列集和只读源包校验；本次只验证 SQL 模型，不宣称 JYM／JYT 产品链已通过。实现后的包用例必须包含 revision=0／普通值／上限、软删宿主、同字节独立资料和失败回滚；若实际载入器无法安全阶段化，则先退回设计，不静默重设包的计数器或禁用保护。

插入拓扑：project／manuscripts／project_assets、speakers、terms→metadata→participants／term_links→participant_roles；package loader 需维护精确列集及完整性顺序，不能先删 parent 再补 child。单稿不创建目标馆配置、不前移档案输出；当前既有项目级人物池范围见 §1，不承诺删去全部非参与人物。

## 7. 隔离探针方案与授权范围（a1 子集结果见 §9）

### 7.1 隔离范围与证据分层

拟在仓库内临时目录 `.fieldwork-probes/` 编写 `metadata.probe.ts` 和独立 `vitest.probe.config.mts`（执行后均删除，不纳入默认测试）；配置明确 include 该文件，且文件名不匹配默认 test／spec 收集规则，沿已有 Vitest／better-sqlite3／mkdtemp 测试方式，不加依赖。只在系统临时目录创建带本次随机前缀的合成 DB，真实项目路径不作为入参；载入锁定基线 SQL 的副本后应用本页增量，写清 base commit／base schema hash／proposal text hash，不改变生产 user_version／freeze record。路径校验和清理都只允许创建者拥有的临时根。

- P0-A：DDL／C/I 原型假设。测试专用最小实现验证本提案值规则和 SQL，不接 UI／真实新 RPC，不称“功能已修好”。SQL 未执行前连语法通过也不能宣称。
- P0-B：复用现有真实事务／receipt／候选 history 外壳。SQL 和 edit_receipts 用真实 DB；已有 project＋manuscript 的 metadata shared-frame 验证外壳，不能将未知 fieldworkBatch 强塞既有 union 来假装已接资料批量历史。
- P0-C：新批量历史载荷的原型只能证明设计状态机，不证明 SessionEdit 的 file hold／retarget 全链；这些必须在正式实现后从真实新业务入口另验，报告分栏列“原型／既有外壳／未实现集成”。
- f 的 draft 原型可验证 keep/set/clear、角色并集、迟到响应和 unknown 转移，不能以纯状态测试代替 Pixso 或 Electron。

### 7.2 最小夹具和观测

每个用例独立新库：项目 P，稿件 M1/M2，资料 A1/A2 共享一份合成字节，另有无关 A3；人物 S1（姓名＋化名）、S2；各一 genre／keyword／role，共同角色及空角色参与关系；一个已回收宿主。用固定时钟比较 updated_at，ID 可固定在各用例隔离库但不同身份不复用；禁止读取真实录音或依赖网络。

每次动作前后保存 B：目标与五表按主键排序的逻辑行、宿主 revision／generation／updated_at、receipt 行数和内容、history 各 scope 的 frameId／revision／undo／redo、文件 SHA-256。失败要求逻辑 B 相等、无新身份／回执／frame；不以 SQLite 文件字节相同代替事务回滚验证。另开新连接读回，进程用例再以子进程独立读回；源合成字节始终不变。

### 7.3 探针矩阵

| 编号／层 | 注入／输入 | 必须断言 |
| --- | --- | --- |
| P01 A | 直接 SQL 写零宿主／双宿主、重复宿主／id、错 term kind、缺人物、重复参与者、无参与者的 role；a1 加回收文稿 description／metadata UPDATE 及删后重插 | D 拒绝；每例回到自身 B，FK 检查零悬空 |
| P02 A | ID NUL／空白、浮点修订、越界修订、null 复合子键、文稿敏感类别非空、非法／重复类别 | C/D/I 按责任矩阵拒绝；不是仅测 renderer |
| P03 A | 标题 `{und:原文}`、中英混写／组合字符；多键／空对象／重复 und 键／非文本／空白／NUL；说明换行 | 合法内容不改原文；多语输入不静默取首项；检查 Unicode 空白由 C/I 拦截 |
| P04 A | 1985、1985-06、2000-02-29、1900-02-29、部分未知范围、仅小时／分钟／秒时刻、时刻无日、+00:00／-00:00、DST 重叠 | 真精度保留；坏日期／时区拒绝；不补造日期秒数／电脑时区／UTC；IANA 不可解析能力状态可读回 |
| P05 A | 单边坐标、0/0、±90／±180、Infinity／NaN、纯描述、不同坐标来源 | 成对／有限／范围校验正确，0/0 非未知，不自动地理编码或转换 |
| P06 A/B | 同 key 新词项复用、跨 kind 同字、角色多值／可空、人物同名不同 ID、同字段重复项 | 词项复用与人物不合并的边界正确，角色不会落到 speaker.globalRole，集合去重 |
| P07 B | 同一冻结 update 请求发送两次；第二次在宿主已被另一次写入后发送；同号不同意图 | 仅原一次数据提交及 frame，receipt 原结果可查；不同 digest 拒绝；UI 当前 readback 不被旧 receipt 覆盖 |
| P08 B | 两个请求均拿同旧 revision，顺序到达单写者；预检后才改变目标 revision／generation | 仅先到者提交，后到者整批冲突，不通过开第二个写连接绕锁 |
| P09 A/B | afterNewIdentity、afterFirstHost、afterLinks、afterRevision、beforeReadback／beforeReceipt 人工抛错 | 每个点整批回 B，包括新词项／人物／修订／回执；约束 ABORT 不被误当整个事务已自动回滚 |
| P10 B | SQL 中创建候选历史后故障／提交前故障；真实旧 shared-frame 外壳 | SQL 和候选 history 都回 B，未向 committed history 发布半步；原型不冒充新批量载荷 |
| P11 B/C | afterCommitBeforeReply 丢响应；子进程在已提交、发布候选历史前被终止 | 用户已确认 A：新连接查到 committed receipt 及全部数据；进程中断后该步可能无法撤销。重试不再写、不补造历史、不以丢历史撤销已提交数据 |
| P12 A/C | keep／set／clear，集合 add／remove／replace；同一参与者不同角色批量 add；无变化 | 未选字段不变；角色并集；仅改日期保留每个对象各自时刻和时区；range=false 不暗清 end 值；clear 不残留关联；no-op 不建 metadata／人物／frame，允许单 no-op receipt |
| P13 C→集成后必验 | 一步批量撤销／重做；其中一对象后改；旧 metadata／asset frame 与新 kind 交错 | 全量成功或零部分恢复；shared frame 同 ID；retarget 不吞后改；新 kind 接线缺失必须列未通过 |
| P14 A/C | 新人物／词项被第三份材料引用或改名后尝试撤销创建批次；redo 旧 ID 名称占用 | 整步阻止；无外部引用时恢复前态；重建 revision 持续增，不归零伪通过 |
| P15 A/B | 改名预览后新增引用；零引用但被有效 history 持有；软删宿主仍引用 | 预览凭据过期重查；有引用／持有不能删，不清历史强行成功；用户删预置后 reopen 不补回 |
| P16 A/C | FK 禁止的宿主清除顺序、正确显式清理；回收文稿写入拒绝／允许删除、装入后补删除态；共享字节另一资料仍在用 | 只清该宿主元数据，人物／词项不级联删，共享字节不丢；现有 purge 持有识别新 kind 集成后另验 |
| P17 A | 全量 JYT/JYM、单稿 JYT→新临时目录→关闭／重开；A1/A2 同字节不同采集值 | 五表／说明列保留；单稿仅保留既有宿主范围的新元数据，A3 的新采集信息不泄漏；不靠整包字符串搜索错误判人物池 |
| P18 A | 少新表／少列、坏 key／规范 JSON、旧版包、旧 DB、多键标题包 | 拒绝且源库／源包字节不变，无“补编号”或 silent repair；不把旧包作为 migrator |
| P19 f 原型 | opening 延迟切对象／换源；草稿新身份后取消；同类对象字段值不同；saving 重复点／unknown 后改意图 | 旧响应不覆盖，取消无写入，source 不进 patch，原号冻结，错误保留草稿，无隐式独立确认 |
| P20 f 集成后 | 原弹窗摘要、保存取消固定区、键盘与窄窗／字号、人物化名显示、源跳转；词项维护独立提交／unknown、父取消和选中词项被删后返回 | 独立改名后父草稿不丢、父取消不回滚已提交改名，失效词项不偷偷重建；精稿及实际 Electron 证据，当前原型／文档不能标通过 |

故障点只在将来测试专用原型／适配器或测试夹具注入，现有生产模块并没有这些 hook。本轮不加环境变量、生产故障开关或 mock 成功返回。afterCommit 的子进程用例必须以真实 DB 已提交信号为门，不用 sleep 猜时序；若无法把 helper 的提交与候选发布边界可靠隔离，报告该用例未覆盖，不能把 afterReply 崩溃冒充相同证据。

### 7.3.1 本次拟批准范围与后续归属

本次只申请 a1 隔离验证，不申请完整 P01–P20：P01 的 metadata 宿主／FK子集、P02 的宿主 ID／修订子集、P03–P05、P07–P11 的单项及既有事务外壳、P12 标量／no-op 子集。补测 §3.2 a1 的直接 SQL 变更使旧请求冲突、回滚及上限；只依赖真实 schema 的合成库，不用简化父表替代。P11 若不能隔离真实提交／历史发布边界，明确未覆盖。

a2 保留 P01／P02 其余集合约束、P06、P09 新身份／关联故障、P12 集合动作、P13–P16 和 §3.2 关联表兜底，另行审阅批准。P17／P18 两步各自执行新增数据的包闭包／旧格式拒绝，准备阶段可先验证原型过滤与校验，但真实新增包链路须实现后验证，不能提前勾通过。f1 只取 P19／P20 单项状态与真实交互，f2 再取集合／批量／独立管理部分；本次不申请它们的 UI 原型或精稿制作。

P04 在 Ubuntu／macOS／Windows 上用相同夹具执行并报告运行时 IANA 能力。无远端执行授权时先完成本机隔离验证，三平台记录为待执行；不为取得结果擅自推送或新增生产 CI。用户提供的 SQLite 3.54 简化父表实验仅作为外部审阅证据，不记作本次 P01／P02 通过。

### 7.4 运行、报告与退出

批准方案后才编写探针；拟执行 `npx vitest run --config .fieldwork-probes/vitest.probe.config.mts`，随后仅对实际复用模块跑定向回归，不跑全量桌面套件。新文件未存在前不执行该命令，不把零测试／skip 当通过。原型代码不得并进生产 API 或 user_version；探针全部通过也只进入 ADR 审阅和正式规格定稿。结束后删除整个自有 `.fieldwork-probes/`，不提交临时配置／原型；适合长期保留的业务测试在产品实现时另写入既有测试位置。

报告至少记录 baseline commit／schema SHA-256／proposal SHA-256、Node／SQLite／运行时 IANA 能力、临时根的安全归属、各 P 编号覆盖层、输入和注入点、B 与读回差异、连接／进程范围、实际命令／退出码；不记录真实项目路径或人物。失败保留仅本任务临时夹具供排查，正常清理只清自有根。

批准人是本对话用户；仅明确批准本节 a1 探针范围后才编写。批准消息及范围摘要登记本节，用户本轮回复 A 已明确批准 §7.3.1 的 a1 隔离范围；不扩展到 a2、UI 或产品实施。运行结果追加本页证据小节，逐项列实际命令、基线／提案摘要、结果和未覆盖项；原始日志保存在自有临时根，报告摘录足够复核的输入／输出，避免把临时路径作为唯一证据。无需另外建立发布证据体系。

约束与探针的退出顺序：静态审阅本页→用户批准隔离探针方案→编写并运行 P0-A/B 与明确标注的 C/f 原型→记录未覆盖项及真实负例→正式 ADR／精确 DDL 增量冻结→产品实现后真实入口／批量历史／交换／Electron 验证。它是本片验证门，不另排主路线图；当前没有产品实施授权。

## 8. 产品确认状态与不能冒认的证据

本轮已识别的保存边界已由用户确认 A，具体转移见 §5.6；交付范围已确认拆成 a1／f1 和 a2／f2；P11 已由用户确认 A：数据与回执提交后不因历史缺失而回滚，接受进程中断后该步可能无法撤销，不要求重启恢复撤销栈。若探针或精稿发现新的产品取舍，再逐项提出，不以技术实现暗改已确认规则。

准确约束方案已写到可审阅文本；a1 子集的 SQL／触发器、校验原型及既有事务外壳已按 §9 执行，其余 C/I 全量校验、新 history 集成、三平台差异和 Pixso 精稿仍未验证。本文件不是已接受 ADR，也不是测试报告；本轮隔离与既有回归证据见 §9；文档门禁独立记录，不能替代产品验收。合同获批后长期决定进入 ADR，探针结果留对应任务证据，片完成按 ADR-0051 清理本附件及规格。


## 9. 2026-12-11 a1 隔离执行证据

### 9.1 授权、环境与结果

用户在本对话明确回复 A，批准 §7.3.1 的 a1 隔离探针。真实仓库 schema 上创建合成库，未读真实项目；未改生产 schema／user_version／freeze record／产品 API。最后一轮 **33/33 隔离用例通过**；既有 projectMetadata 34 项、projectAssetOperations 23 项，合计 **57/57 回归通过**。这证明下面的覆盖子集，不将整个 P 编号或开工条件勾通过。

- 基线 commit：`6bf3834cf519617804572dd7c58d644a706427b7`。
- 真实 schema SHA-256：`dffedd82819d41e2531fc47cca9c23d05d20e5bd0980f5a98702ee12c3388016`。
- 执行前规划文本 SHA-256：`5287ebbd568c449fb79341a6e0e55368495ecd9f1ef3b3c0b42d47494ab34af3`；本节追加后的文件摘要会变化。
- a1 实际 SQL SHA-256：`993c69908bddcbffb17979ae840c5f112d09535336cd1565938a17d4ddb1dadb`。
- 临时探针源码 SHA-256：`5607b5078e97925c6c16c859e8fdcb481c6fb26ea940544c5941db27f725b8a9`。
- 环境：macOS arm64，Node v24.11.1，SQLite 3.54.1，Vitest 4.1.12，ICU 77.1；本机时区 Asia/Shanghai。Ubuntu／Windows 未执行。

实际命令及退出结果：

```text
npx vitest run --config .fieldwork-probes/vitest.probe.config.mts
exit 0; Test Files 1 passed; Tests 33 passed
npx vitest run src/db/desktop/projectMetadata.test.ts src/db/desktop/projectAssetOperations.test.ts
exit 0; Test Files 2 passed; Tests 57 passed
```

### 9.2 覆盖范围及可复核观察

| 范围 | 实际输入／入口与观察 | 证据层 |
| --- | --- | --- |
| P01／P02 子集 | 真实 schema／foreign_keys=ON；无宿主、双宿主、悬空 FK、重复宿主、换宿主、空／NUL ID 被拒绝；浮点／负数／超安全整数宿主 revision 被拒绝；a1 中无 terms 表及敏感类别列 | 实际 SQL，失败前后五类逻辑行一致 |
| P03 | 中英混合及组合字符 `  中 e\u0301 文  ` 原样读回；说明换行保留；双键、重复 und、空对象／非文本／空串／NUL 被 SQL 拒绝。全角空格 SQL 接受而原型校验拒绝 | 实际 SQL＋临时纯函数，不是生产校验器 |
| P04 子集 | 1985／1985-06／2000-02-29 和年 0001 有效，1900-02-29／0000／13 月／4 月 31 日无效；HH／HH:mm／HH:mm:ss 不补秒，24 时及闰秒拒绝；部分年／月范围只拒绝可证倒置 | 临时原型，尚非完整 capture 校验器 |
| P04 时区 | null 未知、+00:00 保留、-00:00／+24:00 拒绝；America/New_York 的 DST 重叠本地 01:30 原样保留；未知标识写入拒绝、读取保留并标 unrecognized | 本机 Intl／ICU，三平台待验 |
| P05 | 单边坐标、越界、Infinity 在 SQL 被拒绝；NaN 在原型被拒绝；0/0 和 ±90／±180 原样读回 | 实际 SQL＋临时原型 |
| 修订兜底 | metadata INSERT／UPDATE／DELETE 分别使实际宿主增号；稿件与资料互不误增；无变化 UPDATE 不增。宿主上限时辅助修改失败且逻辑状态不变 | 三个真实触发器 |
| P07／P08 | 真实 withEditReceipt：同号重试在后续修订已变时仍取原结果，同号异意图拒绝；真实 updateMetadata 业务入口遇辅助表后改，报 metadata revision conflict，零覆盖 | 既有真实业务函数；新字段保存本身仍是测试适配器 |
| P09／P10 | 第一宿主后、回执前抛错及实际 receipt INSERT 触发器故障：数据／修订／回执与候选历史回滚；辅助修改后抛错也全回滚 | 真实 withHistoryTransaction／withEditReceipt；候选历史使用 lastManuscript 可观察状态，未冒充新增 frame |
| P11 子集 | 正常提交后模拟丢响应，关闭连接、由独立 Node 子进程只读打开：title_json={und:saved}，receipt count=1；重试 revision 仍为 1。另对测试 DB 实例包装 transaction，在最外层真实提交后立即抛错：候选历史未发布，但新连接查到数据与 committed receipt | 真实提交／回执；异常注入与子进程读回分开，不冒充提交窗口进程强杀 |
| P12 子集 | 无变化 SQL UPDATE 不增修订；日期局部 patch 原型保留原时刻 12:30 及 +08:00 | SQL＋局部意图原型，未验证完整公共协议 |

现有回归另覆盖既有真实 metadata frame／共享历史及资料操作；57 项通过不表示这些旧业务已支持新采集字段。隔离 save 适配器只复用真实事务／回执外壳，不当作新生产 API。未写真实媒体字节，因此不声称验证了共享字节／源文件哈希保护。

### 9.3 未覆盖项与退出结论

- 本轮最初未覆盖 P11 精确窗口强杀；后续 §10 已补子进程 SIGKILL 证据，仍区分测试实例包装与生产接线。
- 本轮最初只覆盖部分 P04／P12；后续 §10 补规范 JSON／动作／无变化原型。新字段进入实际生产校验器、历史快照及重放尚未实现验证，不能把原型通过当成产品支持。
- 三平台 P04、真实新增字段的 JYM／JYT 闭包和旧格式拒绝（P17／P18）、UI／Electron、a2 关系及 fieldworkBatch 均待后续对应阶段。
- 当时 a1 仍待技术审阅；后续 §12 已补回收态负例并接受 ADR，产品开工条件仍未满足。此次无需新增产品决策，也不推送或改 CI。

临时探针配置、源码、生成 SQL 及本轮三个自有合成库目录在证据提取后删除；默认 Vitest 不会留下自动收集的探针。下节保留实际 a1 SQL，便于复核生成结果；累计五表提案不是此次执行内容。

### 9.4 实际执行的 a1 SQL（隔离证据，非正式生产 DDL）

```sql
ALTER TABLE project ADD COLUMN description TEXT
  CHECK (description IS NULL OR (typeof(description)='text' AND length(description)>0 AND instr(description,char(0))=0));
ALTER TABLE manuscripts ADD COLUMN description TEXT
  CHECK (description IS NULL OR (typeof(description)='text' AND length(description)>0 AND instr(description,char(0))=0));
CREATE TABLE fieldwork_metadata (
  id TEXT PRIMARY KEY NOT NULL CHECK (typeof(id)='text' AND length(trim(id))>0 AND instr(id,char(0))=0),
  manuscript_id TEXT UNIQUE REFERENCES manuscripts(id) CHECK (manuscript_id IS NULL OR (length(trim(manuscript_id))>0 AND instr(manuscript_id,char(0))=0)),
  asset_id TEXT UNIQUE REFERENCES project_assets(id) CHECK (asset_id IS NULL OR (length(trim(asset_id))>0 AND instr(asset_id,char(0))=0)),
  capture_period_json TEXT CHECK (capture_period_json IS NULL OR
    CASE WHEN json_valid(capture_period_json) THEN json_type(capture_period_json)='object' ELSE 0 END),
  location_text TEXT CHECK (location_text IS NULL OR
    (typeof(location_text)='text' AND length(location_text)>0 AND instr(location_text,char(0))=0)),
  latitude REAL CHECK (latitude IS NULL OR (typeof(latitude) IN ('integer','real') AND latitude BETWEEN -90 AND 90)),
  longitude REAL CHECK (longitude IS NULL OR (typeof(longitude) IN ('integer','real') AND longitude BETWEEN -180 AND 180)),
  CHECK ((manuscript_id IS NOT NULL)+(asset_id IS NOT NULL)=1),
  CHECK ((latitude IS NULL)=(longitude IS NULL))
);
CREATE TRIGGER fieldwork_owner_immutable
BEFORE UPDATE OF id,manuscript_id,asset_id ON fieldwork_metadata
WHEN NEW.id IS NOT OLD.id OR NEW.manuscript_id IS NOT OLD.manuscript_id OR NEW.asset_id IS NOT OLD.asset_id
BEGIN SELECT RAISE(ABORT,'fieldwork owner is immutable'); END;
DROP TRIGGER project_title_nonempty_insert;
DROP TRIGGER project_title_nonempty_update;
CREATE TRIGGER project_title_nonempty_insert BEFORE INSERT ON project
BEGIN
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    CASE WHEN json_valid(NEW.title_json) THEN json_type(NEW.title_json)<>'object' ELSE 1 END;
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    (SELECT count(*) FROM json_each(NEW.title_json))<>1 OR
    json_type(NEW.title_json,'$.und') IS NOT 'text' OR length(trim(json_extract(NEW.title_json,'$.und')))=0 OR
    instr(json_extract(NEW.title_json,'$.und'),char(0))>0;
END;
CREATE TRIGGER project_title_nonempty_update BEFORE UPDATE OF title_json ON project
BEGIN
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    CASE WHEN json_valid(NEW.title_json) THEN json_type(NEW.title_json)<>'object' ELSE 1 END;
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    (SELECT count(*) FROM json_each(NEW.title_json))<>1 OR
    json_type(NEW.title_json,'$.und') IS NOT 'text' OR length(trim(json_extract(NEW.title_json,'$.und')))=0 OR
    instr(json_extract(NEW.title_json,'$.und'),char(0))>0;
END;
CREATE TRIGGER fieldwork_manuscript_title_insert BEFORE INSERT ON manuscripts
BEGIN
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    CASE WHEN json_valid(NEW.title_json) THEN json_type(NEW.title_json)<>'object' ELSE 1 END;
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    (SELECT count(*) FROM json_each(NEW.title_json))<>1 OR
    json_type(NEW.title_json,'$.und') IS NOT 'text' OR length(trim(json_extract(NEW.title_json,'$.und')))=0 OR
    instr(json_extract(NEW.title_json,'$.und'),char(0))>0;
END;
CREATE TRIGGER fieldwork_manuscript_title_update BEFORE UPDATE OF title_json ON manuscripts
BEGIN
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    CASE WHEN json_valid(NEW.title_json) THEN json_type(NEW.title_json)<>'object' ELSE 1 END;
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    (SELECT count(*) FROM json_each(NEW.title_json))<>1 OR
    json_type(NEW.title_json,'$.und') IS NOT 'text' OR length(trim(json_extract(NEW.title_json,'$.und')))=0 OR
    instr(json_extract(NEW.title_json,'$.und'),char(0))>0;
END;
CREATE TRIGGER fieldwork_revision_insert AFTER INSERT ON fieldwork_metadata BEGIN UPDATE manuscripts SET metadata_revision=metadata_revision+1 WHERE id=NEW.manuscript_id; UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=NEW.asset_id; END;
CREATE TRIGGER fieldwork_revision_delete AFTER DELETE ON fieldwork_metadata BEGIN UPDATE manuscripts SET metadata_revision=metadata_revision+1 WHERE id=OLD.manuscript_id; UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=OLD.asset_id; END;
CREATE TRIGGER fieldwork_revision_update AFTER UPDATE ON fieldwork_metadata
WHEN NEW.capture_period_json IS NOT OLD.capture_period_json OR NEW.location_text IS NOT OLD.location_text OR NEW.latitude IS NOT OLD.latitude OR NEW.longitude IS NOT OLD.longitude
BEGIN UPDATE manuscripts SET metadata_revision=metadata_revision+1 WHERE id=NEW.manuscript_id; UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=NEW.asset_id; END;```

### 9.5 a1 文稿回收态补丁（与 §9.4 合并使用）

§9.4 保留首轮实际执行文本及历史摘要；**当前 a1 隔离候选为 §9.4 SQL＋本节 SQL**，仅运行旧文本不包含回收态防护。正式生产 CREATE TRIGGER 直接整合列与两条新触发器，不对旧用户库执行 DROP／ALTER。全部 FK、修订保护继续生效，不新增 DELETE 拦截。

```sql
DROP TRIGGER manuscripts_reject_update_when_deleted;
CREATE TRIGGER manuscripts_reject_update_when_deleted
BEFORE UPDATE OF title_json, description, asset_id, export_timeline_mode, tier_roles_json, generation
ON manuscripts
WHEN OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;
CREATE TRIGGER fieldwork_metadata_reject_deleted_manuscript_insert
BEFORE INSERT ON fieldwork_metadata
WHEN EXISTS (SELECT 1 FROM manuscripts WHERE id=NEW.manuscript_id AND deleted_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT,'manuscript is deleted'); END;
CREATE TRIGGER fieldwork_metadata_reject_deleted_manuscript_update
BEFORE UPDATE ON fieldwork_metadata
WHEN EXISTS (SELECT 1 FROM manuscripts WHERE id=NEW.manuscript_id AND deleted_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT,'manuscript is deleted'); END;
```

## 10. 2026-12-11 a1 继续验证与合同收敛

用户回复“继续”，承接已批准的 a1 隔离范围。本轮临时新增 **25/25 用例通过**，与 §9 的 33 项分开计数；未重跑未改动的 57 项既有回归，也未把它们重复计算。本轮不涉及 a2／UI／生产实现，首次范围负例夹具把“年精度但已知起始 12 时、同年 1 月 1 日结束 01 时”错写为可接受，探针正确拒绝后修正断言；保留该拒绝例并增加 1 月 2 日可接受例，随后全量重跑 25 项通过。

- schema SHA-256：`dffedd82819d41e2531fc47cca9c23d05d20e5bd0980f5a98702ee12c3388016`；沿用 §9.4 a1 SQL 摘要 `993c69908bddcbffb17979ae840c5f112d09535336cd1565938a17d4ddb1dadb`。
- 本轮执行前文档 SHA-256：`702a803f4a58ac60b372066da9dde1cf746b5932a60653f8bdabdc0b30eecf4a`。
- 临时探针源码 SHA-256：`b9493f9f7810163903b3e09d3b86609cf1b11f6f1eb745cd19e31d0c1b7078e0`；子进程脚本 SHA-256：`cb8f5b949fb6b13b64115c6b5ca6d0f4e2f9906bd743ec58ce575ddbd541a7fc`。
- 环境同 §9：macOS arm64／Node v24.11.1／SQLite 3.54.1／ICU 77.1，未新增依赖。

```text
npx vitest run --config .fieldwork-probes/vitest.probe.config.mts
exit 0; Test Files 1 passed; Tests 25 passed
```

| 探针 | 输入及实际观察 | 能证明／不能证明 |
| --- | --- | --- |
| P04 存储表达 | 固定 start→end→estimated→timeZone 及端点 date→time、日期 value→precision 的序列化；重复 estimated 键、非规范空白、额外键拒绝；全未知单点归 SQL NULL，全未知范围保留 | 临时规范化／读回校验器；不是生产 I 已接入 |
| P04 值与范围 | 坏闰年、24:00、缺字段、非布尔 estimated 拒绝；部分日期用公历整数日界及钟表精度界比较，0001 年正确处理；无日期时不猜跨日 | 临时规则原型；未运行全量历法穷举或三平台 |
| P04 能力漂移 | 写未知 IANA 拒绝，读语法合法未知 IANA 原标识保留且无 UTC 换算 | 本机 ICU，平台差异待验 |
| P12 动作 | clear 日期保留时刻和时区；keep／省略不改；range=false 遇非空结束信息拒绝，显式清空结束字段后可转单点；set 结束值须最终 range=true | 临时单项意图 adapter，没有开放批量 API |
| P12 错误输入 | 未知键、clear 带 value、set 缺 value、字符串 range、null estimated、undefined 时区均拒绝 | 主进程拟用白名单合同的原型，不是 renderer 检查 |
| P12 无变化 | 真实事务／回执外壳：空 patch 两次相同 operationId→receipt count=1、metadata count=0、revision=0、无候选历史；已有相同采集值再次 set→revision 不变、frame=null；显式清空后新连接读到 SQL NULL | 临时保存 adapter＋真实 SQL／receipt；尚非真实新增字段历史 frame |
| P11 精确窗口 SIGKILL | 子进程直接加载真实 sessionHistory.ts；仅对该测试 DB 实例包装最外层 transaction，在真实提交后写同步 marker，marker 为 committedReceipt=1、candidate=true、published=false，随后 self SIGKILL；父进程观察 signal=SIGKILL | 真实 helper 的确定提交／发布边界，非 sleep 竞态或改生产 hook |
| P11 强杀后恢复 | 父进程新连接 integrity_check=ok，稿件 title_json={und:committed}、revision=1；用真实 withEditReceipt 重试同 digest，返回原 revision=1，exec callback 写入次数=0 | 子进程在同一事务中用实际 schema 插入回执行，digest 由真实 editDigest 生成；不谎称子进程调用了 withEditReceipt，真实重试由父进程验证 |
| 恢复修订模型 | 包式 SQL 先放上限宿主、再插 metadata→触发器溢出拒绝；构建事务暂存 revision=0→插 metadata→还原上限→原数据及上限完整 | 揭示恢复顺序问题并验证 SQL 模型；未执行真实 JYM／JYT loader |

临时子进程脚本、配置及探针已删除；本轮带 owner 标记的唯一临时库根由 afterAll 清理，核对不存在。没有产品文件／正式测试／schema 或 CI 变更。§5.7／§5.8 和 §6 已据实补齐单项请求、快照／历史及包恢复合同，均待正式技术审阅。

剩余开工门：正式 a1 DDL／接口／历史／交换设计审阅与 ADR、三平台 P04、适用 Pixso 精稿。新字段真实业务保存／撤销／交换闭包及 Electron 属产品实施后必验，不再写成“没有实现前先测真实新入口”的循环前置；隔离探针通过不等于用户已经批准产品实施。

## 11. a1 生产落点与阶段化恢复审阅清单

本节仅静态核查与待审技术合同，未改生产代码、未运行新增包链。对应 a1／f1 六份规格已拆清验收／任务；a2 要求保留原归属，不另排一轮。

### 11.1 入口与幂等校验顺序

- operationContract 先验结构、已知键、ID／安全整数、稳定纯值形状；同 digest 的已提交操作应先取回执，再做当前 revision／活动态／FK／运行时 IANA 能力等时变检查。不得因时区库变化导致旧合法提交无法查证；新请求未知时区仍拒绝，已存数据按 I 的能力状态读取。
- manuscript 专用 expectedGeneration 和 asset patch 专用 assetExpectedGeneration 都对应 lifecycle_generation。不要把 asset patch 的新必需字段直接加到共享 AssetEdit，误伤 link／unlink 等独立业务；它们沿各自既有合同。本片只扩展明确列出的保存入口。
- 当前 metadataSnapshot 只含标题／语言／custom，资产 snapshot 也无采集表；新增列或查询存在不足以完成新字段历史。其 read／write、undo 载荷、内容摘要、replay、retarget 与客户端 DTO 须在同片覆盖。
- 当前 projectAssetOperations.edit 在 apply 返回 true 后再增宿主 revision 并记历史；新辅助触发器也增号，因此不能在 apply 内冻结中间 revision。由外层 getProjectAsset 及历史快照读取最终值；保留 assertAssetFileReady，纯采集修改不新增媒体 hash／播放开销。

### 11.2 受控包安装的实际阶段

现有 projectExchangePayload.insertProjectPayload 先验精确 table set，按 FK 拓扑逐表插入，再补 deleted_at／retain_until／reminder_shown_at，最后 businessIntegrity 和 foreign_key_check。新增表自然被 FK 排在宿主后，但修订触发器不是 FK 边，不能仅靠拓扑解决增号。

| 阶段 | 最小适配 | 失败边界 |
| --- | --- | --- |
| 原始 payload 预检 | 保持表／列精确白名单；先验证原稿件／资料 metadata_revision 的安全整数及所有新业务值，再作 staging。保留原 row，不能把非法 revision 归零后当合法 | 原包／目标目录无已发布数据 |
| FK 拓扑插入 | 在 row 的 storing 副本上，仅 manuscripts／project_assets.metadata_revision 暂存 0；原对象不改。沿原逻辑延后删除态；其他字段正常插入 | 插入／触发器错误抛到原外层 transaction，不继续提交 |
| 辅助数据完整 | 插完 metadata（a2 才有其余关系），修订触发器正常运行，绝不关闭 FK／触发器。由可信包行集合记录宿主原 revision／updated_at | no-op／重试不在此新库构建阶段发生，不伪装普通 edit |
| 恢复终值 | 在补回删除态之前恢复所有宿主 payload 的最终 revision／updated_at；不改 lifecycle_generation，删除态仍沿原延后逻辑。SELECT 对比每个原值，缺行／多行／不符拒绝 | 新库外层事务整体回滚，不能留下阶段性 revision=0 |
| 原有延后步骤 | 依原规则恢复 deleted_at／retain_until；reminder_shown_at 继续按原产品合同清 null，不能承诺全包每列完全相等 | 不借本片改变提醒／清除授权语义 |
| 最终校验／发布 | 原 assertProjectBusinessIntegrity＋FK 检查，加 fieldwork I 校验；关连接重开后再由既有 installPackage 发布。快照比对对 reminder_shown_at 明确豁免 | 原包不改；清理仅自有新目录，不操作活动项目 |

assertCurrentProjectPayload 用同一 insertProjectPayload 先验证导出／日备候选，必须走同样阶段化逻辑，不能只修 installPackage，导致备份轮换前仍拒绝合法上限。新字段校验也接到该共享入口，而不是只接 UI。

新增 package 业务测试从真实 snapshot→insertProjectPayload→关闭／重开验证普通值／零值／上限／回收宿主，故障覆盖 staging、辅助插入、终值恢复及完整性；最终复核单稿过滤、原包字节和物理共享身份。当前只有 §10 SQL 模型证据，这些作为实施后退出门，不冒充现在可用。

### 11.3 第一阶段技术决策提案与门槛

现已由 ADR-0178 接受的 a1 决定（回收态补充见 §12）：严格单文本内部 und／旧格式拒绝；两列说明＋单采集表；显式宿主 FK；辅助触发器单调宿主修订；已有单项回执／历史扩展而非 fieldworkBatch；上述受控新库恢复保留最终计数器。反对方案是继续只由调用方增号、整组替换 capture 或提前五表／批量历史，分别会漏冲突、丢未选值、扩大首片风险，故不选。

代价明确：真实新增 DDL 冻结一次格式版本，所有创建／导入／标题读写入口及本步 JYM／JYT 同片适配；f1 无 DDL 不消费格式号。schema 接受新合同不随 UI flag 关闭。本次按用户条件完成后创建 ADR-0178；不以 ADR 接受替代精稿或实施批准。

开工前：正式技术合同／ADR、三平台 P04 证据及 f1 适用精稿／实施批准。实施后：新字段真实入口、历史、受控包链、flag 两态与 Electron 联合退出；不要求未实现的新入口在开工前先通过，也不要求 a2 的关系／批量历史先交。

## 12. 2026-12-11 文稿回收态审阅修正及 ADR 接受条件

用户的独立实验是审阅证据，不计入 agent 运行数字。本轮先用真实 schema＋§9.4 原始 SQL，复现回收文稿 description／采集 UPDATE／删除后重插三条绕过，标题对照仍拒绝；随后加 §9.5 补丁重跑，**17/17 隔离用例通过**。每个用例实际 foreign_key_check 为 []，资料夹具关联真实 media 行，没有虚构文件 FK。资料对照夹具起初漏 retain_until／日期毫秒格式，被既有 CHECK 正确拒绝，修正为合法删除态后全量重跑通过；未改任何生产约束。

- 基线 commit：`6bf3834cf519617804572dd7c58d644a706427b7`；schema SHA-256：`dffedd82819d41e2531fc47cca9c23d05d20e5bd0980f5a98702ee12c3388016`。
- 原 §9.4 SQL SHA-256：`993c69908bddcbffb17979ae840c5f112d09535336cd1565938a17d4ddb1dadb`；补丁 SHA-256：`efd2bbd39c34251ccb2d9c9b2eac41489722024480a189b7037198ccdf3072d6`；两段按顺序连接 SHA-256：`5b6a4d0dd17e8961dfb79ce8911d92a9fc2d8debbdd63ee527ea0c35d2131ce2`。
- 执行前文档 SHA-256：`8e7bef602487c2128ba687d7e35ebef746f7ee3c04daceb232219138b1c7afe3`；最终临时探针源码 SHA-256：`dd51d3a26127dcc7d801600449f857d65a8953f58274a1fe1c673247ec81d6d8`。
- 环境沿本机 macOS arm64／Node v24.11.1／SQLite 3.54.1／Vitest 4.1.12；三平台未执行。

```text
npx vitest run --config .fieldwork-probes/vitest.probe.config.mts
exit 0; Test Files 1 passed; Tests 17 passed
```

| 检查 | 实际结果 |
| --- | --- |
| 回收态 UPDATE | 标题、description、采集值及采集 no-op UPDATE 均拒绝；失败后逻辑行与新连接读回均未变 |
| 删除后重插 | 删除可行，回收态再插同宿主采集行被拒绝，不能绕过保护 |
| 永久清除 | 同事务先删采集行、再删已回收文稿成功；其他资料与采集值保留；新连接读回及 FK 正常 |
| 活动态及恢复后编辑 | description／采集值正常更新；恢复文稿后仍可编辑，没有把删除态守卫变成永久只读 |
| 资料对照 | 回收资料的现有 description 与采集值仍能由直接 SQL 改写；这是既有资料无 DB 回收保护的边界，业务层仍必须拒绝普通写入，不扩本片范围 |
| 包恢复 SQL 模型 | 修订 0／9／MAX_SAFE_INTEGER 各例：暂存 0→装采集→恢复原修订／updated_at→补删除态→新连接正确读回，随后采集写入拒绝 |
| 恢复故障 | 暂存后、采集后、恢复终修订后、补删除态后分别抛错，均全事务恢复原逻辑行及修订，无 FK 违例 |
| 既有 a1 约束 | 单 und 标题、双／无／悬空宿主、坐标成对、不可换宿主、no-op 不增修订、实际更新增号及上限原子拒绝仍有效 |

临时原型、独立配置及带 owner 标记的自有临时库已清理。本轮未重跑未改动的先前 33／25 项原型和 57 项现有回归；17 项是本轮实际范围。此证据不替代真实 insertProjectPayload／JYM／JYT、生产新字段历史、三平台 P04 或 a2 关系触发器。

用户明确给出“补 P1-1、写清 P1-2 后接受 A 形成技术 ADR”的条件路径；以上探针及 ADR 后果一节落实后，技术决定记录为 [ADR-0178](../../adr/0178-fieldwork-single-item-metadata-and-lifecycle.md)。该接受不授权产品实施，三平台 P04、f1 精稿和实施批准仍是开工条件。

## 13. P04 本机 CI 运行时对照与三平台执行准备

2026-12-13 更新：后续已获授权并执行[三平台 77 项复核](../specs/desktop-fieldwork-metadata-model/design.md#165-同提交三平台复核)。下文保留首次本机对照及执行要求。

现有 `.nvmrc` 为 22，electron-smoke.smoke 已有 ubuntu-latest／macos-latest／windows-latest 矩阵，但只运行既有 smoke／桌面场景，不会执行本地未提交且已清理的 P04 原型。直接 dispatch 当前远端 ref 不能取得本地新夹具，不能把既有三平台 CI 绿色算成 P04 通过。本轮未推送、未改 CI、未 dispatch。

本机复用已安装 Node 22 与 Node 24，对**同一组 39 个 P04 值／时区能力子集**分别运行，结果一致；这是同 OS 双运行时证据，不是三平台证据，也不替代 §10 完整采集对象／范围／规范 JSON 的原型。

| 环境 | ICU／tzdata | 结果 |
| --- | --- | --- |
| macOS arm64 Node v22.23.3 | ICU 78.3／tzdata 2026c | 39/39，覆盖 CI Node 主版本 |
| macOS arm64 Node v24.11.1 | ICU 77.1／tzdata 2025b | 39/39，覆盖此前探针运行时 |

夹具源码 SHA-256：`9fef91f99e2e07755a2e121e673c3e2a213dd8db1f51a6c8a6ce44fa43dd3409`；两次结果序列 SHA-256 相同：`720f5f58fb9d447fac16f5afa78de252f9d07d8d9e51b0727c8627695718d606`。两次默认时区均为 Asia/Shanghai，但夹具不拿默认值填采集字段。

```text
/Users/junwei/.nvm/versions/node/v22.23.3/bin/node .fieldwork-probes/p04.mjs
exit 0; 39 assertions passed
/Users/junwei/.nvm/versions/node/v24.11.1/bin/node .fieldwork-probes/p04.mjs
exit 0; 39 assertions passed
comparison: results and capabilities equal
```

观察：同一台机器的两个 Node 运行时已经使用不同 tzdata，证明不能用“同机／同平台”假设时区名单完全一致。本次已知标识 UTC／Asia/Shanghai／America/New_York／Pacific/Chatham 均可识别，未知但合法已存标识保留；只证明这些固定输入，不宣称所有 IANA 标识／历史规则一致。

下一次远端执行应复用既有三平台矩阵，不新增第二套常驻流水线：

- 授权后的临时验证分支提交隔离 P04 原型／独立配置及单个矩阵 step；不改生产 schema／API。远端能 checkout 同一夹具 commit 后，才运行完整 P04 集合，不能只跑本节 39 项就勾完整 P04。
- Node 版本读取 .nvmrc；每个 OS 输出 Node／ICU／tzdata／默认 zone／夹具摘要和逐条结果。保存报告与失败输入，不要求各平台 tzdata 版本相同，但要求合同处理相同。
- 结果 artifact 绑定 head SHA／runner OS，明确完成、失败和未执行。CI 中三个 OS 都实际跑过完整 P04 且通过，才关闭门；必要时 Electron 内运行时另做实施后校验。
- 完成后清理临时原型／step 或将成熟测试归入实施规格；未完成时不以 skip／空测试通过。提交、推送和远端执行须另获授权，本轮只是可审阅执行方案。

本次独立 `.mjs` 无 test／spec 自动收集命名、无新依赖；验证后已删除。为保证临时原型删除后仍可复核，实际 39 项独立脚本保留如下，不能把它误认作生产字段校验器：

```js
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const results=[];
function check(name,run){run();results.push({name,result:'pass'});}
function date(value,precision){const patterns={year:/^\d{4}$/,month:/^\d{4}-\d{2}$/,day:/^\d{4}-\d{2}-\d{2}$/};if(typeof value!=='string'||!Object.hasOwn(patterns,precision)||!patterns[precision].test(value))throw Error('INVALID_DATE');const [y,m=1,d=1]=value.split('-').map(Number);const days=[31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31];if(y<1||m<1||m>12||d<1||d>days[m-1])throw Error('INVALID_DATE');return {value,precision};}
function time(value){if(typeof value!=='string'||!/^(?:[01]\d|2[0-3])(?::[0-5]\d(?::[0-5]\d)?)?$/.test(value))throw Error('INVALID_TIME');return value;}
function zone(value,read=false){if(value===null)return {value,status:'unknown'};if(typeof value!=='string'||value==='-00:00')throw Error('INVALID_ZONE');if(/^[+-](?:[01]\d|2[0-3]):[0-5]\d$/.test(value))return {value,status:'recognized'};if(!/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/.test(value))throw Error('INVALID_ZONE');try{new Intl.DateTimeFormat('en',{timeZone:value});return {value,status:'recognized'};}catch{if(read)return {value,status:'unrecognized'};throw Error('INVALID_ZONE');}}
for(const [v,p] of [['0001','year'],['0099-12-31','day'],['1985','year'],['1985-06','month'],['2000-02-29','day'],['9999-12-31','day']])check(`date accepts ${v}/${p}`,()=>assert.deepEqual(date(v,p),{value:v,precision:p}));
for(const [v,p] of [['0000','year'],['1900-02-29','day'],['2026-04-31','day'],['2026-13','month'],['1985','day'],['26','year'],['10000','year']])check(`date rejects ${v}/${p}`,()=>assert.throws(()=>date(v,p)));
for(const v of ['00','23','12:30','23:59:59'])check(`clock keeps ${v}`,()=>assert.equal(time(v),v));
for(const v of ['24','12:60','00:00:60','1:00'])check(`clock rejects ${v}`,()=>assert.throws(()=>time(v)));
check('unknown has no runtime default',()=>assert.deepEqual(zone(null),{value:null,status:'unknown'}));
for(const v of ['+00:00','+08:00','-05:30','+23:59'])check(`offset keeps ${v}`,()=>assert.deepEqual(zone(v),{value:v,status:'recognized'}));
for(const v of ['-00:00','+24:00','+00:60',''])check(`offset rejects ${v}`,()=>assert.throws(()=>zone(v)));
for(const v of ['UTC','Asia/Shanghai','America/New_York','Pacific/Chatham'])check(`runtime recognizes ${v}`,()=>assert.deepEqual(zone(v),{value:v,status:'recognized'}));
check('unknown IANA new input rejected',()=>assert.throws(()=>zone('Unknown/Preserved')));
check('unknown persisted IANA retained',()=>assert.deepEqual(zone('Unknown/Preserved',true),{value:'Unknown/Preserved',status:'unrecognized'}));
check('invalid persisted zone syntax rejected',()=>assert.throws(()=>zone('../Invalid zone',true)));
check('DST overlap preserves local clock and precision',()=>assert.deepEqual({date:date('2026-11-01','day'),time:time('01:30'),zone:zone('America/New_York').value},{date:{value:'2026-11-01',precision:'day'},time:'01:30',zone:'America/New_York'}));
check('DST nonexistent local clock not silently normalized',()=>assert.equal(time('02:30'),'02:30'));
const capabilities=['UTC','Asia/Shanghai','America/New_York','Pacific/Chatham'].map(id=>({id,status:zone(id).status}));
console.log(JSON.stringify({runtime:{node:process.version,platform:process.platform,arch:process.arch,icu:process.versions.icu,tz:process.versions.tz,defaultZone:Intl.DateTimeFormat().resolvedOptions().timeZone},count:results.length,results,capabilities,resultsSha256:createHash('sha256').update(JSON.stringify(results)).digest('hex')},null,2));
```

### 13.1 三平台 P04 复核通过（2026-12-13）

核对 [Actions 49074195575](https://github.com/Abe-Junwei/Jieyu/actions/runs/49074195575) 三份 `a2a-<SHA>-<runner>/report.log` 与[夹具源码](https://github.com/Abe-Junwei/Jieyu/blob/d4ec4e2e75a53ad7b9196bb75481c7613a85acaf/scripts/probe-1d6a2a-capture.mjs)。三份首行均指向 `d4ec4e2e75a53ad7b9196bb75481c7613a85acaf`，capture 脚本 blob 均为 `fa0d30c7d0ca920f19f0c6d5cd4b791896989e73`。

| runner | 逐例记录 | 默认时区 / ICU / tz |
| --- | --- | --- |
| macOS ARM64 | 1–77 全通过 | UTC / 78.3 / 2026e |
| Linux X64 (Ubuntu) | 1–77 全通过 | UTC / 78.3 / 2026e |
| Windows X64 | 1–77 全通过 | UTC / 78.3 / 2026e |

各报告提取以 `P04 pass ` 开头的行，去 CR、保留 LF 后 SHA-256 同为 `4365537d171970faac8e6eafd411d1a9393bebde7fe007a5d1f988659d99a214`。源码与逐例记录覆盖 §7.3 P04 的部分日期、闰年、无日期时刻、未知端点、倒置、偏移、DST 重叠与缺口、未知标识拒写及保留读回，并检验规范 JSON、重复键和全空单点。三次跑同一组 77 例，不与本机 39 例累加。

关闭 a1 三平台隔离条件。仅取上述 workflow_dispatch 的 P04，临时 PR #777 的其他 CI 未全绿。三台共用同版时区库，未实测不同版本间漂移。生产表单、Electron 运行时、数据库写回、历史及交换仍按实施后验收，未据此批准 a2。

## 14. f1 Pixso 待审精稿制作简报（只读核查，未制作）

2026-12-11 本轮 Pixso MCP 可读；当前“精稿”页 19:6184，已定向核对以下已知节点及组件，没有编辑画布：

| 现有节点 | 读回证据 | f1 必补差异 |
| --- | --- | --- |
| 180:1608 项目信息 | 1280×800 场景；180:6541 是 480×672 Modal 实例，主组件 11:29920 | 新增说明；保留对象／工作语言及 custom；去掉新稿中的无关删除警告 |
| 180:2316 文稿信息 | 1280×800 场景；180:6744 是 480×404 同源 Modal 实例 | 新增只读创建时间、说明与来源名称；去掉新稿中的无关删除警告 |
| 193:14869 资料信息 | 1280×800；已有名称／说明／来源／许可／访问；输入实例 193:15118／15121 均 432×32，主组件 11:29516 | 说明与使用条件适配多行，新采集分组、可滚动主体与固定操作区 |

两个旧项目／文稿 Modal 内仍读到“删除后无法恢复……”文字，不能带进信息编辑稿；只在新待审实例处理，不改全局 Modal 组件的默认值或历史画板。当前旧节点无新日期／时区／坐标字段，不能作为 f1 已获批证据。

### 14.1 制作范围与字段呈现

新稿应放独立“1d-6f1 · 单项信息 · 待审”区域，保留三个旧节点及所有其他组件。沿既有 Modal／Input／PanelButton／FormField 和 DESIGN／tokens；宽度候选沿 480，正文最大高度随窗口、主体纵向滚动，标题与底部操作固定。该尺寸是待审候选，窄窗／字号证据不足前不冻结硬尺寸。

- 项目：2026-12-13 改为独立页面，新建仅填必要信息，见 f1 design §2.1。名称、可选多行说明、保存位置、原有语言及 custom，不出现项目采集区。
- 文稿：只读创建时间→名称／说明→来源资料名称与查看入口→语言／custom。不展示任何采集时间及地点。
- 资料：名称／说明→自有采集→原有来源／许可／访问多行→只读技术信息。回收资料沿现有只读／禁保存状态，不暗示有数据库回收触发器。
- 采集日期先明确年／月／日精度，再填匹配值，不默认今天、不补 01；精度切换遇不匹配值保留草稿并要求明确处理，不静默截断或补齐。时刻保留 HH／HH:mm／HH:mm:ss，时区留空代表未知，不能选中电脑时区作为默认。
- 范围关闭遇已有结束值时显示就地错误及明确“清空结束信息并关闭范围”动作，后者才生成 endDate／endTime clear＋range=false；不增加普通保存二次确认弹窗。
- 地点文本独立可空；经纬度共同标签标明 WGS84／十进制度，成对设／清，0/0 可显示；不加地图、定位授权或地理编码。
- 不显示 a2 的人物／角色／体裁／关键词／敏感类别／批量／词项管理或占位。编号仅 b 接通后次要只读，未交时不生成假号。

### 14.2 必需画面／交互与验收证据

| 场景 | 证据要求 |
| --- | --- |
| 三类对象正常编辑 | 名称／说明及适用分组，自有／来源边界，保存取消固定；控件沿现有实例 |
| 无来源／仅部分日期／未知时区 | 不补值，展示真实精度；未识别的已存时区保留原标识并显示不可解析 |
| 范围清空／坐标缺半／空白标题 | 就地错误、明确修正动作、键盘焦点及标签关联；错误不丢其他草稿 |
| opening／loadError／saving | 装载重试、迟到响应保护、在途禁重复提交；不出现第二个普通保存确认 |
| conflict／unknown／leave | 保留草稿，冲突与查证动作区分；unknown 不当作失败／取消，不生成新号重复写 |
| 长说明／窄窗／字号与亮暗 | 主体可滚动而操作区可达；不固定高度裁掉错误／来源区；en-US／zh-CN 用户原文不变 |

制作后记录新区域／节点 ID、共享组件引用、截图及实际状态覆盖，再交用户审阅；草稿生成不代表精稿获批。12 月 11 日仅只读核查。12 月 13 日已新增[联合候选及状态对照](../specs/desktop-fieldwork-metadata-panels/design.md#41-a1f1-联合审阅稿)，尚未采用或授权产品实施。
