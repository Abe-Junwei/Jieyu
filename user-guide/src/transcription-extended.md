---
title: 扩展编辑
---

# 扩展编辑

::: info 适用范围
以下多选、说话人指派、确信程度与备注，只在已经启用批量编辑的版本里显示。当前默认界面不包含这一组入口；找不到时不表示转写稿损坏，也不需要为阅读本页改系统设置。截图在采集时显式启用了这些入口，不能据图推断所有安装包都已开放。不同说话人之间的合并限制尚未完成手测。
:::

「句段」区的搜索与筛选默认可用，不依赖批量编辑开关。

单段的边界、拆分、向后合并、补时间和「标记为跳过处理」在[句段](./transcription-segments.md)里，不依赖本节。本节不提供「调整句段顺序」。

## 多选与菜单范围 {#selection}

- 单击选中一个句段。按住 Command 再点击可添加或移除选择，Shift 用于范围选择。在波形上框选也可选中多个句段。没有起止时间的句段可以和有时间的句段一起选中。
- 在已选中的句段上右键，批量动作针对该组选择；在未选中的句段上右键，先把目标切到该句段。
- 菜单显示的数量是本次操作范围。跨层或混合范围不适用时，动作会禁用。把指针停在该项上，或用键盘聚焦，可看到原因；点击仍不会执行。
- 正文输入框内右键是文字编辑菜单；波形、来源层正文和翻译正文的菜单不同。不要把输入框里的剪切粘贴当作句段操作。

<figure class="guide-teaching-figure">
<div class="guide-image-frame">
<img src="/images/transcription-text-menu.png" width="264" alt="单段正文右键菜单，可见确信程度和向后合并。">
<button type="button" class="guide-image-open" popovertarget="preview-transcription-text-menu" aria-label="放大：正文卡片菜单"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35M11 8v6M8 11h6"/></svg><span class="guide-image-tip" aria-hidden="true">放大查看</span></button>
</div>
<figcaption>在正文卡片上右键；启用扩展编辑时可见备注、确信程度与说话人。</figcaption>
<div id="preview-transcription-text-menu" class="guide-image-popover" popover role="dialog" aria-label="正文卡片菜单">
<div class="guide-image-tools"><label><input type="checkbox" class="guide-image-original"> 按原始像素查看</label><button type="button" class="guide-image-close" popovertarget="preview-transcription-text-menu" popovertargetaction="hide" autofocus>关闭大图</button></div>
<img src="/images/transcription-text-menu.png" width="528" alt="单段正文右键菜单，可见确信程度和向后合并。">
</div>
</figure>
<figure class="guide-teaching-figure">
<div class="guide-image-frame">
<img src="/images/transcription-selection-menu.png" width="264" alt="多选右键菜单中的合并3个句段与删除所选3段。">
<button type="button" class="guide-image-open" popovertarget="preview-transcription-selection-menu" aria-label="放大：三段选择的菜单"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35M11 8v6M8 11h6"/></svg><span class="guide-image-tip" aria-hidden="true">放大查看</span></button>
</div>
<figcaption>先选中三段，再在其中一段右键；核对菜单显示的数量为 3。</figcaption>
<div id="preview-transcription-selection-menu" class="guide-image-popover" popover role="dialog" aria-label="三段选择的菜单">
<div class="guide-image-tools"><label><input type="checkbox" class="guide-image-original"> 按原始像素查看</label><button type="button" class="guide-image-close" popovertarget="preview-transcription-selection-menu" popovertargetaction="hide" autofocus>关闭大图</button></div>
<img src="/images/transcription-selection-menu.png" width="528" alt="多选右键菜单中的合并3个句段与删除所选3段。">
</div>
</figure>

## 说话人分配与筛选 {#speakers}

1. 选中一个或多个句段，右键进入「说话人」；选择已有说话人，或「新建并指派…」，填写姓名后确认。
2. 核对句段上的姓名。撤销指派会恢复原分配，但不会顺带删除刚建的说话人记录。若提示语段或人物信息已变化，这一批都没有改动。请核对名单和选中的句段，再从菜单重新选择。
3. 在功能面板「句段」区用「搜索句段」查找正文。转写工作区里按 Ctrl+F（macOS 为 ⌘F）会把焦点放进这个搜索框。打开「筛选」后，说话人列表可以「搜索说话人」，每项带计数，并包含「说话人未指定」。「确信程度」含「未标记」。备注是「不限」「有备注」或「无备注」。筛中后底部显示「命中 N 段」。
4. 层按钮默认显示「所有层」。打开后，「依附层」里勾选主层（标着「主层」）和依附层；「独立切分层 · 单独选择」用单选。菜单写着「选择独立切分层会取消其他层；勾选依附层会取消独立切分层。」
5. 把指针停在一条结果上，会看到「时间」「说话人」和各层正文。没有正文时写「暂无正文」。各层下有「确信程度」；没有判断时写「未评定」。没有说话人时，结果行不显示姓名。
6. 筛选只改变可见内容。若操作提示会影响隐藏句段，点「清除条件」后再操作。筛选期间不能新建句段或时间点；拆分、合并会先清除条件再进入操作。
7. 编辑后不再符合的句段保持可见并标「已不符合」，仍可继续编辑。点「刷新筛选」或修改条件后重算结果。切换转写稿或重开项目后条件清空。

翻译层菜单中的「所属句段的说话人」指向来源层句段，不会给译文本身另建一个独立说话人身份。

对父句段指派、新建并指派或清除说话人，会同时作用于其全部时间细分子孙，一次撤销可还原整组。子段不能单独改成不同于父段的说话人。如果操作涉及当前筛选隐藏的子孙，先清除筛选条件，再重新操作；不会只改可见部分。筛选在提交前发生变化时，本次操作取消，需要重新确认。提交结果未知时先核实原操作，不重复新建说话人。

## 人工确信程度 {#certainty}

1. 在目标正文层的句段上右键，进入「确信程度」。
2. 选择「不理解」「不确定」或「确定」；需要移除判断时选择「清除确信」。
3. 核对该层的标记，再切到另一正文层检查。转写与译文各自保存判断，波形菜单不提供正文确信程度。
4. 多选值不同时，菜单会显示「值不一致」；重新选择会统一这次所选正文的判断。

这是人工判断，不是识别分数。修改正文不会自动清除已有确信判断；改写后需要重新判断时，由你主动调整。

句段上的标记：选「确定」后是浅灰勾；「不确定」和「不理解」仍是带颜色的线框。都没有底色。还没有选择时不显示。

## 添加与维护备注 {#notes}

1. 在正文卡片上右键「添加备注」，输入内容并「保存备注」；多选时核对数量后「确认添加」。取消不写入备注。
2. 点击备注图标可查看已有备注。用「备注操作」编辑或删除，编辑后再次保存。
3. 有未保存内容时关闭会提示；保存失败时输入应保留，先处理错误再重试。
4. 在波形上添加的备注针对整个句段；正文卡片上的备注针对该层正文。查看时确认范围，两种备注不会混在同一个列表中。

很窄的句段可能不显示备注图标；可放大时间轴或用右键入口访问，不要仅凭图标判断有没有备注。

## 多段跳过处理 {#processing}

右键时，若这次选择多于一段，菜单写明「跳过所选 N 段的处理」或「取消所选 N 段的跳过处理」。全部已跳过时可取消跳过。混合状态下，标记动作会把这组选择统一为跳过。

此标记保留正文与句段，不等于删除或完成转写。单段上的「标记为跳过处理」不需要本节的入口，见[句段](./transcription-segments.md#skip)。

## 多段合并 {#batch-merge}

选中同一适用范围内的多个句段，在其中一段右键选择「合并 N 个句段」。没有起止时间的句段按转写稿中的先后顺序参加这次合并，不会因为没有时间就被排除。确认框中检查实际段数、正文及关联内容；取消保留原状，确认后核对结果。先在副本练习，尤其是包含多层正文、备注或录音的句段。筛选遮住相关句段时，先点「清除条件」。

菜单不可用时，把指针停在该项上或用键盘聚焦，会提示「需要同说话人的连续句段」。先看所选句段是不是同一说话人、中间有没有被隔开。不同说话人之间的限制尚未完成手测，不要把这次禁用写成已经保证的规则，也不要反复点击。

<figure class="guide-teaching-figure">
<div class="guide-image-frame">
<img src="/images/transcription-merge-preview.png" width="560" alt="合并所选3段确认框，列出原正文、合并后正文和0.200秒空隙。">
<button type="button" class="guide-image-open" popovertarget="preview-transcription-merge-preview" aria-label="放大：合并预览"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35M11 8v6M8 11h6"/></svg><span class="guide-image-tip" aria-hidden="true">放大查看</span></button>
</div>
<figcaption>核对三段正文的拼接与空隙说明，再确认。</figcaption>
<div id="preview-transcription-merge-preview" class="guide-image-popover" popover role="dialog" aria-label="合并预览">
<div class="guide-image-tools"><label><input type="checkbox" class="guide-image-original"> 按原始像素查看</label><button type="button" class="guide-image-close" popovertarget="preview-transcription-merge-preview" popovertargetaction="hide" autofocus>关闭大图</button></div>
<img src="/images/transcription-merge-preview.png" width="1120" alt="合并所选3段确认框，列出原正文、合并后正文和0.200秒空隙。">
</div>
</figure>
<figure class="guide-teaching-figure">
<div class="guide-image-frame">
<img src="/images/transcription-merge-result.png" width="636" alt="合并后的一张句段卡片，正文包含三个练习短语。">
<button type="button" class="guide-image-open" popovertarget="preview-transcription-merge-result" aria-label="放大：合并后"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35M11 8v6M8 11h6"/></svg><span class="guide-image-tip" aria-hidden="true">放大查看</span></button>
</div>
<figcaption>三段变成一个句段，正文为「今天 天气很好。 一起散步。」；重开后已核对。</figcaption>
<div id="preview-transcription-merge-result" class="guide-image-popover" popover role="dialog" aria-label="合并后">
<div class="guide-image-tools"><label><input type="checkbox" class="guide-image-original"> 按原始像素查看</label><button type="button" class="guide-image-close" popovertarget="preview-transcription-merge-result" popovertargetaction="hide" autofocus>关闭大图</button></div>
<img src="/images/transcription-merge-result.png" width="1272" alt="合并后的一张句段卡片，正文包含三个练习短语。">
</div>
</figure>

使用这些入口后，核对姓名、确信程度、备注范围和跳过标记。筛选时暂时看不见的内容，清除筛选条件后再找。需要长期留下的内容，关闭项目再打开核对一次。保存异常按[保存与恢复](./save-recovery.md)处理。

「说话人未指定 / No speaker assigned」表示句段还没有分配说话人，不表示某个人的身份未知；说话人引用失效也不是这个状态。人工填写的「确信程度 / Certainty」与模型给出的「置信度 / Confidence」分别解释，不用模型分数替代人工判断。
