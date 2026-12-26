---
title: 解语使用说明
---

# 解语使用说明

::: info 适用范围
本页只帮你选下一步，不含逐步操作。「项目」页有「新建项目」和「打开项目…」。启动时会尝试恢复上次还能用的项目；恢复不了时会说明原因，不会自动打开。导入短录音、播放编辑和关闭重开已在「快速开始」中逐步核对；没有录音先写转写稿、待对齐补时间的适用边界见对应主题。
:::

解语在本机整理田野录音和转写。按你现在要做的事进入对应说明。标注、词典、语料和导出仍在核对，这里不把它们写成操作步骤。

## 按手头的任务进入 {#tasks}

- **第一次用**：在「项目」页点「新建项目」，或进入「转写」后按提示填写「新建项目」，再按[快速开始](./getting-started.md)做完一条路径。关闭后再打开时，若上次项目已经恢复，不必再选一次，核对文字还在。
- **已有录音要转写**：按[导入短录音](./getting-started.md#import)建立项目，再到[转写工作区](./transcription-workspace.md)播放并写正文。
- **没有录音先写稿**：按[先写转写稿](./getting-started.md#text-first)建立转写稿，以后再关联录音。
- **用 VAD 自动分段**：打开有录音的转写稿后，点击播放栏剪刀图标，按[VAD 自动分段](./vad.md#run)在空白时间里划出句段。它不生成正文。
- **找一段文字**：在功能面板「句段」区搜索或筛选，步骤见[扩展编辑](./transcription-extended.md#speakers)。
- **保存出了问题**：看到保存失败或结果还不能确定时，打开[保存正文与恢复草稿](./save-recovery.md#save-failed)，先留下当前输入。
- **改快捷键**：左侧「设置」里的「快捷键」，步骤见[转写工作区](./transcription-workspace.md#shortcuts)。

层、句段边界、补时间和口头翻译录音在「录音与转写」各篇里。「句段」区的搜索和筛选可直接使用。要指定说话人和受话人、调整确信程度或合并多段，请看[扩展编辑](./transcription-extended.md)。要给一句话中的部分文字标记语言，请看[层与显示](./transcription-layers.md)。

## 项目里这几样东西怎么连在一起 {#concepts}

一份项目可以先有文字、后有录音。转写稿下面是层；句段写在层上，时间可以后补。时间点只标记某一个时刻。

<svg xmlns="http://www.w3.org/2000/svg" width="640" height="292" viewBox="0 0 640 292" style="max-width:100%;height:auto" role="img" aria-labelledby="concept-title concept-desc">
<title id="concept-title">项目、录音、转写稿、层、句段和时间点</title>
<desc id="concept-desc">项目下面可以有录音和转写稿。录音可以后加。转写稿包含层。层上是句段或时间点。句段先有文字，起止时间可以后补。时间点标记某一个时刻。</desc>
<rect width="640" height="292" fill="var(--surface-panel)"/>
<g fill="var(--chrome-context-bg)">
<rect x="230" y="16" width="180" height="52" rx="8"/>
<rect x="36" y="108" width="200" height="52" rx="8"/>
<rect x="404" y="108" width="200" height="52" rx="8"/>
<rect x="404" y="184" width="200" height="44" rx="8"/>
<rect x="36" y="252" width="280" height="28" rx="8"/>
<rect x="344" y="252" width="240" height="28" rx="8"/>
</g>
<g fill="none" stroke="var(--border-control)" stroke-width="2">
<path d="M320 68V88H136V108M320 88H504V108M504 160V184M504 228V240H176V252M504 240H464V252"/>
</g>
<g fill="var(--text-primary)" font-family="inherit" font-size="20" text-anchor="middle">
<text x="320" y="48">项目</text>
<text x="136" y="140">录音</text>
<text x="504" y="140">转写稿</text>
<text x="504" y="212">层</text>
<text x="176" y="272">句段</text>
<text x="464" y="272">时间点</text>
</g>
<g fill="var(--text-secondary)" font-family="inherit" font-size="15" text-anchor="middle">
<text x="136" y="176">可以后加</text>
</g>
</svg>

项目包含录音和转写稿，录音可以后加。转写稿按层分开放文字。句段可以先只有文字；时间点表示一个时刻，而不是一段区间。

## 在主界面阅读说明 {#read-help}

点击左侧栏的使用说明图标，在主内容区查看离线说明。左侧导航保留，关闭说明后回到刚才的界面。打开说明不会自动提交或放弃正在编辑的文字。保存失败时，也可以从确认框中的「查看说明」进入对应章节。

## 离线与版本 {#version}

内置帮助以安装包随附的版本为准。在线说明可能对应别的发行版本。先核对你手头的版本，不要把预览里的步骤当成已经装在本机上的功能。

英文说明尚未翻译完成，可继续阅读[中文保存说明](./save-recovery.md)。
