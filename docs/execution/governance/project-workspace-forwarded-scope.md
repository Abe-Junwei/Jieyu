---
title: 项目工作区五片前移与完成销账账本
doc_type: execution-governance-ledger
status: active
owner: repo
last_reviewed: 2026-12-12
source_of_truth: project-workspace-forwarded-scope
---

# 前移与完成销账账本

范围决定见[ADR-0153](../../adr/0153-project-workspace-five-slices-and-multilingual-assets.md)，排期只见[主路线图](../plans/解语-主路线图-master-roadmap-2026-06-01.md#项目工作区五片执行与销账)。本账本不是第二张路线图，不写顺序；D编号是语义细项稳定定位，不冒充FR原始编号。

**本表按整项退出销账；已开始实施的子项只记部分证据，不能预勾父项。** 完成某片必须在同一次关账中写入下表证据、勾原执行队列对应子项／原语义条目，并更新旧路径台账、相关spec与issue。未通过保留未勾；部分完成拆细项，不关闭整个第二程组或整张父单。

## 前移与接替映射

| 销账 | ID／本次能力 | 原归属／权威来源 | 接替切片 | 明确保留的后续范围 | 完成证据 |
| --- | --- | --- | --- | --- | --- |
| [x] | D01 项目浏览／概览与新Dashboard | ADR-0134 §9、#621；旧台账project-manuscript-browser／project-overview | [1d-1退出证据](../../adr/0155-dashboard-creation-format.md#实施验证补记2026-12-04)，资料深功能另看D03 | 完整度诊断／统计图表不因概览前移；旧文件浏览器的录音原件／来源文件仍D03 | [#717](https://github.com/Abe-Junwei/Jieyu/pull/717)，dfa94c2b／e014a6b2：同事务概览／活动排序、卡片列表／标题搜索、稿件深链、信息／创建／回收恢复与本机最近项。正式37写后重开及故障、CI单测8848、完整Electron223＋开态7、三平台创建恢复均通过；macOS目录包3项通过，独立UI已审范围PASS。flag默认false，观察后放量 |
| [x] | D02 项目对象／工作语言多选、创建＋查看修改 | 旧台账project-language-lists原owner3b；主路线图3b、旧ProjectSetupDialog | 1d-1 | 目录转 [1d-6 范围审查](../specs/desktop-fieldwork-metadata-model/requirements.md#范围审查)，专业扩展按需，层绑定见 D09 | [#717](https://github.com/Abe-Junwei/Jieyu/pull/717)，证据同D01：项目／稿件双角色、多语言、无ISO登记、逐语言正字法、使用中移除阻断、版本／回执／基础撤销与关闭重开通过。创建后维护已交，完整目录管理不前移 |
| [x] | D03 托管资料、四类关联、词条附件子闭环 | ADR-0095、ADR-0134词条附件归3；旧台账attachments及project-file-browser剩余录音原件／来源文件；四页账本词条附件 | [1d-2验收](../../adr/0158-project-assets-format-and-file-publication.md#8-实施验证补记2026-12-05) | 完整词典编辑、发音／例句专用媒体和表单融合未验的部分仍3；不能把共用存储当全部词典媒体完成 | [#721](https://github.com/Abe-Junwei/Jieyu/pull/721)，365af957／ead74de9；[业务与CI证据](../../adr/0158-project-assets-format-and-file-publication.md#8-实施验证补记2026-12-05)：四对象导入／关联／信息、原生候选／预览／重连、统一文件保护、拆合共享历史和关闭重开；词条旧附件名称同步。D01已交文稿浏览不重做 |
| [x] | D04 资料统一来源／许可／访问标记与局部更严限制 | 主路线图第二程扩展导出组的版权／访问传播具名能力、#310相关范围 | 1d-2 | 图片版权批量补录、完整传播规约、分受众／网络发布继续第二程；标记非权限系统 | [#721](https://github.com/Abe-Junwei/Jieyu/pull/721)；统一名称／说明／来源／许可／基础限制，关联用途／更严限制；真实UI写后重开与完整包／备份往返通过，见[验收](../../adr/0158-project-assets-format-and-file-publication.md#8-实施验证补记2026-12-05)。标记不是权限 |
| [x] | D05 项目资料独立保留、显式删除阻断／90天＋提醒7天恢复 | ADR-0095仅词条／零链接收尾被0153局部替代，ADR-0087、desktop-project-deletion | 1d-2 | 整个项目删除／垃圾箱平台发布终验仍7；项目内基本恢复不能冒充7终验 | [#721](https://github.com/Abe-Junwei/Jieyu/pull/721)；零关联保留、引用阻断、90天＋实际提醒7天、恢复及不可逆清除；失败／未知／持有保护和三平台原生结果见[验收](../../adr/0158-project-assets-format-and-file-publication.md#8-实施验证补记2026-12-05) |
| [x] | D06 层元数据与批准层操作undo | ADR-0134 §9、#621、旧台账layer-metadata | [1d-3 完成证据](../../adr/0164-layer-metadata-and-segment-records-format.md#默认开放与验证补记2026-12-11) | 全类型自定义字段／定义迁移仍3；多语言集合与范围另看D08/D09 | 核心已合并／主线 CI 已核；2026-12-11 用户决定默认开放，本地开启 4 项／显式关闭 2 项通过；默认变更 fe7fa7770 已合入，82df707bc 主线 CI／完整 desktop-flow 通过 |
| [x] | D07 受话人、按层二态标签、实际／目标形式及拆合 | ADR-0134 §9、旧台账unit-record-fields；已有notes能力不重开 | 1d-3 | 实际／目标话轮配对检索仍第二程，不能用记录字段完成检索组 | 核心已合并／主线 CI 已核；2026-12-11 用户决定默认开放，本地开启 4 项／显式关闭 2 项通过；默认变更 fe7fa7770 已合入，82df707bc 主线 CI／完整 desktop-flow 通过 |
| [x] | D08 层多语言／必选默认、句内语种范围与局部复核 | 主路线图第二程“标注、语音与多模态深化”的“片段级语种／文字标记”语义部分 | [1d-4 完成证据](../../adr/0181-multilingual-text-ranges-format.md#实施验收与销账2026-12-12) | 不顺带勾单词多语音、视频多模态、原貌规范化、出处、个人视图／输入法、词汇假设、覆盖度、只读副本及合并候选等其余能力 | [#768](https://github.com/Abe-Junwei/Jieyu/pull/768)，`db3727b38` 主线 CI／完整 desktop-flow 通过；真实 macOS IME、三视图共存、局部复核和重开已验 |
| [x] | D09 每语言正字法可选绑定与显示持久化 | ADR-0134 §5的3b与旧正字法manage条目相关部分 | [1d-4 完成证据](../../adr/0181-multilingual-text-ranges-format.md#实施验收与销账2026-12-12) | 正字法新建删除、字符变体、转换规则、桥编辑、输入辅助仍3b；绑定不是完整编辑器 | 逐语言绑定及层默认退出重开读回。首次默认变更回执确认同次提交包含默认和绑定；主线证据同 D08 |
| [ ] | D10 项目／独立稿件历史、跨对象共享、原子跳回 | ADR-0134 §9、#621、旧台账undo-history-panel；ADR-0100 E04 | [1d-5](../specs/desktop-operation-history/tasks.md)整合，1d-1至4各交本域基础 | 分析完整版本／恢复候选／清理仍2/6，AI批量采纳仍5a；不以菜单勾整个E04 | 操作历史面板和原子跳回于 2026-12-13 手测通过后默认开启。2026-12-12 本地验证共享阻断、回滚、重做、系统拼音、媒体和重开，详见 1d-5 任务记录。远端 CI 待验，保留 D10 |
| [ ] | D11 当前写者会话只读历史摘要／一致刷新 | ADR-0100 E08、desktop-query-execution协调合同 | [4查询协调](../specs/desktop-query-execution/tasks.md)；不阻1d-5 | 完整专业查询锁／取消归4、协作观察者归C4；只读格式检查不是本项 | 未实施／未验收 |

## 证据与同步清单

1. 固定实现提交／构建／flag状态及具体字段／对象范围，明确实际入口；不能用本次规划提交当实现证据。
2. 业务入口写→副作用／事务→缓存／历史→关闭会话→重开读回；按功能补拆合、撤销、删除恢复、文件hash和故障证据。
3. 中英Electron合成项目与必要用户实机验收，注明未验证平台／范围；通过检查不替代实际流程。
4. 在本账本填证据并勾对应原路线图细项；涉及部分原组，在原处写“该部分由1d-N完成，剩余……”；旧路径台账现在按ADR-0154改owner／ref表示接替责任；仅实际交付验收后改为ported，不预填完成。
5. 更新相关活动spec及issue的具体子项／实现链接，不为了子项通过就关父单；全部完成spec按ADR-0051删除，账本转指持久ADR／提交／验收证据，不能悬空引用。

## 原始编号限度

只读git追溯到引入102条统筹的2c1bdabada16575ba75df28d387d286396c63eb2；当次仅有FR编号组＋语义组，没有82FR／20EF逐条原文。不能按排列猜“片段语种”是FR-034/035、“实际／目标话轮”是FR-043或传播是FR-064/065。D08等先以现行路线图具名语义销账，精确编号待原文补；不得把未定位编号当已完成或搬走整个组。
