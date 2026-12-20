# 纸本田野笔记

页面精稿在 Pixso。按[设计台账](design-registry.json)的文件用途、节点和核准目标页定位，读回文件键和父页（[ADR-0193](../../docs/adr/0193-pixso-workspaces-and-node-identity.md)）。规则看 [`DESIGN.md`](DESIGN.md)。`tokens.css` 由 `npm run build:od-tokens` 从 `src/styles/tokens.css` 生成，再同步到 Pixso，不要手改。

- 出稿前执行 [精稿流程](../../ENGINEERING.md#522-精稿先核实--定差异--出稿--采用与清退)，现行入口与待决项查 [设计台账](design-registry.json)。
- 控件用「组件」页的现行实例；领域组件先查现有主资产，确无对应组件才保留领域图层。
- 图标用「图标 / 名称」，名称与产品 `JieyuIcon` 相同，用途见 `DESIGN.md` 的图标表。
- Pixso 云端字体用替身：正文 Noto Sans SC，衬线 Source Han Serif CN，等宽 JetBrains Mono，音标 Noto Sans SemiCondensed。
- 示例只用虚构卡朗语。
