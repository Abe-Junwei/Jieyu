---
title: 项目方言与土语 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-05
source_of_truth: project-language-varieties-spec
depends_on:
  - ./requirements.md
---

# 项目方言与土语设计

## 1. 成熟方案扫描 / Research

FLEx 的新建向导设置语料与分析语言，具体方言可经附加书写系统配置。PARADISEC 在归档条目上描述方言。解语在项目语言关系上记录项目范围，并沿用自己的正字法选择。语言名称可直接录入，标准标签需按 RFC 5646 的注册规则独立处理。 [FLEx 创建](https://downloads.languagetechnology.org/fieldworks/Documentation/en/User_Interface/Menus/File/Create_a_new_Fieldworks_project.htm) · [PARADISEC](https://www.paradisec.org.au/deposit/metadata/) · [RFC 5646](https://www.rfc-editor.org/rfc/rfc5646.html#section-2.2.5)

复用已有创建语言行、原生折叠、输入建议、项目元信息事务和撤销栈。方言和土语分别保存为角色成员上的名称数组，成员身份仍以语言 ID 表达。当前 shipped ISO 目录只有语言记录和正字法，已有项目目录的方言、土语列表可通过目录读取提供候选。无需新依赖。

## UI 精稿对照

Pixso 文件 `va44BZLBUSYRQ7KoiO3PJw`，桌面运行态对应默认空表单 `200:3833`、已选位置与语言预览 `200:4040`、语言待确认 `200:3623`、方言和土语展开 `200:2006`。复用运行态 480px 模态、紧凑语言行和对齐的正字法列。每条语言的资料与折叠入口成组。折叠入口与语言行相隔 4 px，条目之间及末条到语言搜索框相隔 16 px。入口、标签及选框相对语言搜索内缩 16 px，焦点框贴合入口。层级精稿为 `200:3179`（收起及键盘焦点）与 `200:3389`（窄窗展开）。方言和土语的已选值在各自输入框上方显示为可移除标签，输入建议沿用原生候选并提供显式添加操作。项目信息使用同一语言行。语言候选先在浮层内暂存，可跨查询多选。悬停使用浅底色，暂存选中使用较深底色，并在搜索框内显示可移除的语言标签。最右侧「确定」把选中的语言加入表单、关闭列表，并将焦点还给搜索框。Escape 或离开浮层会放弃未确定的候选。画板 `200:3623`。

保存位置左侧显示状态或父目录路径，右侧紧凑次级按钮与表单右边缘对齐，间隔 8 px。选择后按钮切换为「更改位置…」。父目录过长时在行内省略，下方仍显示将新建的完整路径。

## 3. 存储与验证

IPC 校验、语言行事务、元信息回读和完整归档用格式 39。格式决定见 [ADR-0161](../../../adr/0161-project-language-varieties-format.md)。以创建、项目回读、撤销、角色隔离、布局左对齐和重开的定向测试验收。
