---
title: 导入项目资料字段 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-asset-import-fields-spec
depends_on:
  - ./requirements.md
---

# Design — 导入项目资料字段

## 1. 成熟方案扫描 / Research

- Tropy、SayMore、lameta、Zotero 都是先入库再补元数据；lameta 会把项目语言带到新会话。用户确认导入时可填已掌握的采集，成功后从资料列表回到列表。
- 复用现有 `assets.import`、候选文件、回执、历史和采集表，不新增依赖或 DDL。
- 风险：复用误写已有资料；自动关联误计工作语言；重做按新语言重算。验证靠事务读回、撤销重做和关库重开。

## 2. 架构选择

- 落位：草稿与折叠摘要进 `desktopAssetImportDraft.ts`；controller 管弹窗生命周期；领域事务写采集和自动关联。
- 选领域层在提交事务内读取已保存对象语言成员，因为导入弹窗打开后语言可能被改。
- 拒绝导入时手选语言，也拒绝复用分支接受覆盖已有资料的隐藏字段。

## UI 精稿对照

- 设计状态：成稿已确认，按画板 `434:26157` 实施。
- 设计依据：`DESIGN.md` 输入与表单、资料编辑表单；现行导入 `216:1527`、检查中 `216:1786`；资料信息折叠 `417:130426`；公共表单 `289:1705`。
- 运行证据：基线 `f4844119f`。开关关闭与打开时，`JIEYU_DESKTOP_HIDE_WINDOW=1 VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 npm run test:e2e:desktop-project -- --grep "1d2 asset library UI import"` 中英文均通过。打开开关后截图 `panel-asset-import-fields-light.png` / `panel-asset-import-fields-dark.png`：名称常显，基本信息、采集信息、许可与访问默认折叠，主按钮为保存为项目资料。
- 候选稿：Pixso 文件 `va44BZLBUSYRQ7KoiO3PJw`，页 `19:6184`「精稿」，画板 `434:26157`。检查中 `434:26160`；无重复新建 `434:25844`；采集展开 `434:26422`；已填摘要 `434:26752`；重复选择 `434:27053`；复用 `434:27363`；仍然新建 `434:27674`；稿件关联 `434:27984`；校验失败 `434:28291`；提交中 `434:28594`；失败重试 `434:28897`；结果未知 `434:29199`；窄窗 `434:29542`；英文 `434:29843`；暗色 `434:30144`。
- 候选稿已定：名称常显；三组顺序为基本信息（说明、来源）、采集信息、许可与访问（许可、访问限制、共享）；空组不显示摘要；重复时两项都不预选，未选前不能保存；复用隐藏新建字段。
- 设计系统对齐：主标题 20/28/600，标题到首块 16px；字段标签 13/20/500，标签到控件 8px，字段组 16px；Form Disclosure 48；页脚通栏分隔线、32px 按钮按文案 hug、间距 8px；有取消时隐藏标题栏关闭。窄窗保持 800×600。
- 颜色：候选画板跟精稿页墨色。亮色场景模式 `4:1`，暗色 `4:2`。纸面、正文、次级文字、边框和主按钮绑定 `--surface` / `--fg` / `--fg-2` / `--border-soft` / `--accent`。不混入青绿模式 `336:72346` 的纸面 `#fcfcf8`、正文 `#202c30`、次级 `#374751` 或主操作 `#147885`。
- 变更与授权：用户已确认流程与字段分组，并要求布局、间距、组件对齐设计系统。候选稿覆盖检查取消、新建折叠、采集展开、重复选择、复用、仍然新建、稿件关联、校验失败、提交中、失败重试、未知结果、窄窗、中英文、亮暗。
- 组件与变量：复用 Form Disclosure 48 `329:10147`、Input `11:29544`、Radio `11:29701`、Checkbox `11:29670`、Button `11:29237`、Toast `11:29899`。
- 清退与引用：成稿采用后再替换 `216:1527` 的展开表单；现行检查中稿可保留。
- 结案：用户已确认成稿并授权落地。

## 3. 落位清单

| 文件 | 职责 | 复杂度估计 |
| --- | --- | --- |
| `src/pages/desktopAssetImportDraft.ts` | 导入草稿、折叠摘要、载荷 | < 200 |
| `src/pages/useDesktopAssetFormController.ts` | 弹窗生命周期与提交 | < 280 / < 12 hooks |
| `src/db/desktop/projectAssetImport.ts` | 同一事务写资料、采集、自动关联 | 现有模块内扩展 |

- [x] 单 hook 行数 < 300，hooks 总数 < 12
- [x] 编排层只组装
- [x] 不引入 `src/features/`
- [x] 面板 CSS 不超过两层可见边框

## 4. ADR 引用

- [ADR-0158](../../../adr/0158-project-assets-format-and-file-publication.md)
- 不新建 ADR。无格式版本变化。

## 5. Feature flag

- Flag 名：`VITE_DESKTOP_ASSET_IMPORT_FIELDS_ENABLED`
- 默认值：`false`
- 关闭时仍提交新合同，采集可空。自用一周后再切默认 true。

## 6. 失败模式 / 兼容性

- 无历史项目，不保留旧导入载荷分支。
- 文件已发布但事务失败时走现有候选清理。
- 回滚：关闭界面开关，领域合同保持新形状。

## 7. 验证矩阵

| 验证类型 | 命令 | 期望结果 |
| --- | --- | --- |
| typecheck | `npm run typecheck` | 0 errors |
| 单元测试 | `npx vitest run src/db/desktop/projectAssetImport.test.ts src/pages/DesktopAssetForm.test.tsx` | all pass |
| 文档 | `npm run check:docs-governance` | OK |
| 桌面 E2E | `npm run test:e2e:desktop-project -- --grep "1d2 asset library UI import"` | green |
| 持久化 | 写入 → 关库重开 → 读回采集与语言 | 与提交一致 |
