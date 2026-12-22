---
title: 桌面全局缩放与设置整合任务
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-22
source_of_truth: desktop-settings-scale-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# 桌面全局缩放与设置整合任务

用户批准三分类与窄窗收纳。本次按 macOS 桌面范围补验，用户明确排除 VoiceOver、Windows、Linux、完整 CI 桌面流程。仓库合并规则保持不变。

## A 共享缩放

- [x] 自动、手动、重置、语言切换、两种配色及重启读回，沿用原有存储键。
- [x] 85–140% 每 5 个百分点核对关键尺寸。文字和图标按钮、复合按钮、禁用与异步状态使用公共尺寸。
- [x] 表单、滑块、键帽及错误反馈。Chromium 组合输入期间切换字号并提交，包含阿拉伯文、IPA 和中文长文本。
- [x] 菜单、对话框、操作区、Esc 与回焦。转写区的波形不能拦截展开的左轨菜单。
- [x] 导航、工具栏与列表。六条桌面主路由使用实际列表实现，词典 60 项中第 37 条往返缩放。旧网页虚拟侧栏单测单列，未将其计作桌面虚拟化实测。

## B 设置和备份

- [x] 界面页、语言保存失败后重试、自动值重算、手动值重启恢复。快捷键冲突、取消、保存、单项恢复见上轮记录。
- [x] 波形左侧关闭、翻页、居中、暂挂与恢复，独立同源 Electron 窗口写入后同步，重启读回。
- [x] 按需加载项目和备份。未打开项目、同名与历史路径、身份、租约、组合筛选、列表与网格、空态、部分失败、重定位。
- [x] 每日与来源对齐删除前备份分别覆盖确认、取消、非空、重选、并发、快照替换及轮替。两类响应丢失均通过界面宿主模拟。另在 Electron 挂起列表后关闭，恢复落盘后丢弃回执，重试找回结果且只写一次。
- [x] 两类副本重开读回、媒体及原件校验。跨项目恢复、打开失败重试、真实转写草稿留在原页及放弃后继续。
- [x] 两种历史链接、关闭和 Esc 回焦、重开与回收站回归。旧逐会话接口已退出。原界面入口在 65e567748 先于跨窗与回焦补验撤下，顺序偏差留档。

## C 业务页面

- [x] 首页、项目资料、语言和人员。双栏、人员表格翻页、语言登记、切页保护、批量编辑、弹窗与操作历史。
- [x] 转写与对读。左轨、五行按钮、折叠、播放栏、菜单及键盘。固定 1024 px 窗口展开与收起 420 px 侧栏。
- [x] 播放中、时间尺平移、语段边缘拖拽、适应选区期间切字号。波形、语谱、分屏、视频工作区和层头分别回归。检查时间投影与滚动锚点，容差 1 CSS px。
- [x] 标注与分析备注保存、词典词条创建并读回、语料库检索定位、键盘操作、长词与焦点锚点。
- [x] 操作历史、帮助、录音及项目材料导入、保存失败与未知结果、重开。中英指南同步至草稿，实测图随本地指南交付，按 ADR-0145 保留候选状态。

## 证据与门禁

- 设置矩阵见 settings-scale.spec.ts。两个字号边界和 100%、120%，中英 × 亮暗 × 双外观 × 两档窗口 × 三页共 192 组，检查两侧点击、Tab 往返、水平溢出及可滚动控件命中。
- 业务页见 text-scale-routes、manual-flow、manual-recovery、project-info-workspace、participant-profiles、project-info-history、dashboard-browse、fieldwork-metadata、project-material-import 等桌面场景。
- 时间精度见 waveform-playback-scroll、project-flow、video-sync 和 paired-reading。按住语段边缘时沿用按下时的比例，Esc、失焦或指针取消不提交。低倍率跨越适配下限后恢复原始轨长。
- 备份见 dailyBackup、sourceAlignmentBackup、projectCenterHost、DesktopSettingsBackups 单测和 project-centers、qing-empty 桌面场景。
- 面板明暗、焦点记录见 panel-acceptance.json。工程检查包括 typecheck、受影响 Vitest、check:changed、架构与桌面历史覆盖、独立复核及本地 Chromium。

- [ ] 合入稳定后清理过渡入口与临时开关，按 ADR-0051 收尾。此项依赖后续合入。
