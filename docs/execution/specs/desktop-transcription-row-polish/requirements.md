---
title: 转写行视觉整理 requirements
doc_type: execution-spec-requirements
status: active
owner: repo
last_reviewed: 2026-12-04
source_of_truth: desktop-transcription-row-polish
---

# Requirements

用户逐项选择并最终确认实施：保留现有交互；时间布局标准轨13/18、紧凑12/16，专用token同步设计体系与Pixso；保留层级字号覆盖与文字布局；说话人低矮中性胶囊、无色点，空间不足完整隐藏以优先正文；机器置信度仍整段着色；徽标保留右侧挂件区，编辑时隐藏；重叠双操作独立。

- [ ] 阅读与编辑字体、行高、padding对齐；长文仍可编辑，不截为固定两行编辑器。
- [ ] 窄卡姓名完整显示或隐藏，不缩写；完整姓名和正文仍可通过既有提示读取；不引入省略号。
- [ ] 中英明暗、标准／紧凑、字号覆盖、窄卡／极窄、备注与确信度共存和编辑回读验证。
- [ ] 保存异常／结果未知、重叠展开、ListClock、拖动命中沿用既有能力，补设计矩阵与相关回归，不新增交互或存储。
- [ ] token导出、DESIGN与Pixso主组件／精稿同步，记录验证及独立提交。
