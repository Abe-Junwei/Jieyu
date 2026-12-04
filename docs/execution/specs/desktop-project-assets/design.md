---
title: 1d-2 项目资料库 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-04
source_of_truth: desktop-project-assets-spec
---

# Design — 1d-2（技术草案）

## 1. Research

[BagIt](https://www.rfc-editor.org/rfc/rfc8493.html)提供全清单与校验和；[OCFL](https://ocfl.io/1.1/spec/)借鉴逻辑身份／物理内容分离；[RO-Crate](https://www.researchobject.org/ro-crate/specification/1.3/introduction.html)借鉴来源／许可／对象关系描述；[UK Data Service](https://ukdataservice.ac.uk/learning-hub/data-producer-support/preparing-data-for-sharing-and-reuse/technical-preparation/)区分工作与发布资料。
适配现有SHA-256存储、attachments发布状态与单库事务，不为日常编辑完整实现归档标准，不引新依赖。反模式是hash当来源身份、0词条链接即删、新DB行先提交而文件未发布、双份图片目录、普通复制活库。

## 2. 目录与当前代码

```text
项目/
  project.sqlite
  .jieyu.lock                 # 运行锁，不随包恢复锁
  media/<sha256>.<ext>         # 主录音原件
  sources/<sha256>.<ext>       # 导入来源原件
  attachments/
    objects/<sha256>          # 图片／文档／短录音等托管内容
    tmp/<operationId>         # 私有发布临时字节
```
openProject／importRecordingFile／foreignImport／attachments／projectExchange／dailyBackup已有上述基础；sources来源身份行不等于每行一原件；unit_text_audios也是附件消费者。现media的.partial并发和源变化保护需修实测，不把当前实现称完整。
哈希物理布局是已选方案，不新增images/docs副本目录；文件类型展示由MIME/kind。波形／缩略图缓存按项目＋hash＋生成器版本放本机cache候选，不进必要项目载荷；导出显式外部位置，备份必须项目外。原EXIF等不静默修改；转码／裁剪等若将来做，另存派生及来源，不能覆盖原件。

## 3. 身份与关联候选

| 对象 | 真源与合同 |
| --- | --- |
| 物理文件 | 复用media与attachment_files等既有字节身份／hash／相对路径／大小，不另复制Blob；安全根内路径校验 |
| 项目资料记录 | 新领域载荷候选保存资料ID、file引用、显示名／说明、来源、许可、访问限制、删除保留状态及字段修订；不同记录可引用同字节 |
| 对象关联 | 封闭project/manuscript/unit/lexeme目标，主进程校验同项目存在与生命周期；用途备注、不可放宽的限制独立，移除关联不删资料 |
| 文件引用保护 | 统一枚举所有资料记录、词条、unit_text_audios、新关联及undo／snapshot pin；不存可能漂移的ref_count，不只看Dashboard当前列表 |

这不是既有schema已具备：字段／表关系、media和附件共用字节的界线、kind其他类型与所有消费者同片锁格式及重建，不给真实库补列。旧attachment_links显示名与新统一资料名需显式映射，不能双写成两个真源。
软删除／保留复用manuscripts已有deleted_at、retain_until、reminder_shown_at及二者同空／提醒只属已删记录的CHECK模式；清理还须实际提醒后7天与全部持有保护，不能只复用日期列。现attachment_files.kind的CHECK只含image/audio/document，other扩展须进1d-2格式ADR及冻结／交换合同。
资料库持有独立存在权：零对象关联仍有效，显式软删也保留期内文件保护。关联更严格限制的比较对未声明状态保守处理，不能当作可比的“open”；访问标记不是本机安全边界。

## 4. 发布、删除与历史

临时字节→完整hash校验→同文件系统发布→资料／关联／回执同事务登记；同hash新记录不合并来源，重复导入先预览选复用／新记录；文件事务外阶段按ADR-0095保身份处理失败／未知。
新增所有者前先替代0095仅词条／零链接收尾逻辑；旧词条入口与口译等既有消费者也必须接统一清理准入。显式删前列引用、先处理；保留90天且实际提醒后7天，撤销／备份／其他资料仍持有则不移字节。只有经确认的物理收尾后才能删文件行；路径不存在不是成功证据。
软删、恢复、名称说明与关联写入在本片就产生项目级稳定历史步骤、前后态和后改保护，跨对象共享记录；撤销导入也须保任何后续使用，不回收被共享内容；完整项目创建不在此撤销范围。
备份依[SQLite Online Backup](https://sqlite.org/backup.html)及现文件规格先一致快照／pin再复制清单；关闭后可整个目录复制。更新projectExchange、dailyBackup与相关快照序列化，新资料缺字节不得报完整成功；大包实现与五格式不抢做。

## 5. 落位与UI准入

项目资料集合明确选中“项目资料”标签后，主操作固定“导入资料”，标题搜索限当前项目的资料显示名／多语言标题，卡片列表共享查询；未匹配不改按钮或冒充空库；项目概览摘要与文稿页统一在顶部，不在资料列表底部重复。项目资料的卡片／列表、默认卡片、本机记忆、类型图标与元信息及交互共用[Dashboard design §8](../desktop-project-dashboard-foundation/design.md#8-项目内容双视图规划用户已确认精稿待审)，不另定义第二套；录音修改时间、图片尺寸及资料聚合字段须本片明确来源与格式，未定前只画未知值。用户已确认规划；初稿节点为卡片／列表181:29433/29674、暗181:29911/30152，960亮181:30389/30600、暗181:30807/31018；缺失181:32663/32874；卡片底部宽亮181:33862、暗181:34258；两张重复宽列表底部稿已删除，当前宽列表181:29674/30152，窄181:34654/34825及缺失181:34992/35163。资料视图已随37帧逐图复核；本轮按用户要求同步48px连续列表与独立FileHeadphone类型图标，密度和元信息合同只引用Dashboard §8，修正缺失／损坏时修改时间丢失及语义色点后静态通过，用户视觉确认仍待。本轮仅类型／元信息／布局精稿，不代替本片尚未绘制的资料导入／关联／生命周期完整流程，也不前移实现到1d-1。

state/routing：候选useDesktopProjectAssetsController和Dashboard资料区；actions/effect：候选projectAssets.ts领域模块，沿desktopCall/operationContract；已有attachments、mediaCleanup、attachmentHold、foreignImport、projectExchange、dailyBackup维持各自职责。页面不传表名／fs路径，hook<300行／≤12hooks。
UI需Pixso完整资料列表、四类使用位置、重复内容选择、关联编辑、缺失／不支持预览、删除阻断／保留提醒／恢复、未声明、保存失败／未知及中英明暗窄窗。资料导入／关联／生命周期全流程仍待补齐；现有双视图与目录稿不冒充这些流程或运行验收。
定向：`npx vitest run src/db/desktop/attachments.test.ts src/db/desktop/attachmentHold.test.ts src/db/desktop/mediaCleanup.test.ts src/db/desktop/projectExchange.test.ts src/db/desktop/importRecordingFile.test.ts`；新增资料注册入口与统一引用／保留期／项目历史测试同片补。
Electron 1d-2：四类关联→重复导入两种选择→解除最后关联仍在→引用中删除阻断→软删恢复／后改拒撤→备份／关项目搬目录重开；注错记录原件hash与DB/文件状态。只读写入拒绝与完整模式归查询协调D11，未交付仍busy，不阻本片或1d-5；本片依1d-1历史／格式底座。
顺序与D03–D05销账只见[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md#项目工作区五片执行与销账)／[账本](../../governance/project-workspace-forwarded-scope.md)。
