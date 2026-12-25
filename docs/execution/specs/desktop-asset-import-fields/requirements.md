---
title: 导入项目资料字段 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-asset-import-fields-spec
---

# Requirements — 导入项目资料字段

## 1. What & Why

- **要做什么**：导入时先检查重复，再按新建或复用提交；新建可填写采集信息，恰好一种对象语言时自动关联。
- **为什么现在做**：现行导入把说明、来源、许可和访问全部展开，采集只能事后补，重复时默认复用。
- **不做什么**：不改语言目录候选文案，不做目录搜索，不新增 DDL，不改历史项目，不在导入里手选语言。

## 2. 用户场景

1. 研究者从项目资料列表导入新文件，只填名称即可入库，需要时再展开基本信息、采集信息、许可与访问。
2. 文件与已有资料字节相同，先选择复用或新建；复用保留原资料信息、采集和语言。
3. 从稿件入口导入时，成功后仍回到原来的稿件路径。

## 3. 验收标准

- [x] 无重复时默认新建；有重复时先选复用或新建。
- [x] 新建表单名称常显，其余三组默认折叠；空白可选字段不阻断导入。
- [x] 导入可写采集；复用隐藏新建字段，且不覆盖已有信息、采集和语言。
- [x] 恰好一种已保存对象语言时自动关联；多种或零种不关联。工作语言不计数。
- [x] 从资料列表导入成功后回到列表；其他入口保持原返回路径。
- [x] 检查中取消无业务写入；失败保留草稿；未知结果只查原操作号。
- [x] 撤销新建导入移除本次记录；重做恢复原采集和原语言，不按当时项目语言重算。
- [x] 关闭导入界面开关时仍提交同一新合同，采集可空。

## 4. 受影响代码地图

| 类别 | 文件 / 目录 | 改动性质 |
| --- | --- | --- |
| 页面 | `src/pages/DesktopAssetForm.tsx`、`AssetMetadataFields.tsx` | 修改 |
| Controller | `src/pages/useDesktopAssetFormController.ts` | 修改并拆出导入草稿 |
| 草稿 | `src/pages/desktopAssetImportDraft.ts` | 新增 |
| 输入检查 | `src/db/desktop/desktopInputChecks.ts` | 修改 |
| 导入事务 | `src/db/desktop/projectAssetImport.ts` | 修改 |
| 资料读写 | `src/db/desktop/projectAssets.ts` | 修改 |
| 开关 | `src/ai/config/featureFlags.ts` | `VITE_DESKTOP_ASSET_IMPORT_FIELDS_ENABLED`；`0` / `false` 关闭 |
