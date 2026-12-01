---
title: 层与显示
---

# 层与显示

::: info 适用范围
本页说明桌面转写工作区里层的新建、按层清空和显示。说话人指派和确信程度只在启用批量编辑的版本中出现；片段搜索与筛选默认可用，见「扩展编辑」。层的上移、下移只改变层的排列，不是句段调序。
:::

先打开[转写工作区](./transcription-workspace.md#prepare)。没有层时，按[快速开始](./getting-started.md#create-layer)或文字稿路径建立第一个转写层。

## 新建层与按层清空 {#layers}

1. 在层名上右键打开层菜单，选择「新建层」。
2. 按目标添加转写层、翻译层、正字法转写或时间点层。添加翻译或正字法转写前，确认当前对应的转写宿主层。
3. 正字法转写是同一句段的另一份正文。可以在宿主正文为空时填写正字法正文；不要为了另一种写法重复建立独立时间段。
4. 在要清空的正文卡片上右键，选择「清空『层名』文本」，核对确认框范围后确认。它只清空当前层所选格子的正文与草稿，不能当成删除整个句段或清空整层。清空正字法正文后，宿主句段和其他层正文应保留。

层菜单中的删除与清空含义不同。存在依赖层或其他限制时，遵从禁用说明，不要通过删除宿主绕过限制。

<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360" style="max-width:100%;height:auto" role="img" aria-labelledby="layer-title layer-desc">
<title id="layer-title">一个时间宿主，两份独立正文</title>
<desc id="layer-desc">转写正文和翻译正文共用同一句段时间，各自保存文字、正文备注和人工确信判断。清空本层所选正文不会删除句段或其他层正文；删除句段需核对关联内容。</desc>
<rect width="640" height="360" fill="var(--surface-panel)"/>
<g fill="none" stroke="var(--border-control)" stroke-width="2"><path d="M320 92V108H165V176M320 108H475V176"/><rect x="160" y="20" width="320" height="72" rx="8"/><rect x="20" y="176" width="290" height="130" rx="8"/><rect x="330" y="176" width="290" height="130" rx="8"/></g>
<g fill="var(--text-primary)" font-family="inherit" font-size="24" text-anchor="middle"><text x="320" y="65">句段：起止时间</text><text x="165" y="218">转写层正文</text><text x="475" y="218">翻译层正文</text></g>
<g fill="var(--text-secondary)" font-family="inherit" font-size="22" text-anchor="middle"><text x="320" y="132">共用时间</text><text x="165" y="256">文字 · 备注 · 确信度</text><text x="475" y="256">文字 · 备注 · 确信度</text><text x="320" y="342">按层清空 ≠ 删除句段</text></g>
</svg>

图中两份正文共用句段时间，各自保存文字、正文备注与人工确信判断。按层清空所选正文不会删除时间宿主。没有起止时间的句段同样按层保存文字；时间可以后补，见[句段](./transcription-segments.md#assign-time)。

## 整理层与显示方式 {#layer-layout}

- 在层名上右键，打开「层」分组，可重命名或上移、下移。先确认层名，首层或末层没有对应移动方向时会禁用动作。这只调整层的上下位置。
- 翻译层的「依附关系…」用于选择它依附的转写层并设置首选宿主，保存后检查层树。也可拖动层改变适用的依附关系，松开时才提交；有正文阻止解除时先读提示，不强行删除依赖。
- 层菜单的「样式」可调整字体、字号、粗体与斜体。它们只改变显示，不会改写正文。字体是否可用以本机字体列表为准。文字轴的疏密用底部[缩放](./transcription-workspace.md#zoom)，也不改写正文。
- 已有多人重叠说话时，可在层菜单的「说话人轨道」选择「自动分轨」，把重叠的句段分开显示。这是布局操作，与扩展编辑中的说话人指派、筛选不同。

句段的边界、拆分、合并和补时间见[句段：调整、拆分与合并](./transcription-segments.md)。
