---
title: ADR 0144 - 审过的合成教学图可窄范围进入 user-guide Git
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-11-28
source_of_truth: decision-record
depends_on:
  - ./0051-every-doc-type-has-an-end.md
  - ./0118-pixso-is-the-design-draft-workspace.md
---

# ADR 0144：审过的合成教学图可窄范围进入 user-guide Git

## 背景

内置说明需要少量插图帮助读者辨认界面位置。现有规则要求**实运行截图**（Electron / Chromium 验收证据）只留在 CI artifact 或对话，不进 Git（见 `copilot-instructions.md` UI 条款与 PR 模板 UI3）。候选教学图也已约定只进 `test-results` / CI，不入仓库。

若正式手册图也一律不进 Git，则只能依赖有保留期限的 Actions artifact，或另维护图床与锁定哈希；单人少量插图时克隆即离线构建更合适。业内常见做法（如 GitLab 文档）是把审过的 PNG 与正文同仓、控制尺寸，并强调图只补充文字、不能替代步骤说明。

本仓库已在使用说明规格中选定「合成数据 + 审阅后入 Git」方向；本篇把它写成窄例外，不放宽实运行截图禁令。

## 决定

1. **窄例外只覆盖正式教学图。** 允许进入 Git 的只有：用合成练习数据、在干净提交上生成、经人工审阅、并登记进清单的教学插图。路径固定为 `user-guide/src/public/images/`，由 Markdown 以本地相对路径引用，随 web / desktop / print 同源构建。
2. **下列内容仍禁止进 Git：** 实运行验收截图、未审阅候选图、失败帧、Playwright trace、含真实发音人或授权语料画面的任何图像、以及把 `test-results/` 整包当手册资产。
3. **清单真源。** 正式图在 `user-guide/screenshots.manifest.json`（或实施时与检查脚本约定的同级清单）登记至少：稳定 `imageId`、文章、场景、来源修订、语言、主题、视口/裁切、文件 sha256、审阅依据。缺图、摘要不符、无效关联时 `guide:check`（或专用检查）失败。未登记的 PNG 不得出现在 `public/images/`。
4. **体积预算。** 单图优先局部裁剪，建议 ≤ 500 KiB；首发正式图合计 ≤ 10 MiB。超出先论证必要性，再登记理由，不靠糊掉文字硬压。首版不引入 Git LFS。
5. **提升流程。** 候选图仍由定向 Electron 用例写到 `test-results`；维护者目检后，仅从干净工作树 / 固定 revision 提升到 `public/images/` 并更新清单与正文引用。dirty 工作区拍摄不得标为正式图。`captureRevision` 与发行 `releaseRevision` 分开记录，避免「先提交 PNG 再要求 SHA 等于该提交」的自引用。
6. **图不代替正文。** 教程步骤、结果与限制仍以文字为准；图须有可读 alt，复杂信息在正文说明（与 W3C 图像指引一致）。
7. **本例外不改 Pixso 精稿规则。** 产品 UI 精稿仍按 [ADR-0118](./0118-pixso-is-the-design-draft-workspace.md)；教学图不是精稿真源，也不替代 DESIGN.md / 组件页对照。
8. **规则同步。** 本决定生效后，`copilot-instructions.md`、PR 模板 UI3 与 `user-guide/README.md` 须区分「实运行截图不进 Git」与「本例外下的正式教学图」；在清单与检查落地前，不得把候选图提升为正式图。

## 未选方案

- **正式图也只放 Actions artifact：** 保留期后无法从仓库重建离线帮助；发行不能依赖「最近一次成功任务」。
- **外置 asset pack + 锁定 URL/哈希：** 适合零二进制入仓，但增加下载、缓存与路径安全成本；当前插图量不值得。
- **Git LFS：** 首发量小，先用体积预算约束；真增长后再议。
- **把实运行验收截图一并放进 Git：** 与现有 UI 验收纪律冲突，仓库会被证据图淹没。

## 后果

- 克隆仓库即可构建含插图的离线说明；图与文章同 PR 评审。
- 须维护清单检查与体积纪律；关联 UI / 字典变化时影响提醒应能点到相关正式图（在截图清单落地后接上）。
- 在清单与首图审阅完成前，帮助正文可以没有正式插图；候选图流程保持不变。
