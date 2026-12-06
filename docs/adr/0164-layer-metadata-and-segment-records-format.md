---
title: ADR 0164 - 层元数据与语段记录的格式 40
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-05
source_of_truth: decision-record
depends_on:
  - ./0153-project-workspace-five-slices-and-multilingual-assets.md
  - ./0154-workspace-foundation-format-and-coordination.md
  - ./0161-project-language-varieties-format.md
---

# ADR 0164 层元数据与语段记录的格式 40

格式 39 基线为主线 `1a997d5a`，SHA-256 为 `97b63d1eb1e662341f0bbbb6db8f3ff22b39850bdb71e9068331401c1572c0b4`。格式 40 保留 48 张表、application ID 1247367242 与 DELETE journal。全量 schema SHA-256 为 `0537b03085d514a01815e6d4207cedd84a1a809283336d5c728a9f4026d2998b`。用户确认格式 39 自用／试用期间没有须保留的项目、交换包或备份。

方言和土语名称由项目语言成员的两个数组维护，层保存其默认语言对应成员下的角色和选择。删除在用项时阻断并列出引用，显式重命名与层引用同事务提交和撤销。层默认转写对象与层默认语言是独立的属性。整段受话人保存到 `units`，不合语法标签与实际／目标形式保存到规范的 `unit_texts` 行。标签用 NULL／1；正文可为空，记录仍可存在并保持载体身份。

## 精确 DDL 增量

以下三段列定义分别加在对应 CREATE TABLE 起始行之后，索引插入 `CREATE TABLE layer_links` 之前。其余格式 39 DDL 逐字保留。

```sql
CREATE TABLE layers (
  dialect TEXT CHECK (dialect IS NULL OR length(trim(dialect)) > 0),
  vernacular TEXT CHECK (vernacular IS NULL OR length(trim(vernacular)) > 0),
  variety_role TEXT CHECK (
    CASE WHEN dialect IS NULL AND vernacular IS NULL THEN variety_role IS NULL
    ELSE variety_role IS NOT NULL AND variety_role IN ('object', 'working') AND language_id IS NOT NULL END
  ),
  bridge_id TEXT REFERENCES orthography_bridges(id),
  participant_label TEXT CHECK (participant_label IS NULL OR length(trim(participant_label)) > 0),
  data_category TEXT CHECK (data_category IS NULL OR length(trim(data_category)) > 0),
  delimiter TEXT CHECK (delimiter IS NULL OR length(delimiter) > 0),
  access_rights TEXT CHECK (access_rights IS NULL OR access_rights IN ('open', 'restricted', 'confidential')),
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (
    is_default = 0 OR (is_default = 1 AND content_type = 'transcription'
                       AND tier_type = 'time-aligned' AND modality IN ('text', 'mixed'))
  ),

CREATE UNIQUE INDEX layers_one_live_default_transcription
ON layers(manuscript_id) WHERE is_default = 1 AND deleted_at IS NULL;

CREATE TABLE units (
  addressee TEXT CHECK (addressee IS NULL OR length(trim(addressee)) > 0),

CREATE TABLE unit_texts (
  ungrammatical INTEGER CHECK (ungrammatical IS NULL OR ungrammatical = 1),
  actual_form TEXT CHECK (actual_form IS NULL OR length(trim(actual_form)) > 0),
  target_form TEXT CHECK (target_form IS NULL OR length(trim(target_form)) > 0),
```

## 交换与拒绝

JYT／JYM／每日备份按精确表列合同保存新列。单稿包保留层引用所需的项目语言成员和转换桥闭包。格式 39 及更旧、未知版本、当前版本但 schema 不符、悬空桥／方言土语引用的库或包，走原有拒绝入口，保留源字节与旧备份，失败不部分发布。没有迁移器，合成项目在新目录重建。未来出现必须保留的旧库时，先定转换及恢复方案。

## 关闭入口与版本回退

`VITE_DESKTOP_LAYER_RECORDS_ENABLED` 控制新界面入口。格式 40 的建库、打开及交换校验在开关两态下均生效。关闭入口后仍须使用支持格式 40 的版本打开这些项目。

如需回退到仅支持格式 39 的版本，保留格式 40 项目及备份，在独立目录用支持格式 39 的版本恢复启用格式 40 前的格式 39 备份。恢复结果以该备份的时间点为准，之后的改动仍保存在格式 40 副本中。没有格式 40 到 39 的降级转换器。

批准本格式与 UI 实施方案后，代码交付仍按[切片规格](../execution/specs/desktop-layer-metadata-records/tasks.md)逐项验证；冻结记录只证明物理格式。
