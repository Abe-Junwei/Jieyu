---
title: desktop-cli-readonly design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-27
source_of_truth: desktop-cli-readonly-spec
depends_on:
  - ./requirements.md
---

# Design — desktop-cli-readonly

## 1. 成熟方案扫描 / Research

- **仓库既有模式**：写入统一走 `desktopOperations` 和 `runContract`；项目锁 `tryAcquireProjectLock`；导出 `exportDesktopJyt`／`exportDesktopJym`；库头校验 `projectLibraryHeaderMatches`；主进程已有 `--smoke` 和 `JIEYU_DESKTOP_*` 环境变量；界面语言存在渲染进程 `localStorage` 的 `jieyu.locale`，主进程读不到。
- **同类产品**：VS Code 的 `code` 用 `ELECTRON_RUN_AS_NODE` 跑 CLI，macOS 菜单提供「Install 'code' command in PATH」，Windows 安装器勾选加入 PATH，并有 `--status` 打印诊断。我们照它的 PATH 入口，不照它的启动方式。
- **规范**：Electron fuses 文档说明关闭 `runAsNode` 后 `ELECTRON_RUN_AS_NODE` 失效；MCP stdio 要求 stdout 只放协议消息、日志进 stderr，本片输出约定同此。
- **反模式**：CLI 自带写入逻辑；绕锁或另开写连接；复用会建库和清理的 `openProject` 读坏库；让用户另装 Node 跑原生模块；日志写入参原文。
- **坑**：Windows GUI 子系统终端输出；macOS 无窗口运行的 Dock 图标；`journal_mode=DELETE` 下读连接会挡写者；`/usr/local/bin` 可能需要管理员授权；electron-log 默认会挂 renderer 和控制台，需只开文件通道。
- **决定**：**适配**。参数解析用 Node 自带 `util.parseArgs`；日志用 electron-log（只用主进程文件传输）；其余自写。

## 2. 架构选择

- **启动**：打包时用 `@electron/fuses`（electron-builder 已带）关闭 `runAsNode`。`entry.ts` 在 `app.whenReady` 前识别 `jieyu` 子命令：不建窗口，macOS 隐藏 Dock，执行完以退出码 `app.exit`。Windows 先用独立控制台入口保证 cmd 同步等待，原生 GUI 探针另测。
- **只读打开**：规范化目录，拒绝库文件指向目录外。沿用 projectCenterAccess 的临时锁模式，传入 `{ createFolder: false, reclaimStale: false }`，`tryAcquireProjectLock` 失败 → 3；库头与 `user_version` 不符 → 4；`new Database(file, { readonly: true, fileMustExist: true })`。不调用 `openProject`、不 `sweepAttachmentTmp`、不设写库 pragma。先关闭连接，再在 finally 中以 temporary 释放锁，不复用 GUI 写会话。锁超时也拒绝接管，崩溃遗留锁交给桌面端处理。
- **检查项**：`user_version`、库头签名、`PRAGMA integrity_check`、`PRAGMA foreign_key_check`、无外键引用（如 `notes.unit_text_id`）。仅返回分类计数，避免泄露 SQLite 原始消息和业务标识。仅检查 active 备注的目标身份与从属关系，保留已脱离的历史备注。
- **语言**：渲染进程设置或启动时把 `jieyu.locale` 经 IPC 写到用户数据目录；CLI 读它，读不到用 `app.getLocale()` 规范化，再不行 `zh-CN`。文案键进字典，CLI 与界面共用 `Locale`。
- **技术日志**：`electron/techLog.ts` 封装 electron-log，只允许结构化字段（事件、操作名、操作 id 的 SHA-256 摘要、耗时、结果、错误类别、版本），不接受任意字符串入参。会话入口覆盖文件预检、事务结算和异步结果，跳过 read；读回最近 100 条时重新校验白名单。
- **诊断包**：单个 JSON：`schemaVersion`、应用与系统版本、`doctor` 结果、最近日志条目。无 `--out` 只打印预览。
- **拒绝的方案**：应用开着时并发只读（挡写者）；renderer 的 `featureFlags.ts` 加开关（读 `VITE_` 构建变量，主进程不用）。

### 2.1 启动实验（2026-12-27）

基于 6654ccef6，在 macOS arm64 运行 `node scripts/desktop-cli-startup-spike.mjs`。脚本复制 Electron 44.12.2 到临时目录，保留相对符号链接，改可执行文件名，关闭并读回 RunAsNode，检查安装副本未改变。macOS 对样本临时签名。只用独立 profile 和最小主进程，未装载解语或打开项目。

- 即使传入 `ELECTRON_RUN_AS_NODE=1`，五次均进入打包态，ready 时窗口数 0、Dock 不可见。进程启动至退出依次 2345、283、322、362、882 ms，返回 0、3、4、0、0。stdout 每次仅一份可解析 JSON。stderr 收到探针标记及系统 sandbox_extension_issue_file_to_process 警告。不得从 stderr 解析协议。
- macOS 可继续用主进程早分支。就绪采样未覆盖启动瞬间图标闪现，仍须在正式包复核警告、终端直连及真实命令。源码检查未发现直接依赖 child_process.fork；projectCreationProcess.ts 使用 utilityProcess.fork，关闭正式包 fuse 时须回归创建项目。
- Windows 待运行同一脚本并在 cmd／PowerShell 直连终端核对输出、等待和退出码。脚本只验证管道，不能据此决定是否需要启动器。两平台正式包未验收。

### 2.2 首程命令合同

- `inspect <目录>` 复用项目概览，只输出版本、文稿数和录音数。`doctor <目录>` 输出版本与三项问题数。已识别的库出现 SQLITE_CORRUPT 时，对应计数为 null，保留可用结果，退出 5。
- `diagnose <目录>` 默认预览，追加 `--out <新文件.json>` 才落盘。诊断报告保留检查结果、系统与应用版本及最近最多 100 条重新校验的日志。即使检查不通过也能输出报告，退出 5。
- `export <目录> --out <新文件.jyt|新文件.jym>` 依扩展名选用既有项目交换函数。两种文件写出均在二次验锁、关闭连接并释放锁后发布。按目录设备号和 inode 逐级检查输出父目录，拒绝项目内目标及其别名，禁止覆盖。使用同目录临时文件和排他硬链接，文件系统不支持时安全失败。
- 导出前运行项目检查，再用导入端的解包、内存 SQLite 校验和文件写入计划复核。项目或交换包不一致、媒体目标路径冲突均返回 5（`inconsistent`）。压缩前后任一超过既有 32 MiB 限制返回 2（`tooLarge`）。两类失败均不发布文件。
- 清理回执中的失败记录为 `failed`，无法确认的结果记录为 `unknown`，附件仍受保护而暂缓清理时记录为 `blocked`。诊断包保留这些状态，不收录原始异常。
- 统一支持 `--json`，stdout 只返回 schemaVersion 1 的单个对象。人读错误走 stderr。通过受信任主框架同步设备语言，主进程仅接受 zh-CN／en-US，未同步时按系统语言回退。测试适配器不进入生产启动逻辑。

## 2.5 UI 精稿对照

仅新增 macOS 应用菜单项「安装 jieyu 命令」及其结果提示，用系统原生菜单与对话框，无页面、样式或共享组件改动，不适用 Pixso 精稿。

## 3. 计划落位

CLI 模块拟建在 `src/desktop/cli/`，只读数据库模块拟建在 `src/db/desktop/`。表中列出候选文件名，实施进度见 [任务清单](tasks.md)。

| 文件 | 职责 | 复杂度估计 |
| --- | --- | --- |
| CLI · `runCli.ts` | 解析、分发、退出码 | < 150 |
| CLI · `commands.ts` | `inspect`／`doctor`／`export`／`diagnose` | < 200 |
| CLI · `output.ts` | 人读／`--json`、按语言取文案 | < 120 |
| 只读数据库 · `readOnlyProject.ts` | 只读打开与释放 | < 100 |
| 只读数据库 · `projectDoctor.ts` | 检查项 | < 250 |
| `electron/techLog.ts` | 日志封装与轮转配置 | < 100 |
| `electron/cliInstall.ts` | macOS 安装／卸载 `jieyu` 链接 | < 100 |
| `electron/entry.ts`、`electron/main.ts` | CLI 分支、菜单、语言 IPC（仅装配） | + < 50 |

## 4. ADR 引用

- [ADR-0143](../../../adr/0143-cli-is-another-door-to-the-operation-contract.md)、[ADR-0099](../../../adr/0099-desktop-product-design-and-release-contract.md)、[ADR-0100](../../../adr/0100-desktop-engineering-contract.md) E08／E13、[ADR-0140](../../../adr/0140-unit-text-audios.md)。
- 不新建 ADR。Windows 启动器的 spike 结论写回本文 §2。

## 5. 交付条件

- 按 [ADR-0207](../../../adr/0207-completed-work-ships-enabled.md) 不新增开关。启动实验仅在独立测试包运行。
- 两平台打包验收通过后才合入产品入口并默认开放；未通过则延后入口，不延发布（ADR-0143 第 11 条）。

## 6. 失败模式 / 兼容性

- 关闭 `runAsNode` 前先确认仓库没有 `child_process.fork` 依赖它。
- 不改格式，不升 `user_version`，无迁移。
- 回滚：回退产品入口提交；日志目录可删，无项目内痕迹。

## 7. 验证矩阵

以下命令用于对应模块和测试落地后的验收。

| 验证类型 | 命令 | 期望结果 |
| --- | --- | --- |
| typecheck | `npm run typecheck` | 0 errors |
| 单元测试 | `npx vitest run src/desktop/cli src/db/desktop/readOnlyProject.test.ts src/db/desktop/projectDoctor.test.ts electron/techLog.test.ts` | all pass |
| 进程级 | `npx vitest run src/desktop/cli/cli.process.test.ts` | 退出码 0／2／3／4／5，字节哈希不变 |
| 结构守卫 | `npm run check:architecture-guard` | OK |
| i18n | `npm run check:i18n-hardcoded` | OK |
| 文档 | `npm run check:docs-governance` | OK |
| 打包验收 | macOS／Windows 打包版：`inspect --json`、`doctor`、`diagnose`、PATH 安装／卸载、`ELECTRON_RUN_AS_NODE` 失效 | 全部符合 requirements §3 |

## 2026-12-27 分批验证

- 日志与只读连接通过独立复核。覆盖打开失败、预检失败、历史阻断、日志轮转与哨兵、跨进程占锁、冷／热日志保留、拒绝越界文件和版本不符。历史门禁按精确调用位置、数量和测试断言核验项目外操作。
- 合成库索引损坏、外键缺失、活动与已脱离备注分别验证。损坏 notes 根页时仍可生成报告，原库字节保持不变。
- Node 子进程以打包后的命令模块验证 0／2／3／4／5 和 JSON。JYT／JYM 在新目录回导后重新打开，项目身份相同。模拟失锁不发布文件，诊断文件重读与预览一致。Electron 在同一 profile 重启后读到更新语言（直接设置 localStorage，未操作设置页）。
- 用户手册暂不增加 CLI 使用步骤，双平台验收完成后再开放。

## 2026-12-27 宿主与安装验收

- `electron/entry.ts` 在加载 GUI 前分流。启动器传 `--jieyu-cli --`，CLI 不注册 GUI 协议和窗口。GUI 主模块与项目创建模块保持在 preload 和 worker 同层，避免拆分模块后相对路径失效。electron-builder 关闭 RunAsNode。
- macOS 只在打包版提供应用菜单，安装到 `~/.local/bin/jieyu`，不改 shell 配置，不覆盖已有文件，卸载时检查目标。菜单状态在操作后和展开时重新读取。临时 HOME 中操作真实包的菜单回调，模拟结果对话框，已验证安装、执行命令和卸载。
- macOS arm64 本地临时签名包 Electron 44.10.0 通过 `scripts/test-packaged-cli.mjs` 和 `scripts/test-packaged-cli-host.mjs`。用合成库验证 0、2、3、4、5、诊断回读、两种导出、防覆盖、库哈希、GUI preload 与创建项目。首次在工作目录翻转 fuse 被系统拒绝，改用系统临时目录。stderr 可能有系统沙盒警告，未人工验收 Dock 瞬时闪现。
- Windows 由系统 .NET Framework 编译控制台启动器，分别转发标准输出与错误。重定向保留 UTF-8 字节，直连控制台用 WriteConsoleW，不改调用方代码页。
- NSIS 仅对当前用户提供 PATH 勾选，默认不选，静默启用参数为 `/JIEYUCLI=1`。只登记安装目录下的 bin，不改系统 PATH。升级回滚保留原 PATH 和归属。旧版卸载成功后才移除本应用登记的项，并保存 `JieyuCliUpgradePath`，供同目录安装进程在中断后恢复。重新追加可能改变顺序。安装成功、明确取消勾选或正常卸载会清除对应的待恢复记录。
- [双平台专项 CI](../../../../.github/workflows/desktop-cli.yml) 拉取完整历史，以便打包前校验手册截图来源。Windows 脚本覆盖安装界面勾选、新用户环境块中的 PATH、升级回滚与跨进程恢复、卸载后默认重装、936／65001 代码页的中文输出及各命令窗口轮询。直接 GUI 探针允许 Windows 失败，打包版验收必须通过。
- 本机通过 Mono 编译两个工具与三个测试程序，隔离注册表重开验证升级和中断恢复。NSIS 3.13 安装与卸载宏编译、PowerShell 解析与 Add-Type、actionlint、6 项打包钩子测试通过。Windows 原生运行、真实安装界面和跨用户模式升级仍待验，窗口轮询不能排除短暂闪现。

## 2026-12-27 复审回归

- macOS arm64 打包版中，真实项目会话保存 P001 后暂停主进程，锁心跳间隔超过 11 秒。独立命令仍返回 3。原窗口恢复后保存 P002，关闭应用再用只读 SQLite 连接查到两人。
- 大小写别名下的导出与诊断均返回 2，项目目录无新增文件。健康项目两种格式分别回导新目录，重开均读回 2 篇文稿。外键损坏返回 5，8,200 条大备注夹具超过解包上限返回 2，源库哈希均未变。另测缺失语言角色、媒体路径分隔符冲突。
- 媒体清理、资料永久删除与附件清理分别模拟失败或结果未知。关闭并重开桌面会话，核对清理表、操作回执、附件状态与诊断日志，原始错误未进入报告。
