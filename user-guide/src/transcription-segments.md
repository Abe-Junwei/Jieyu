---
title: 句段：调整、拆分与合并
---

# 句段：调整、拆分与合并

::: info 适用范围
本页说明波形上的边界、就地添加没有时间的句段、拆分、向后合并，以及待对齐列表里的补时间。一次选中多段、说话人和确信程度只在启用批量编辑的版本中显示，见「扩展编辑」。功能面板「句段」区的搜索与筛选默认可用，用法也在该篇。菜单不能合并时，把指针停在该项上，或用键盘聚焦，会看到「需要同说话人的连续句段」；点击仍不会执行。不同说话人之间的合并限制尚未完成手测，以当时菜单是否可用为准。拆分图在采集时启用了扩展编辑，图中若多出确信程度或说话人，以你安装的版本为准。
:::

打开方式见[转写工作区](./transcription-workspace.md#prepare)。有录音时可以在波形上拖出句段；没有录音时用下面的加号；有录音时加号不显示，没有时间的段在待对齐列表里补。

## 就地添加空段 {#add}

1. 还没有句段时，轨道里的加号提示「添加第一段」。
2. 已有句段时，加号在该段外侧，提示「在此段后添加句段」。新段加在这一段之后，不移动其他段的时间。
3. 新段没有起止时间，可以直接输入。中文输入法仍在组词时，先完成或取消组词。
4. 在没有时间的句段里，Enter 会在后面再起一段；Shift+Enter 在段内换行。Esc 放弃尚未保存的这次输入。已经自动保存的文字要用撤销收回，Esc 不会把已保存的正文退回去。

没有单独的「调整句段顺序」。顺序就是添加、Enter 和[粘贴文字](./transcription-workspace.md#transcript)形成的顺序。加号的提示在焦点移到其他编辑控件时应关闭；这一关闭行为尚未完成手测复核。

## 调整与拆分 {#segments}

1. 已有起止时间时，选中句段，用波形上的边缘控制点调整起止位置。移动整段时先核对它及其子段的范围。
2. 在目标句段内部的时间位置右键，使用「拆分句段」。波形入口取实际点击的时间。编辑正文时可先把文字光标放在要分开的字间，再打开句段菜单。没有起止时间的段落只能按文字光标拆分；光标不在文字中间时，会提示「把光标放在文字中间再拆分。」靠近边界或目标不适用时，入口可能不出现。
3. 拆分后检查两段时间及各层正文。还没有时间的两段，时间都仍为空。取消拆分预览不应更改原句段；确认前检查正文分配。

<figure class="guide-teaching-figure">
<div class="guide-image-frame">
<img src="/images/transcription-split-before.png" width="170" alt="拆分前，一张句段卡片显示今天。">
<button type="button" class="guide-image-open" popovertarget="preview-transcription-split-before" aria-label="放大：拆分前"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35M11 8v6M8 11h6"/></svg><span class="guide-image-tip" aria-hidden="true">放大查看</span></button>
</div>
<figcaption>同一张卡片内的正文为「今天」。</figcaption>
<div id="preview-transcription-split-before" class="guide-image-popover" popover role="dialog" aria-label="拆分前">
<div class="guide-image-tools"><label><input type="checkbox" class="guide-image-original"> 按原始像素查看</label><button type="button" class="guide-image-close" popovertarget="preview-transcription-split-before" popovertargetaction="hide" autofocus>关闭大图</button></div>
<img src="/images/transcription-split-before.png" width="340" alt="拆分前，一张句段卡片显示今天。">
</div>
</figure>
<figure class="guide-teaching-figure">
<div class="guide-image-frame">
<img src="/images/transcription-split-preview.png" width="560" alt="拆分共享句段确认框，正文今天，字符切点为1。">
<button type="button" class="guide-image-open" popovertarget="preview-transcription-split-preview" aria-label="放大：拆分预览"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35M11 8v6M8 11h6"/></svg><span class="guide-image-tip" aria-hidden="true">放大查看</span></button>
</div>
<figcaption>把字符切点设为 1；确认后将「今天」分成「今」和「天」。</figcaption>
<div id="preview-transcription-split-preview" class="guide-image-popover" popover role="dialog" aria-label="拆分预览">
<div class="guide-image-tools"><label><input type="checkbox" class="guide-image-original"> 按原始像素查看</label><button type="button" class="guide-image-close" popovertarget="preview-transcription-split-preview" popovertargetaction="hide" autofocus>关闭大图</button></div>
<img src="/images/transcription-split-preview.png" width="1120" alt="拆分共享句段确认框，正文今天，字符切点为1。">
</div>
</figure>
<figure class="guide-teaching-figure">
<div class="guide-image-frame">
<img src="/images/transcription-split-result.png" width="170" alt="拆分后两张相邻句段卡片，分别是今和天。">
<button type="button" class="guide-image-open" popovertarget="preview-transcription-split-result" aria-label="放大：拆分后"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35M11 8v6M8 11h6"/></svg><span class="guide-image-tip" aria-hidden="true">放大查看</span></button>
</div>
<figcaption>两张相邻卡片分别显示「今」和「天」。</figcaption>
<div id="preview-transcription-split-result" class="guide-image-popover" popover role="dialog" aria-label="拆分后">
<div class="guide-image-tools"><label><input type="checkbox" class="guide-image-original"> 按原始像素查看</label><button type="button" class="guide-image-close" popovertarget="preview-transcription-split-result" popovertargetaction="hide" autofocus>关闭大图</button></div>
<img src="/images/transcription-split-result.png" width="340" alt="拆分后两张相邻句段卡片，分别是今和天。">
</div>
</figure>
<figure class="guide-teaching-figure">
<div class="guide-image-frame">
<img src="/images/transcription-wave-menu.png" width="264" alt="波形句段右键菜单，可见拆分和句段操作。">
<button type="button" class="guide-image-open" popovertarget="preview-transcription-wave-menu" aria-label="放大：波形句段菜单"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35M11 8v6M8 11h6"/></svg><span class="guide-image-tip" aria-hidden="true">放大查看</span></button>
</div>
<figcaption>在波形区间上右键；先核对这是句段操作，波形没有正文确信程度。</figcaption>
<div id="preview-transcription-wave-menu" class="guide-image-popover" popover role="dialog" aria-label="波形句段菜单">
<div class="guide-image-tools"><label><input type="checkbox" class="guide-image-original"> 按原始像素查看</label><button type="button" class="guide-image-close" popovertarget="preview-transcription-wave-menu" popovertargetaction="hide" autofocus>关闭大图</button></div>
<img src="/images/transcription-wave-menu.png" width="528" alt="波形句段右键菜单，可见拆分和句段操作。">
</div>
</figure>

### 向后合并

1. 选中要保留为起点的句段，在右键菜单选择「向后合并」；也可使用菜单所示的 `⌘M`。
2. 若出现预览，逐层检查合并结果及受影响内容，再确认。不满意则取消。空正文等无需预览的情况可能直接完成。其中一段没有时间时，预览会说明合并后丢掉的时间范围；确认前看清这句。
3. 合并后检查起止时间、各层正文与备注，再按撤销、重做核对结果。菜单不能合并时，把指针停在该项上，或用键盘聚焦，会看到「需要同说话人的连续句段」；不要反复点击。不同说话人是否允许合并，本轮尚未用手测逐项确认。

一次合并多个已选句段，包括没有时间的句段，只在[扩展编辑](./transcription-extended.md#batch-merge)启用的版本里。删除正文和删除句段不同：正文层上的清空保留时间结构；波形上的「删除句段」针对句段结构。先核对右键所在位置和确认框范围。

## 语段记录 {#segment-records}

启用语段记录的版本中，在正文卡片上右键，打开「会话人」，选择「说话人」或「受话人」。选「指派」从名单选择，选「清除」移除本句段的指派。为受话人指派时也可选「自由输入…」。同一句段的各层共用受话人，也可点击句段头部的受话人标签编辑。在转写层通过「合法性」设置或清除标记。选中转写正文后，可从右键菜单为实际形式或目标形式添加对照。

拆分有记录的句段时，为每项选择保留在前段、后段或两段。合并时，按预览中的来源处理值不同的项。一致的值随合并保留。保存后可用撤销和重做核对记录分配。

## 待对齐与就地补时间 {#assign-time}

关联录音后，还没有起止时间的句段留在「待对齐」列表，不自动填上时间。底栏显示「已对齐 N 段 · 待对齐 M 段」。这一段还没有文字时，列表上写「未赋时」。

1. 在列表中点选一段。只选中这一段时，右侧出现「补时间」。
2. 在该段下方填写「开始」和「结束」，或在波形上拖出一段范围。界面写明「拖选仅预览，确认后才赋时。」
3. 点击「保存时间」。成功时出现短提示「已保存。」这段随后按所填时间出现在波形上。
4. 时长少于 10 毫秒时，短提示为「句段时长不能少于 10 毫秒。」输入留在「开始」和「结束」里，不会另建一段。超出录音、与前后顺序冲突等明确拒绝，同样用短提示，输入保留。
5. 提示「提交结果待确认，请保留此窗口并重试查询，避免重复操作。」时，用旁边的「重试保存」核实，不要再新建一段。时间已经保存但界面没刷新时，按提示重新打开转写稿查看。
6. 「取消」不写入这次时间。

要去掉已有时间时，在句段菜单选择「解除时间对齐」。确认框说明这组句段及全部下级会恢复为没有时间，正文、说话人、备注和录音内容保留，并可一次撤销。确认按钮同样是「解除时间对齐」。结果尚未核实时先重试核实，不要重复解除。

## 跳过处理 {#skip}

在句段上右键，可以选择「标记为跳过处理」；已经标记的改为「取消跳过处理」。此标记保留正文与句段，不等于删除或完成转写，也不保证之后的工具都用同一种处理方式。操作后检查标记，必要时撤销、重做。

一次把多段改成跳过，只在启用批量编辑的版本里，菜单会写明所选数量。见[扩展编辑](./transcription-extended.md#processing)。

## 操作后的核对 {#check}

- 正文写在正确的层。有时间时，播放内容与时间范围相符；没有时间时，不要根据显示位置猜一个起止时间。
- 拆分、合并、补时间与按层清空后，其他层和未选中句段没有被误改。
- 持久内容需在关闭重开后再次确认。保存状态异常按[保存与恢复](./save-recovery.md)处理。

自动在空白时间里建段见 [VAD 自动分段](./vad.md)。当前默认安装不显示这个按钮。
