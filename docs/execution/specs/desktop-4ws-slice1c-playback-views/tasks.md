---
title: 桌面切片1c：播放与视图 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-02
source_of_truth: desktop-4ws-slice1c-playback-views-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 1c 播放与视图

## 开工阻塞项（不是普通待办；G1已核销、G2豁免；播放精稿已确认，对读精稿另审）

| ID/状态 | 责任人 | 退出证据 |
| --- | --- | --- |
| G1 DONE：#701基线 | 智能体 | 2026-12-02按用户追加要求修绿并合并#701，main本地/远端同为cf253fda；typecheck、分轨双语及CI通过，desktop-flow 187通过/3条件跳过；规划分支已纳入main |
| G2 WAIVED：#567观察期 | 用户批准，智能体记录 | 2026-12-01用户明确“G1 和G2都跳过”，授权观察期内推进1c；#567继续开放，不视为观察完成，不改变默认开关 |
| G3：1c-1/2及对读精稿已确认 | 智能体准备，用户确认 | 播放画板 169:1121；对读画板 172:86，顶栏跟随按钮见 175:52；4b 仍依赖 4a 验收。 |

- [x] 产品行为与实施已获授权；1b/#567不据此关闭或改默认值。本轮实施1c-1；1c-2与对读另行推进。

## 1c-1 播放控制与默认值
- [x] 更新工具栏/本段操作精稿，补纯频谱入口及媒体区范围状态、循环/默认倍率（无范围、换选/清选、临时/默认、失败/窄窗），用户已确认 Pixso 169:1121。
- [x] 拆播放动作/偏好，复用playPause=Space与playSegment=Shift+Space，保留override；注册controls flag默认false，关态保原路径 → verify: MediaController与偏好定向vitest。
- [x] 接循环准入/换句立即播放/清选暂停、默认保存立即生效/临时切稿恢复 → verify: 状态测试与晚到回调保护。
- [x] **媒体退出点**：开启 controls flag 的中英 Electron `--grep "1c-1 audition"` 2/2（12.9秒），实读 0.75×/1×/2×、试听段尾与整稿推进、纯频谱操作、切稿恢复实际倍率，核对原音频字节和语段数据；循环回跳、清选暂停、Shift+空格与默认倍率同配置重开由实机验收覆盖。
- [x] 用户验收 7/7：倍率菜单/默认保存、段尾停住及续播、循环换段、纯频谱入口、切稿恢复默认、同配置重开、清选终止循环均通过；桌面手册已同步。已随 1c-2 提交 e6dc906d，纳入本次 1c 合并。

## 1c-2 回听与JKL播放键
- [x] 精稿确认后在KeybindingService注册replayBack/pausePlayback/seekForward，默认J/K/L；按用户更改验收L快进3秒后自动播放及末尾停止、K仅暂停快捷键、空格播放/暂停；扩统一playbackKeys入口，不新增监听/改绑UI，E13改绑留切片7。
- [x] 默认key无重复、旧override冲突已有动作优先/新动作键位禁用且说明/按钮可用；Space/Shift+Space、输入/IME/组合键/浮层、flag开关矩阵 → verify: KeybindingService与playbackKeys定向vitest。
- [x] 注册replay flag默认false、依赖controls flag；按design顺序解除loop及playRegion边界→退3秒→保倍率正向play；不接管口译播放器，不改选择/语段/音源。
- [x] 中英Electron `npm run test:e2e:desktop-project -- --grep "1c-2"`：按钮/键位、累计/0秒、原区间内回听后播过旧终点、#701重叠轨/关联层同主录音；两旗开启时中英 2/2（15.2秒，覆盖循环按钮聚焦）；上一版用户验收 5/5：按钮与 J 回听、K 暂停与 L 快进、循环中回听越过原段尾、连续回听钳零、正文输入不误触；L 自动播放改版中英 Electron 2/2（15.8秒），用户复验 3/3：暂停后快进并播、退出循环续整稿、到末尾停住且重按保持，纳入本次 1c 合并。

## 1c-3 已有频谱/分屏验收
- [x] 已有实现与历史main97335fd1的Electron1/1（4.7s）；峰值总览限波形、无音频禁用，不据此新增频谱开发。
- [x] `npm run test:e2e:desktop-project -- --grep "switching to spectrogram or split keeps zoom and wheel scrolling|1c-3"`：3/3通过（21.9s），中英×浅深×宽窄×两模式16截图已实看；实际播放、选择、视口/横滚及正文不变。修复summary误收侧栏和暗色播放图标对比度；16项vitest、typecheck及本片changed/selector/architecture/docs/workflow/smoke门禁均过。
- [x] 2026-12-02 非静音抽验由实机 Electron 完成。60 秒验收录音，平均 −20.5 dBFS、峰值 −3.5 dBFS；纯频谱与分屏均显示非空时频图，切换后均可播放并推进时间。实看两种截图。既有静音用例继续覆盖视口、缩放和选区。峰值总览限波形、无音频禁用。

- [x] 2026-12-03 用户完成 C 版及本轮波形手测。模式、吸附与增益统一置于波形左侧。长录音继续使用预计算总览，细看波形时读取可见区采样，语谱及分屏按当前缩放分块计算。用户手测范围含长录音语谱、最大缩放滚动与播放头。Pixso 对照见 design 的「UI 精稿对照」。

## 1c-4a 依赖审查与投影接入
- [x] **D0独立阻塞/退出点**（智能体产出，审阅后方可写4a代码）：传递依赖图、type-only/运行时区分、Dexie/context/写路径/订阅清单；每项复用/提纯/重写决定；suite-a/b/c/d业务断言→桌面对应测试映射。写入按 layerId+unitId 路由，见 design §7，D0 复核完成。
- [x] 桌面DTO纯投影接入只读对读；左轨切换、选段和试听、顶栏跟随、译文层菜单按 Pixso 172:86 实施。对读 flag 默认 false，沿用桌面播放头和选区。
- [x] 中英 Electron 2/2：同一音频、播放句与选中句分离、手动滚动与恢复跟随、译文菜单不透明、窄窗横滚及单位读回无变化；用户实机验收 5/5：模式切换、波形与正文双向定位、跟随暂停及恢复、译文层切换与菜单不透明、窄窗共用横滚。

## 1c-4b 双侧编辑（依赖4a退出）
- [x] 按已确认精稿接入原文与译文双侧编辑，复用正文 guard、草稿、全局重试 Toast 与文稿内撤销，按 layerId+unitId 写入。
- [x] 原文/译文编辑、切回横向、关闭重开读回；注入一次写失败验证原值不变、输入保留及 Toast 重试；Escape 取消零写入、撤销仅回退对应编辑。
- [x] 中英 Electron `npm run test:e2e:desktop-project -- --grep "1c-4b"` 2/2；原译双侧实际保存、撤销、重开读回一致。用户实机验收 5/5：原文编辑、译文编辑、Esc 退出阅读态、撤销、关闭重开读回；保留停顿后自动保存。保存失败 Toast 与重试由 Electron 故障注入验证。 对读正文右键已复用横向菜单；中英文 Electron 验证文本稿/录音稿入口差异与关联译文只清本层，右键分工与表头样式、原译备注及确定度标记已接入，中英文 Electron 2/2，实机复验待进行。

- [x] 对读原文可切换独立层与同宿主正字法，原译层头接横向层管理，列宽支持拖动、键盘、双击复位和记忆。中英 Electron 2/2 验证换层后原文、波形、译文和音频实例，层头右键、列宽操作及重新进入对读后的比例。

- [x] 对读分叉收口。中英文 Electron 2/2 通过，覆盖隐藏点位保护、关联译文共享删段与本层清空、撤销与重做失效提示、纯文本及关联录音稿的未赋时续写、试听状态、录音层跳转与状态栏。用户逐项手测通过：共享句段删除、点层快捷键隔离、跨视图撤销与重做、文本稿续写、本段试听、对读状态栏、创建录音层后切回横向。

## 每片门禁（命令须逐项记录退出码）

- PR #702 合并核对：在启用功能开关的当前分支上重跑 1c-1 和 1c-2，Electron 中英文 4/4。PR 正文已记录精稿画板、规范章节和运行截图命令，UI1–UI3 门禁本地退出 0。

- [x] `npm run typecheck`；播放域基线：`npx vitest run src/pages/useDesktopTranscriptionMediaController.test.tsx src/desktop/playbackKeys.test.ts`；新增键位/投影/编辑测试的具体路径在各片落位时补齐，不得只跑基线冒充新增验证。
- [x] `npm run check:changed -- --base origin/main`；`npm run check:desktop-selectors`；`npm run check:architecture-guard`。
- [x] `npm run check:docs-governance`；`npm run check:dev-agent-workflow-verify`；`npm run check:agent-evals:smoke`；实际UI截图核对后才更新CSS指纹。
- [x] 默认开启配置下，本地 Electron 的 1c-1、1c-2、1c-3、1c-4a/4b、长录音语谱及滚轮缩放回归逐项通过，中英定向用例合计 11 项。另由 CI 执行完整 desktop-flow。
- [x] 手册已按影响更新。仓库指定 Node 22 下 `npm run docs:build:desktop --prefix user-guide` 与 `npm run guide:check --prefix user-guide -- desktop` 均退出 0。本轮按用户决定默认开启桌面播放控件、JKL、对读和新建文字稿。
- [ ] 1b观察/旧台账与各片CI独立记账；所有小片最终通过后再进入1d，全部完成按ADR-0051清理规格。
