---
title: 句段：调整、拆分与合并
---

# 句段：调整、拆分与合并

::: info 适用范围
本页说明波形上的边界、就地添加没有时间的句段、拆分、向后合并，以及待对齐列表里的补时间。一次选中多段和确信程度只在启用批量编辑的版本中显示，见「扩展编辑」。功能面板「句段」区的搜索与筛选默认可用，用法也在该篇。菜单不能合并时，把指针停在该项上，或用键盘聚焦，会看到「需要同说话人的连续句段」；点击仍不会执行。不同说话人的句段不能直接合并；菜单会给出限制原因。拆分图在采集时启用了扩展编辑，图中若多出确信程度或说话人，以你安装的版本为准。「会话人」里的说话人／受话人、合法性和形式对照默认开放；语段记录的用法见下文。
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
3. 合并后检查起止时间、各层正文与备注，再按撤销、重做核对结果。菜单不能合并时，把指针停在该项上，或用键盘聚焦，会看到「需要同说话人的连续句段」；不要反复点击。不同说话人的句段不能直接合并。

一次合并多个已选句段，包括没有时间的句段，只在[扩展编辑](./transcription-extended.md#batch-merge)启用的版本里。删除正文和删除句段不同：正文层上的清空保留时间结构；波形上的「删除句段」针对句段结构。先核对右键所在位置和确认框范围。

## 会话人指派 {#interlocutors}

右键打开「会话人」，再选「说话人」或「受话人」。如果直接看到带搜索框的名单，按下列步骤操作。如果还要点「指派」才能看到名单，请看下方的[语段记录](#segment-records)。

句段左侧的标签上方是说话人，下方是受话人。只指定一种身份时只显示一行。多位受话人显示第一位的称呼和其余人数，如「小李 +2」。将指针移到标签上或用 Tab 聚焦，可查看有权限显示的完整名单和编号。点击标签，或聚焦后按 Enter 或空格，直接打开该身份的名单。句段太窄时优先显示正文，将指针移到句段上或聚焦句段即可预览。移入预览点击身份标签，或按 Tab 进入标签后按 Enter 或空格选择。按 Esc 先退回标签，再按一次回到句段。也可以右键打开「会话人」。

用编号区分同名的人。「当前文稿」包含手动加入的人和语段中用过的人。找不到时，查看「其他会话人」，或点「管理参与者」打开项目人物档案。子语段沿用父语段的指派，请到父语段修改。

- **说话人**每段一人。选择已有受话人时，确认改派会把此人从受话人中移除，替换原说话人。
- **受话人**可以连续勾选。把说话人改为受话人需要确认，原说话人位置会留空。「全体在场人员」和「不明确」只能选一项，选中后会替换具体人物。重复点击已选范围会保持选中。勾选人物可退出特殊范围，选「清除受话人」恢复未指定。按 Esc 收起，已保存的选择保留。撤销和重做每次处理一步。
- **多选语段**时，短横表示部分语段已有这位受话人，点一下补齐，再点一下移除。发生身份冲突时，整批保持原样。点「定位冲突语段」后，播放会暂停，播放头移到冲突段开头。按空格可试听。单独改派后点「返回原选择」，检查覆盖段数，再决定是否继续批量指派。
- **查找语段**时可同时限定说话人和受话人。在人物档案的参与材料中，点文稿对应的说话或受话段数可打开筛选结果。点句段标题左侧的返回箭头，回到原人物的材料列表。

这些指派可以离线完成。如果提示「指派未完成」，先核对名单和语段，再点「重试」。如果提示保存结果尚未确认，点「查询保存结果」，避免再次勾选把刚保存的人移除。

## 语段记录 {#segment-records}

桌面版默认提供「会话人」里的「受话人」、转写正文的「合法性」和选区形式对照。受话人属于整段；合法性与形式对照属于发起操作的转写文本层。显式关闭这些入口不会删除已有记录，也不改变项目格式。

1. 在正文卡片上右键，打开「会话人」。
2. 若菜单中有「指派」，在「说话人」里选「指派」从名单选择，或选「清除」去掉本句段的说话人。若提示「语段或人物信息已变化」，本次操作不会改动任何选中句段。若正在新建说话人，名单里也不会多出新人物，请先点「取消」。核对最新的句段和名单，再重新打开菜单选择。
3. 若菜单中有「指派」，在「受话人」里选「指派」，点选一人立即生效。再次打开可加选他人，或点已选的人取消。重名时请核对编号。选择「全体在场人员」或「不明确」会替换已选人物。选「清除」可移除全部受话人。各层共用选择，子段继承父段的受话人。点击句段头部的受话人标签也能改选。一个人不能同时是同一段的说话人和受话人。单段冲突时，确认「改派」会移除原身份。批量操作遇到冲突时，所有选中段都保持原样。
4. 在转写层正文上右键，打开「合法性」，选择「可疑」或「不合语法」。要去掉标记，选「清除合法性标记」。没有标记时，合并预览里这一项写作「无语法标记」。
5. 在转写层正文里选中一段文字，再右键，选择「设为实际形式」或「设为目标形式」。对话框标题是「形式对照」。选中的一侧显示为「实际形式」或「目标形式」，另一侧填写对应的「目标形式」或「实际形式」，然后「保存」。已保存的对照出现在「形式对照」子菜单。需要重新选择正文时，出现在「形式待复核」；对话框写着「选择这组对照要挂接的正文」。选区为空，或与其他对照重叠时，界面写「请选择一段非空且与其它对照不重叠的正文。」
6. 拆分时若有受话人，先选择归左、归右或两段。拆分已有语段记录的句段时，预览中的「语段记录」为每一项提供「请选择」，以及「归左」「归右」「两段」。未选全时，界面写「请为每条语段记录选择归左、归右或两段，才能拆分。」
7. 合并时若受话人不同，选择要保留哪一段的受话人。再看预览里的「语段记录」。值相同的记录会留下，界面写「合并后保留值相同的语段记录。」值不同时，逐项选择后再合并。语法标记的选项是「可疑」「不合语法」和「无语法标记」。其他记录可以选择某一段的原值、「输入新值」或「清空」。未处理完时，界面写「请先处理语段记录中的不同值，才能合并。」确认后，用撤销和重做核对记录分配。

结果尚未回来时，按钮改为「检查保存结果」，界面写「暂未收到保存结果。请先检查此次保存。」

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

自动在空白时间里建段见 [VAD 自动分段](./vad.md)。有录音的转写稿在播放栏显示剪刀按钮。
