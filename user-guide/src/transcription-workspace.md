---
title: 转写工作区
---

# 转写工作区

::: info 适用范围
本页说明如何打开文稿、播放、缩放文字，以及用「文稿」菜单粘贴和关联录音。导入、建层和第一次保存见「快速开始」。系统文件对话框未逐一核对。加号提示在焦点移开后关闭，关联或导入录音后列表显示所选文件的原名：这两项已有自动核对，尚未完成手测复核；若与界面不一致，以界面为准。界面没有「调整语段顺序」。
:::

## 打开项目与准备 {#prepare}

第一次使用，按[快速开始](./getting-started.md)导入短录音，或先[新建文字稿](./getting-started.md#text-first)。已有项目则从首页「打开文件夹」选择整个项目文件夹，在左侧「稿件」列表中选中文稿，再进入「转写」。

先确认你要编辑的是当前文稿。导入录音不会自动建转写层；没有层时先建层。以下操作针对当前文稿。

<figure class="guide-teaching-figure">
<div class="guide-image-frame">
<img src="/images/transcription-workspace.png" width="640" alt="播放栏、波形与练习转写层，三段合成练习正文。">
<button type="button" class="guide-image-open" popovertarget="preview-transcription-workspace" aria-label="放大：转写工作区总览"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35M11 8v6M8 11h6"/></svg><span class="guide-image-tip" aria-hidden="true">放大查看</span></button>
</div>
<figcaption>左侧功能与层列表用于定位；右侧从上到下为播放栏、波形和正文卡片。</figcaption>
<div id="preview-transcription-workspace" class="guide-image-popover" popover role="dialog" aria-label="转写工作区总览">
<div class="guide-image-tools"><label><input type="checkbox" class="guide-image-original"> 按原始像素查看</label><button type="button" class="guide-image-close" popovertarget="preview-transcription-workspace" popovertargetaction="hide" autofocus>关闭大图</button></div>
<img src="/images/transcription-workspace.png" width="2456" alt="播放栏、波形与练习转写层，三段合成练习正文。">
</div>
</figure>

## 播放、定位与编辑 {#edit}

1. 有录音时，点击播放栏「播放」或「暂停」，核对播放位置与听到的内容。还没有录音时，建好转写层后同一栏显示「未关联媒体」。
2. 点击句段选中，再点一次进入正文输入框。输入练习文字，完成中文输入法组词后停顿，或移开输入焦点，触发保存。
3. 在不同正文层上分别输入。译文与转写正文按层保存，不会因为共用时间区间而变成同一份文本。
4. 关闭后重新打开项目，检查同一层、同一句段的正文。异常时按[保存与恢复](./save-recovery.md)处理。画面上仍有文字，不能单独证明已经保存。

播放栏可选择速度。启用新版播放控件时，倍率菜单可将当前速度保存为默认。鼠标移入波形区后，选区旁会出现试听和循环按钮，纯频谱下这些按钮也在选区下缘。单次试听停在段尾，空格从段尾继续播放整份录音，Shift+空格从选区起点重听。启用新版回听快捷键时，J 从播放头退 3 秒并继续播放，K 暂停，L 快进 3 秒并播放，录音末尾自动停住。回听或快进会结束本段播放范围。波形左侧第一个按钮切换「波形」「语谱」和「分屏」。拖动边界时，「吸附」可让它贴齐附近的对齐位置。点「增益」后，在按钮右侧拖动竖向滑条改变波形显示幅度，点轨道里的 1× 刻度复原。增益只改变显示幅度，播放音量保持原值。缩放用于查看录音的全文或选区，句段时间保持原值。

## 文字缩放 {#zoom}

没有录音、也还没有句段时，底部不显示缩放。写出第一段之后，底部出现与波形相同的缩放控件：

- 「适应全部」按当前文字范围安排显示。
- 「适应选区」需要先选中句段。
- 滑块旁显示「缩放：N%」。

这些操作只改变文字排得松还是紧，不写入起止时间，也不改变正文。没有录音时，在转写工作区按住 Ctrl（macOS 为 ⌘）并滚动滚轮，可在 25% 到 200% 之间缩放，与底部滑块相同。已关联录音时，缩放回到波形区域，同样不改已保存的时间。

## 文稿菜单：粘贴与录音 {#manuscript}

顶栏显示当前文稿可用的操作。文本稿建立可编辑文字层后可批量粘贴和添加未赋时段。文本稿关联录音后仍可使用这些入口及 Enter 续写；直接从录音建稿时，在波形上拖出新语段。

**粘贴文字。** 点击「粘贴文字」，按空行分成若干段，段内换行保留。确认框写明插入位置，例如「插入位置：第 N 段之后」或「插入位置：文稿末尾」，按钮为「新建 N 段」。取消不新增句段。在正文框里的普通粘贴只写入当前段，不会按空行拆成多段。

**关联录音。** 还没有录音时，菜单项是「关联录音」；已有录音时是「更换录音」。对话框中可以「选择项目录音」，或用「导入录音…」从本机另选文件。说明为「正文与语段顺序保留」和「关联后可逐段补时间，不会自动生成时间区间」。确认按钮也是「关联录音」。

列表里的名称是你选择文件时的原名。旧项目若当初没有记下原名，不能从存储名反推，需要你自己辨认。原名显示尚未完成手测复核。

所选文件比已有时间短，或有的点落在录音外面时，对话框提示「这些语段或点超出录音范围；请处理时间或选择更长的录音。」先处理这些时间，再关联。

**解除录音关联。** 先建文字稿再关联录音时，才提供这项操作。菜单项为「解除录音关联」，确认按钮为「确认解除」。说明会写明语段时间和点的时刻都保留，录音文件还在，其他文稿不受影响，并且可以撤销。本稿仍有进行中的任务时，会提示先完成或取消任务。

关联之后，没有起止时间的句段进入待对齐列表，按[就地补时间](./transcription-segments.md#assign-time)处理。没有录音时不能新建时间点层，见[时间点与口译](./transcription-time.md#points)。

界面不提供「调整语段顺序」。段落顺序由添加位置、Enter 和粘贴时的插入位置决定。

层的排列见[层与显示](./transcription-layers.md)。句段边界、拆分与合并见[句段](./transcription-segments.md)。
