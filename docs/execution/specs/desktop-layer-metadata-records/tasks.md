---
title: 1d-3 层元数据与语段记录 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-03
source_of_truth: desktop-layer-metadata-records-spec
---

# Tasks — 1d-3

## 开工准入

- [x] 18字段、记录宿主／二态标签、拆合与所有层可逆操作已定，见[ADR](../../../adr/0153-project-workspace-five-slices-and-multilingual-assets.md)；旧1d历史／Dashboard任务已移到各自规格。
- 1d-1已交最小文本层语言／启用必填字段准入（`src/pages/useDesktopLayerCreation.tsx`，含口译目标层）；本片复用保存、回执与补齐入口，再交完整18字段及层可逆操作，不另造基础创建协议。
- [ ] 核18字段准确语义与新载荷、清除／不改编码；锁层默认对象和多语默认语言的区分。
- [ ] 先冻结完整快照／回执／基准／序列化消费者及后改矩阵，Pixso新表单精稿＋技术Plan确认。

## 逐域交付

- [ ] 层元数据领域patch／引用与结构预览校验，再接表单；危险变更取消零写。
- [ ] rename／move／hosts／create／soft-delete／restore可逆前后态及稳定步骤，后改与跨对象拒撤；永久清除保护。
- [ ] 受话人、按层记录与不合语法标签，草稿守卫、空载体、保存／未知回执和刷新。
- [ ] 拆分／合并人工分配与冲突阻断，新字段贯通预览／fingerprint／undo-redo／删除恢复。
- [ ] 普通清空／正文撤销／录音清理、完整项目交换备份与两种转写视图同片回归。


## 每片退出门

- [ ] `npm run typecheck`及本片design指定的现有／新增定向Vitest，写入经真实业务入口重开读回。
- [ ] `npm run check:changed`、`check:architecture-guard`、`check:desktop-selectors`、`check:docs-governance`、`check:dev-agent-workflow-verify`、`check:agent-evals:smoke`。
- [ ] 本片中英、亮暗、窄窗、键盘、取消／失败／未知状态的隐藏Electron定向流程；CI完整desktop-flow与仍有效Chromium门。
- [ ] 新UI风险门默认false，开关两态验证；领域校验、数据保护和格式不随flag退回旧语义。
- [ ] 按[销账账本](../../governance/project-workspace-forwarded-scope.md)同次勾原路线图具名细项、台账和相关spec／issue，附实现提交及运行证据；部分完成保留剩余，不以规划销账。
- [ ] 提交附真实检查结果；自用及flag放量另核。全任务通过后按ADR-0051删除本目录，决策和证据留权威入口。
