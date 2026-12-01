---
title: 桌面切片1c：播放与视图 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-02
source_of_truth: desktop-4ws-slice1c-playback-views-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 1c 播放与视图

## 开工阻塞项（不是普通待办；G1已核销、G2豁免；G3确认前仅验已有能力，不接新增UI/改active）

| ID/状态 | 责任人 | 退出证据 |
| --- | --- | --- |
| G1 DONE：#701基线 | 智能体 | 2026-12-02按用户追加要求修绿并合并#701，main本地/远端同为cf253fda；typecheck、分轨双语及CI通过，desktop-flow 187通过/3条件跳过；规划分支已纳入main |
| G2 WAIVED：#567观察期 | 用户批准，智能体记录 | 2026-12-01用户明确“G1 和G2都跳过”，授权观察期内推进1c；#567继续开放，不视为观察完成，不改变默认开关 |
| G3 BLOCKED：精稿确认 | 智能体准备，用户确认 | 技术方案按本次实施授权推进，旧五项映射及按片验收关账见design §7；Pixso168:1仍待用户确认。未确认不接新增UI，不靠格式检查勾ported |

- [x] 产品行为与实施已获授权；1b/#567不据此关闭或改默认值。新增UI仍等G3精稿，当前只推进已有视图验收，规格保持draft。

## 1c-1 播放控制与默认值
- [ ] 更新工具栏/本段操作精稿，补纯频谱入口及范围状态、循环/默认倍率（无范围、换选/清选、临时/默认、失败/窄窗），经用户确认后再接线。
- [ ] 拆播放动作/偏好，复用playPause=Space与playSegment=Shift+Space，保留override；注册controls flag默认false，关态保原路径 → verify: MediaController与偏好定向vitest。
- [ ] 接循环准入/换句立即播放/清选暂停、默认保存立即生效/临时切稿恢复 → verify: 状态测试与晚到回调保护。
- [ ] **媒体退出点**：合成录音上读实际playbackRate与currentTime推进，核对0.75×/1×/2×、试听段尾停住→空格续整稿/Shift+空格重听、纯频谱本段按钮可达、循环端点回跳、暂停/清选停止、换稿无旧范围；偏好重开及源文件hash/units不变。不能以mock调用代替。
- [ ] 中英Electron `npm run test:e2e:desktop-project -- --grep "1c-1"`；更新旧回段首断言和桌面手册，覆盖1b共享调用；提交媒体观察值、截图、用户逐条验收后单独PR。

## 1c-2 回听与JKL播放键
- [ ] 精稿确认后在KeybindingService注册replayBack/pausePlayback/seekForward，默认J/K/L；按用户更改验收L快进3秒及末尾截断、K仅暂停快捷键、空格播放/暂停；扩统一playbackKeys入口，不新增监听/改绑UI，E13改绑留切片7。
- [ ] 默认key无重复、旧override冲突已有动作优先/新动作键位禁用且说明/按钮可用；Space/Shift+Space、输入/IME/组合键/浮层、flag开关矩阵 → verify: KeybindingService与playbackKeys定向vitest。
- [ ] 注册replay flag默认false、依赖controls flag；按design顺序解除loop及playRegion边界→退3秒→保倍率正向play；不接管口译播放器，不改选择/语段/音源。
- [ ] 中英Electron `npm run test:e2e:desktop-project -- --grep "1c-2"`：按钮/键位、累计/0秒、原区间内回听后播过旧终点、#701重叠轨/关联层同主录音；用户验收后单独PR。

## 1c-3 已有频谱/分屏验收
- [x] 已有实现与历史main97335fd1的Electron1/1（4.7s）；峰值总览限波形、无音频禁用，不据此新增频谱开发。
- [x] `npm run test:e2e:desktop-project -- --grep "switching to spectrogram or split keeps zoom and wheel scrolling|1c-3"`：3/3通过（21.9s），中英×浅深×宽窄×两模式16截图已实看；实际播放、选择、视口/横滚及正文不变。修复summary误收侧栏和暗色播放图标对比度；16项vitest、typecheck及本片changed/selector/architecture/docs/workflow/smoke门禁均过。
- [ ] 用户抽验现有视图及非静音录音；本轮静音fixture只验控件/视口，不宣称谱线质量已验。峰值总览限波形、无音频禁用仍属边界。

## 1c-4a 依赖审查与投影接入
- [ ] **D0独立阻塞/退出点**（智能体产出，审阅后方可写4a代码）：传递依赖图、type-only/运行时区分、Dexie/context/写路径/订阅清单；每项复用/提纯/重写决定；suite-a/b/c/d业务断言→桌面对应测试映射。未定写路径不得通过。
- [ ] D0通过后，用桌面DTO接最小纯投影/只读定位；无译文/一对多/多宿主/无时间/筛选/选择均有断言；对读flag默认false，禁止整体导入旧VerticalView/Dexie编排。
- [ ] 中英Electron `npm run test:e2e:desktop-project -- --grep "1c-4a"`；确认读定位不写库；这是内部工程交付，不宣称可编辑对读完成。

## 1c-4b 双侧编辑（依赖4a退出）
- [ ] 用户确认双侧编辑/失败/切层/恢复跟随精稿；复用既有正文guard/草稿/撤销，layerId+unitId准确路由，不按时间猜关联。
- [ ] 原文/译文各执行编辑→切视图→关闭重开读回；失败保草稿、取消零写入、无时间不播、跟随让位/主动恢复 → verify: 写读回与控制器vitest。
- [ ] 中英Electron `npm run test:e2e:desktop-project -- --grep "1c-4b"`；双侧实际正文/撤销/重开一致，用户验收后方可记1c-4完整交付。

## 每片门禁（命令须逐项记录退出码）

- [ ] `npm run typecheck`；播放域基线：`npx vitest run src/pages/useDesktopTranscriptionMediaController.test.tsx src/desktop/playbackKeys.test.ts`；新增键位/投影/编辑测试的具体路径在各片落位时补齐，不得只跑基线冒充新增验证。
- [ ] `npm run check:changed -- --base origin/main`；`npm run check:desktop-selectors`；`npm run check:architecture-guard`。
- [ ] `npm run check:docs-governance`；`npm run check:dev-agent-workflow-verify`；`npm run check:agent-evals:smoke`；实际UI截图核对后才更新CSS指纹。
- [ ] 对应上方grep的Electron中英文/flag开关；旧Space/句段播放、#600/1b7回归按影响选择；完整desktop-flow由CI执行。
- [ ] 按影响更新手册并执行`npm run docs:build:desktop --prefix user-guide`及`npm run guide:check --prefix user-guide -- desktop`；各flag默认false，放量由用户另定。
- [ ] 1b观察/旧台账与各片CI独立记账；所有小片最终通过后再进入1d，全部完成按ADR-0051清理规格。
