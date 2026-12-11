---
title: 元数据显示编辑面板 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-fieldwork-metadata-panels-spec
depends_on:
  - ./requirements.md
---

# f1／f2 面板任务

唯一归属：当前规划批次 1d-6f，顺序仅见[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)。f1／f2 分别随 a1／a2，编号区域依赖 b；不因集合未交付阻塞单项面板设计。产品与精稿制作未获授权；用户已要求等路线图到本片再续接，当前不制作待审稿。

## 准备与 f1 开工前

- [x] 已确认信息弹窗、直接编辑、单页分组、固定保存取消及原文显示；拆成 f1 单项和 f2 集合／批量，源只读与 P11 边界保留。
- [x] 既有 Pixso 节点仅做过只读结构核查；旧图不能当新精稿，当前无新视觉验收证据。
- [ ] 与 a1 审阅附件 §5.7／§5.8 真实接口、错误路径及字段范围，确认关闭范围、时区不可解析和草稿基线表现。
- [ ] 获准制作 f1 Pixso 后补单项／只读来源、长说明、窄窗／字号、亮暗及 loading／failed／conflict／unknown／leave；批准后写非 draft UI 对照。
- [ ] 定稿 f1 design、精稿及适用 flag 接入，再另获产品实施批准，不要求先完成 f2 精稿。

## f1 实施与验证（尚未开始）

- [ ] 复用现有 metadata／asset controller 的草稿和可靠性，最小提取可复用纯字段动作；页面只装配，不先建通用表单框架。
- [ ] 单项字段控件与所有调用方适配原文标题、新采集值及 lifecycle 基线；保留语言／custom／来源许可访问。
- [ ] 来源区按 session／target／assetId 丢弃迟到响应，换源不改自有草稿，源跳转沿未保存离开保护。
- [ ] 保存冻结请求／operationId；失败保留草稿，unknown 查原号，committed 后读当前值；不以旧回执覆盖后改。
- [ ] 默认关闭 flag 时原表单也能保存新合同，开启时显示新分组；格式检查与校验不随 flag 关闭。
- [ ] controller／组件定向回归断言业务读回及冲突／丢包结果，不只 mock 调用；与 a1 验真实历史与重开。
- [ ] 命名 f1 desktop-flow 验单项、取消离开、换源／迟到响应、unknown、冲突、键盘及 en-US／zh-CN；本机只跑获准相关用例。
- [ ] `npm run typecheck`、`check:changed`、`check:desktop-selectors` 和适用 architecture／字典门禁；docs／workflow／diff 检查通过。
- [ ] 记录精稿节点／截图、真实运行 checkout／head、CI 与实际桌面结果；f1 和 a1 联合退出。

## f2 后续门

- [ ] 随 a2 定稿参与者／角色／词项／敏感类别及混合批量字段与精稿，单独审阅后才实施。
- [ ] 验草稿新增身份取消零落库、集合动作／摘要、批量共享历史及后改保护。
- [ ] 验独立词项管理成功／unknown／取消与父草稿返回、父取消不回滚管理提交、失效选项不重建。
- [ ] f2 命名桌面用例与 a2 联合验收，产品实现后补真实证据，全部完成按 ADR-0051 清理规格。
