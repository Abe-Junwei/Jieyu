---
title: 桌面波形播放滚屏 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-03
source_of_truth: desktop-waveform-playback-scroll-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 桌面波形播放滚屏

## 方案与精稿确认

- [x] 记录桌面真实运行基线及其局限，撤回“默认翻页／缺少左侧跟随”等错误前提；见requirements §2。
- [x] 起草三模式、单一控制、暂挂／恢复、生命周期、UI边界与A01–A13验收。
- [x] Pixso核对现有组件／规范及对读恢复按钮；2026-12-03新增静态局部状态稿178:1914，8态与设置入口；用户要求移入波形左侧图标区、状态放底栏，后追加返回按钮移到波形画布缩放左侧，已修订并导出实看，未改其他原画板；最终修订已获用户确认。
- [x] 2026-12-03逐项问题卡确认行为：回听／暂停再播／循环不恢复；缩放／适配选区和整段／语段与搜索定位暂挂；波形点击保持状态；关闭只定位；文稿独立；工具区即本机默认；后跳85%；主动选模式恢复；跨窗同步保暂挂；切稿／重开清暂挂。其后最终精稿与实施已另获用户授权。
- [x] 2026-12-03用户确认最终精稿178:1914（左侧滚屏图标、画布缩放左侧返回、底栏状态）并授权实施、定向测试与桌面验收。

## 实施与定向验收

- [x] 提纯跟随几何／转换到timelinePlaybackFollow.ts及测试；双向阈值、钳位、跨页、off、暂停、暂挂，A02–A04/A08/A11。
- [x] 从useZoom迁移播放effect至useTimelinePlaybackFollow，经useTimelineViewport装配；保旧策略、清订阅、旧媒体防护，A10/A12。
- [x] 桌面接新flag、关闭WS两选项及重建覆盖，统一提交／同步层；相关控制器测试，A10。
- [x] 识别手动浏览来源，覆盖WS Shadow DOM／tier滚轮、滚动条、尺平移／缩放；暂挂／返回动作不触碰播放器和选择，A05–A09。
- [x] 新偏好共用设置／工具区、写入通知与备份名单；非法值／写失败及跨窗口被动同步不解除暂挂测试，A01。
- [x] 按已确认精稿接左侧滚屏图标、画布右下角返回图标、向右展开模式选项及既有底栏必要状态，中英和其他字典；区分对读文稿及旧AS命名，A07/A12。
- [x] 新增waveform-playback-scroll.spec.ts：真实媒体下三模式与大／小幅双向浏览，至少2秒正常采样、5秒暂挂，A02–A06。
- [x] 同spec补暂停／UI回听／JKL／整稿与选区循环、返回／切稿／重建／视图，A07–A11；相应现有flag开启，不skip冒充覆盖。
- [x] 同spec补真实设置关闭重开读回、语段查询／重开与音频字节、状态不写项目；A01/A13。
- [x] 整段适配／约600%／高倍率×两速度，三显示模式、浅深／宽窄／中英、flag开关及旧路径回归，A10–A12；关联手册更新。

## 验证命令与剩余交付边界

- [x] `npm run typecheck`。
- [x] `npx vitest run src/utils/timelinePlaybackFollow.test.ts src/hooks/transcription/useTimelinePlaybackFollow.test.ts src/hooks/transcription/useTimelineViewport.test.ts src/pages/useDesktopTranscriptionMediaController.test.tsx`；另含WS同帧时钟与菜单焦点回归。
- [x] `npx vitest run src/components/SettingsModal.test.tsx src/components/transcription/toolbar/ZoomControls.test.tsx`，并补现有对读／偏好测试的相关断言。
- [x] `npm run test:e2e:desktop-project -- --grep "waveform playback scroll"`；新flag开／关分别执行，预览播放控制和回听flag开态另测；窗口默认隐藏，保留帧记录及截图在git外。
- [x] `npm run test:e2e:desktop-project -- --grep "1c-1|1c-2|1c-4a"` 按受影响播放／对读范围回归；完整desktop-flow及Windows交CI，不本地跑全套。
- [x] 旧网页仍走旧构建；Chromium `ws8X1React185Zoom.spec.ts` 1/1，ZoomControls定向8/8；不据此宣称全部旧网页验收。
- [x] `npm run check:changed -- --base HEAD`、`npm run check:desktop-selectors`、`npm run check:architecture-guard`。
- [x] `npm run check:docs-governance`、`npm run check:dev-agent-workflow-verify`；flag注册触及src/ai按规则跑 `npm run check:agent-evals:full`。
- [x] 用户Mac实际材料核心手测通过（三模式、暂挂／恢复、首尾、循环、设置及重开）；J键未开、第二稿件／跨窗／对读独立恢复未覆盖；Windows／发行包仍待验证。

## 本轮文档检查与后续收尾

- [x] 本轮 `npm run check:docs-governance` 退出0；三件套在60／100／60行上限内，内部链接检查通过。实施后模块和E2E路径均已落地。
- [x] 验收记录：macOS真实Electron，中英文flag开态8/8（约1.8分钟）；关态2/2（约7秒）；两速度／多倍率／三视图、5秒暂挂、循环与回跳、应用重开读回；播放连续30帧游标最大差<0.8px，缩窗后≤2px。同spec另覆盖选区适配与尺拖动。
- [x] 定向vitest 11文件88项（含快捷键与JYB偏好备份回归）；architecture／selectors／workflow／docs通过，UI截图在git外实看后更新CSS指纹。full evals 21/21；最终命令日志在本机waveform-scroll-acceptance目录，不入git。
- [x] 本地提交附上述实际验证证据；默认关闭flag，未推送或合并。
- [x] 2026-12-06 用户明确要求默认开放播放滚屏，保留显式关闭开关。
- [ ] 稳定一个 cycle 后清 flag；所有任务退出后按 ADR-0051 删除本规格目录。

## R2 外观落地（2026-12-03）

- [x] 用户确认179:1并授权；重读六态精稿，模式入口复用左侧控件、三图标切换、LocateFixed右上定位；保留其他缩放迁移改动。
- [x] 定向Vitest 4文件21项；中英Electron开态2/2、关态2/2；明暗／折叠／三视图／宽窄截图核对，CSS指纹更新；typecheck、changed、architecture、docs／workflow通过。
- [x] smoke4/4；R2独立分支18项定向测试及中英Electron开／关各2/2通过，提交2b59fccc只含R2差异；原工作区缩放迁移保留。
