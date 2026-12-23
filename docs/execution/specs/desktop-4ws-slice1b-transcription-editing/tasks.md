---
title: desktop-4ws-slice1b-transcription-editing tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-4ws-slice1b-transcription-editing-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 转写切片 1b

逐项记录与原始验证命令见提交 af0e6724d 中的本文件。

## 已交付与验收

- [x] 层显示样式（[#599](https://github.com/Abe-Junwei/Jieyu/issues/599)）时间轴层头用「1 · 层头悬停与行缝」（精稿 `101:7498`）：纸面，层名列右缘的分界线在导入音频后通到舞台底，没导入音频和层头折叠时不画；选中层名 14px 半粗，其余 13px 中黑；悬停、按下只铺浅墨；同一组的层之间不画底缝。不挂旧名牌。不挂 `TimelineLaneHeader`。字体族（预设、本地字体搜索与覆盖）、字号、粗体、斜体、重置，以及层高与字号互算。不把 `ProjectOrthography` 断言成 `OrthographyDocType`，无语言层与指定书写体系按 design 的回退。正字法写入 `layers.orthography_id`，且必须属于该层语言，否则整次拒绝、原值不变。不提供、不保存字体颜色。字号、粗体、斜体需要新列并升 `user_version`，另写 ADR，不改 ADR-0126 正文。→ 验证：单库 vitest（写→关→重开读回；错配正字法被拒且原值未变；无语言层；拖层高改字号；改字号改层高；重置；颜色不落库）与页面 vitest
- [x] 分轨与单段指派（[#600](https://github.com/Abe-Junwei/Jieyu/issues/600)）见 design §1「分轨与指派」与 2026-11-22 用户决定。布局 `single`／`auto`／`one-per-speaker` 按稿加层存本机，切换布局不写锁。锁进 `layer_lane_locks`，一次事务先删后写；重复行号或 `speakers` 中无此人则整次拒绝，不查稿件归属。单轨默认一行，重叠时轮换并在层头计数；用户可手动临时展开一组重叠句，收起保留当前前景正文；自动分轨只在重叠处拆行；一人一轨每人固定一行，派生行号不入库。冲突用提示条说明，不写在层上；解开时只删这些说话人的锁。折叠临时展开不持久化。句段右键只指派这一张卡或清除，最近 3 人按本稿句段的最晚 `updated_at`（含正文更新）排序，其余按名字；复用 session edit `assign` 的撤销链路并支持清除。卡片显示名字，`speakerId` 从现有读模型补传到层行。去掉只读页「指派给列出的全部句段」。新建、批量、目录筛选与上下文栏指派留 #566。同层同说话人重叠仍由触发器整次拒绝。不挂 `TimelineLaneHeader`，不接 `useTrackDisplayController`。层控制器已 286 行，锁与布局用 `useDesktopTranscriptionLaneController.ts`，写锁用 `layerLaneLocks.ts`。精稿已在精稿页：自动分轨 `103:1`、一人一轨 `103:469`、单轨重叠 `103:937`、分轨冲突 `103:1405`、说话人菜单 `103:1873`。对照见 design「#600 分轨与说话人」。→ 验证：单库 vitest（锁写→关→重开；重复行号与不存在的说话人拒绝且原表不变；清除后重开；指派与清除可撤销；指派造成重叠则整次拒绝）+ 页面 vitest（三档布局、轮换、冲突标记、菜单最近 3 人、卡片名字）+ `npm run test:e2e:desktop-project -- --grep "speaker lanes"`
- [x] 1b-2（[#562](https://github.com/Abe-Junwei/Jieyu/issues/562)）边界：默认单边、Shift 联动、吸附、键盘微调、拖动预览、非法回退、同层同说话人（同一子轨）重叠／媒体范围拦截、撤销重做；新建与删除单段（复用 `createUnit`／`deleteUnitTree`）；时间码框半成品按 E02 存草稿、不回退。选中拖柄精稿已有，不另补。写入已落：`unitEdges.ts`、`unit_time_drafts`（user_version 30，ADR-0128）、按稿件撤销和重做。页面已接：选中拖柄、拖动预览、吸附提示、时间码草稿、共用边界、删除确认。→ 验证：页面 vitest 已过。收口补齐（[ADR-0129](../../../adr/0129-edit-receipts-and-undo-guard.md)，user_version 31）：编辑回执 `edit_receipts`（E01，回复丢失先查再按同一 id 重发一次）、撤销遇后续修改留栈并可显式放弃（E04）、时间码草稿基准冲突并排显示与按新时间重验（E02）、改时间不失效任何对象的守护测试（E03）、`E` 切换当前边界、波形上拖动新建、库端删除预览与 `ModalPanel` 确认。`modelRuns.test.ts` 里越出 8 秒媒体的新建段已改到 2–3 秒，`npx vitest run src/db/desktop/modelRuns.test.ts` 9 passed。`npm run test:e2e:desktop-project` 15 passed、3 skipped；其中 `transcription edge writes survive close and reopen` 经 Electron 写入共用边界、单边、新建、时间码草稿、删除并查询新建回执，关闭后重开读回，删除回执重开后仍为已提交。选段加空格播放不作为本项写入证据。现已整合到 `feat/desktop-shell-rail`，以集成构建验证结果为准；#562 已于 2026-11-20 关闭。E03 决定（2026-11-20）：库里没有依赖语段时间的对象，改时间不标待复核，保留 ADR-0129 第 6 条与 `schema.test.ts` 守护，将来出现此类对象时同一次改动接失效。#614 补测：细分卡方向键与时间码框、拖父段边界时的子段跟随提示均有 e2e，删除预览的关联层文本数有库端测试。波形区拖语段边界已补（#614）：主行选中卡的波形段左右缘出把手（单边，Shift 联动共用边界，Alt 关吸附）、顶部抓条整段平移并带走子段（`units.moveUnit`，一次事务、一步撤销，越出媒体、父段或同说话人相邻段被拒）；e2e `waveform handles resize…` 通过。调研结论：ELAN／Audacity 均以边缘把手加整体拖动，wavesurfer RegionsPlugin 的交互在桌面端关闭（`regionsInteractive: false`），故沿用旧版把手外观、自绘覆盖层复用现有边界控制器。平移时子段不做实时预览，松手后随动。选中段的整个波形区也可拖动平移；在已选中的段内再点一下，播放头落到点击位置；框选多个段时全部高亮（首段为主段，边界与键盘仍只作用于主段）
- [x] 行内正文（[#601](https://github.com/Abe-Junwei/Jieyu/issues/601)）选中后再点进入正文：光标、失焦保存、Esc 还原并退出；空正文留草稿。确信度不在本片改。→ 验证：页面 vitest 14 passed（2026-11-19 补输入法组字结束保存用例后）；`npm run test:e2e:desktop-project` 14 passed、3 skipped（转写页选段并空格播放通过）
- [x] 1b-3（[#563](https://github.com/Abe-Junwei/Jieyu/issues/563)）拆分：时间切点 + 文字位置、双新 id 与映射、跨切点分析待复核、回执与整步撤销。调研（2026-11-22）：Praat 按文本光标分正文，ELAN 在指定时刻拆开；身份、引用和撤销只按 ADR-0122 第 10 条与 E06，不沿用二者的左段旧 id，也不把 ELAN 正中拆的「两边同一原文」写进来。结论：适配。不新增依赖，不升 `user_version`。不调用 `deleteUnitTree`（它会清掉候选、批次、采纳、草稿和文本回执，也不处理没有外键的 `parent_unit_id`）。
- [x] 1b-4（[#564](https://github.com/Abe-Junwei/Jieyu/issues/564)）合并（2026-11-23 约定）：同稿同层同说话人、时间上紧邻的两段（中间可有空隙，也可夹着别的说话人，不能夹着同层同说话人的第三段）。均未指定说话人视作同说话人。新段新 id，两段旧 id 删除，旧→新记在这次编辑回执里，一步撤销。多段合并留 #566，一有一无或两段都没有时间留 #584。不升表以外的行为不改 `user_version`。录音多条升到 35 并另写 ADR，不迁移。34 版项目打不开，也不能先导出再导入。只读页 `DesktopProjectReadPage` 的合并这片删掉。
- [x] 1b-5 点层增删改移、同层同毫秒唯一。实现 82cb87cb7，[#565](https://github.com/Abe-Junwei/Jieyu/issues/565) 已关闭，列入 [1b 总收尾](https://github.com/Abe-Junwei/Jieyu/issues/567)。
- [x] 1b-6（[#566](https://github.com/Abe-Junwei/Jieyu/issues/566)）其余入口：多选（批量改说话人、批量删除、多段一次合并）、说话人与备注、修改确信程度、说话人目录筛选（FR-032）、部分转写（FR-066/068）、馆藏音频手动定位（FR-082）。单段指派与清除已改到 #600。本片仍做批量改说话人、新建说话人、说话人与备注、目录筛选；上下文栏的指派留在本片 → 验证：同上
- [x] 1b-7 人工验收和 CI 已核销，见[逐项验收](../desktop-4ws-slice1b7-untimed-alignment/tasks.md#本轮逐项验收2026-11-30)。
- [x] 旧页台账分项关账（[S7 对照](../desktop-legacy-isolation/tasks.md#s7-台账关账对照)）：只将 1b 已交且有桌面业务断言的子项标 ported；home／transcription 的后续子项保留原归属，语言／正字法／桥完整编辑归 3b，不作为 1b 已迁移。已核对本轮 20 个 1b／1c 子项及其业务断言；整体旧页后续归属保留 → 验证：`npm run check:old-path-exit`
- [x] 收尾（[#567](https://github.com/Abe-Junwei/Jieyu/issues/567)）：flag 开路径完整桌面流程；自用一周后决定默认值；用户本人抽验 → 验证：主路线图 1b 退出条件

### #567 观察与 1b 收尾已核销（2026-12-11）
用户本轮明确回复“已满一周，且无未处理的阻断问题”，核销实际自用观察，不用提交日期代替事实。desktopTranscriptionWorkspaceEnabled 默认 true 已有既定决定，本次不改开关。GitHub #565／#566／#600 已关闭，#584 本轮关闭，#567 随本次确认关闭为 completed（closed_at=2026-12-11T09:01:58Z）。
本轮完成旧页 1b／1c 子项对账及测试映射，台账守卫通过；home／transcription 的后续归属、3b 完整语言正字法、#329 Chromium 迁移及 S8 退场不冒充完成、不再错误作为本片实现缺口。1b 功能／观察收尾完成；安装包、真实模型与首发总验收保持独立。

## 开关退出与规格清理

- [x] [自动分段 #604](https://github.com/Abe-Junwei/Jieyu/issues/604) 与 [批量编辑 #566](https://github.com/Abe-Junwei/Jieyu/issues/566) 已关闭。#567 核销工作区自用观察，未决定批量编辑放量。
- [ ] 对照[开关注册表](../../../../src/ai/config/featureFlags.ts)与[工程规范 §5.5](../../../../ENGINEERING.md#55-feature-flag-工作流)，分别核对工作区、自动分段和批量编辑。2026-12-23 批量编辑和正文语言标记随工作区默认开放。构建时可分别设 `VITE_DESKTOP_TRANSCRIPTION_BATCH_EDITING_ENABLED=0` 和 `VITE_DESKTOP_TEXT_LANGUAGES_ENABLED=0` 回退。合并预览后改变语言范围、默认语言或正字法绑定须重新预览，涉及丢弃录音时也要复核。各项稳定一个发布周期后再清理开关和分支。
- [ ] [无录音文稿](../desktop-4ws-slice1b7-untimed-alignment/tasks.md#完成门)单独核销。退出前迁移工程合同、筛选设计、旧页台账、发布验收与路线图引用。[旧壳规格](../desktop-4ws-slice1-transcription-shell/tasks.md)另有未勾项，按 ADR-0051 分别核对，不联动删除。

- [x] 按 [ADR-0200](../../../adr/0200-desktop-fieldwork-review.md) P4、P5 复测拆分、层删除、引用保护与一步撤销。见[拆分、删除与重开验证](../desktop-fieldwork-metadata-model/design.md#手测调整验收)。
