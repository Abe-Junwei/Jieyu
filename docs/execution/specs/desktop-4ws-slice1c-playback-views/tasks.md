---
title: 桌面切片1c：播放与视图 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-01
source_of_truth: desktop-4ws-slice1c-playback-views-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 1c 播放与视图

## 状态与前置

- [x] 用户要求先规划1c，1b/#567保持开放；用户确认尚未满一周，继续观察；无默认开关变更。
- [x] Explore/Research已落到design：现有倍率/句段循环/频谱不重做，默认偏好/JKL/纵向尚缺桌面接线；反向有声先spike。
- [ ] 确认本SDD及四小片顺序；未确认前不实施。
- [ ] 开工前将#701纳入实施基线，并逐项核对1b退出项；在#567观察期间提前实施须用户明确授权。
- [ ] 保留旧页五项台账待关账：当前仍planned且desktopTests为空；格式检查通过不算业务迁移完成，不在本规划中强勾ported。

## 1c-1 播放控制与默认值（先做）

- [ ] 冻结单句/连续选区/整条录音的循环与暂停、清选、跳出、切稿合同；临时倍率和默认值作用域 → verify: 精稿和行为表用户确认。
- [ ] 按DESIGN/Pixso补局部精稿、列开关/无音频/失败/窄窗状态；不增重复按钮 → verify: 两态及键盘审阅。
- [ ] 拆出已有播放动作与偏好读写，复用原key与player，不新增项目列 → verify: 控制器/偏好定向vitest。
- [ ] 补连续选区循环与默认值接线 → verify: 实际播放速度/回跳、设置重开、取消/换稿、正文未改。
- [ ] 中英Electron `--grep "1c-1"`，逐条用户验收后单独PR。

## 1c-2 JKL穿梭

- [ ] 在实际Electron做正反有声spike：方向可辨录音、边界、暂停、支持倍率和长录音内存 → verify: 留运行结果，不能用静音seek替代。
- [ ] 按spike结论确认档位/组合键/可见状态；失败则先提交替代选择，不写假倒放。
- [ ] 统一播放键入口、失焦清理、输入/IME/模态不拦截，K暂停并恢复普通倍率合同 → verify: 键位/状态定向vitest。
- [ ] 中英Electron `--grep "1c-2"`，实际播放方向与选择/正文不变，用户验收后单独PR。

## 1c-3 已有频谱与分屏验收（不重复开发）

- [x] 静态核对：三态显示、频谱插件、共享视口及已有Electron缩放/横滚回归均已存在；不列整片新功能实施。
- [x] main `97335fd1`复跑既有`--grep "switching to spectrogram or split keeps zoom and wheel scrolling"`：真实Electron 1/1通过（4.7s），验证频谱/分屏切换后缩放与横滚保持。
- [ ] 用户在现有桌面抽验频谱/分屏切换、播放与定位；通过后核销基础功能。
- [x] 静态核对支持边界：峰值总览走波形且不显示频谱切换入口，无音频时视图控件禁用；总览加载失败已有alert。不是本轮发现的新缺陷；尚未扩展长录音频谱支持。

## 1c-4 纵向对读

- [ ] 确认完整两列精稿和目标译文层选择；列缺译、一对多、无时间、筛选的显示合同。
- [ ] 审查旧投影/组件依赖，复用纯函数并接桌面单位/宿主，不整搬旧网页编排。
- [ ] 复用正文保存、guard、撤销和选择；切视图不丢草稿 → verify: 定向投影/编辑vitest及关闭重开读回。
- [ ] 中英Electron `--grep "1c-4"`，原文左/译文右与播放定位同步，用户验收后单独PR。

## 每片门禁与后续

- [ ] 每片：typecheck、相关vitest、check:changed、architecture guard、docs/workflow、desktop selectors、smoke；截图实看后才更新CSS指纹。
- [ ] 每片按影响更新正式手册及guide:check；实验flag保持默认false，后续用户确认放量，不靠当前规划提前开放。
- [ ] #567观察、旧页台账、#701/后续PR的CI与合并状态独立记账，不由1c规划代为核销。
- [ ] 1c四片均通过并完成默认值决定后更新主队列，进入1d；全部完成后按ADR-0051清理本规格。
