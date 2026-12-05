---
title: 1d-2 项目资料库 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-05
source_of_truth: desktop-project-assets-spec
---

# Design — 1d-2（技术合同与流程精稿已确认，实现收口，CI整体验收中）

## 1. Research

[BagIt](https://www.rfc-editor.org/rfc/rfc8493.html)提供全清单与校验和；[OCFL](https://ocfl.io/1.1/spec/)借鉴逻辑身份／物理内容分离；[RO-Crate](https://www.researchobject.org/ro-crate/specification/1.3/introduction.html)借鉴来源／许可／对象关系描述；[UK Data Service](https://ukdataservice.ac.uk/learning-hub/data-producer-support/preparing-data-for-sharing-and-reuse/technical-preparation/)区分工作与发布资料。
适配现有SHA-256存储、attachments发布状态与单库事务，不为日常编辑完整实现归档标准，不引新依赖。[Node fs](https://nodejs.org/api/fs.html)不保证copyFile原子性；本片选独占临时文件＋link不覆盖发布，见[ADR-0158](../../../adr/0158-project-assets-format-and-file-publication.md)。[SQLite查询规划](https://sqlite.org/queryplanner.html)用于核反查索引，不把全表扫描藏在逐资料查询里。反模式是hash当来源身份、0词条链接即删、新DB行先提交而文件未发布、双份图片目录、普通复制活库。

## 2. 目录与当前代码

```text
项目/
  project.sqlite
  .jieyu.lock                 # 运行锁，不随包恢复锁
  media/<sha256>.<ext>         # 主录音原件
  sources/<sha256>.<ext>       # 导入来源原件
  attachments/
    objects/<sha256>          # 图片／文档／短录音等托管内容
    tmp/<随机UUID>         # 私有发布临时字节
```
openProject／importRecordingFile／foreignImport／attachments／projectExchange／dailyBackup已有上述基础；sources来源身份行不等于每行一原件；unit_text_audios也是附件消费者。A批文件发布子步已将录音、来源文件与附件接到projectAssetFiles，使用唯一独占临时文件、完整hash校验及link不覆盖发布，失败只清理本次私有临时文件。格式／词条及保护已由A成组交付，见§8；已有复制后hash检测源变化，C批补完整回归，详见[实施方案](../../plans/desktop-1d2-project-assets-implementation-2026-12-05.md)。
哈希物理布局是已选方案，不新增images/docs副本目录；文件类型展示由MIME/kind。波形／缩略图缓存按项目＋hash＋生成器版本放本机cache候选，不进必要项目载荷；导出显式外部位置，备份必须项目外。原EXIF等不静默修改；转码／裁剪等若将来做，另存派生及来源，不能覆盖原件。

## 3. 身份与关联合同

| 对象 | 真源与合同 |
| --- | --- |
| 物理文件 | 复用media与attachment_files，新增project_source_files仅登记现sources原件；字节身份／hash／相对路径／大小，不另复制Blob；安全根内路径校验 |
| 项目资料记录 | project_assets保存资料ID、media／attachment／source原件三选一引用、显示名／说明、来源、许可、访问限制、删除保留状态及修订；不同记录可引用同字节 |
| 对象关联 | 封闭project/manuscript/unit/lexeme目标，主进程校验同项目存在与生命周期；用途备注、不可放宽的限制独立，移除关联不删资料 |
| 文件引用保护 | 统一枚举所有资料记录、词条、unit_text_audios、新关联及undo／snapshot pin；不存可能漂移的ref_count，不只看Dashboard当前列表 |

精确DDL／索引／触发器、候选38全量hash／表清单、版本拒绝矩阵见ADR-0158；A批按该冻结记录启用新格式，不给旧库补列。A批格式启用时同步切词条全部读写及必要回执／历史，统一资料名为唯一真源，不留旧attachment_links.display_name继续写的过渡期。P0一并冻结反查索引及查询计划。
软删除／保留复用manuscripts已有deleted_at、retain_until、reminder_shown_at及二者同空／提醒只属已删记录的CHECK模式；清理还须实际提醒后7天与全部持有保护，不能只复用日期列。other扩展及所有交换消费者按ADR-0158同片切换。
资料库持有独立存在权：零对象关联仍有效，显式软删也保留期内文件保护。资料基础限制＋关联追加限制均保留，不对自由文本比较宽严，未声明不能当open；访问标记不是本机安全边界。

## 4. 发布、删除与历史

临时字节→完整hash校验→同文件系统发布→资料／关联／回执同事务登记；同hash新记录不合并来源，重复导入先预览选复用／新记录；文件事务外阶段按ADR-0095保身份处理失败／未知。
新增所有者前先替代0095仅词条／零链接收尾逻辑；旧词条入口与口译等既有消费者也必须接统一清理准入。显式删前列引用、先处理；保留90天且实际提醒后7天，撤销／备份／其他资料仍持有则不移字节。只有经确认的物理收尾后才能删文件行；路径不存在不是成功证据。
软删、恢复、名称说明与关联写入在本片就产生项目级稳定历史步骤、前后态和后改保护，跨对象共享记录；撤销导入也须保任何后续使用，不回收被共享内容；完整项目创建不在此撤销范围。
当前JYM沿同步表＋字节打包路径，同一读事务及会话文件hold覆盖读取窗口；异步化才另加lease或原生backup，不把现实现说成Online Backup。关闭后可整个目录复制。更新projectExchange、dailyBackup与相关快照序列化，新资料缺字节不得报完整成功；大包实现与五格式不抢做。

UI flag仅控界面，关闭时新格式与文件保护仍生效；用户2026-12-05确认只有可重建合成项目，本次不加migrator，保留旧目录并拒绝，在新目录重建后自用一周。若出现需保留数据，先另定转换及恢复ADR再开放真实数据写入。

## 5. 落位与UI准入

项目资料集合主操作固定“导入资料”，搜索display_name（一个可含多语Unicode的名称，不另设翻译映射）；卡片／列表及顶部概览沿[DESIGN双视图](../../../../design/jieyu-paper/DESIGN.md#项目内容双视图)。原集合节点181:29433/29674、暗181:29911/30152、窄181:30389/30600与181:30807/31018继续有效，不重做1d-1文稿浏览。

## UI 精稿对照

新流程在Pixso文件va44BZLBUSYRQ7KoiO3PJw、独立页193:1「1d-2 · 项目资料库 · P0待审」；86帧及全部节点、提交／取消／未知与键盘合同见[ui-flow](../../plans/desktop-1d2-project-assets-ui-flow-2026-12-05.md)。DESIGN §4–6／双视图为唯一视觉合同，复用公共控件与语义变量；按用户反馈同步公共Modal的高度Hug配置及设计系统示例，表单内容改壳内自动布局。
覆盖导入／重复选择、四类关联、用途／追加限制、信息／使用位置、软删／实际提醒／恢复／永久清除、图片／音频／不支持预览、缺失／损坏／重连、保存失败／未知／冲突／离开、拆合关系及集合空／加载／失败。主对照中亮1280／英暗960，关键表单交叉主题宽度及720×640滚动另有稿。
目前是静态设计及代表帧截图检查，70个普通正文视口结构无越界，4个短窗稿有意滚动；用户已确认精稿及自适应修订；真实焦点／业务运行仍待，不能以静态设计销账。
state/routing：候选useDesktopProjectAssetsController和Dashboard资料区；actions/effect：候选projectAssets.ts领域模块，沿desktopCall/operationContract；已有attachments、mediaCleanup、attachmentHold、foreignImport、projectExchange、dailyBackup维持各自职责。页面不传表名／fs路径，hook<300行／≤12hooks。
A新增projectAssetFiles.ts归并attachments／录音／foreignImport共享发布安全逻辑，projectAssetReferences.ts负责三类字节及全部真实消费者／hold查询；projectAssetHistory.ts只适配现栈。新UI风险门固定desktopProjectAssetsV1Enabled／VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED，默认false，A再注册；领域与格式不随flag回退。
定向：`npx vitest run src/db/desktop/attachments.test.ts src/db/desktop/attachmentHold.test.ts src/db/desktop/mediaCleanup.test.ts src/db/desktop/projectExchange.test.ts src/db/desktop/importRecordingFile.test.ts`；新增资料注册入口与统一引用／保留期／项目历史测试同片补。
Electron 1d-2：四类关联→重复导入两种选择→解除最后关联仍在→引用中删除阻断→软删恢复／后改拒撤→备份／关项目搬目录重开；注错记录原件hash与DB/文件状态。只读写入拒绝与完整模式归查询协调D11，未交付仍busy，不阻本片或1d-5；本片依1d-1历史／格式底座。
顺序与D03–D05销账只见[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md#项目工作区五片执行与销账)／[账本](../../governance/project-workspace-forwarded-scope.md)。

## 6. P0技术证据（2026-12-05）

P0设计探针（规划提交55c8f82d）：12组通过；完整候选DDL hash为e43c53ce7c44b05349c6edf1bc11e0f1e71255782ac76a9a8b32a3b08ee3809d，48表；这是P0时的证据，A批实现已同步生产冻结。1万资料／4万关联下13条反查均SEARCH相应索引，包括来源provenance表达式索引；无全表SCAN。SQL反例、事务回滚、FK依赖顺序载荷重装／提醒重置、关闭重开、旧partial截断复现、新link发布交错与源变化检测通过。
这是Node内置SQLite与本机文件原语的设计证据，不是生产领域入口／真实JYM打包／Electron／跨平台验收。A批已由better-sqlite3与真实操作测试接替，实验脚本删除，不长期保留第二套领域实现。
本地`npm run typecheck`通过；schema／formatFreeze／attachments／importRecordingFile四文件23项Vitest通过，仅证明当前37基线未受本轮规划改动影响。

高度修订见UI流程 §6：74个弹窗改内容Hug，短内容不填满预估高度，85vh仅上限；组件主件与设计系统同次更新。

## 7. A批文件发布子步（2026-12-05）

生产入口已复用projectAssetFiles：录音文件复制、foreignImport来源及媒体、词条／口译附件发布。同步字节独占open写入并fsync，异步复制以COPYFILE_EXCL写随机临时文件；复核hash与根／父目录身份后link发布，既有目标只校验复用，不用rename覆盖兜底。拒绝托管父目录符号链接与目标符号／硬链接；收尾核临时inode，不删被替换的对象。SQL失败不删除已经发布的内容，避免伤及其他消费者；未登记孤儿仍保留，后续统一回收负责判定。

回归包含真实录音入口12路同hash并发，以及在共享文件模块强制暂停B半份复制、让A发布后再继续B的交错；检查正式字节、两路结果、源文件不变及无私有临时残留。来源导入通过SQL注错验证事务回滚、正式字节保留、关闭重开及重试成功。此子步不启用候选格式：格式、词条新投影、历史及载荷保护仍须同组交付；本片及A批未销账。用户手册操作入口与步骤不变，无须新增说明或截图。

验证：projectAssetFiles／importRecordingFile／attachments／foreignImport／recordingClips／projectExchange共70项Vitest通过；typecheck与定向ESLint通过。隐藏Electron定向2/2通过（首次录音须配置、词条真实附件图片打开）。check:changed、architecture-guard、desktop-selectors、docs-governance、dev-agent-workflow-verify与agent-evals:smoke 7/7通过；既有热点及规划路径WARN保留，不改基线。尚未验证Windows文件系统与完整desktop-flow。

## 8. A批格式与旧词条入口

2026-12-05实施继续复用精稿：本次MCP重读解除关联帧193:16909／193:17166（中文亮1280／英文暗960），合同为只解除当前关联、资料保留。旧DesktopLexiconAttachments本次只补父资料／关联版本透传与解除后保留的字典反馈，移除解除后直接调用物理清理的链；新资料工作区与选择流程留U，现有按钮布局不扩展。关联ABA或后改由事务内版本重查拒绝，界面只刷新真实结果，不凭旧列表授权清理。

格式与保护实现：冻结记录与人工schema合同同次切换；旧词条publish/list/read/remove只读写project_assets／project_asset_links，原attachment_links不存在。导入及解除通过edit_receipts与候选历史同事务提交；父资料版本、关联版本及稳定frameId保护ABA／后改，重开不重建会话栈。录音与来源文件同事务登记资料，普通口译仅文件登记；清理分别查真实消费者、全部保留资料、undo／redo与快照hold。媒体来源身份不再静默断开；持久intent／unknown阻断新引用、恢复及完整备份，重启后不重复发起不确定垃圾箱调用。

完整JYM与dailyBackup同一同步读事务／字节持有窗口读取所有新表及三类文件，来源文件取登记与provenance并集并核hash；文稿JYT只取所选稿／段及保留词条的资料闭包。恢复清旧提醒；日期／90天保留、文件身份及来源登记由公开打开／载荷完整性门核验。新UI门已注册、默认关闭，领域与格式不受它控制。B–E的四类关联公开操作、元数据patch、完整生命周期与资料库UI仍待实施。

结构写入暂以共享守卫阻断仍带资料关联的语段／子树拆分、合并与删除，防止静默把关联留左边或遗漏子树。显式分配及同一步跨对象撤销在B/U实现后再开放，当前不是完整分配交互。

验证：桌面领域全套86文件／668项通过，保留1项仓库既有skip；最新资料／拆分／合并专项71项、来源／交换28项通过，包含13条索引SEARCH（1万资料／4万关联）、回执失败原子回滚、丢回复查证、后改／ABA拒绝、真实消费者阻断撤销、公开打开拒绝坏日期／保留状态且不改库。隐藏Electron默认关态3/3（口译录制清理、首次录音配置、词条真实图片打开→解除→字节留存→重开）；新UI门开启态词条同流程1/1。typecheck、定向ESLint、check:changed、architecture-guard、desktop-selectors、docs-governance、dev-agent-workflow-verify通过；agent-evals:full 25/25。现有热点／规划路径WARN未扩白名单。未跑Windows／完整CI desktop-flow，B–E不销账。

最后时间语义回归：解除／恢复关联只递增版本与关联时间，不改资料信息修改时间；资料／共享历史／口译持有26项专项通过，最新typecheck与定向ESLint通过。

## 9. B批资料及关联操作

复用A的SQLite事务、edit_receipts与projectAssetHistory，不增格式、依赖或历史栈。领域写入落projectAssetOperations.ts，资料与封闭目标读写类型沿projectAssets.ts，边界校验沿desktopInputChecks.ts；operationContract／desktopCall／client只注册及透传。此批不改界面，继续使用已确认的UI合同，资料库工作区留U。

公开assets.get/list/patch/link/linkPatch/unlink：资料仅编辑显示名／说明／来源／许可／访问文本，关联仅编辑用途及追加限制，不能修改文件身份或既有关联目标。空白可选文本归NULL，非空内容保留原文。新增／修改关联检查当前项目目标、宿主层与文稿生命周期、词条entry类型及文件可用状态；解除只移链接。父资料版本与现存关联版本须同时匹配，已知操作号先返回原结果；与旧词条适配器共用assets.link／unlink回执语义，检查载荷时选择对应封闭验证器。

修改同一资料影响的所有关联稿件共享项目／稿件frame；重放前再核新恢复的目标可用性；未改变的既有保留关系不视为新增。资料信息时间只随信息提交／撤销变化，关联改变只推进父版本及关联时间。无变化的提交保回执但不推进版本／历史；取消只读或不发请求，没有写入。字段基础限制与追加限制分别保留，清空追加不清基础，不推断自然语言许可宽严。

B历史补充：信息编辑／撤销保留未改变关联的版本与时间，已有保留稿件关联也能撤销信息修改；新恢复关联则重新校验目标。发生关联内容变化时版本取大于当前／快照版本的值，不倒拨。

B验证：先加真实入口回归确认缺少assets.patch时失败，再接公开操作；B专项18项、与共享历史及A资料回归合计38项通过，check:changed所选52项通过。桌面领域全套87文件／686项通过（1项仓库既有skip；其后新增保留关系回归及历史修订由最新专项覆盖）。隐藏Electron中英文真实预加载／IPC路径2/2：四目标建立、信息／关系修改、共享撤销、解除到零关联、重开信息保留。typecheck、定向ESLint、architecture-guard、desktop-selectors、docs-governance、dev-agent-workflow-verify与agent-evals:smoke 7/7通过；格式保持A冻结记录，未加依赖、未开放新资料UI。

## 10. C批私有候选底座（部分实现）

复用A的文件发布原语，将复制与发布分开：候选先以随机独占临时文件复制、fsync并复核hash，确认前不发布正式文件、不写资料或文件表。既有录音／来源复制入口仍通过同一封装立即发布，行为不变。候选复制后使用自己的已验证字节，不再依赖用户原路径；正式发布后保留校验／重试能力，数据库失败不反向删除正式字节。同步复核使用固定64KiB缓冲，避免大录音整份读入内存。

候选只在主进程内存保存私有路径，描述仅返回候选号、原文件名、hash、大小、类型及当前重复资料。类型来自扩展名，不能作为可信内容鉴定或执行授权。重复反查覆盖录音、附件、来源三类文件，保留各资料独立信息；候选绑定项目会话、epoch、窗口及目录，错误作用域拒绝访问与取消，关闭／切换／重开项目清除临时文件；异步复制完成后会话已失效则立即丢弃。窗口销毁入口与公开IPC已由§11接通；本子步的内存作用域检查与后续真实窗口生命周期验证分开记录。

底层另提供同hash重连原语：缺失文件可不覆盖发布；已有错误字节先保存在同目录随机`.corrupt-…`文件，再发布校验后的文件。普通发布继续拒绝冲突。孤儿诊断文件按A的失败保护留存，不冒充已登记的备份内容；重连的资料身份、清理状态和回执事务守卫后由§12接通。

本子步仅为C底座，公开导入确认／复用或新建事务后由§11接通；预览授权、缺失诊断及UI仍待，C任务保持未勾选。无格式、依赖、页面或设计组件变更，用户操作入口不变，无需手册截图。

C底座验证：桌面领域全套88文件通过／1文件既有skip，696项通过／1项既有skip；其后补充三类文件重复反查与复制中源变化，最新候选／发布专项19项通过。候选测试确认零登记、取消清理、错误窗口／epoch拒绝、真实项目重开失效、过期异步复制清理与独立重复信息重查；发布测试确认确认前不发布、取消不删已发布字节、私有副本受损拒绝及错误原件留存。隐藏Electron首次录音配置／原生导入流程1/1通过，验证旧入口仍可用，不代表新候选IPC或UI已交付。typecheck、定向ESLint、check:changed所选26项、architecture-guard、desktop-selectors、docs-governance、dev-agent-workflow-verify及agent-evals:smoke 7/7通过；既有WARN保留，未跑Windows与完整desktop-flow。

## 11. C批导入确认与原生桥接（部分实现）

复用既有native dialog／preload／desktopOperations、封闭校验、edit_receipts、projectAssetHistory及withHistoryTransaction，不增加存储格式、依赖或历史栈。原生chooseProjectAsset只把私有候选描述交给渲染层；主进程从event.sender取窗口ID，候选无法由渲染层传路径或伪造owner授权。选择期间核项目epoch与窗口存活，窗口销毁清掉所属候选；项目生命周期清理沿§10。

公开assets.candidate／cancelImport／import：确认必须明确new或reuse，关联可空或为四种封闭目标之一。new创建独立名称／说明／来源／许可／访问文本；相同hash优先复用已有附件、录音或来源的可用且实际校验通过的文件身份，不再复制正式原件。reuse检查当前资料版本、未删除状态及实际同hash字节，只增加指定关联，不改原资料信息；已有关联继续按B合同拒绝重复。同名异内容不合并，缺失／损坏／unknown均不靠本次普通导入修复或覆盖，重连路径仍待接通。

确认服务持有最外层同步事务，资料、可选关联、回执、项目／稿件共享frame一起提交，成功后才消耗候选。SQL失败保候选，已发布字节沿A保留以便查证重试；不以回滚删除正式原件。操作号同载荷返回原结果，异载荷拒绝；回执摘要加主进程窗口ID，units.inspectEdit选择对应封闭验证器并补同一owner，丢回复可查证。重开后仍可查同窗口已提交的原号，旧候选不能作为新号使用。仅复用而无新增关联时保回执但不添历史或推进信息版本。

本子步不改桌面页面及共享组件，尚无资料库导入选择UI；继续沿已确认的精稿在U实现。轻预览／显示诊断与重连后由§12接通，C完整退出仍待故障矩阵核验。用户操作入口未开放，不新增手册步骤。

C确认验证：先由真实assets.import入口测试确认缺少操作时失败，再注册实现。导入专项14项通过，覆盖确认→重开读回、共享字节独立信息、复用关联撤销／重做、项目／稿件共享frame、回执SQL注错全回滚与候选重试、失回复查证、跨窗口拒绝、封闭字段、清理unknown／版本／目标／字节不匹配拒绝、取消零登记、三类文件复用及完整包恢复原字节。桌面领域全套89文件／711项通过（1文件／1项仓库既有skip；其后补的完整备份恢复由最新14项专项覆盖），check:changed选中42项通过。隐藏Electron中英文4/4：现有资料关联流程与新增原生候选确认／重复新建／复用／取消／重开原号读回；真实第二窗口销毁后候选失效且tmp为空、用户源文件不变。typecheck、领域定向ESLint、architecture-guard、desktop-selectors、docs-governance、dev-agent-workflow-verify及agent-evals:smoke 7/7通过；既有WARN保留，未跑Windows与完整CI desktop-flow，不把桥接测试当资料库UI验收。

## 12. C批内容诊断、轻预览与同hash重连

复用Node文件校验、既有jieyu-media协议与浏览器原生图片／音频解码，不加依赖或持久化格式。assets.inspect异步核实际字节hash、路径及文件身份，明确ready／missing／corrupt／unsafe／unresolved；实际大小来自文件，主录音时长仅取已知领域值，未知时长和未解码尺寸为null。少量文件头白名单只选择可尝试的栅格图片／音频解码器，不当完整格式验证；最终能否解码由原生解码器判定。HTML、SVG、PDF及伪装图片不发预览URL，不执行或嵌入文档。

assets.preview为每次打开单独发媒体token及previewId，异步核验与打开期间持有具体文件。返回URL不包含本地路径；授权复核窗口存活、项目epoch、路径和原inode／大小／mtime／ctime，变化则失效。assets.releasePreview只释放本窗口／项目／epoch的预览，不能撤销主录音token；关闭窗口、切换／关闭／重开项目统一释放。主进程异步读取不跨await持有SQL事务，过期后先拒绝，再避免访问已关闭的库。

assets.reconnect只接受同hash候选、当前资料版本与可用清理状态；预览／读取正在持有文件时拒绝。按原media／sources／attachments位置恢复，含既有项目根内音频位置的窄兼容，仍拒绝其他根文件及链接路径。错误原字节保留为同目录随机.corrupt-文件，正确副本通过独占临时文件和不覆盖发布恢复；原资料、文件ID、关联、来源许可、版本和信息时间均不改。修复物理内容不可撤回到损坏字节，不增加信息历史；回执沿assets.import语义并绑定窗口，失回复查证可恢复原结果。回执提交失败也保留已恢复字节，候选可重试，不删除正式原件。诊断孤儿沿A保留且不冒充已登记备份载荷。

此批仍只接领域／原生桥接，无页面或共享组件改动；资料库图片／音频面板、尺寸展示及错误反馈在U按已确认精稿接线。C的完整故障矩阵与整片退出仍随E核验，不把接口通过当资料库UI验收。

C读取验证：桌面领域全套90文件／725项通过（1文件／1项仓库既有skip）；其后补三类原位置重连及ENOSPC flush失败，最新内容／发布专项29项通过，check:changed所选48项通过。专项覆盖missing／corrupt／链接路径、伪装及不支持类型无URL、独立授权及主播放不受影响、过期读取不碰关闭DB、窗口死亡清hold、文件变化令token失效、预览／unknown／异hash阻断重连、回执失败后保字节重试与原号查证；恢复不改资料、关联或信息版本。隐藏Electron中英文全1d2流程6/6通过，最新真实窗口销毁扩展2/2通过：原生图片解码1px、WAV元数据解码0.1s、释放／重开／关窗后URL为404、关闭窗口释放hold后可重连、缺失恢复及错误原字节保留；未测的接口尺寸／时长仍为null。typecheck、领域ESLint、architecture-guard、desktop-selectors、docs-governance、dev-agent-workflow-verify与agent-evals:smoke 7/7通过。既有WARN保留，未跑Windows、完整CI desktop-flow或U资料库界面验收。

## 13. D批软删、恢复与实际提醒（部分实现）

复用既有90天／实际提醒后7天口径、edit_receipts与资料共享历史；将manuscriptPurge已有UTC日期函数移为retention.ts纯函数供两域复用，避免历史模块绕经附件模块形成循环依赖。不增格式或依赖，不改页面／共享组件，U仍按已确认精稿接线。

assets.previewDelete返回直接关联及media文稿／sources、附件口译、来源provenance文本／词条的真实消费者ID，canDelete仅为预览；assets.delete确认带资料revision及lifecycle generation，并在事务重查，存在任何本资料关联或原件消费者则拒绝。不因其他同hash资料的独立存在权而合并信息或删除字节。软删保记录与文件，设置当前UTC时间＋90天、清提醒；恢复清三列，遇清理pending／在途／unknown拒绝。两者都递增资料版本和生命周期代数，不改资料信息时间、来源许可或文件身份，已删资料沿B禁编辑。

delete／restore与回执、历史同一外层提交；输入封闭，原号查证、异载荷拒绝、失回复恢复沿已有客户端。生命周期undo／redo重查实际使用与文件状态，revision／generation单调；每次从活跃重新进入删除态都按当前时间开启90天周期并清提醒，不恢复已过期期限。仅在成功重放后重定向内容相同的历史边界的周期日期，保留精确内容／实际提醒指纹；外部未推进版本而改日期仍拒撤，不用忽略日期来绕过后改保护。导入撤销／重做也保此前较高代数。

assets.reminders只读列出保留截止前7天及已到期的资料，不写提醒；assets.reminder只在实际展示后由UI调用，须带当前版本和代数。首次记录真实时间并推进资料revision，不新增可撤销步骤，刷新／重复展示不推后日期。实际提醒构成旧历史的后改边界，不能通过旧undo静默抹掉；用户可明确恢复进入新周期。purgeAfter只展示max(90天截止,实际提醒＋7天)，未提醒时为null，不代表获得永久清除授权。完整包恢复仍清实际提醒、保原删除期限。

本子步未开放assets.purge或物理垃圾箱动作；D的永久清除、undo／pin准入及失败／未知收尾留下一子步，不能以软删接口通过销账。此时无新增用户入口或教学步骤，手册待U真实界面。

D生命周期验证：新增15项真实公开入口回归，覆盖预览后引用变化／generation拒绝、口译／媒体文稿与sources／来源provenance消费者、删除及撤销恢复重查使用、90天精确UTC周期、信息时间不变、已删禁编辑、重开恢复、稳定frame及连续undo／redo代数单调、外部日期后改拒撤、实际提醒前7天边界／迟到7天／重复不推后、提醒后旧undo拒绝、unknown恢复与撤销拒绝、回执失败原子回滚、失回复与重开原号、完整包保原删除期并清提醒。与A/B及文稿清理专项合计57项通过；桌面领域全套91文件／743项通过（1文件／1项仓库既有skip）。隐藏Electron中英文1d2全部8/8：新生命周期流程实际经历引用阻断→解除→软删→列表分流→禁编辑→undo/redo→重开→恢复→查原删除回执，最终托管原字节仍在；既有导入／关联／预览／重连继续通过。typecheck、领域ESLint、check:changed所选43项、architecture-guard、desktop-selectors、docs-governance、dev-agent-workflow-verify及agent-evals:smoke 7/7通过。既有WARN保留；无资料库UI、Windows或永久垃圾箱动作的验收声明。

## 14. D批永久清除与垃圾箱不确定收尾

assets.previewPurge只读给出期限、阻断原因和是否需要移文件；assets.purge确认带revision＋generation，复用封闭校验／edit_receipts。准入重查已删状态、实际提醒及max(保留截止,提醒＋7天)、真实使用、本资料undo和redo、读取／预览／快照pin。资料仍在自身历史中就拒绝，不为清除自动清空历史；主录音播放授权缓存也按媒体ID持有文件至会话释放，重复URL不重复持有，内部DB重开仍受保护，未决媒体不再签发新播放URL，旧保留录音可预览的行为保留；重复录音导入遇已有物理身份同样复用该授权守卫。内部数据库reopen保留历史，实际关闭项目再打开才释放本次会话历史。其他独立资料（含保留态）仍拥有同一文件时，只在事务中删当前逻辑资料并记不可撤销回执，保其他记录及字节。

最后一个所有者还须无其他文件历史持有；移字节前，在同一事务写assets.purge未知回执和物理身份的cleanup_unknown（media复用media_cleanups未知记录）。不加表、列、迁移或第二条日志。原件路径／hash／文件与根／父目录身份核验后调用现有trashFile；await外不持SQL事务。只有垃圾箱明确报告moved、原路径确实不存在、目录身份稳定且准入／原件身份／本操作未决标记再次匹配，才同事务移除资料和文件身份、完成回执。资料、文件共享以及真实消费者在结束时再查，不以“路径没了”单独报成功。

异常后只有原文件身份与完整hash均未动才记failed并恢复可用状态，原操作号保持该失败结果；新的显式操作号才可重试。报告unknown、声称移动却原文件仍在、原件缺失／损坏、移走后丢结果、目录变化、最终提交失败或await期间窗口／项目过期均保记录与未知状态，不自动重复垃圾箱调用。会话过期后不再访问旧DB。新引用、恢复、同hash导入复用和完整备份受现有未决身份守卫阻断；sources.create的共享媒体准入也补上该校验，避免垃圾箱期间漏进新来源引用。

公开打开的完整性校验仅为这种保留资料接纳可查证的未知状态：必须有匹配当前project、assetId、revision、generation及操作摘要的assets.purge未知回执，media还须对应同一cleanup号，且无直接关联。无回执、旧周期回执或普通损坏未决状态继续拒绝；不是笼统放宽完整性门。重启后仍展示保留资料与未决状态，原号查证只读，不猜测完成、不自动重试；备份仍拒绝将未决字节报成完整成功。未知事件的人工核查不能绕过新引用／恢复保护。

不新增页面／组件或用户可见入口，生命周期界面及错误反馈沿U精稿；D领域接口已接通，整片产品与跨平台退出仍在U/E，不将真实IPC回归当资料库界面验收。

D清除验证：永久清除专项24项通过，覆盖undo及仅redo持有、期限／未提醒／pin、活跃与保留态共享所有者仅逻辑清除、三类文件明确移走后才删身份、已缺失／损坏不调用垃圾箱、假moved原文件仍在、异常前后原件核验、初始及最终回执SQL失败、处理中引用／恢复拒绝和结束时突增消费者再查、项目过期、重开原号及丢回复、旧周期回执不能解释未决状态，以及主播放／重复录音授权跨内部DB重开的持有及释放。目录变化测试同时断言真实替换目录已发生，避免提前异常伪装目标分支。与播放／内容专项共48项通过；桌面领域全套92文件／767项通过（1文件／1项仓库既有skip），check:changed所选61项通过。隐藏Electron中英文1d2全流程及首次录音配置／导入11/11通过：实际系统垃圾箱移走合成原件；注入失败保持完整原件、unknown保记录，完整应用进程重启后仍能公开打开查原号且不重复移动。typecheck、领域ESLint、architecture-guard、desktop-selectors、docs-governance、dev-agent-workflow-verify及agent-evals:smoke 7/7通过。既有WARN保留，无Windows／完整CI desktop-flow或U资料库界面验收声明。


## 15. U批资料库接入与UI精稿对照

本批沿已确认的Pixso文件va44BZLBUSYRQ7KoiO3PJw：资料卡181:29433、列表181:29674、导入193:13861、重复193:14367、信息193:14869／193:15142及图片预览193:27283；当次MCP实际读取精稿和截图成功。入口沿Dashboard装配，UI仅在desktopProjectAssetsV1Enabled开启时开放。对话框480px、最大85vh，内容自然高度，达到上限后仅正文滚动；沿共享ModalPanel，不重新引入固定内容高度。

列表读取复用既有资料筛选、文件身份和托管路径守卫，新增只读assets.catalog投影，不改assets.list合同或格式38。投影提供真实文件大小、已有时长及present／missing／unsafe／unresolved；present仅表示路径与普通文件身份当前可读，不表示摘要已校验。列表不读取文件内容，不签发预览URL、不持有预览租约；打开预览继续走完整hash与授权校验。不存在的测量值保持null，不猜测尺寸或时长。公开返回不含本地路径或摘要。后续UI使用该投影，不在列表遍历调用assets.inspect。

验证先经公开desktopCall写入→catalog读回→文件变化→重新读取，并验证内容损坏仍由inspect诊断、列表不冒充完整性证明。UI真实操作和跨主题／窄窗验收另记，当前读取接口通过不代表U产品退出。


U读取接口验证：公开入口专项20/20通过，覆盖附件、原录音与来源文件的真实大小／时长、筛选与保留态分流、不泄露路径与摘要、不占预览租约、外部改字节后列表不冒充校验结果，以及缺失／符号链接／未决状态刷新。check:changed所选31文件341项通过；typecheck、领域ESLint、architecture-guard、desktop-selectors、docs-governance、dev-agent-workflow-verify及agent-evals:smoke 7/7通过。隐藏Electron英文／中文2/2通过，实际经历写入、编辑、解除关联、项目重开及IPC catalog读回。保留仓库既有WARN；测试文件不在ESLint配置匹配范围，由桌面selector检查与真实Electron执行验证。未修改页面与样式，本步不构成U资料库界面或跨平台验收。


U1落位：Dashboard保留标题／侧栏／历史路由，原文稿工具栏与集合移入DesktopDashboardManuscripts，新增DesktopProjectAssets装配分组卡片／列表；useDesktopProjectAssetsController负责查询、IME和原生候选准备；useDesktopAssetFormController负责导入／信息修订、草稿退出、冲突及原号查证；useDesktopAssetPreviewController负责独立预览授权及延迟回包释放。UI通过app读取门面和统一session查询失效，不从页面直连db。信息空值保持null，未声明仅是显示占位。U1只开放真实可用的预览与信息菜单；关联／保留生命周期及重连入口沿后续U精稿接入。验证覆盖开关、导入重复选择、信息写入后重开、真实图片／音频、会话过期／延迟授权、未知提交禁止离开、中英文／明暗／960及720×640与140%字号。


U1实现与验证：展示与菜单独立为DesktopAssetCollection，纯请求组装落在desktopAssetFormDraft，页面及controller均低于复杂度预警区。原生选择迟回包在所属面板退出时取消候选；候选取消延迟至微任务确认真实卸载，避免StrictMode回放误删。普通失败保输入，冲突只在明确加载最新后替换草稿；未知仅查原号，禁止关闭／放弃，确认not-submitted后才允许显式再试。复用无新关联时保原记录及信息日期，反馈不声称新增可撤销操作。默认关闭开关不变；CI既有Dashboard显式开关步骤同时启用资料库并选中两种语言的新用例，普通关闭开关的流程继续保留。

定向组件／查询回归4文件20项通过，含真实领域写入及重开读回、未知回执恢复且不重复新建、后改冲突保草稿、SQL失败保输入并明确重试、取消清暂存保原件、必填校验定位、延迟预览在退出／换项目后释放，以及仅本会话的统一查询失效。check:changed -- --base HEAD通过（CSS架构／可访问性／85文件哈希基线／桌面selector及所选20项），typecheck、领域及UI ESLint、architecture-guard、docs-governance、dev-agent-workflow-verify及agent-evals:smoke 7/7通过；Impeccable detect --json --changed返回空发现。保留仓库既有WARN，不扩白名单。

最终隐藏Electron以VITE_DESKTOP_DASHBOARD_V1_ENABLED=1、VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED=1运行test:e2e:desktop-project -- --grep "1d2 asset library UI|1d-1 Dashboard browse"，3/3通过。实际点击原录音播放控件（测试静音）、选择并复制合成512×256 PNG、导入／复用／独立记录、复用信息不变、卡片／列表和IME组合搜索、真实图片解码、信息保存、新进程重开读回以及文档不内嵌内容；原文稿卡片／列表、搜索与打开回归继续通过。已查看1280×800亮色卡片与预览、960×720暗色及720×640／140%字号信息面板截图；达到85vh后正文滚动，页脚按钮可见，无水平溢出；音频和图片对话框随内容自然收缩。CSS基线仅新增资料库样式，核图后手动更新；截图在/tmp，不进git。

本步UI仍限显式自用开关，未改默认发布入口或发布功能说明，现有公开手册不提前教授尚未默认开放的资料库；正式教学和更新摘要随U／E退出补齐。关联／使用位置、保留态生命周期、重连及结构分配界面仍待，四类目标真实入口与Windows／完整CI验收未销账，不勾整体requirements。


## 16. U2关联与使用位置 · UI精稿对照

已实际通过Pixso MCP读取关联193:15885、项目关联193:25711、使用位置193:16409及解除确认193:16909，并补读菜单193:32289按其预览／信息／使用位置／关联到对象／编辑关联顺序接入，沿既定480px自然高度ModalPanel与正文限高滚动。复用现有引用搜索的有界分页SQL投影，不创建自定义字段定义，不让渲染层整库加载目标；资料领域公开assets.targets仅允许项目／文稿／语段／词条四种封闭类型，每页50项，查询和offset严格验证。assets.uses一次只读事务返回直接关联、原录音文稿／来源、口译文本音频、导入来源provenance及共享文件／历史读取保护，不能以直接关联数量冒充完整使用情况；保留目标保名称并标不可跳转。

落位projectAssetAssociations读取投影，复用现存link／linkPatch／unlink写入与原号查证；UI在资料菜单接关联和使用位置，controller负责加载、选择、提交与草稿／未知关闭保护，页面只渲染。导航沿既有文稿／语段路由与桌面词典选词入口，跳转前检查当前会话及目标可用性。验证四类搜索／分页、保留对象、真实消费者完整性、四目标关联／备注修订／解除至零后字节与资料留存、未知回执、重开读回及真实桌面导航；不扩大格式或新增依赖。


U2资料库侧实现：菜单沿精稿顺序提供使用位置、关联到对象与编辑关联；普通使用位置只列可辨认目标，管理时才展开用途、追加限制和编辑／解除控件。目标搜索复用CustomReference查询实现，保留自定义字段原定义校验与revision合同；新增公开读取不创建字段定义。语段搜索／名称优先宿主正文；口译音频与来源provenance消费者则保实际unit_text所在文本层，跳转不误用宿主层。保留对象仍显示名称但不提供无效跳转，来源记录只显示其真实标签，不伪造对象入口。

使用位置重查后沿desktopCorpusLocateHref定位语段、现有转写文稿路由定位文稿；桌面词典controller新增lexemeId入口并消费查询参数，复用原select及并发序号保护，不改词典页面布局。关联编辑继续带父资料与链接版本，重复目标在选择器中明示且禁重复建立。解除到零仍保资料及字节，信息修改时间不因关系操作变化；关联用途与追加限制不能覆盖资料本身的许可／访问文本。原号查证沿既有receipt，未知不允许关闭或放弃。

本轮还先以两项失败测试复现并修正“已证明not-submitted之后，冲突刷新失败又误置unknown且清掉原号”的状态死锁；资料信息与关联两条调用路径都将该刷新作为辅助读取，失败保草稿及显式重试／关闭，不能推翻已取得的未提交证据。原词条附件测试仍按旧最后链接清理语义预期unknown，已改为真实UI解除后字节和资料仍在、finishCleanup调用垃圾箱次数为零且重开仍受保护；物理清除未知收尾另以现存purge专项24/24验证，未跳过故障覆盖。

验证：定向7文件58项通过；check:changed -- --base HEAD所选8文件64项及CSS架构／可访问性／85文件哈希基线／桌面selector通过；另有purge 24/24及文本层消费者专项16/16，包含真实翻译层口译／来源定位后通过公开units.list读回翻译正文。typecheck、ESLint、architecture-guard、docs-governance、dev-agent-workflow-verify与agent-evals:smoke 7/7通过，Impeccable检测无发现。保留既有WARN，无新增白名单、依赖或格式变化。

最终隐藏Electron使用双UI开关运行test:e2e:desktop-project -- --grep "1d2 asset associations UI|1d2 asset library UI|1d-1 Dashboard browse"，5/5通过。两种语言实际建立四类关联、改备注／限制、识别原录音消费者、禁重复、跳到确切词条与语段、解除到零并在新进程重开仍能看到原录音及真实消费者；U1导入判重／信息／轻预览和文稿Dashboard回归继续通过。整合测试捕获截图前提示条自动退出与清理点击的竞态，辅助步骤改为同步清理并等待退出完成，业务断言未删。已看1280×800亮色普通／管理位置与720×640暗色／140%表单，内容自然收缩，超高只滚正文、页脚可见；CSS新增样式经核图后手动更新基线，截图只在/tmp。

以上只销资料库侧的关联管理与使用位置；对象侧选择已有资料入口、生命周期、重连、拆合分配及E完整故障／跨平台退出仍待。未把中央选择四种目标当成四个对象页面均已接入口，也不提前将开关改为默认开放；公开手册与正式教学随整体退出补齐。


## 17. 生命周期收口 · UI精稿对照

当次MCP读取193:17885删除、193:18371已删除列表、193:19361永久清除。沿现有自然高度ModalPanel接入保留态列表、删除预览、恢复、实际提醒确认与永久清除，所有写入重查版本／代数且沿原号查证；未知禁止关闭。中英文真实桌面已完成删除／恢复及缺失文件重连，领域／UI故障检查含未知回执及持久清理未知。生命周期controller负责状态，资料页仅装配；保留态信息表单只读。尚未收到回执证据时禁止离开；已查证持久清理未知则允许关闭提示，并禁止再次清除或恢复。


## 18. U/E收口 · UI精稿对照与共享历史

本轮MCP读取193:20343缺失、193:28267对象选择、193:24707拆分分配、193:25215合并备注及193:32289资料菜单，沿既有86帧和DESIGN双视图／公共Modal自适应合同实现。项目标题旁保留紧凑资料关联图标；文稿菜单和词条页有对象侧入口。语段入口先由原有录音／正文离开保护处理，再进入资料库固定目标选择；确认或取消时先卸载子编辑器，再返回同一语段，避免编辑器拦截自己的成功导航。选择器内可预览、查看／编辑资料信息，导入同时登记固定目标的用途与追加限制。

projectAssetAllocation复用现有split／merge事务、回执与共享HistoryFrame，不新增格式或历史栈。提交要求完整关联清单及资料／关系双版本；拆分保留左／右／两段，合并同资料显式确认统一用途／限制；复制关系ID和创建时间随重做保持。对象、关联和回执任一步失败均回滚。撤销保全原ID与原备注，代数单调；旧资料历史与拆合历史在成功回放后协同更新版本，直接后改仍拒绝。原有删除入口遇关联继续阻断，先由明确解除操作处理，不静默删除关系。

资料库实际提醒入口只展示未确认的到期提醒，不在查询时写提醒时间。永久清理已确认unknown的提示可关闭，记录和文件身份保留；界面禁恢复／再次清除。元数据、关联、导入及重连的未知提交仍保留原操作号，不因查证失败放弃。重连不生成可撤销资料变更，成功提示不再误称可以撤销。

列表读取不签发预览URL、不逐文件hash；按类型／使用位置／对象候选每次显示100条，可继续显示，避免一次挂载上万DOM而截断结果。真实生产读接口在1万资料、4万关联下五次完整列表读取约0.87–0.93秒；同文件1万其他资料、1004个使用位置读取约30–33毫秒。测试同时核13条反查走索引。这是本机合成规模测量，不冒充三平台P95或冷开结果。

本轮定向检查与原生流程结果以收口提交及CI为准：桌面领域与资料UI共99文件820项通过、1项既有seed用例按环境跳过；增补固定对象导入备注与结构输入校验20项通过。默认关闭状态下中英文原生资料／文件生命周期10/10通过；双UI开关开启时Dashboard及资料库／四对象入口／拆合分配5/5通过。故障含SQL回执回滚、丢回复查原号、清理unknown留存和可关闭提示、共享历史连续撤销重做。后续中英文原生补测2/2通过：四类对象入口均编辑资料信息后关联，项目对象直接导入并同时写用途／限制，随后拆分到两段、合并备注并读回。

实看中英亮／暗、720×640及140%字号截图后，修正共享转写表单将radio也当全宽文本框的问题，排除radio／checkbox的文本输入规则；分配组用无边框fieldset与紧凑横向单选。页脚固定在壳内、正文独立滚动，短内容自然收缩；人工核图后更新CSS哈希基线。Impeccable在改动旧大样式文件中报告18项既有发现，均位于本轮diff外，不以此扩改或扩白名单。

使用说明新增project-assets，按实际试用入口限定范围；CI三平台原生矩阵新增资料域10条及UI4条，完整desktop-flow仍由CI运行。开关不在本次改为默认开放；自用一周后的放量、完整词典媒体和整个项目垃圾箱发布门另核。整片CI及三平台结果未回前，D03–D05不预填完成。


追加结构复核：合并只分配原语段自身的关联，身份未变的子段不进入备注合并。撤销在同一事务中暂时解除存活子段的parent，再移除合并结果并恢复原宿主，防止递归关联守卫误拦或误处理子段。新增“子段用同一资料／另一资料”两条公开业务回归，核原备注、限制、关系revision和时间始终原样；连同原拆合66项通过。


刷新收口：词条旧附件投影由局部revision读取改用assets会话查询键，发布／解除沿同一个domain event失效表刷新；资料信息在对象选择器中修改后，旧词条附件名称也随即更新。查询刷新会废弃迟到的旧预览。真实领域写入→事件→重查11项回归通过。永久清理在原号查证明示unknown后同样刷新列表，再开放“关闭提示”，不留下旧present状态的可恢复菜单。

录音清理兼容回归：`media.create`会同事务登记独立资料，即使无稿件关联也不能由旧录音提醒入口移除文件。旧提醒成功／失败／未知三项测试明确使用无资料所有者的孤立录音夹具；新增真实创建→删除录音→提醒不可清理→关闭重开仍保资料与字节的UI回归，保留旧清理器故障覆盖，不放松生产文件保护。

完整桌面回归补记：复读Pixso 193:24707后，将文本输入排除radio／checkbox的条件放入`:where`，保留原选择器优先级，使既有`input:focus`的中性边框仍生效；不通过新增高权重覆盖处理。完整套件发现的未知回执用例改为断言具体内联“结果待确认”提示，避免与同屏失败toast的alert歧义。旧网页EAF来源测试沿完整导入链核对：来源先提交，后异步加载快照，再关闭弹窗；共用测试助手需等弹窗关闭再选下一文件。禁重试连续3次、同文件2项通过，不以重试掩盖竞态。

本地补验：焦点／中英未知操作3/3、资料关联及拆合1/1均通过，核窄窗140%暗色截图，单选尺寸、方向键、正文滚动及页脚保持；CSS视觉基线仅更新该样式文件。旧EAF T12关闭重试连续3/3及完整来源文件2/2通过。完整CI仍待修正后的提交重新运行，不提前销账。

三平台CI启动补记：macOS候选流程曾在业务入口前因choose-folder handler尚未注册失败。共用launch只在本机隐藏窗口分支等待首窗，CI显示窗口分支提前返回；现统一先等待首窗，再检查隐藏状态。主进程顺序是registerIpc后openWindow，所有调用夹具都得到已注册IPC的应用；不加固定sleep或测试重试。
