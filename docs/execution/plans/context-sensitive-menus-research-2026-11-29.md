---
title: 右键菜单上下文适配调研
doc_type: execution-plan
status: draft
owner: repo
last_reviewed: 2026-11-29
source_of_truth: execution-plan
---

# 右键菜单上下文适配调研

研究日：2026-11-29。本文是研究与候选方案，尚未批准实施；本轮只写本文，不改产品代码。实施后由相应规格承接，本文完成或被替代时删除，Git 保留历史。工作区存在其他未提交改动，以下本仓事实只针对当次检出。

后续状态：初始调研建议已由[用户确认的六项规则及整改方案](./desktop-context-menu-remediation-2026-11-29.md)承接；隐藏/禁用策略以已确认规则为准，实现证据见该方案链接的规格。

## 结论

业内共同点是先确定“对哪个对象做什么”，再决定菜单内容。与对象无关的命令应隐藏；不能把可预知的不可用状态留到点击后才报错。对“相关但暂时不可用”的处理存在平台差异，不能简单宣称行业一律置灰。

解语建议：右键菜单优先只显示当前目标可做的操作；主菜单或显式工具入口保留稳定的命令集合，并在必要时禁用。波形没有明确正文层目标时不显示“确信度”，继续提供整段备注；转写、译文的确信度从各自正文卡入口操作。这是对既有按层存储合同的适配建议，不是新产品决定。

## 一手来源与差异

| 来源 | 已核实指导 | 对解语的意义 |
| --- | --- | --- |
| [Apple HIG：Context menus](https://developer.apple.com/design/human-interface-guidelines/context-menus) | 右键菜单重相关性、常用操作和精简；不可用项隐藏而非变灰。macOS 的剪切、复制、粘贴允许例外。命令还应在主界面提供入口。 | 最贴合当前问题：不要把全部操作投放到每种对象上。不能将 Apple 指导转述成“暂时不可用都置灰”。 |
| [Microsoft：Menus，Windows 7 历史指导](https://learn.microsoft.com/en-us/windows/win32/uxguide/cmd-menus) | 菜单栏通常禁用以稳定位置；右键菜单通常移除不适用项，用户合理预期存在的标准命令及完整关联组可例外禁用。页面明确是旧版指导。 | “隐藏不相关、禁用可预期”的区分有官方依据，但不是当前所有 Windows 组件的强制规则。 |
| [Microsoft：现代 Menus and context menus](https://learn.microsoft.com/en-us/windows/apps/develop/ui/controls/menus-and-context-menus) | 右键菜单附着于元素，承载其辅助操作；高频命令有空间时可直接放在界面。 | 波形、正文卡、层标题、空白区域是不同目标，不能只用是否存在句段区分。 |
| [VS Code：Context menus](https://code.visualstudio.com/api/ux-guidelines/context-menus) | 特定文件类型的操作只在相应类型显示；反对无条件出现在所有文件菜单；同类操作应保持分组。 | 成熟编辑器确实按上下文筛选，复用分组不等于复用整张菜单。 |
| [VS Code：Contribution points](https://code.visualstudio.com/api/references/contribution-points#contributes.menus) | 菜单的 `when` 控制可见；命令的 `enablement` 控制启用且影响菜单和快捷键。编辑器右键菜单允许显示禁用项。 | 可见性与可执行性是两个判断；VS Code 本身也是“并非所有右键不可用项都隐藏”的反例。借鉴区分即可，不必引入其命令注册系统。 |
| [GNOME HIG：Menus](https://developer.gnome.org/hig/patterns/controls/menus.html) | 按逻辑分组与频率排序，菜单控制规模，避免嵌套子菜单。 | 本页不能作为隐藏/禁用规则的依据；可支持过滤后清理空组、避免菜单膨胀。 |

### 对象、选区与操作的一致性

[Microsoft contextual commanding](https://learn.microsoft.com/en-us/windows/apps/develop/ui/controls/collection-commanding) 将命令与具体对象参数绑定，并让多个输入入口复用同一个命令。由此适配到解语：显示时、点击时、快捷键执行时应共享目标与能力判断，不能菜单看起来可用，执行服务却知道不支持。

多选策略是解语需要明确的产品约定，而非上面规范规定的唯一行为：建议右键已选对象作用于选区；右键未选对象作用于该对象；右键空白只提供区域操作。批量命令标明数量，避免界面保留一组选择而操作悄悄落到另一组。混合类型选区优先显示全体都适用的命令；若允许部分执行，需明确范围，不能静默跳过。

### 禁用原因与可访问性

[WAI-ARIA APG Menu and Menubar Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/menubar/) 描述菜单的箭头导航、Enter 激活、Escape 关闭并返回原上下文；禁用项可被聚焦但不能激活，并标 `aria-disabled="true"`。这意味着仅涂灰色或仅设 ARIA 属性都不足以落实完整行为。APG 是组件模式指导，不代表项目已经符合 WCAG。

对确需保留的禁用项，建议给简短且可被键盘/辅助技术读取的原因，例如“合并需要同层相邻句段”；不能只靠点击后 toast，亦不能只依赖鼠标悬停提示。原因展示方式是本报告建议，非 Apple 要求。Apple 风格右键菜单仍优先隐藏不可用项；可发现性由主界面承担。

## 本仓静态核查：波形确信度

以下是源码链路证据，不是实际运行复现：

1. [WorkspacePage](../../../src/pages/DesktopTranscriptionWorkspacePage.tsx#L763) 在波形菜单调用 `speakerMenuProps` 时只传 `unitId`，没有正文层目标。
2. [desktopSpeakerLanes](../../../src/pages/desktopSpeakerLanes.ts#L237) 将缺省层参数传入 `metadata.items`。
3. [MetadataController targets](../../../src/pages/useDesktopTranscriptionMetadataController.tsx#L72) 在未传 `textLayerId` 时找第一个含该 unit 的层；[items](../../../src/pages/useDesktopTranscriptionMetadataController.tsx#L132) 仅判断 enabled 和 layer 存在，随后同时加入备注与确信度。
4. [certainty 回调](../../../src/pages/useDesktopTranscriptionMetadataController.tsx#L100) 把找到的层 ID 作为 `textLayerId` 发给 client；`client.ts` 的 `setUnitCertainty` 经回执调用 `units.setCertainty`，`desktopCall.ts` 对应 handler 进入 `setUnitCertainty`。
5. [unitCertainty cells](../../../src/db/desktop/unitCertainty.ts#L20) 只接受 transcription / translation 正文角色；若前面解析到录音宿主层，抛出 `certainty requires a text layer`，UI catch 显示通用失败提示。

因此，存在“菜单误认为找到层就有确信度能力，执行端却要求正文层”的不一致。波形挂在转写宿主时可能成功，不能扩大成“任何波形确信度都必然失败”。也不能根据此链路断言用户当次点击一定走到这个分支，仍需真实项目复现。

[ADR-0147](../../adr/0147-layer-scoped-transcriber-certainty.md) 当前磁盘文档接受按正文层保存确信度，转写与译文独立；波形备注使用 unit 锚点。因此将整段备注保留而移除无明确层目标的确信度，符合现有语义。空正文卡仍允许主动标记，不能用“文本为空”当成禁用条件。

现有菜单并非完全不感知上下文：[WaveMenu](../../../src/pages/DesktopTranscriptionWaveMenu.tsx#L66) 在波形空白只给从此处播放；有 unit 才加入段操作，并对多选拆分和不可合并状态禁用。此次问题是目标维度和能力条件不完整，而非完全没有上下文机制。

## 候选方案与倾向

| 方案 | 收益 | 代价 / 风险 | 判断 |
| --- | --- | --- | --- |
| 所有入口投放同一菜单，点击再报错 | 改动最少 | 可预知失败变成用户试错，且目标可能隐式选错 | 不采用 |
| 所有不可用项统一置灰 | 保持位置，命令易发现 | 混淆“不属于此对象”与“暂缺条件”，波形仍暗示拥有确信度 | 不作默认 |
| 按目标过滤，必要的相关禁用项解释原因 | 目标清楚，沿用已有菜单和 controller | 需核对入口与执行规则，过滤后清理分隔线 | 倾向适配 |
| 新建全局命令框架或引入菜单依赖 | 可支持大量插件命令 | 目前无此需求，增加迁移和维护成本 | 不采用 |

最小方向：沿用 `ContextMenu`、现有菜单构造和领域校验；将 unit 能力与正文层能力分开判断，先修共享 metadata 生成处的目标条件，再核查所有调用者。无需新增依赖；执行端校验必须继续保留，应对菜单打开后对象删除或状态变化。

后续实施还需确认两个范围：右键菜单是否统一严格遵循 Apple 的隐藏策略，还是保留少量可解释的禁用项；批量操作是否统一采用上述选区规则。本文不替代实施 Plan、Pixso 对照或产品确认。

## 后续验证场景

- 波形空白、录音宿主句段、转写宿主句段分别开菜单；无明确正文层目标不显示确信度，整段备注仍可写入并重开读回。
- 转写卡、译文卡及空正文卡分别标记确信度；写入 → 重查 → 关闭重开，确认只改变目标层，另一层保留；撤销行为符合既有合同。
- 单选、多选已选对象、多选外对象、混合层选区；菜单数量和执行目标一致，不静默改写其他层。
- 锁定/只读、flag 关闭、最后一段不可向后合并、多选不可拆分；按选定策略隐藏或禁用，不以可预知错误 toast 作为正常反馈。
- 菜单打开后切文稿、删除对象或改变选择；旧回调不得写错项目或目标，必要的服务校验仍阻断。
- 右键、ContextMenu 键、Shift+F10、箭头、Enter、Escape；过滤后无空父项或多余分隔线，焦点返回原目标，禁用原因可读取。

## 本轮验证边界

本轮只完成官方资料阅读与源码静态追踪，没有运行产品、持久化复现或修改菜单。文档检查使用 `npm run check:docs-governance` 和 `npm run check:plans-frontmatter`；结果以本轮命令输出为准，不能据此宣称交互修复或验收完成。
