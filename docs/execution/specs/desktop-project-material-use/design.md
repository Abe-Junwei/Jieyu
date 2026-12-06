---
title: 桌面项目素材使用设计
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-06
source_of_truth: desktop-project-material-use-spec
depends_on:
  - ./requirements.md
---

# 桌面项目素材使用设计

本篇确定功能、数据与验收合同。新精稿和正式格式号各有下一道确认，当前规格不占格式号。

## 1. 成熟方案扫描 / Research

- [调研方案](../../plans/desktop-manuscript-asset-relationships-research-2026-12-06.md)比较了 MAXQDA 的文档内媒体、Descript 的先入库再使用、ELAN 的主媒体和 Premiere 的源文件复用。采用从实际编辑动作保存引用，再从资料侧定位实际使用。
- 播放共用 [HTMLMediaElement](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement) 时间位置和跳转事件。音视频复用 Electron 已有安全媒体 URL、原生媒体元素和 [FFmpeg 流选择](https://ffmpeg.org/ffmpeg.html#Stream-selection)。仓库打包脚本关闭 ffprobe，使用已打包 FFmpeg 的有界解码检查，先跑三平台短夹具探针。
- 复用原件哈希身份、编辑回执、撤销及全部消费者反查。单靠扩展名无法确定音轨或格式，双播放时钟易漂移，逐资料查询反向引用也会放大开库成本。用真实音轨、单播放时钟与现有索引处理。
- 这次适配现有库和工作区，保持现有依赖。若打包媒体能力不足，先记录可重现的失败及影响，再为依赖变更单独决策。

## 2. 媒体入库、选源和播放

- 音视频候选复制并校验哈希后在受控临时文件上检查。逐项返回检查中、可转写、无可用音轨、暂不可播或损坏等状态。资格依据真实媒体流、有效时长及可用解码。可转写项共用一条 `media` 身份；正常入库即登记资料记录。保存在资料库的不可转写文件按附件身份处理，状态与理由同记录保存，重开读回。候选切换或取消后，迟到结果无法改变已提交记录。
- 同一内容再用遵循现有核验、去重和发布原语。数据库登记、回执和相关历史一次提交；已发布字节的失败处置按已有清理准入。两次并发导入同一原件须核验 ID 和字节数，文件格式过滤以实测支持集合为准。
- `manuscripts.media_id` 是稿件唯一转写源。同一个可用 media ID 可给多个稿件，原件保持一份。资料行上「用此文件新建转写稿」预填该 ID，仍由建稿确认写入，自动转写从工作区手动开始。重新选择或取消保留当前已提交结果。
- 在 `manuscriptMedia.ts` 的预览、写入与历史重放重查原源、活动任务、候选可用性和全部已保存句段时间／时间点，涵盖可恢复的层。既有稿有原源又有时间时，阻断换源和用解除再换源绕过；同身份重连只恢复原件可用性。一个稿从未有原源但已有时间时，首次选源继续走现有时间边界校验。选源、换源与重连都保留稿件正文及已有时间。
- 音频走现有播放器。视频用一个原生 `<video>` 媒体元素作为播放时钟，通过既有控制器供波形和句段跳转使用；声音由该元素播放。FFmpeg 音轨采样服务现有波形／转写输入。字节范围、元数据与快速跳转由现有受控协议扩展验证，重点覆盖变速、区间循环和快速切换稿件后的旧媒体事件。

## 3. 词条图片、使用位置与旧入口

- 词条的图片区展示已插入图片。选择器限定可用图片。选库内图使用现有资料身份；选本机图复用安全导入候选，将入库、插入词条和回执纳入一项操作。新图片排在末尾；同一词条上的同一资料只插一次，其他词条可复用。移除只删除本词条使用。
- 图片排序保存在词条图片关系上。实施候选在既有词条图片引用上加整数顺序列，按顺序、稳定关系 ID 读回；重排同时支持键盘操作。同一词条整组顺序一次写入，以图片 ID 集合及版本检查冲突。一次重排对应同一撤销步骤，一张图的排序和移除不改变其他词条的顺序。现有 LIFT 插图导入需要给出同一列的确定初序。
- 资料详情从 `manuscripts.media_id`、已插入词条图片、现有语段录音及其他真实消费者反查，标角色与对象，可用时跳转。预览、绑定及删除都按主进程的已提交状态判断。正在使用的资料继续受既有保护。
- 在运行时去掉项目级与通用写入口，UI 只保留目的明确的操作，领域命令同样按用途中限定目标。格式定义时清除无生产调用的项目级关系，逐条检查稿件／语段通用关系的消费者与完整包测试后收口。语段现有 `unit_text_audios`、词条导入插图与来源保护继续走各自真实路径。测试项目按新格式重建，既有输入文件按原项目边界保全。

## UI 精稿对照

- 既有基准实读 Pixso 文件 `va44BZLBUSYRQ7KoiO3PJw` 的资料页 `210:547` 与对象选择器 `193:28267`。对齐 [DESIGN 项目内容双视图](../../../../design/jieyu-paper/DESIGN.md#项目内容双视图) 和[浮层合同](../../../../design/jieyu-paper/DESIGN.md#浮层与贴边抽屉)，主要操作沿用墨色图文，状态与次要动作保持在对应对象附近。
- 下一步补资料状态与开稿、稿件选源与锁定、视频同步布局、词条多图选择和排序、反查与失败态精稿。新增帧经确认并实读后，逐帧补齐这里的对照，再改桌面 UI。

## 4. 落位与接口

| 状态/派生/异步/动作/导航 | 文件与职责                                                                                                                                                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 资料导入状态、预检与发布 | `electron/main.ts` 的候选与媒体协议、`src/db/desktop/projectAssetImport.ts`、`media.ts` 复用发布、文件保护与回执。                                                                                                          |
| 开稿、换源、启动和播放   | `DesktopProjectAssets.tsx` 装配资料入口；`useDesktopManuscriptCreationController.ts` 预选；`useDesktopRecordingAttach.tsx` 和 `manuscriptMedia.ts` 管动作与重查；`useDesktopTranscriptionMediaController.ts` 管同步与切换。 |
| 词条选图、顺序和编辑     | `DesktopLexiconPage.tsx` 装配；`DesktopLexiconAttachments.tsx` 复用已有图片区和打开路径；选择与多步写行为下沉词条 controller；`attachments.ts` 和 `projectAssetOperations.ts` 管真实引用。                                  |
| 反查、导出与清理         | `projectAssetAssociations.ts` 和 `useDesktopAssetUsesController.ts` 管反查和跳转；`projectAssetLifecycle.ts` 管使用保护；`projectExchange.ts`、`projectExchangePayload.ts`、`dailyBackup.ts` 管载荷与持有。                 |

写入口走既有 `operationContract`／`desktopCall`／编辑回执，DB 业务动作各自使用一个事务；页面只装配、绑定与渲染。用户可见文本用字典；controller 遵守 300 行与 hooks 上限，样式沿同一路径最多两层边框。

## 5. 格式、开放和验证

- 正式格式决策另写 ADR，局部修订 [ADR-0153 §3](../../../adr/0153-project-workspace-five-slices-and-multilingual-assets.md#3-资料库与附件生命周期) 的通用关联合同与 [ADR-0158](../../../adr/0158-project-assets-format-and-file-publication.md) 的数据载荷。按 [ADR-0154](../../../adr/0154-workspace-foundation-format-and-coordination.md) 相对届时已冻结主线排号，1d-3／1d-4 的版本先行。本规格不把当前分支的冻结值当下一版本。交换、备份、恢复、语段录音及共享文件持有都用新冻结的完整载荷验证。
- 新交互沿现有资料 UI 开关观察，关闭时保留独立的录音和词条基本工作入口；格式、安全校验和底层源锁两态一致。合并和发布阶段沿已有试用规则。
- [任务与验证](./tasks.md)覆盖格式合同、写后重开、并发／失败／未知结果与中英 Electron。视频成功以打包平台实播、对齐和音轨读取为准。
