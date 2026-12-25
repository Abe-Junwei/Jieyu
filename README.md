# 解语 (Jieyu)

解语是面向语言调查、记录与整理的桌面工作台。

从「打开文件夹」进入本机项目，在项目中创建和编辑**转写稿 / Transcript**，进行转写、翻译、标注、词典整理与语料查询。转写稿可以关联录音，也可以先录入文字、以后再关联录音；是否关联录音不改变它的对象类型。

项目数据保存在本机项目文件夹中。日常项目与用于交换、归档的 JYT / JYM 项目包分开；导出不等于保存当前项目。使用步骤及各功能的适用范围见[使用说明](user-guide/README.md)。

浏览器构建仅供开发与旧路径测试，不作为交付产品或浏览器支持承诺；桌面存储与发布合同见 [ADR 入口](docs/adr/README.md)。

著作权：见根目录 **[LICENSE](LICENSE)**（Copyright (c) **沂南灵创技术服务中心**，AGPL-3.0-or-later）。

## 参与与对外说明

- 如何参与开发：[CONTRIBUTING.md](CONTRIBUTING.md)
- 安全漏洞（请私下报告）：[SECURITY.md](SECURITY.md)
- 社区行为准则：[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
- 文档总索引：[docs/README.md](docs/README.md)
- 使用说明（使用者，VitePress）：[user-guide/README.md](user-guide/README.md)。发布地址在开启 Pages 后为 <https://abe-junwei.github.io/Jieyu/>
- 开发者文档（DeepWiki）：<https://deepwiki.com/Abe-Junwei/Jieyu>
- 学术引用：[CITATION.cff](CITATION.cff)

Node 版本与常用门禁命令见 **[CONTRIBUTING.md](CONTRIBUTING.md)**。

## 启动

1. 安装依赖

```bash
npm install
```

2. 启动开发环境

```bash
npm run desktop:dev
```

`npm run desktop:dev` 会编译主进程、等待 Vite 就绪，再打开 Electron。`npm run dev` 只起 Vite。

## 测试

1. 类型检查

```bash
npm run typecheck
```

2. 测试

`npm test` 只跑 Vitest。结构守卫是 `npm run check:architecture-guard`；整仓守卫是 `npm run check:all`。

```bash
npm test
```

3. 聚焦页面或模块测试

```bash
npx vitest run <file-or-pattern>
```

## 桌面与发版前核验

- **运行环境**：桌面版（[ADR-0063](docs/adr/0063-desktop-only-after-electron-skeleton.md)）。浏览器构建只作开发与测试，不对浏览器作支持承诺。`browserslist` 为 Electron 44 随附的 Chromium 152。
- **CSS `backdrop-filter` 按文件门禁**：`npm run check:css-compat`（亦包含在 `npm run check:css-architecture` 与 CI `quality` 任务中，且 CI 在完整 `npm test` 前会先跑一遍以便早失败）。
- **升级 Zod / Vite 或动到 CSP / `index.html` 脚本顺序后**：本地跑 `npm run regression:vite-zod-csp`（`typecheck` + `build` + Chromium E2E）；细节见 [ADR 0021](docs/adr/0021-zod-jitless-strict-csp.md)。

## 构建

1. 生产构建

```bash
npm run build
```

2. 带预算与产物分析的构建校验

```bash
npm run build:guard
```

## 部署安全头

- `frame-ancestors` 不能通过 HTML `meta` 生效，必须走 HTTP 响应头。
- 当前仓库已补齐：开发/preview、Vercel、Netlify / Cloudflare Pages 的默认配置。
- Nginx 与部署层落地说明见 [docs/development/csp-frame-ancestors-deployment.md](docs/development/csp-frame-ancestors-deployment.md)。

## 地图代理（可选）

为减少前端暴露第三方地图 Key，可配置代理基址：

```bash
VITE_MAP_PROXY_BASE_URL=https://your-gateway.example.com/maps
```

可选降级开关（默认开启）：

```bash
VITE_MAP_PROXY_FALLBACK_ON_ERROR=true
```

当代理模式下 MapTiler 地理编码请求失败时，会自动回退到直连 Nominatim；
如需严格仅走代理，可设置为 `false`。

启用后：

- MapTiler 样式与地理编码请求优先走代理端点，不在 URL 中暴露前端 Key。
- Nominatim 正反向地理编码同样优先走代理端点（便于统一限流与审计）。
- 未配置该变量时，自动回退到原有直连模式。

当前前端约定的代理路径：

- `/maptiler/maps/:styleId/style.json`
- `/maptiler/geocoding/:queryOrLngLat.json`
- `/nominatim/search`
- `/nominatim/reverse`

## 主要入口

- 应用启动入口：[src/main.desktop.tsx](src/main.desktop.tsx)
- 应用壳层与路由：[src/DesktopApp.tsx](src/DesktopApp.tsx)
- 主转写工作区入口：[src/pages/DesktopTranscriptionWorkspacePage.tsx](src/pages/DesktopTranscriptionWorkspacePage.tsx)
- 语言资产服务门面：[src/services/LinguisticService.ts](src/services/LinguisticService.ts)
- 数据库与迁移：[src/db/desktop/](src/db/desktop/)

## 许可证与版本

- 许可证：[LICENSE](LICENSE)（AGPL-3.0-or-later，与 `package.json` 的 `license` 字段一致）。
- 学术引用：[CITATION.cff](CITATION.cff)。
- 变更记录：[CHANGELOG.md](CHANGELOG.md)。
- 语义化版本约定：[docs/development/VERSIONING.md](docs/development/VERSIONING.md)。

## 文档索引

- 文档总索引：[docs/README.md](docs/README.md)
- 产品形状：[docs/architecture/仓库现状与代码地图.md](docs/architecture/仓库现状与代码地图.md)。架构合同索引：[docs/architecture/README.md](docs/architecture/README.md)
- 执行、门禁与审计入口：[docs/execution/README.md](docs/execution/README.md)
- ADR 入口：[docs/adr/README.md](docs/adr/README.md)

文档分层约定：

- `docs/architecture/`：一页产品形状，加上按任务打开的合同、术语和协议。
- `docs/adr/`：已启用的关键技术决策目录。

常用文档治理命令：

- `npm run check:docs-governance`：检查当前受治理文档面的 frontmatter、角色声明与关键链接。
- `npm run report:docs-link-debt`：报告全仓历史文档链接债务，不阻塞本地或 CI 执行。
