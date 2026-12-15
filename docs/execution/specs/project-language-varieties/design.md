---
title: 项目方言与土语 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-15
source_of_truth: project-language-varieties-spec
depends_on:
  - ./requirements.md
---

# 项目方言与土语设计

## 1. 成熟方案扫描 / Research

FLEx 的新建向导设置语料与分析语言，具体方言可经附加书写系统配置。PARADISEC 在归档条目上描述方言。解语在项目语言关系上记录项目范围，并沿用自己的正字法选择。语言名称可直接录入，标准标签需按 RFC 5646 的注册规则独立处理。 [FLEx 创建](https://downloads.languagetechnology.org/fieldworks/Documentation/en/User_Interface/Menus/File/Create_a_new_Fieldworks_project.htm) · [PARADISEC](https://www.paradisec.org.au/deposit/metadata/) · [RFC 5646](https://www.rfc-editor.org/rfc/rfc5646.html#section-2.2.5)

复用已有创建语言行、原生折叠、输入建议、项目元信息事务和撤销栈。方言和土语分别保存为角色成员上的名称数组，成员身份仍以语言 ID 表达。当前 shipped ISO 目录只有语言记录和正字法，已有项目目录的方言、土语列表可通过目录读取提供候选。无需新依赖。

## UI 精稿对照

Pixso 文件 `va44BZLBUSYRQ7KoiO3PJw` 中，新建项目语言行与方言分组以 `328:867` 为准。正字法右侧可添加方言。没有方言时保留名称对齐位置，添加首个方言后显示展开箭头。土语只能在所属方言下添加。对象语言和工作语言共用方言与土语，分别选择正字法。移除已有土语的方言前需确认。

搜索和追加见 `326:2116`，整页见 `179:926`。首项直接搜索，已有语言时从组标题追加。候选向下展开、触底续载，按勾选数量显示添加操作。无匹配和目录失败见 `183:19624`、`183:19911`。新建正字法进入项目信息的正字法页。

保存位置左侧显示状态或父目录路径，右侧紧凑次级按钮与表单右边缘对齐，间隔 8 px。选择后按钮切换为「更改位置…」。父目录过长时在行内省略，下方仍显示将新建的完整路径。

## 3. 存储与验证

IPC 校验、语言行事务、元信息回读和完整归档用格式 39。格式决定见 [ADR-0161](../../../adr/0161-project-language-varieties-format.md)。以创建、项目回读、撤销、角色隔离、布局左对齐和重开的定向测试验收。
