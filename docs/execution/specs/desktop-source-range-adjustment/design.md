---
title: 完整换源与转写范围调整设计
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-07
source_of_truth: desktop-source-range-adjustment-spec
---

# 完整换源与转写范围调整设计

## 1. 成熟方案扫描 / Research

- ELAN [媒体同步](https://www.mpi.nl/tools/elan/docs/manual/Sec_Synchronizing_video_files.html)支持输入已知 offset，也支持两份媒体找到同一事件后应用对应偏移；已有标注可再整体平移。[Shift annotations](https://www.mpi.nl/tools/elan/docs/manual/Sec_Shifting_annotations.html)支持全部层及选中范围。借鉴明确对应位置，而不是依据时长差猜偏移。
- ELAN [保存选区](https://www.mpi.nl/tools/elan/docs/manual/Sec_Saving_a_selection_as_eaf_file.html)支持把选区另存为转写文件，可同时用脚本截媒体；跨边界标注会缩到选区内。这是提取片段的直接先例，但「自动缩时间、保留正文」在本产品多层标注中需明确复核规则，不能把正文也按比例切词。
- Praat [TextGridEditor](https://www.fon.hum.uva.nl/praat/manual/TextGridEditor.html)提取声音选区可保留原时间或从零开始。入口应展示旧范围与新零点对应，而不是只给含糊的正负偏移。
- Premiere [重连媒体](https://helpx.adobe.com/ca/premiere/desktop/organize-media/ingest-proxy-workflow/relink-offline-clips.html)支持按源时间码对齐；没有可靠时间码的普通田野 WAV 不能据此自动确定任意片段的位置。
- Descript [Replace File](https://help.descript.com/add-and-manage-media/replace-file)要求同内容、同时长，且不重新生成转写／对齐；不适合作为两个范围调整场景的直接操作合同。
- 结论：适配 ELAN 的对应起点／整体平移和选区提取模式，复用既有菜单、资料选择器、时间输入、试听及历史。设计把组合动作串成一次确认，而不是要求用户分开平移、换源和删除。暂无新增依赖。

完整方案及唯一待办批次见[执行计划](../../plans/desktop-source-replacement-plan-2026-12-07.md)，包括实际音轨、输出、跨界、历史坐标、事务、写后重开和验收矩阵。以下为交互摘要，均仍待确认。

## 2. 入口与行为草案

- 主入口保持在顶栏时间码右侧媒体名旁的 FileHeadphone 图标；标准菜单原有两项不变，分隔线后加两项范围操作。
- 「换录音并定位转写…」打开既有资料选择，再在一个表单中显示稿件开头正文及原时间，并指定其对应新录音的位置；试听此处。按新位置减原时间，给出移动方向／差值及一条句段映射示例，点击“预览变更”进入全部受影响对象确认。
- 「仅保留部分转写…」有时间选区则预填，没有则让用户输入；选择已截取文件。新文件零点与原范围起点对应，显示完整保留、范围外移除及跨界待处理内容。
- 波形右键的快捷项只在有真实连续时间选区时出现，带入同一表单。精稿展示新增项所在局部，实际实现须保留命中句段时的既有操作。
- 最终变更预览仍须补齐：完整对象清单、跨界句段处理、确认与未知结果状态；本轮入口稿不授权猜测这些规则。跨界是否按 ELAN 缩时间并标待复核、还是强制逐条编辑，为待确认产品决定；片段结果默认另存新稿（ELAN 做法）还是原稿内可撤销修改，也待确认，本轮入口稿不冻结保存方式。
- 改动仅限当前稿或另存的新片段稿；其他稿件不动，定位平移不改正文。裁剪组合操作一次记录恢复所需的旧源和被移除内容，撤销先恢复可用的旧源／旧范围，不能用无媒体归属的全局历史最晚时间机械阻断合法裁剪。
- 取消预览不写稿件（此前独立导入的资料不随之回滚）；返回与 Esc 回到原触发入口；忙碌／结果未知时不能提交新操作。新旧原件继续沿 ADR-0168 的身份和可用性合同。

## 2.5 UI 精稿对照（待确认）

沿 `DESIGN.md` 与 `design/jieyu-paper/DESIGN.md` 的浮层／表单合同。已实读 Pixso 基准 `217:684`／`217:2215`，公共 Menu `11:29840`、MenuItem `11:29819`、Input `11:29516`、Button `11:29237`；使用实例和语义颜色，不改公共主件。

评审组：[222:1](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=222%3A1)。合成数据；仅设计，尚未实现。

| 帧 | 场景 |
| --- | --- |
| `222:4` | 1440 亮色：既有媒体菜单增加两项便捷入口；264 px、32 px 行高。 |
| `222:555` | 波形选区右键：直接保留选区并换媒体；范围自动带入。 |
| `222:1102` | 定位转写：稿件开头 00:20 → 新录音 10:00，整体后移 09:40。 |
| `222:1673` | 保留部分转写：范围预填、新文件与零点对应、保留／移除／跨界摘要。 |

四帧已有截图检查；本次定位帧修正锚点与差值后再次截图核对；表单内容 Hug，标题、正文和按钮均在同一 Modal 壳内。按钮高 32 px，界面正文 14 px；宽窄、暗色及完整预览流程随下一轮确认补齐，不宣称运行验收。

## 3. 依赖与后续实施门槛

当前只新增 draft 规格和精稿，无生产代码、格式、依赖或 feature flag 变更。用户确认入口与跨界口径后，先定新组合领域操作／controller 落位，按执行计划冻结组合历史 ADR 并实施；视觉继承现有纸本工作台，不另建播放器或全局工具栏。

相关决定：[ADR-0168](../../../adr/0168-source-version-audio-bounds.md)。新组合操作需另行评估历史语义，不能直接放宽既有普通换源锁。
