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
| G3：1c-1/2播放精稿已确认，4a/4b待确认 | 智能体准备，用户确认 | 技术方案按本次实施授权推进，旧五项映射及按片验收关账见design §7；用户已确认播放画板169:1121；对读168:1仍待确认，不靠格式检查勾ported |

- [x] 产品行为与实施已获授权；1b/#567不据此关闭或改默认值。本轮实施1c-1；1c-2与对读另行推进。

## 1c-1 播放控制与默认值
- [x] 更新工具栏/本段操作精稿，补纯频谱入口及媒体区范围状态、循环/默认倍率（无范围、换选/清选、临时/默认、失败/窄窗），用户已确认 Pixso 169:1121。
- [x] 拆播放动作/偏好，复用playPause=Space与playSegment=Shift+Space，保留override；注册controls flag默认false，关态保原路径 → verify: MediaController与偏好定向vitest。
- [x] 接循环准入/换句立即播放/清选暂停、默认保存立即生效/临时切稿恢复 → verify: 状态测试与晚到回调保护。
- [x] **媒体退出点**：开启 controls flag 的中英 Electron `--grep "1c-1 audition"` 2/2（12.9秒），实读 0.75×/1×/2×、试听段尾与整稿推进、纯频谱操作、切稿恢复实际倍率，核对原音频字节和语段数据；循环回跳、清选暂停、Shift+空格与默认倍率同配置重开由实机验收覆盖。
- [ ] 用户验收 7/7：倍率菜单/默认保存、段尾停住及续播、循环换段、纯频谱入口、切稿恢复默认、同配置重开、清选终止循环均通过；桌面手册已同步。独立 PR 尚待提交。

## 1c-2 回听与JKL播放键
- [x] 精稿确认后在KeybindingService注册replayBack/pausePlayback/seekForward，默认J/K/L；按用户更改验收L快进3秒后自动播放及末尾停止、K仅暂停快捷键、空格播放/暂停；扩统一playbackKeys入口，不新增监听/改绑UI，E13改绑留切片7。
- [x] 默认key无重复、旧override冲突已有动作优先/新动作键位禁用且说明/按钮可用；Space/Shift+Space、输入/IME/组合键/浮层、flag开关矩阵 → verify: KeybindingService与playbackKeys定向vitest。
- [x] 注册replay flag默认false、依赖controls flag；按design顺序解除loop及playRegion边界→退3秒→保倍率正向play；不接管口译播放器，不改选择/语段/音源。
- [ ] 中英Electron `npm run test:e2e:desktop-project -- --grep "1c-2"`：按钮/键位、累计/0秒、原区间内回听后播过旧终点、#701重叠轨/关联层同主录音；两旗开启时中英 2/2（15.2秒，覆盖循环按钮聚焦）；上一版用户验收 5/5：按钮与 J 回听、K 暂停与 L 快进、循环中回听越过原段尾、连续回听钳零、正文输入不误触；L 自动播放改版中英 Electron 2/2（15.8秒），用户复验 3/3：暂停后快进并播、退出循环续整稿、到末尾停住且重按保持，独立 PR 待提交。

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
