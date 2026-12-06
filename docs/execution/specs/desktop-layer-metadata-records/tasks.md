---
title: 1d-3 层元数据与语段记录 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-06
source_of_truth: desktop-layer-metadata-records-spec
---

# Tasks — 1d-3

## 开工准入

- [x] 18字段、记录宿主／二态标签、拆合与所有层可逆操作已定，见[ADR](../../../adr/0153-project-workspace-five-slices-and-multilingual-assets.md)；旧1d历史／Dashboard任务已移到各自规格。
- 1d-1已交最小文本层语言／启用必填字段准入（`src/pages/useDesktopLayerCreation.tsx`，含口译目标层）；本片复用保存、回执与补齐入口，再交完整18字段及层可逆操作，不另造基础创建协议。
- [x] 逐项核 18 字段并列出现行入口、候选宿主和清除语义，区分文稿默认转写层与层默认语言；确认层操作尚无历史重放。
- [x] 2026-12-05 用户确认层的方言／土语从项目语言列表选择。
- [x] 修订 Pixso 常规页并补四张画板，覆盖展开选择、角色与空列表、移除在用项、重命名影响；已回读静态截图，见 [design](./design.md#5-ui-精稿对照)。
- [x] 从主线格式 39 重算引用方案的格式 40 候选。临时 SQLite 验证角色等本行约束、关闭重开和上下游读回。
- [x] 拟定拆合分配、后改矩阵及消费者范围，项目语言两个 JSON 数组纳入层依赖检查、跨对象回执、历史和交换闭包。
- [x] 2026-12-05 用户确认，格式 39 期间（含 #730 之后自用／试用）没有须保留的项目、交换包或备份。若冻结前出现须保留的材料，先定转换和恢复方案。
- [x] 用户确认实施方案及收敛后的 Pixso 范围。已复核主线版本与哈希，写 [ADR-0164](../../../adr/0164-layer-metadata-and-segment-records-format.md) 并更新生产冻结记录。

## 逐域交付

- [x] 层元数据领域patch／引用与结构预览校验，再接表单；危险变更取消零写。
- [x] 新建层历史。分层属性／排序、宿主／结构、新建／删除／恢复三组落地，逐组完成历史载荷、登记、双向重放、回执去重、后改拒绝和永久清除保护。
- [x] 项目列表内联显示引用并阻止移除在用项；支持显式重命名与层引用同事务提交、撤销。覆盖受影响的可恢复层、两个角色同语种、回执重放及交换后重开。
- [x] 受话人、按层记录与不合语法标签，草稿守卫、空载体、保存／未知回执和刷新。
- [x] 拆分／合并人工分配与冲突阻断，新字段贯通预览／fingerprint／undo-redo／删除恢复。
- [x] 普通清空／正文撤销／录音清理、完整项目交换备份与两种转写视图同片回归。


## 每片退出门

- [x] `npm run typecheck`及本片design指定的现有／新增定向Vitest，写入经真实业务入口重开读回。
- [x] `npm run check:changed`、`check:architecture-guard`、`check:desktop-selectors`、`check:docs-governance`、`check:dev-agent-workflow-verify`、`check:agent-evals:smoke`。
- [x] 中英、亮暗、窄窗、键盘、取消／失败／未知状态的隐藏 Electron 定向流程及本地 Chromium 门。
- [ ] 发布阶段运行远端完整 `desktop-flow`。
- [x] 新 UI 默认关闭，已验证开关两态。领域校验、数据保护和格式均持续生效。
- [ ] 按[销账账本](../../governance/project-workspace-forwarded-scope.md)同次勾原路线图具名细项、台账和相关spec／issue，附实现提交及运行证据；部分完成保留剩余，不以规划销账。
- [x] 本地提交附检查证据。
- [ ] 完成一周自用再安排放量。全任务通过后按 ADR-0051 删除本目录，决策和证据保留在权威入口。


## 本地验证记录

- SQLite 注册入口覆盖角色限定的列表引用、显式重命名及跨作用域历史、拆合分配与撤销、普通清空和删段恢复、稳定载体迁移、默认层恢复冲突、过期清除和历史持有。交换测试将角色列表、层引用、正字法桥、分隔符及语段记录通过单稿 JYT 和完整 JYM 导入后重新打开。
- 隐藏 Electron 在独立项目副本执行中英文流程，覆盖开关两态、窄窗、暗色、取消、进程间保存应答丢失后的原回执检查、记录冲突合并、撤销重做与关闭重开。原译对读运行既有 1c 双语用例。
- 本地 Chromium 全套通过 Playwright 门禁。119 项首次通过，2 项重试通过，3 项按现有配置跳过。两项重试用例定向复跑均一次通过。
- 远端 CI 全量桌面流程和一周自用尚待发布流程。本地提交保留默认关闭的 `VITE_DESKTOP_LAYER_RECORDS_ENABLED`；格式、正文和历史的数据约束始终启用。

## 手测后修复记录

- 格式 41 和旧库／旧包拒绝规则见 [ADR-0165](../../../adr/0165-transcription-form-ranges-format.md)。合成验收独立建库，保留原格式 40 材料。
- 形式对照的注册入口回归覆盖正文范围外移、内部改动待复核、版本回环拒绝、跨标记拆分、复核、撤销重做、重开及 JYT／JYM 往返。
- 转写句段卡片的中英文 Electron 用例覆盖开关开启时的选区右键、保存、悬停和键盘重开，以及开关关闭时隐藏入口和读回记录。受话人、两级语法标记和层宿主预览沿同一流程验证。
- JYT 副本缺媒体文件时仍读出转写正文。方言回归复现了输入未添加后保存的路径。手测原现场的触发条件待再次确认。第二宿主从两项退回一项对应手测时的撤销回执。

第二轮手测修订针对空正文和窄句段的待复核、单层合并预览、合法性入口、原译角色标签、形式配色与方言阻断提示。回归通过后再核对手测 16、19 和两种布局；层属性面板整体重设计另行安排。

### 三种视图的徽标回归

- [`segment-badges-parity.spec.ts`](../../../../tests/e2e-desktop/segment-badges-parity.spec.ts) 使用同一文稿中的同一句段。时间轴先证明备注和确信度徽标收起，再从菜单读备注、修改确信度、查看角色和合法性、打开形式对照。随后在对读用键盘编辑另一形式，检查焦点返回。解除录音关联后，在纯文本中复查标签、徽标、正文和已保存的形式对照。
- 本地隐藏 Electron 定向验证通过。开关开启时，中英文跨视图回归和层记录用例各 2 条通过。开关关闭时，中英文层记录用例 2 条通过。
- 在交付分支运行 `JIEYU_DESKTOP_HIDE_WINDOW=1 VITE_DESKTOP_LAYER_RECORDS_ENABLED=true npm run test:e2e:desktop-project -- --grep 'shared segment badges'`，中英文各 1 条通过。Playwright 将截图写入本地 `test-results/`。句段资料入口的截图命令和 Pixso 节点见 [PR #735 的 UI 精稿对照](https://github.com/Abe-Junwei/Jieyu/pull/735)。
