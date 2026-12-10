---
title: desktop-project-content-qa-remediation tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-10
source_of_truth: desktop-project-content-qa-remediation-spec
---

# 项目内容 QA 修复任务

- [x] 只读文件暂存和重连通过 macOS `projectAssetFiles.test.ts`，验证原件字节与权限。
- [x] 完整媒体边界的探测、备份前预览重算和重开读回通过定向 Vitest。
- [x] macOS 试用窗口实测完整媒体边界与换源后的播放。视频时长 12 秒，0.75×／1.5× 通过，重开后读回 3 个句段时间、转写媒体和附件。
- [x] 源对齐整稿手势通过 Electron P2 workspace，验证拖动、重开和提交读回。
- [x] Electron P2 用鼠标在编辑框建立实际正文选区，逐次比对拖选后、取消对齐后及退出重开的正文和草稿；两段均保留，拖选时整稿偏移保持为零。
- [x] 开关开启时统一换源入口。Electron 验证同长不同字节进入零偏移待对齐、取消恢复；候选预览使用已核验的生命周期，防止并发换源覆盖。
- [x] MP4、MOV 与 WebM 轨道分类通过定向测试。Electron 验证静音 WebM 导入、重开、筛选、解码播放及预览元数据。
- [ ] 跨平台和真实语料验收，包括不兼容编码及长视频。
- [x] 附件标记与使用分组。中英文 Electron 验证添加、撤销、重做、移除、重开、列表切换及附件跳转，定向 Vitest 核对总数、分页和原件缺失。
- [x] 公共模态、倍速按钮及原生保音高已实施。核对 Pixso、Electron 截图、分隔线和视频播放。
- [ ] 运行 typecheck、定向 Vitest、check:changed、架构和文档守卫、桌面语言与选择器检查。涉及 flag 时运行 full agent evals。
- [ ] 开始统一换源的自用验收。验收后核对两进程默认值，稳定一个发布周期后退役旧路径。
- [ ] Signalsmith 独立实验记录，生产接入另行评估。
