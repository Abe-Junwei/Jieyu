---
title: 1b-7 无录音文稿与逐段补时间 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-11-30
source_of_truth: desktop-4ws-slice1b7-untimed-alignment-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 1b-7

> 行为访谈已确认；以下全部是待实施工作，不是通过证据。方案／Pixso 待评审，产品实施未授权。实施顺序、每小片验证和完整 E2E 矩阵见[计划](../../plans/1b-7-无录音文稿与逐段补时间-实施规划-2026-11-29.md)。每条控制在半天内，超过先拆，不合并成巨型任务。

## 准入

- [ ] G0 评审 P01–P14／V01–V03、正式方案、Pixso 画板／组件及反馈状态对照，并获用户实施确认。
- [ ] G1 审计 schema／payload／持久回执／exchange／会话内撤销帧；决定格式与 ADR，先补合同失败测试。
- [ ] G2 留存现状 focused 基线，按真实职责释放 page／lane／split／merge／draft 热点空间，不提高阈值或压行。
- [ ] G3 拟注册 desktopTranscriptionUntimedEnabled 默认 false，补关闭路径兼容测试。

## 可独立验证的小片

每个 B/C/D/E 新业务操作同片完成 operationContract、VIEW_*／host 方法分类和领域完整 scope 登记及拒绝测试，未完成不开 UI；F1 只验跨操作整合。撤销／重做均指会话内，重开只验最终提交状态；不新增持久 undo。

- [ ] A0 null 消费者审计与合同失败测试：listUnits 同层顺序、corpus 游标分页、读视图／标注分析、modelRuns／recordingTarget 的 timed 边界、.jyt/.jym 往返先于 A1/B1。
- [ ] A1 完整结构顺序读模型与无时间布局纯函数（含零空隙组），补纯函数／组件测试。
- [ ] A2 无录音文稿／现有建层空态、紧凑卡与可展开组，补隐藏 Electron 真实选择／编辑。
- [ ] B1 批量建段事务／回执／undo，全量多选目标与插入锚点首轮即完整，注册失败／未知结果回归。
- [ ] B2 独立粘贴预览入口，空行切分与段内换行，普通粘贴隔离，补双语实际操作。
- [ ] B3 多行编辑／Enter 下一段／Shift+Enter／IME／Esc，补多行改一字 blur 与重开。
- [ ] C1 双端原子赋时／全影响预览／view scope／会话内 undo，补同说话人重叠拒绝、不同说话人合法重叠、起点同序及媒体／父子范围测试。
- [ ] C2 临时补时模式、波形仅预览、手输确认／取消及焦点还原，补真实鼠标／键盘。
- [ ] C3 父及全部子孙解除时间，对照完整后态、未知提交与重开，补 UI 确认影响。
- [ ] D1 无时间拆分领域适配、明确连续子段分界与既有依赖生命周期，保留原拆分与 timed 创建回归；未赋时细分创建是领域有意扩展，flag=false API 也须合法。
- [ ] D2 混合／全无时间 N 段合并、混合时子孙清时间，预览损失／取消／undo／redo／重开。
- [ ] D3 同锚点区间未赋时单／多段调序，一次事务／回执／撤销，补全部非法目标、动态排序暂存碰撞和容量边界拒绝。
- [ ] E1 主录音关联／解除业务操作，范围预览、文件保留、回执与撤销；running 任务整次拒绝，绑定与 undo/redo 单调增代际、旧候选失效，不借 media.delete。
- [ ] E2 文稿菜单／空态接线及无录音既有点列表，只复用既有点编辑／删除操作，补无录音不新建点及录音文件哈希读回。
- [ ] F1 新方法全面接 6b 客户端／领域作用域与操作回执，补隐藏依赖、迟到、切稿、重试矩阵及已评审 ADR-0116 反馈／常驻恢复入口。
- [ ] F2 用户项目只读备份副本与合成项目跑完整行为矩阵，中英／亮暗／长段／窄窗逐项留证。

## 完成门

- [ ] npm run typecheck；触及域 Vitest（新 untimed/alignment/media 文件及旧 split/merge/notes/recordings/view scope）。
- [ ] npm run check:architecture-guard；npm run check:changed；npm run check:all；npm run check:docs-governance。
- [ ] npm run check:desktop-selectors；npm run check:dev-agent-workflow-verify；flag 位于 src/ai/config 时跑 check:agent-evals:full。
- [ ] 本机仅 npm run test:e2e:desktop-project -- --grep "1b7"，所有新增用例标题含 1b7 前缀且须断言匹配数非零，默认隐藏；完整 desktop-flow／Chromium 与三平台 smoke 交 CI。
- [ ] 原 flag=false 路径通过；精稿实运行截图复核；失败不 force、不 skip，不以模拟麦克风／模型代表真实模型验收。
- [ ] 每个提交记录命令／结果，PR 分别列实际通过、失败、既有跳过、用户抽验，不拼接轮次为单次全绿。
- [ ] 用户项目副本最终逐项手测通过，#584 才关闭；#604/#567 与安装包／真实模型保持各自边界。
- [ ] 默认 false 合并后自用至少一周另决放量；稳定一 cycle 再清 flag；全部勾完按 ADR-0051 删除完成规格和计划。
