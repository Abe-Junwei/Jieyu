# 纸本田野笔记

页面精稿在 Pixso。按[设计台账](design-registry.json)的文件用途、节点和核准目标页定位，读回文件键和父页（[ADR-0193](../../docs/adr/0193-pixso-workspaces-and-node-identity.md)）。规则看 [`DESIGN.md`](DESIGN.md)。`tokens.css` 由 `npm run build:od-tokens` 从 `src/styles/tokens.css` 生成，再同步到 Pixso，不要手改。

- 一个业务区一页精稿。工作台与转写各用独立页，其他业务暂留原页。按 [分页面索引](DESIGN.md#精稿页排布) 定位，跨区引用原节点。
- 出稿前执行 [精稿流程](../../ENGINEERING.md#522-精稿先核实--定差异--出稿--采用与清退)，现行入口与待决项查 [设计台账](design-registry.json)。
- 评审退回先按台账读回原四态画板，保留人工调整，只改反馈涉及的图层，同步受影响外观。禁止复制整稿另起版本、删后重画或清空画板重建。交付前比对原 ID、未改区域与原型连接，沿用原链接复审。
- 每个精稿场景画齐青绿亮、青绿暗、墨色亮、墨色暗。定稿当次按 [§10.1](DESIGN.md#101-稿件生命周期与变更收尾) 迁移引用，只留墨色亮，删除其余三态并读回。
- 控件用「组件」页的现行实例；领域组件先查现有主资产，确无对应组件才保留领域图层。
- 图标用「图标 / 名称」，名称与产品 `JieyuIcon` 相同，用途见 `DESIGN.md` 的图标表。
- Pixso 云端字体用替身：正文 Noto Sans SC，衬线 Source Han Serif CN，等宽 JetBrains Mono，音标 Noto Sans SemiCondensed。
- 示例只用虚构卡朗语。
