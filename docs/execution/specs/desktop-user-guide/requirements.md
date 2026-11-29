---
title: 解语内置使用说明 requirements
doc_type: execution-spec-requirements
status: active
owner: repo
last_reviewed: 2026-11-29
source_of_truth: desktop-user-guide-spec
---

# Requirements — 内置使用说明与持续维护

## 1. What & Why

- 完整研究与分期方案见[调研方案](../../plans/desktop-user-guide-research-and-delivery-2026-11-26.md)；沿用[用户手册任务](../../../wayfinder/trial-handoff/tickets/013-manual.md)。
- 复用现有 user-guide，提供同版本离线阅读、图文教程、真实用例证据和同源 PDF。
- 离线内嵌帮助、构建检查、影响提醒和真实工作区场景已实现（flag 默认关闭）；正式教学图窄例外见 [ADR-0145](../../../adr/0145-formal-user-guide-synthetic-images-in-git.md)，清单与首图已入库，远端发布未做。实现进度见 [tasks](./tasks.md)；不改变主路线图排期。

## 2. 用户场景

1. 未打开项目或断网时打开帮助、搜索中文问题、跳到具体操作章节。
2. 编辑/保存失败/录音中查看说明，在主窗口内容区内打开（左侧栏保留）；返回后回到离开时的界面，编辑状态和项目会话保持。
3. 按合成示例完成教程，核对结果；需要离线分享时读取同版本 PDF。
4. 开发者改变用户流程时，同切片更新说明与相关场景；图片由实际流程生成供审阅。

## 3. 验收标准（交付时整体验收）

- [ ] R01：同源构建 web/desktop/print，不新增另一套阅读平台，不复制每版本正文树。
- [ ] R02：正式安装包断网冷启动，帮助正文、图片、本地搜索和章节跳转均可用。
- [ ] R03：内嵌只读帮助视图无主应用preload/项目IPC；非法topic、scheme和路径被拒绝。
- [ ] R04：开关/重载帮助不提交或丢弃草稿，不释放主项目锁，不改变录音、选区和未保存状态。
- [ ] R05：稳定topic与显式锚点可校验；重命名有映射；帮助不要求项目会话有效。
- [ ] R06：先复核现有11页的旧入口/旧时间语义；只有实际验证过的教程进入普通发布导航。
- [ ] R07：教程含前提、步骤、预期结果与恢复；截图补充文字，具有图注/替代说明。
- [ ] R08：关键动作走真实UI并验证业务结果；持久化教程必须关闭重开读回。
- [ ] R09：截图来源、环境与hash可追溯；正式资产策略经规则确认；失败/排错图不进入正式手册。
- [ ] R10：文档漂移按ADR-0051提醒；链接/锚点/图/入口映射等确定性错误阻断。
- [ ] R11：可用性过滤覆盖导航、搜索、直接入口和PDF；中英文缺译与平台差异如实呈现。
- [ ] R12：正文/图片/索引/PDF与最终发布版本绑定；已安装离线文档不会被远程静默替换。
- [ ] R13：PDF目录/内链、中文字体、分页和插图在独立阅读器验证；PDF未验收不关闭总任务。
- [ ] R14：键盘、焦点、缩放与可访问图片通过检查；Linux截图不代替Mac/Windows系统路径验证。

## 4. 受影响代码地图（只读锚点）

- 内容与网站：user-guide/src、user-guide/.vitepress/config.mjs、user-guide/package.json。
- 桌面入口：src/DesktopApp.tsx、electron/main.ts、electron/preload.ts、electron-builder.yml。
- 复用：src/utils/searchTextNormalization.ts、src/desktop/skeleton/packagedPage.ts、现有desktop runner。
- 验证：tests/e2e-desktop、.github/workflows/user-guide-pages.yml、electron-smoke.yml、check-changed与PR模板。

## 5. 不在首版范围

- 自动从代码推导并发布完整说明、云端CMS、文档热更新、交互教学写入用户项目。
- 切换文档框架、给根应用新增Vue/Markdown框架、所有语言/主题/系统全量截图、每次改动全套重拍。
- 推进未开放产品能力、真实材料演练或声称模拟模型证明真实ASR质量。
