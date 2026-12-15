---
title: 1b-7 无录音文稿与逐段补时间 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-15
source_of_truth: desktop-4ws-slice1b7-untimed-alignment-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 1b-7

逐项记录与原始验证命令见提交 af0e6724d 中的本文件。

## 本轮逐项验收（2026-11-30）

| 合同／工作片   | 实施与验证入口                                                                                                                                 | 业务后态                                                                                                                                             |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| P01/P02，B1/B2 | `unitUntimedCreate` 注册事务；`untimedReview.test.ts`；Electron `1b7 text manuscript…` 中英                                                    | 原生正文粘贴只改本段；独立入口按空行预览、保留段内换行；结构最后选择后插入；失败全回滚、同编号重放返回原身份；整批一步撤销／重做                     |
| P03，A2        | Electron 从“文稿→新建文字稿→新建转写层”完整点击                                                                                                | 初始无自动层或段，建层仍为空，随后粘贴才创建语段                                                                                                     |
| P04，A1/A2     | `desktopUntimedPlacement.test.ts`；Electron `1b7 pending group…`                                                                               | sort_order 决定结构；真实毫秒保持；零／负／不足空隙进入可展开组，可选中、编辑、补时；关联行沿宿主几何，显示几何不进库                                |
| P05/P06，B3    | Electron 原生粘贴、Esc、Shift+Enter、Enter、空 Enter、重开；`DesktopTranscriptionUntimedEditor.test.tsx`、`useDesktopUntimedCommands.test.tsx` | 常态紧凑，多行修改不丢行；Enter 正文保存与下一段同事务；保存或未知期间冻结编辑；关联／已赋时行不走下一段；IME 事件沿用原生行为，未声称实机输入法验收 |
| P07，C1/C2     | 原子赋时与领域同人重叠／异人合法重叠、同序、父及媒体边界；Electron 拖选、取消、拒绝后修正、键盘撤销                                            | 拖选仅预览；确认写两端；小于 10ms、超范围、逆序、父未赋时整次拒绝；退出恢复普通事件路径和当前目标焦点；预览框有波形内坐标断言                        |
| P08，C3        | `unitAlignment` 整树预览／快照；`unitViewScope.test.ts`；Electron 真实确认与丢回包                                                             | 父和全部子孙清时间，正文等内容及点保留；完整隐藏依赖阻断；一步 undo／redo／重开                                                                      |
| P09，D1        | `untimedReview.test.ts`，原 `unitSplit.test.ts`；Electron `1b7 caret split…`                                                                   | 光标严格在文字中间且不切代理对；明确连续子段分界，可 0 或全数；整子树改挂；子段不被猜测或切开；原拆分依赖回归通过                                    |
| P10，D2        | 原 `unitMerge.test.ts` 及递归混合合并；Electron 兼容菜单                                                                                       | N 段身份及全部子孙保留；混合结果和子孙时间清空；确认显示层名、正文和完整损失区间；一步还原原身份与毫秒                                               |
| P11，D3        | `unitReorder`；多选逆点击顺序、同锚点、非法层／父／非连续／已赋时／过期／no-op／容量测试；Electron 调序                                        | 内部按结构顺序稳定；整层排序一次写入／一步撤销；动态暂存安全，无固定百万偏移碰撞；no-op 无历史                                                       |
| P12，E1/E2     | 文稿菜单和无录音空态；Electron `1b7 recording bounds…`                                                                                         | 隐藏语段／点越界列明并拒绝；原生导入不额外建稿；解除关联保留文件、所有时间及点；已有点可编辑／删，无录音不新建点层                                   |
| P13，F1        | `unitViewScope`、完整视图延迟命令、真实客户端回执八类矩阵和确认恢复测试                                                                        | 创建前等待全部说话人已渲染；隐藏影响整次阻断；未知保持原载荷／编号及恢复入口，切稿后不刷新或抢新稿焦点；反复确认不重复创建                           |
| V02，A0        | corpus 新旧游标分页；null 分词分析重开；跨层录音转写拒绝缺失 span；JYT/JYM 往返含 null／高 sort_order／多行／点／指向未赋时段引用              | 编辑、语料查询与交换保留同层结构顺序；文字分析和宿主录音转写不凭空造时间；需要时间跨度的跨层路径明确拒绝                                             |
| V03，E1        | running 拒绝、媒体绑定／撤销／重做单调代际、旧候选拒绝；Electron 重开和媒体哈希                                                                | 只影响当前稿；不删除共享媒体；新绑定前全范围复查，undo 不恢复旧代际                                                                                  |
| G3/P14         | 初始关闭路径；Electron `1b7 flag false…` 中英                                                                                           | 已赋时编辑／播放／撤销保持；不扩展自动对齐、VAD、ASR、导出或安装包范围                                                                               |
| F2             | 合成短录音及用户项目只读备份的独立副本，每例重开；中英、亮暗、900px 窄窗、长文截图                                                             | 原用户库和媒体未用于写测试；真实模型／麦克风／用户最终抽验未冒充自动通过                                                                             |

## 完成门

- [x] npm run typecheck；触及域 Vitest（新 untimed/alignment/media 文件及旧 split/merge/notes/recordings/view scope）。
- [x] npm run check:architecture-guard；npm run check:changed；npm run check:all；npm run check:docs-governance。
- [x] npm run check:desktop-selectors；npm run check:dev-agent-workflow-verify；flag 位于 src/ai/config 时跑 check:agent-evals:full。
- [x] 本机仅 npm run test:e2e:desktop-project -- --grep "1b7"，所有新增用例标题含 1b7 前缀且须断言匹配数非零，默认隐藏；完整 desktop-flow／Chromium 与三平台 smoke 交 CI。
- [x] 原 flag=false 路径通过；精稿实运行截图复核；失败不 force、不 skip，不以模拟麦克风／模型代表真实模型验收。
- [x] T01–T10 已获最终人工确认。主线 CI、跳过边界和人工记录见 [#584](https://github.com/Abe-Junwei/Jieyu/issues/584)。无需重新手测。
- [x] 一周观察与默认开启已由 [#567](https://github.com/Abe-Junwei/Jieyu/issues/567) 核销。安装包与真实模型另行验收。
- [x] 4a6c0d25e 已将 desktopTranscriptionUntimedEnabled 改为默认开启。2026-12-15 复跑中英文 Electron 的 1b7 flag false，确认关闭时保留已赋时编辑、播放与撤销。
- [ ] 按[工程规范 §5.5](../../../../ENGINEERING.md#55-feature-flag-工作流)核实默认开启后稳定一个发布周期，再清理开关、条件分支及测试配置。2026-12-15 核查远端版本标签与 Releases，尚无该周期证据。
- [ ] 退出前迁移 [ADR-0153](../../../adr/0153-project-workspace-five-slices-and-multilingual-assets.md) 的直接建段依据及[父规格](../desktop-4ws-slice1b-transcription-editing/tasks.md)引用，按 ADR-0051 同步清理实施计划与规格。
