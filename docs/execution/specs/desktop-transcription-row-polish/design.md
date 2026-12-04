---
title: 转写行视觉整理 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-04
source_of_truth: desktop-transcription-row-polish
---

# Design

## 1. 成熟方案扫描 / Research

本次是已授权的既有UI整理，无新交互／依赖／存储。适配现有CSS语义token、ResizeObserver文字容量测量和TimelineAnnotationItem；不引入UI SDK。原生CSS控制行高／间距，字体加载与容器resize沿用现有测量模式。反模式是固定像素宽度猜姓名能否完整显示、用省略号或首字替换姓名、为避免跳动重写保存或重叠控制器。复用已有挂件与draft editor，只有姓名容量判定新增UI-only effect；不新增controller/service/flag。

## 2. 落位与边界

src/styles/tokens.css定义四个转写轨字号／行高token；scripts/build-od-design-tokens.mjs导出专用语义token，生成design/jieyu-paper/tokens.css与pixso-variables.json。desktop-transcription-workspace.css只限定时间布局排版，姓名胶囊应用桌面语段；TimelineAnnotationItem接线容量测量，既有工具／操作／状态数据不变。新UI测量在hooks/transcription，纯derived/effect，无业务actions。用户既有displayFontSize以内联样式优先；文字布局原字号／行高保留。

## UI 精稿对照

已通过Pixso MCP读取组件页11:29132的67:2790（TimelineAnnotationItem）及只读组件51:5825，并定位精稿19:6184的140:2047窄段规则。主组件标准正文当前16px／紧凑13px，按本次确认改为专用13/18与12/16；保留纸色选中／浅边、机器置信度颜色和既定内容提示。同步组件主定义，另在03转写精稿内补本次局部矩阵187:9（亮187:10／暗187:102），亮暗变量绑定；历史归档与无关整页不批量改写。

## 3. 状态与容量矩阵

| 场景 | 姓名／正文 | 右侧与操作 |
| --- | --- | --- |
| 宽卡／标准 | 中性胶囊，13/18正文 | 既有竖排徽标，不改重叠双操作 |
| 紧凑／矮行 | 12/16，完整姓名能容纳才显示 | 沿用横排避让，备注命中至少24px |
| 窄／放大字号 | 姓名先隐藏，保留正文或既有内容纹理 | 保留提示与既有控件溢出机制 |
| 编辑／中文输入／长文 | 与阅读同字体、行高、横padding；不锁两行 | 确信度与备注隐藏，保存逻辑不变 |
| 保存中／失败／未知 | 保稿；沿用现有反馈与可操作限制 | 错误重试沿用；未知不冒充失败 |
| 文字布局／有无时间 | 原排版与ListClock入口保留 | 不扩大为新时间交互 |
| 选中／悬停／拖边／重叠 | 原纸色、边界、相接标记与时间坐标 | 不迁移按钮、不改拖动链路 |
| 暗色／RTL／IPA／字号覆盖 | 同语义token与容量规则 | 不靠色点和缩写辨认姓名 |

## 4. 验证

npm run typecheck；定向TimelineAnnotationItem与layerDisplayStyle vitest；npm run test:e2e:desktop-project -- --grep 'row polish|speaker lanes UI|transcription status bar'，补实际Electron读写几何／容量断言与明暗截图；check:changed、architecture、docs、workflow与smoke。CSS基线只在实际渲染检查后更新。独立worktree避免提交并行工作。


Pixso同步回读：尺寸变量187:1–187:4对应代码导出的四个专用token；文字样式187:5／187:7为标准／紧凑；67:2790主组件各状态正文已绑定字号／行高变量，51:5825只读实例源改用标准专用文字样式（字体保持IPA替身）。本次容量矩阵放在140:561内既有窄段对照右侧，未移动其他画板。矩阵正文绑定专用token，亮暗模式使用同一颜色变量集；备注局部实例为中性线框，不改无关共享组件。
