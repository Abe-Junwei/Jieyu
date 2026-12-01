---
title: Heptabase 公司与业内定位调研
doc_type: execution-plan
status: draft
owner: repo
last_reviewed: 2026-11-30
source_of_truth: execution-plan
---

# Heptabase 公司与业内定位调研

调研日：2026-11-30。用途：为解语「研究笔记／专题思考板」对照产品时，判断 Heptabase 是个人产品、小公司还是大厂，以及业内影响与用户体量量级。不修改产品代码。

证据原则：优先官方站点／帮助中心／Public Wiki、Y Combinator 公司页、创始人公开 AMA、Product Hunt 奖项页、Forbes／TechCrunch 等可核对出处。第三方估算（未附一手披露）标为不可核实。

## 结论（先读）

| 问题 | 结论 |
| --- | --- |
| 个人／小公司／大厂？ | **YC 孵化的小型创业公司**（约 10 人团队），不是个人副业，也不是大厂产品线 |
| 用户体量大不大？ | **小众偏垂直、付费用户约在「万级」量级**（2023-10 创始人公开称 1 万+ 付费）；远小于 Notion／Obsidian 大众认知体量。2024–2026 无更新的官方付费人数披露 |
| 业内影响？ | **知识管理／视觉笔记细分圈层内有名**（Product Hunt 2023 Golden Kitty），主流科技媒体偶发提及，不是行业基础设施级影响 |
| 产品复杂度？ | **中高：核心范式精简（卡片库＋白板），壳层与外围能力已膨胀成「小型 OS」**；入门可低，做深研究／AI／协作／MCP 后学习与工程面都明显变重 |
| 类似竞品？ | **最近邻是「卡／文档上无限画布」系**（Scrintal、Obsidian Canvas、Muse、AFFiNE Edgeless、Milanote）；市场对照常拉 Notion／Obsidian；旁支含 Tana／Capacities、Miro／FigJam、LiquidText 等阅读工具 |

## 6. 产品复杂度（功能面 × 概念面 × 工程面）

### 总判

相对「只写 Markdown」的笔记工具偏复杂；相对 Notion「万物数据库」或 Obsidian「插件宇宙」则更聚焦。官方 1.0 目标写明：功能够用但不堆到令人觉得复杂、开箱即用、低学习曲线。[Heptabase 1.0](https://wiki.heptabase.com/version-one)
实际产品却是：**一个主概念（Card Library 不属白板、同卡可多板）+ 一整套工作台壳层**，再叠 PDF／媒体／标签数据库／AI／协作／MCP／CLI／内嵌网页。复杂度来自「深度功能面」，不是来自漫无边界的插件生态。

### 概念层（仍相对克制）

官方 Fundamental Elements 只强制用户先懂几件事：[Fundamental Elements](https://wiki.heptabase.com/fundamental-elements)

- **Card**：笔记容器；全部进 Card Library；含 Note／Journal／Highlight 及 PDF／音视频／图片等卡类型
- **Whiteboard**：思考空间；**不拥有**卡片；同卡可放多板；支持嵌套子白板、Section、Mindmap、箭头连接
- **AI Chat／Actions**：以卡／板／PDF 等为上下文对话，结果可拖回白板

官方组织建议进一步限缩概念爆炸：知识／想法 **95% 用白板**；Tag／Property 只给同质归档（会议、文献）；推荐两层白板，第二层超约 100 卡前先用 Section 而非第三层。[Organize knowledge & projects](https://wiki.heptabase.com/organize-knowledge-and-projects)

对解语可迁移的核心结构仍是：**身份在库、布局在板**——见既有对照。[integrated-research-notebook-research](./integrated-research-notebook-research-2026-11-30.md)

### 壳层与功能面（已明显变重）

UI 自述把产品比作 **operating system**：左侧 Apps 共享同一卡片库，下方类浏览器 Tab 系统。[User Interface Logic](https://wiki.heptabase.com/user-interface-logic)

| 层 | 已核实能力（官方） | 复杂度含义 |
| --- | --- | --- |
| Apps | Inbox、Journal、Whiteboard、Card Library、Tag Database、Highlight、Chat | 多入口同一数据；用户要学会「去哪找」 |
| Tab | 普通 Tab、Web Tab、Pinned、Tab Folder、Tab Group | 接近浏览器工作区管理，非单页笔记 |
| 右栏 | Chat、Card library、Journal、Highlight、TOC、Info、Whiteboard location、Insight、Task 等按上下文出现 | 上下文工具多，但按 Tab 类型裁剪 |
| 白板工具 | 选取、笔记卡、上传、连线、文字、Section、搜索、Journal／Calendar／Mindmap／子白板等 | 画布交互本身是中等偏重的编辑器 |
| 卡编辑器 | `/` 块类型：标题、列表、待办、toggle、表格、媒体、代码、公式、日期等；`@` 提及与反向链接 | 接近中型块编辑器 |
| 标签库 | Tag＝表、卡＝行、Property＝列；Table／Kanban；筛选视图 | 第二套组织范式，官方建议慎用 |
| 来源消化 | PDF 高亮／批注、Readwise、Zotero、YouTube 转录、「Research a topic」一键铺板 | 读写研究流水线，非纯笔记 |
| AI 外围 | 应用内 Chat／Agent、相关卡建议、Insight；外部 [MCP](https://support.heptabase.com/en/articles/12679581-heptabase-mcp)（搜索读写、Inbox、白板布局等）；CLI／Skills（newsletter 披露） | 2025–2026 显著加厚；MCP 需 Pro+ |
| 协作 | 协作者聊天、单卡分享权限、公开链接等（newsletter） | 从个人工具向轻协作延伸 |

Changelog 已到 **v1.118.x（2026-11）**，说明持续高频迭代，功能面仍在扩张。[Changelog](https://wiki.heptabase.com/changelog)

### 工程／运行复杂度信号

- 无限白板有性能边界：可见对象、内容复杂度、设备与版本共同影响；**无统一卡片数上限**。[官方性能说明](https://support.heptabase.com/en/articles/11430704-troubleshoot-performance-and-lag)（解语调研已引用）
- 桌面＋网页＋移动、实时同步、富文本＋空间布局＋媒体解析＋外部 AI 协议——对约 10 人团队而言，**产品工程复杂度明显高于公司规模给人的直觉**

### 与常见参照的相对位置（设计判断，非基准测试）

| 参照 | 相对 Heptabase |
| --- | --- |
| 纯 Markdown／日记应用 | Heptabase **明显更复杂** |
| Obsidian Canvas（板为辅） | Heptabase **板＋库为核心**，壳层与媒体／AI 更整 |
| Notion | Heptabase **数据库／模板宇宙更窄**；白板深度与「学习研究」流水线更专 |
| 解语若只做「研究卡片＋收集箱＋有界／专题板」 | 应 **远低于** Heptabase 全产品面；只适配 Card≠Board 身份分离，不复刻 OS 壳、Tag 数据库、MCP、Web Tab |

### 对本问题的一句话

**产品复杂度：中高。** 核心对象模型故意少；工作台、媒体、AI 与外部代理接口把实现与高级用法拉到接近「个人研究 OS」的量级。

## 1. 产品是什么

Heptabase 自称「intelligent, visual knowledge base」，面向理解与创造知识，而非只收集笔记；首页强调 Whiteboards、嵌套 Databases、与 PDF／网页／YouTube／Zotero 等来源结合。[Heptabase 首页](https://heptabase.com/)

Y Combinator 公司页定位为「AI visual knowledge base to understand and create knowledge」。[YC: Heptabase](https://www.ycombinator.com/companies/heptabase)

## 2. 公司形态：谁、多大、钱从哪来

### 创立与团队

- 创办于 **2021 年 9 月**。[Business sustainability（官方帮助中心）](https://support.heptabase.com/en/articles/10364279-business-sustainability-and-data-portability)
- **三位联合创始人**：Alan Chan（CEO）、Yeefun Lin（CTO）、Ethan Wu（产品设计）。[YC: Heptabase](https://www.ycombinator.com/companies/heptabase)
- YC 批次：**Winter 2022**；YC 页显示 **Team Size: 10**，地点 Manchester, United Kingdom。[YC: Heptabase](https://www.ycombinator.com/companies/heptabase)
- 官方 1.0 文（约 2023）：团队由 3 人扩到 6 人。[Heptabase 1.0 \| Public Wiki](https://wiki.heptabase.com/version-one)
- 官方 AMA（2024-08）：团队从 6 扩到 **10 人**，并强调只在用户量与经常性收入能支撑盈利时才扩招。[AMA - August 2024](https://wiki.heptabase.com/ama-2024-08)

**判定**：三人联合创办的 **小团队创业公司**（约个位数到十人级），不是「个人独立开发者副业」，也不是 Google／Microsoft／Notion 量级大厂产品。

### 融资与经营模式

- 2022 年初种子轮约 **$1.7M**；投资方含 Y Combinator、HOF Capital、Kleiner Perkins、Moving Capital 等。[官方帮助中心](https://support.heptabase.com/en/articles/10364279-business-sustainability-and-data-portability)；同期公司 LinkedIn 公告亦写明同额与同批投资方。[Heptabase LinkedIn 融资公告](https://www.linkedin.com/posts/heptabase_were-happy-to-announce-that-weve-closed-activity-6915921541566263296-pLVj)
- 官方称：首年即 **cash-flow positive**；过去四年 **未花投资人的钱**，开支由营收覆盖；约 **90% 增长为自然增长**。[官方帮助中心](https://support.heptabase.com/en/articles/10364279-business-sustainability-and-data-portability)
- 1.0 文亦称营收至少每年 3 倍增长、零营销花费（相对当时表述）。[Heptabase 1.0 \| Public Wiki](https://wiki.heptabase.com/version-one)

**判定**：有硅谷种子融资与 YC 背书，但经营叙事是 **小而盈利的独立产品公司**，不是靠大额后期轮次烧钱扩张的规模化大厂路径。

## 3. 用户体量（可核实数字）

| 时点 | 数字 | 出处性质 |
| --- | --- | --- |
| 2022-04 左右 | 1000+ early-bird users；自称进入稳定盈利 | 公司 LinkedIn 融资公告（一手营销口径） |
| 2023-05 | 「thousands of paying customers」、80+ 国家；自称不到六个月盈利 | [Forbes 公司简介](https://www.forbes.com/profile/heptabase/)（复述公司说法） |
| 2023-10 | **超过 10,000 paying users**；社区 12,000 users／100+ 国家；零营销费用；2022-01 订阅用户约 70% 在 20 个月后仍在用 | 创始人 Reddit AMA（一手）见 [BestofAMA 转载](http://bestofama.com/amas/17colc2) |
| 2024-08 | 团队扩至 10，未再披露付费用户总数 | [AMA - August 2024](https://wiki.heptabase.com/ama-2024-08) |
| 2026-11-01 | 官方 Discord 约 **18,282** members（第三方抓取） | [GroupFinds Discord 读数](https://www.groupfinds.com/discord/heptabase)（非公司披露） |

**明确未知／不可采用：**

- 当前（2026）官方 MAU／付费用户／ARR：**未找到更新披露**。
- 第三方文称「30,000 active paid users」「350,000+ active users」「$7M ARR」等：**无一手出处**，本报告不采信。

**体量读法**：相对大众笔记产品（Notion 等）为 **小众**；在视觉白板＋研究／学习工具细分里，万级付费 + 活跃 Discord 属于 **有稳定付费社区的成功小品类产品**，不是「用户体量很大」。

## 4. 业内影响

**有证据的信号：**

- Product Hunt：**2023 Golden Kitty — Personal Productivity**；另有 2023-08-08 Launch of the Day／Week。[Product Hunt Awards](https://www.producthunt.com/products/heptabase/awards)；官方 newsletter 亦宣布该奖。[2024-01-25 newsletter](https://wiki.heptabase.com/newsletters/2024-01-25)；Hall of Fame 文案称其作为 Notion／Obsidian 替代选项受欢迎。[Golden Kitty 2023](https://www.producthunt.com/golden-kitty-awards/hall-of-fame?year=2023)
- TechCrunch 在 YC W22 Demo Day「favorites」文章中点名，称可见巨大市场（一句点评，非深度报道）。[TechCrunch 2022-03-30](https://techcrunch.com/2022/03/30/our-favorite-startups-from-ycs-winter-2022-demo-day-part-2/)
- Forbes 有公司简介页（2023-05），属人物／公司短档，非连续行业报道。[Forbes profile](https://www.forbes.com/profile/heptabase/)
- 解语既有调研已把它作为「捕捉→白板整理」工作流的一手产品对照先例（产品方建议，非独立用户研究因果结论）。见 [integrated-research-notebook-research-2026-11-30.md](./integrated-research-notebook-research-2026-11-30.md)

**影响边界：**

- 强项在 **PKM／视觉笔记／终身学习** 圈层口碑与产品范式参照（卡片＋白板）。
- **不是** 大厂平台级、开发者生态级或企业协作基础设施级影响力；主流科技媒体深度覆盖有限。

## 5. 简明年表

| 时间 | 事件 | 来源 |
| --- | --- | --- |
| 2021-05 | 开始开发（创始人自述） | [Founder's Demo](https://wiki.heptabase.com/how-Heptabases-founder-use-Heptabase-for-learning) |
| 2021-09 | 公司创立 | [官方帮助中心](https://support.heptabase.com/en/articles/10364279-business-sustainability-and-data-portability) |
| 2022 Q1 | YC Winter 2022 | [YC](https://www.ycombinator.com/companies/heptabase) |
| 2022 初 | Seed ≈ $1.7M | [官方帮助中心](https://support.heptabase.com/en/articles/10364279-business-sustainability-and-data-portability) |
| 2023-08-08 | Product Hunt Launch of Day／Week | [PH Awards](https://www.producthunt.com/products/heptabase/awards) |
| 2023 | Heptabase 1.0 叙事文；团队约 6 人 | [version-one](https://wiki.heptabase.com/version-one) |
| 2023-10 | 创始人 AMA：>10k 付费用户 | [BestofAMA](http://bestofama.com/amas/17colc2) |
| 2023 末／2024 初 | Golden Kitty Personal Productivity 2023 | [PH](https://www.producthunt.com/products/heptabase/awards)；[newsletter](https://wiki.heptabase.com/newsletters/2024-01-25) |
| 2024-08 | 团队 10 人 | [AMA 2024-08](https://wiki.heptabase.com/ama-2024-08) |

## 7. 类似竞品（按相近度分层）

证据边界：创始人一手对照以 [Heptabase vs Notion vs Obsidian（Alan Chan, 2023-08）](https://medium.com/heptabase/heptabase-vs-notion-vs-obsidian-3d1740c7745) 与 [AMA 2024-08](https://wiki.heptabase.com/ama-2024-08) 为准；「卡上画布」近邻以竞品官方对照页（如 [Scrintal visual tools](https://scrintal.com/comparisons/visual-notetaking-tools-alternative)）与市场常见归类为准。下列**不是**功能评测，也未亲测。

### A. 最近邻：长文／卡片 + 无限画布（视觉 PKM）

| 产品 | 为何算类似 | 相对 Heptabase 的粗差 |
| --- | --- | --- |
| [Scrintal](https://scrintal.com/) | 官方对照自称与 Heptabase 最接近：长文卡、多媒体、板上箭头；同文档可多板 | 更强调 mind-map／研究板；营销文曾写协作差异——Heptabase 此后已上协作，不可照搬旧对比 |
| [Obsidian Canvas](https://obsidian.md/canvas) | 本地 Markdown 笔记 + 画布；解语既有调研已对照 | 画布是插件式能力，不是整产品中心；插件生态更广、白板深度／开箱流程通常更弱 |
| [Muse](https://museapp.com/)（现常称 Allume／Muse 系） | 空间思考画布；Scrintal 对照列表将其与 Heptabase 并列 | Apple 端、手写／触控优先，文本研究流水线不同 |
| [AFFiNE](https://affine.pro/) Edgeless | 同一块可在 Page／Edgeless 切换；文档＋无限画布＋数据库 | 更偏「Notion 式工作区 + 白板」，学习／PDF 研究工作流不如 Heptabase 专 |
| [Milanote](https://milanote.com/) | 视觉看板组织想法／项目；Scrintal 与多家 alternatives 文常并列 | 偏创意 moodboard／栏目堆叠，非原子卡知识库 |

### B. 市场常对照的 PKM 现任（工作流不同，用户重叠大）

创始人明确三分法：[Medium 文](https://medium.com/heptabase/heptabase-vs-notion-vs-obsidian-3d1740c7745)

| 产品 | 创始人／官方定位摘要 |
| --- | --- |
| [Notion](https://www.notion.com/) | 团队 wiki／文档／项目；核心是协作数据库 |
| [Obsidian](https://obsidian.md/) | 个人、私密、灵活；Markdown + 插件自建系统 |
| Heptabase | 学习／研究复杂主题、白板为中心的视觉理解工作流；自称更像 learning tool |

AMA 亦称：不追求「最好的 PKM」，而追求复杂项目／主题的深度理解；与一众 infinite canvas PKM 的差异在于 **opinionated 的拆源→原子卡→白板上重构** 工作流。[AMA 2024-08](https://wiki.heptabase.com/ama-2024-08)

旁支（结构强、画布弱或形态不同，常出现在 alternatives 清单）：

- [Tana](https://tana.inc/)：大纲 + Supertag
- [Capacities](https://capacities.io/)：类型化 object PKM
- [Reflect](https://reflect.app/)、[Logseq](https://logseq.com/)、[Roam Research](https://roamresearch.com/)：日记／双向链接系
- Public Wiki 列表里曾被第三方视频点名的 Evernote 等：品类邻近、范式更旧

### C. 团队白板／会议画板（空间类似，知识身份弱）

Scrintal 对照页并列：[Miro](https://miro.com/)、[Mural](https://www.mural.co/)、[Whimsical](https://whimsical.com/)、[MindMeister](https://www.mindmeister.com/)、FigJam 等。偏 sticky／协作图示；**长文卡库 + 同卡多板** 通常不是中心。创始人亦区分：多数可视化产品服务绘图／头脑风暴／会议，Heptabase 专注学习研究中的知识拆解重组。[Medium 文结语](https://medium.com/heptabase/heptabase-vs-notion-vs-obsidian-3d1740c7745)

### D. 阅读／摘录并置（解语研究笔记更贴、但非 Heptabase 直接竞品）

解语既有对照：[LiquidText](https://www.liquidtext.net/)、ATLAS.ti／MAXQDA Memo 等——材料旁思考与回源强，无限卡片白板不是主形态。见 [integrated-research-notebook-research](./integrated-research-notebook-research-2026-11-30.md)。

### 对解语的取舍提示

- **形态最近**：Scrintal、Obsidian Canvas、AFFiNE Edgeless、Muse／Milanote ——验证「卡身份独立于板布局」。
- **不要当直接模板**：Notion／Tana（结构库）、Miro（会议板）、纯阅读工具——可借单点，不可整盘复刻。
- Heptabase 官方自己强调的差异化是 **学习研究工作流**，不是「有没有白板」这一功能点。

## Sources

- [Heptabase 首页](https://heptabase.com/)
- [Y Combinator — Heptabase](https://www.ycombinator.com/companies/heptabase)
- [Business sustainability and data portability（官方）](https://support.heptabase.com/en/articles/10364279-business-sustainability-and-data-portability)
- [Heptabase 1.0 — Current State of Heptabase as a Company](https://wiki.heptabase.com/version-one)
- [AMA - August 2024](https://wiki.heptabase.com/ama-2024-08)
- [Founder's Demo](https://wiki.heptabase.com/how-Heptabases-founder-use-Heptabase-for-learning)
- [Heptabase Update — Golden Kitty（2024-01-25）](https://wiki.heptabase.com/newsletters/2024-01-25)
- [Product Hunt — Heptabase Awards](https://www.producthunt.com/products/heptabase/awards)
- [Product Hunt Golden Kitty Awards Winners 2023](https://www.producthunt.com/golden-kitty-awards/hall-of-fame?year=2023)
- [Forbes — Heptabase](https://www.forbes.com/profile/heptabase/)（May 2023）
- [TechCrunch — YC W22 Demo Day favorites](https://techcrunch.com/2022/03/30/our-favorite-startups-from-ycs-winter-2022-demo-day-part-2/)（Mar 2022）
- [Alan Chan Reddit AMA 转载（BestofAMA）](http://bestofama.com/amas/17colc2)（Oct 2023）
- [Heptabase LinkedIn 融资公告](https://www.linkedin.com/posts/heptabase_were-happy-to-announce-that-weve-closed-activity-6915921541566263296-pLVj)
- [GroupFinds — Heptabase Discord member count](https://www.groupfinds.com/discord/heptabase)（read 2026-11-01；第三方）
- [Fundamental Elements](https://wiki.heptabase.com/fundamental-elements)
- [User Interface Logic](https://wiki.heptabase.com/user-interface-logic)
- [Organize knowledge & projects](https://wiki.heptabase.com/organize-knowledge-and-projects)
- [Heptabase MCP](https://support.heptabase.com/en/articles/12679581-heptabase-mcp)
- [Changelog](https://wiki.heptabase.com/changelog)
- [Troubleshoot performance and lag](https://support.heptabase.com/en/articles/11430704-troubleshoot-performance-and-lag)
- [Heptabase vs Notion vs Obsidian — Alan Chan](https://medium.com/heptabase/heptabase-vs-notion-vs-obsidian-3d1740c7745)（Aug 2023）
- [Scrintal — Visual Notetaking Tools Alternative](https://scrintal.com/comparisons/visual-notetaking-tools-alternative)
- [Obsidian Canvas](https://obsidian.md/canvas)
- [AFFiNE — Page / Edgeless](https://docs.affine.pro/core-concepts/elements-of-affine/page-mode)
- [Milanote](https://milanote.com/)
- [Public Wiki 首页（含 vs 视频索引）](https://wiki.heptabase.com/)
