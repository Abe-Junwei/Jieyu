---
title: 录音与转写
---

# 录音与转写

::: info 适用范围
本页针对桌面转写工作区。先用项目副本练习；导入、建层、播放与正文保存见「快速开始」。下文区分常规操作与仅在启用批量编辑的版本中显示的扩展操作；找不到扩展入口时，不表示项目损坏。截图使用合成练习数据；菜单对照与三段合并截图显式启用了扩展编辑，不能据图推断所有安装包已开放。系统文件对话框、真实麦克风与自动识别效果不在本页的验证范围内。
:::

## 打开项目与准备 {#prepare}

首次使用，按[快速开始](./getting-started.md#import)导入一段短录音，点击「新建转写层」，再在波形上拖出句段。已有项目则从首页「打开文件夹」选择整个项目文件夹，选中文稿后进入侧栏「转写」。

先确认录音能够播放。导入录音不会自动建转写层；没有层时先建层。以下操作针对当前文稿，不要把其他版本中的项目中心、VAD 或批量操作面板当作必需入口。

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

1. 点击播放栏「播放」或「暂停」，核对播放位置与听到的内容。
2. 点击句段选中，再点一次进入正文输入框。输入练习文字，完成中文输入法组词后停顿，或移开输入焦点，触发保存。
3. 在不同正文层上分别输入；译文与转写正文按层保存，不会因为共用时间区间而变成同一份文本。
4. 关闭后重新打开项目，检查同一层、同一句段的正文。异常时按[保存与恢复](./save-recovery.md)处理，不能只凭画面上仍有文字判断保存成功。

播放栏可选择速度；视图菜单提供波形、频谱和上下分屏。缩放控件用于查看全文或选区，不会改变句段时间。

## 新建层与按层清空 {#layers}

1. 在层名上右键打开层菜单，选择「新建层」。
2. 按目标添加转写层、翻译层、正字法转写或时间点层。添加翻译或正字法转写前，确认当前对应的转写宿主层。
3. 正字法转写是同一句段的另一份正文。可以在宿主正文为空时填写正字法正文；不要为了另一种写法重复建立独立时间段。
4. 在要清空的正文卡片上右键，选择「清空『层名』文本」对应动作，核对确认框范围后确认。它只清空当前层所选格子的正文与草稿，不能当成删除整个句段或清空整层；清空正字法正文后，宿主句段和其他层正文应保留。

层菜单中的删除与清空含义不同。存在依赖层或其他限制时，遵从禁用说明，不要通过删除宿主绕过限制。

<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360" style="max-width:100%;height:auto" role="img" aria-labelledby="title desc">
<title id="title">一个时间宿主，两份独立正文</title>
<desc id="desc">转写正文和翻译正文共用同一句段时间，各自保存文字、正文备注和人工确信判断。清空本层所选正文不会删除句段或其他层正文；删除句段需核对关联内容。</desc>
<rect width="640" height="360" fill="var(--surface-panel)"/>
<g fill="none" stroke="var(--border-control)" stroke-width="2"><path d="M320 92V108H165V176M320 108H475V176"/><rect x="160" y="20" width="320" height="72" rx="8"/><rect x="20" y="176" width="290" height="130" rx="8"/><rect x="330" y="176" width="290" height="130" rx="8"/></g>
<g fill="var(--text-primary)" font-family="inherit" font-size="24" text-anchor="middle"><text x="320" y="65">句段：起止时间</text><text x="165" y="218">转写层正文</text><text x="475" y="218">翻译层正文</text></g>
<g fill="var(--text-secondary)" font-family="inherit" font-size="22" text-anchor="middle"><text x="320" y="132">共用时间</text><text x="165" y="256">文字 · 备注 · 确信度</text><text x="475" y="256">文字 · 备注 · 确信度</text><text x="320" y="342">按层清空 ≠ 删除句段</text></g>
</svg>


图中两份正文共用句段时间，各自保存文字、正文备注与人工确信判断；按层清空所选正文不会删除时间宿主。

## 整理层与显示方式 {#layer-layout}

- 在层名上右键，打开「层」分组，可重命名或上移、下移。先确认层名，首层或末层没有对应移动方向时会禁用动作。
- 翻译层的「依附关系…」用于选择它依附的转写层并设置首选宿主，保存后检查层树。也可拖动层改变适用的依附关系，松开时才提交；有正文阻止解除时先读提示，不强行删除依赖。
- 层菜单的「样式」可调整字体、字号、粗体与斜体；它们只改变显示，不会改写正文。字体是否可用以本机字体列表为准。
- 已有多人重叠说话时，可在层菜单的「说话人轨道」选择「自动分轨」，把重叠的句段分开显示。这是布局操作，与扩展编辑中的说话人指派、筛选不同。

## 调整句段边界、拆分与合并 {#segments}

### 调整与拆分

1. 选中句段，用波形上的边缘控制点调整起止位置；移动整段时先核对它及其子段的范围。
2. 在目标句段内部的时间位置右键，使用「拆分句段」。波形入口取实际点击的时间；编辑正文时可先把文字光标放在要分开的字间，再打开句段菜单。靠近边界、目标不适用时入口可能不出现。
3. 拆分后检查两段时间及各层正文。取消拆分预览不应更改原句段；确认前检查正文分配。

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
<img src="/images/transcription-split-preview.png" width="560" alt="拆分共享语段确认框，正文今天，字符切点为1。">
<button type="button" class="guide-image-open" popovertarget="preview-transcription-split-preview" aria-label="放大：拆分预览"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35M11 8v6M8 11h6"/></svg><span class="guide-image-tip" aria-hidden="true">放大查看</span></button>
</div>
<figcaption>把字符切点设为 1；确认后将「今天」分成「今」和「天」。</figcaption>
<div id="preview-transcription-split-preview" class="guide-image-popover" popover role="dialog" aria-label="拆分预览">
<div class="guide-image-tools"><label><input type="checkbox" class="guide-image-original"> 按原始像素查看</label><button type="button" class="guide-image-close" popovertarget="preview-transcription-split-preview" popovertargetaction="hide" autofocus>关闭大图</button></div>
<img src="/images/transcription-split-preview.png" width="1120" alt="拆分共享语段确认框，正文今天，字符切点为1。">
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

### 合并

1. 选中要保留为起点的句段，在右键菜单选择与下一段合并；也可使用菜单所示的 `⌘M`。
2. 若出现预览，逐层检查合并结果及受影响内容，再确认；不满意则取消。空正文等无需预览的情况可能直接完成。
3. 合并后检查起止时间、各层正文与备注，再按撤销、重做核对结果。无法合并时阅读菜单提示，不要反复点击。

删除正文和删除句段同样不同：正文层上的清空保留时间结构；波形上的「删除句段」会针对句段结构。先核对右键所在位置和确认框范围。

## 句段口译录音 {#oral}

这用于给句段录一段口译，不是录制整场田野主录音。

1. 在宿主转写层的层菜单中，打开「新建层」并选择「新建口译」。
2. 找到目标句段的口译录音控件，点击「开始录音翻译」，完成后停止录音。
3. 点击「播放录音翻译」检查结果；不需要时删除该条录音。删除后不要把仍显示的文字当作录音文件仍在。
4. 关闭重开后再次播放，核对录音绑定到正确句段。

开始前检查系统输入设备和麦克风权限；权限拒绝、设备不可用或保存失败时，按界面提示处理。教程的自动验证使用合成音源，不证明你的设备、音量或真实识别效果已经验收。语音转写录音与口译录音的文字目标不同，使用前确认目标正文层，不要把音频层当作另一份可直接输入的正文层。

## 时间点标记 {#points}

时间点用于标记某一时刻，例如拍手或事件发生处，没有句段的起止区间。

1. 在层菜单中新建时间点层。
2. 在该层轨道空白处单击创建时间点；编辑标签，按 Enter 确认。
3. 拖动标记调整时刻。删除标记后，可用撤销、重做检查恢复情况。
4. 关闭重开后核对标签和时刻。时间点不能按有时长句段的方式拆分或合并。

## 扩展编辑的适用条件 {#extended}

以下选择、说话人、确信度与备注流程适用于**已经启用批量编辑的版本**。当前默认配置尚未开放这一组扩展能力；本页提前记录已核对流程，不承诺所有安装包均显示这些入口。无需为阅读本页修改项目或系统设置。

### 多选与菜单范围 {#selection}

- 单击选中一个句段；按住 Command 再点击可添加或移除选择，Shift 用于范围选择。在波形上框选也可选中多个句段。
- 在已选中的句段上右键，批量动作针对该组选择；在未选中的句段上右键，先把目标切到该句段。
- 菜单显示的数量是本次操作范围。跨层或混合范围不适用时，动作会禁用并说明原因。
- 正文输入框内右键是文字编辑菜单；波形、宿主正文和翻译正文的菜单不同。不要把输入框里的剪切粘贴当作句段操作。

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
<img src="/images/transcription-wave-menu.png" width="264" alt="波形句段右键菜单，可见拆分和句段操作。">
<button type="button" class="guide-image-open" popovertarget="preview-transcription-wave-menu" aria-label="放大：波形句段菜单"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35M11 8v6M8 11h6"/></svg><span class="guide-image-tip" aria-hidden="true">放大查看</span></button>
</div>
<figcaption>在波形区间上右键；先核对这是句段操作，波形没有正文确信程度。</figcaption>
<div id="preview-transcription-wave-menu" class="guide-image-popover" popover role="dialog" aria-label="波形句段菜单">
<div class="guide-image-tools"><label><input type="checkbox" class="guide-image-original"> 按原始像素查看</label><button type="button" class="guide-image-close" popovertarget="preview-transcription-wave-menu" popovertargetaction="hide" autofocus>关闭大图</button></div>
<img src="/images/transcription-wave-menu.png" width="528" alt="波形句段右键菜单，可见拆分和句段操作。">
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

### 说话人分配与筛选 {#speakers}

1. 选中一个或多个句段，右键进入「说话人」；选择已有说话人，或「新建并指派」，填写姓名后确认。
2. 核对句段上的姓名。撤销指派会恢复原分配，但不会顺带删除刚建的说话人记录。
3. 在功能面板的说话人列表中勾选要显示的人，可包含「未指派」；恢复「全部」后重新显示完整范围。
4. 筛选只改变可见内容。若操作提示会影响隐藏语段，先恢复全部说话人；整篇范围的时间操作也应先恢复全部。
5. 指派后句段可能因不再符合筛选而消失；这不等于删除。恢复全部后核对。撤销后重新核对可见内容与选择。

翻译层菜单中的「所属句段的说话人」指向宿主句段，不会给译文本身另建一个独立说话人身份。

### 人工确信度 {#certainty}

1. 在目标正文层的句段上右键，进入「确信程度」。
2. 选择「不理解」「不确定」或「确定」；需要移除判断时选择「清除确信」。
3. 核对该层的标记，再切到另一正文层检查。转写与译文各自保存判断，波形菜单不提供正文确信度。
4. 多选值不同时，菜单会显示「值不一致」；重新选择会统一这次所选正文的判断。

这是人工判断，不是模型识别分数。修改正文不会自动清除已有确信判断；改写后需要重新判断时，由你主动调整。

### 添加与维护备注 {#notes}

1. 在正文卡片上右键「添加备注」，输入内容并「保存备注」；多选时核对数量后「确认添加」。取消不写入备注。
2. 点击备注图标可查看已有备注。用「备注操作」编辑或删除，编辑后再次保存。
3. 有未保存内容时关闭会提示；保存失败时输入应保留，先处理错误再重试。
4. 在波形上添加的备注针对整个句段；正文卡片上的备注针对该层正文。查看时确认范围，两种备注不会混在同一个列表中。

很窄的句段可能不显示备注图标；可放大时间轴或用右键入口访问，不要仅凭图标判断有没有备注。

### 跳过处理 {#processing}

右键选择「标记为跳过处理」；多选时菜单会写明所选数量。全部已跳过时可「取消跳过处理」。混合状态下，标记动作会把这组选择统一为跳过。

此标记保留正文与句段，不等于删除或完成转写，也不保证所有后续工具都使用相同处理策略。操作后检查标记，必要时撤销、重做。

### 多段合并 {#batch-merge}

选中同一适用范围内的多个句段，在其中一段右键选择「合并 N 个句段」。确认框中检查实际段数、正文及关联内容；取消保留原状，确认后核对结果。先在副本练习，尤其是包含多层正文、备注或录音的句段。筛选遮住相关句段时，先恢复全部。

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

## 操作后的核对 {#check}

- 正文写在正确的层，播放内容与时间范围相符。
- 拆分、合并与按层清空后，其他层和未选中句段没有被误改。
- 使用扩展功能时，姓名、确信度、备注范围和跳过标记符合预期；筛选消失的内容可在恢复全部后找到。
- 持久内容需在关闭重开后再次确认；保存状态异常按[保存与恢复](./save-recovery.md)处理。

桌面自动分段见 [VAD 自动分段](./vad.md)。本页不提供旧网页项目中心、AI 批量识别、系统录音权限或导入导出的完整教程。麦克风口译录音另需核对输入设备、权限与录音目标，不能用模拟音源的测试结果承诺真实设备效果。

## 桌面说话人的父子继承

在已启用批量编辑的桌面版本中，对父语段指派、新建并指派或清除说话人，会同时作用于其全部时间细分子孙，一次撤销可还原整组。子段不能单独改成不同于父段的说话人。
如果操作涉及当前筛选隐藏的子孙，先恢复全部说话人，再重新操作；系统不会只改可见部分。筛选在提交前发生变化时，本次操作取消，需要重新确认；提交结果未知时先核实原操作，不重复新建说话人。
