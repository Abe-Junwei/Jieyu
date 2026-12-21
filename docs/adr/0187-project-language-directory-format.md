---
title: ADR 0187 - 项目语言目录、方案和语言分布的本地格式
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-21
source_of_truth: decision-record
depends_on:
  - ./0185-project-and-fieldwork-metadata.md
  - ./0183-desktop-write-history-coverage.md
---

# ADR 0187 · 项目语言目录与资料语言引用

本决定记录已定稿的存储归属与旧字段退出方式。开发格式记录见下文，发布验收另记。

预检提交 `f87cabd67` 的单值统计与地图排期是早期方案。范围以 [ADR-0185](0185-project-and-fieldwork-metadata.md) 和[现行模型规格](../execution/specs/desktop-fieldwork-metadata-model/requirements.md)为准。基础正字法转换另见 [ADR-0186](0186-basic-orthography-conversion.md)。

## 动机与取舍

同码节点、多处地点和同年多来源不能由方言字符串及单值统计列无损表示。沿用项目本地语言 ID 和方案复合外键，避免按 ISO 合并或在每个消费者上复制档案。新分布点和多期记录各有稳定 ID，项目角色默认独立于已选文稿和层。

## 候选与退出

- 以 49 的 52 张表为起点，候选 50 共 55 张表。应用标识 1247367242，DELETE 日志。逐列清单和写入者见[模型 §30](../execution/specs/desktop-fieldwork-metadata-model/design.md#30-a2a-生产库增量与实施次序)，精确 DDL 和表清单取下述固定提交的 schema.ts 和 formatFreeze.record.json。
- languages 采用 parent_id、family 和 catalog_revision，允许同 ISO，限制重复 Glottocode，阻止父链成环。variety_kind 区分方言与土语，仅在子节点存 dialect 或 vernacular，空值表示未分类。orthographies 增加 revision。清退 languages 的旧身份、地理和单值统计列，以及 project_languages、layers 的旧变体字段。speakers.dialect 仍属发音人。
- language_distribution_places 保存多处说明与成对坐标，language_observations 按类型和年份约束首选，fieldwork_asset_languages 记录资料对语言与可选方案的引用。一次切换首选或双角色默认作为一个历史步骤。外部底图及搜索结果不随库保存，只有确认的地点进入档案。
- 普通与视频单稿先裁稿件宿主和资料，再从保留的角色、层、语言范围、资料语言和人物引用闭合目录、祖先、所需方案和桥，按稳定 ID 保留相应地点、观测和目录历史。独立恢复保留原 ID。整库备份保留全部记录。包内年份、识字率等目录数值先检查 JSON 类型，再应用 SQLite 值域及完整性约束。
- 首发开放按需联网。底图允许选择 OpenStreetMap 预设或自有 HTTPS XYZ 连接，默认无选中来源，保存连接后按需加载。在线搜索使用用户配置的 LocationIQ API 令牌或自有 Nominatim 兼容 HTTPS 端点，解语不运营搜索服务。两项配置在设备上分别加密，项目与交换包只保存确认后的地点。界面与联网 IPC 由默认关闭的试用开关控制，关闭时仍可手填。
- 2026-12-14 用户按 [ADR-0183](0183-desktop-write-history-coverage.md) 批准单独登记地名搜索设备偏好。决定 `D-place-search-device-preference` 只涵盖该配置的读取、加密保存和移除。门禁固定入口与写点，并核对加密、重开和移除的桌面验收断言。地点档案写入仍走项目历史契约。
- 同日用户批准底图连接的设备级加密保存。`D-xyz-basemap-device-preference` 单独登记底图读取、保存和移除，复用加密存储实现。门禁核对两项配置各自的桌面证据。
- 仅对新建临时项目验证。旧格式拒绝打开，无迁移、降级和兼容写入。界面开关不改变格式检查。候选记录用于回归，按[放行条件](../execution/specs/desktop-fieldwork-metadata-model/design.md#293-每片的放行记录)同提交复核后保留技术基线。其余阶段的列不预留。

## 候选 50 放行边界（2026-12-21）

用户选定 D1 A、D2 A。本次历史格式和现行业务分别验收。50 的库、包和备份走 50 自身的代码。后续 [ADR-0196](0196-language-identity-and-batch-add.md) 的语言身份修复及 M1、M2、M8 在 51 的同一业务基线上验证，不向已退出的 50 回移产品代码。按 [ADR-0154](0154-workspace-foundation-format-and-coordination.md) 保留两片技术验收，首发前统一冻结。安装包、真实服务、签名和跨平台验收另在发布候选执行。

| 固定对象 | 候选合同 |
| --- | --- |
| 上一版 | 49，ca8d49b91，52 表 |
| 最后一个 50 | `5cd5ac2b353c955221e23eb914ec4bf4cd4aa2a4`，user_version 50，55 表、555 列、49 个显式索引、57 个触发器 |
| schemaSha256 | `dfc9015c4111106db1bf9bb2e8ee3b10798ef09022e4011a7ed3aceceaa1a21a` |
| 宿主 | §30 的四张修改表与三张新增表。语言子类随节点保存，专业记录与地点按语言 ID 归属，资料语言按资料与语言关联。保留旧 layers.access_rights，清退按 [ADR-0198](0198-no-layer-access-rights.md) 另审 |
| 索引 | languages_iso6393 改非唯一。新增 languages_parent、language_observation_group、language_preferred_year、language_preferred_undated、asset_languages_language、asset_languages_scheme |
| 触发器 | 增加 language_tree_insert、language_tree_update、language_place_owner、language_observation_owner、bridge_protect_layers。空状态只兼容已有预选，仍查来源方案和引用。禁止把空状态解释为转换执行授权，回写空状态和同方向竞争见 [ADR-0199](0199-orthography-conversion-format.md) |

按[放行矩阵](../execution/specs/desktop-fieldwork-metadata-model/design.md#294-候选-50-与-51-冻结前验收)核对 49 和初版 50。JYT 按稿保留目录闭包，JYM 整库和备份保留全量目录，日备份按 format-50 隔离。不迁移、不覆盖旧原件。50 作为历史开发格式归档，不再单独冻结。
