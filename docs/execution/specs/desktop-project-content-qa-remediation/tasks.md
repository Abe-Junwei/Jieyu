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
- [x] macOS Electron 合成边界复测。半小时 MP4（前 1.25 秒有音轨）导入、重开、末尾定位和画面播放通过；FFV1 MOV 的资料记录可读回，预览给出无法解码提示。
- [x] macOS arm64 本地未签名试用包（Electron 44.10.0，内置 FFmpeg 9.1）。以相同素材重跑导入、进程重开、末尾播放和不兼容编码提示，均通过。未做签名和公证。
- [ ] Windows 及其他目标环境和真实用户语料验收。
- [x] 附件标记与使用分组。中英文 Electron 验证添加、撤销、重做、移除、重开、列表切换及附件跳转，定向 Vitest 核对总数、分页和原件缺失。
- [x] 公共模态、倍速按钮及原生保音高已实施。核对 Pixso、Electron 截图、分隔线和视频播放。
- [x] 整批本机门禁。干净检出通过 check:changed（228 项定向 Vitest）、check:all 和 dev-agent workflow；原依赖工作区通过 typecheck 与 full agent evals 26/26。
- [x] 用户确认立即默认开启统一换源并退役旧分类菜单与版本确认入口。旧回执、历史读回和恢复合同保留。
- [x] Signalsmith 1.3.2 同源 Worklet 与合成音隔离探针，见 design。
- [ ] Signalsmith 真实语料、短句循环、音画同步和正式包对照；生产接入另行评估。
