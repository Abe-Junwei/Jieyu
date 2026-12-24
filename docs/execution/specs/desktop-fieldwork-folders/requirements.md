---
title: 逻辑目录与浏览移动 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-24
source_of_truth: desktop-fieldwork-folders-spec
---

# 逻辑目录与浏览移动

## 目标与边界

唯一归属：**当前规划批次 1d-6c：逻辑目录与浏览移动**。执行顺序仅由[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)维护；本规格不另排队列。

本片属于[整体交付规划](../../plans/desktop-fieldwork-delivery-plan-2026-12-11.md)，承接[用户决策与来源研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)。已采用 Pixso 方案 A 并完成开工复审，未授权产品实施；无旧项目迁移或历史兼容需求。

## 场景与验收

研究者在真实桌面项目完成本片操作，结果可重开读回或在输出目录独立验证。

- [ ] 共用单父目录树，文稿和资料各有一个位置，使用关系独立；目录不对应磁盘重排。
- [ ] 同级子目录名唯一，稿件与资料同目录不得新增同名；创建／导入默认当前目录，无上下文落根，复用不移动原对象。
- [ ] 目录条目与顶部路径栏导航，默认混排转写稿和项目资料，切换「项目类型」保留目录与查询、清除旧选择；默认全项目搜索显示路径，可切当前目录及后代。
- [ ] 多选移动与单项／多选拖放共用整批预览和提交，任一保护／循环／跨项目／修订冲突使整批零变更；保留菜单与键盘替代。

- [ ] 当前层先列子目录，再按统一排序列出符合筛选的材料。暂不增加树侧栏。展示当前文件名，保留已有同名材料，新增、移动和改名不能造成新的同目录重名。单份导入按 [b 命名规则](../desktop-fieldwork-identifiers/requirements.md)避让重名，移动不自动改名。移动文稿不连带移动录音。
- [ ] 新建、导入在发起时固定目标目录，目标失效拒绝提交。复用原有资料不改位置。撤销／重做以整个意图为一步，关库重开核对位置。
- [ ] 全库交换保留空目录和归属，单稿不重建来源祖先树。目录回收与整目录导入由 d、e 承接。

- [ ] 同级目录去首尾空白、NFC 后按小写键判重，目录与材料分开。同类材料选区保留批量编辑，混选或含目录只移动或取消。Ctrl/⌘+A 覆盖当前范围全部匹配项含未加载项，显示总数并在提交前核对。

## 代码与依赖

前置：P0 技术核查与相应产品／数据合同确认。

- 既有 `src/db/desktop/schema.ts`。
- 既有 `src/db/desktop/projectOverview.ts`。
- 既有 `src/db/desktop/projectAssets.ts`。
- 既有 `src/db/desktop/editReceipts.ts`。
- 既有 `src/db/desktop/sessionHistory.ts`。

## 开工条件

[ADR-0202](../../../adr/0202-desktop-logical-folders.md) 已接受，隔离证据与残留缺口见[开工审查](../../plans/desktop-1d6c-readiness-2026-12-24.md)。见[详细设计](design.md)与 [目录决策提案](design.md#2-目录决策提案)。批准技术方案与批准实施分别记录。

- 本片设计／字段／失败合同及适用 ADR 获批；draft 不是实施批准。
- 新持久字段同片接入交换、备份及完整性，不依赖后片补救。
- 按已采用精稿补齐新增状态与非 draft UI 对照后，才改桌面 UI。
