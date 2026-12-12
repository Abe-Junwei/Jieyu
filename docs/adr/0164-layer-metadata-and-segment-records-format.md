---
title: ADR 0164 - 层元数据与语段记录的格式 40
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-11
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

批准本格式与 UI 实施方案后，代码交付仍按[切片规格历史](https://github.com/Abe-Junwei/Jieyu/tree/a30553512d3e5dd37a29556f7ddcf23b46843185/docs/execution/specs/desktop-layer-metadata-records)逐项验证；冻结记录只证明物理格式。


## 默认开放与验证补记（2026-12-11）

用户明确选择“现在默认开放 1d-3，保留显式关闭能力，验证通过后同步台账”，覆盖额外独立等待要求。本次本地代码将 desktopLayerRecordsEnabled 缺省值设为 true；`VITE_DESKTOP_LAYER_RECORDS_ENABLED=false` 或 `0` 仍显式关闭入口，不关闭格式／领域校验、不删除已有记录，也不改生产格式。

#735 核心实现已合并；原始手测已覆盖层属性、实际／目标形式与复核、三视图读回、受话人及拆合历史，用户本轮再次确认手测完成。本次仅开放已有实现，不新增 UI 或字段：会话人菜单整合说话人／受话人，合法性与形式对照按具体文本层保存；participant_label、data_category、delimiter 的编辑入口仍保持原暂缓范围，完整多语言范围仍归 1d-4。

本地验证基线 HEAD=6bf3834cf519617804572dd7c58d644a706427b7，含本次未提交默认开关／测试／手册变更；这不是远端新 head 或已发布安装包证据。以下为同一最终逻辑代码的分轮记录，窗口隐藏、合成项目独立副本，未操作真实项目：

| 命令／范围 | 结果 |
| --- | --- |
| `npx vitest run src/ai/config/featureFlags.environmentMatrix.test.ts src/pages/useDesktopTranscriptionMetadataController.test.tsx src/pages/useDesktopLayerCreation.test.tsx src/db/desktop/customFieldRecords.test.ts` | 4 文件 22 项通过，含缺省开启、true、false、0 及草稿离开保护；原备注测试按菜单标签定位，不依赖新菜单顺序 |
| `env -u VITE_DESKTOP_LAYER_RECORDS_ENABLED npm run test:e2e:desktop-project -- --grep 'layer records slice\|shared segment badges across views'`（Node 22.23.3） | 默认开启，中英层属性／记录及跨视图徽标／形式对照共 4/4，通过保存、重开及真实读回；无新增 skip |
| `VITE_DESKTOP_LAYER_RECORDS_ENABLED=false npm run test:e2e:desktop-project -- --grep 'layer records slice'`（Node 22.23.3） | 显式关闭，中英 2/2；新入口隐藏，领域写入与已有记录重开读回保持；无新增 skip |
| `npm run typecheck`、`npm run check:changed -- --base HEAD`、`npm run check:architecture-guard`、`npm run check:desktop-selectors` | 均退出 0；本轮未改 CSS／几何基线 |
| `npm run check:agent-evals:full` | 26/26 案例通过，goldenTasks=85，审计轨迹与阈值通过 |

E2E 两轮分别执行，未拼成单次全量成功；首次单项回归暴露备注测试以 `[0]` 取菜单项的旧假设，改为定位 Add note 后最终 22 项通过，产品草稿保护逻辑未改。桌面脚本附带构建／检查离线指南通过；指南实际开放状态正文同步，原有操作步骤保持。类型／路径／架构及完整 Agent eval 检查通过后，D06／D07、旧页子项与路线图本地核销。

完成规格按 ADR-0051 清理，历史可由上方 #735 合并提交追溯；本次默认开放尚未提交／推送，远端 CI 与打包版不得据本地验证宣称已更新。后续提交应保留显式关闭，不恢复独立观察门或将 1d-4／1d-6 顺带开启。

## 合入状态补记（2026-12-12）

默认开放变更 `fe7fa7770` 已进入主线；本次本地与远端均为 `82df707bc36293cf788d174aa2164b115c5ebb59`，缺省开启与显式关闭能力保持。该主线的 [CI](https://github.com/Abe-Junwei/Jieyu/actions/runs/48897943065) 和 [Electron 检查](https://github.com/Abe-Junwei/Jieyu/actions/runs/48897943073) 成功，包含完整 desktop-flow 及三平台 smoke。上节“尚未提交／推送”仅描述上次本地验收时点，不再是当前前置。本轮额外定向 7 文件93项与 typecheck 通过；这些证据不代表安装包已发布，也不批准 1d-4／1d-6 的产品实施。
