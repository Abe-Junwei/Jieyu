---
title: ADR 0147 - 公共 Toast 设计以当前实现反向同步
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-11-29
source_of_truth: decision-record
depends_on:
  - ./0116-page-notices-as-toasts-with-durable-carriers.md
---

# ADR 0147：公共 Toast 设计以当前实现反向同步

## 背景

2026-11-29 用户明确说明公共提示条的代码后来已修改、设计稿未同步，要求不改代码，按代码对齐设计。此前治理把旧稿的紧凑尺寸和工作区定位误作现行目标。

## 决定

1. 本次以 `global-toast.css`、`ToastStack.tsx`、`ToastContext.tsx` 和 `useToastQueue.ts` 的当前实现反向同步 Pixso 与 DESIGN.md，不实施公共 Toast 代码修改。
2. 外观为 360–480px、最低 52px，内边距 12/12/12/16px、间距 12px，正文 15px/600/22px、单段自然换行。10px 实心色点；可选动作；所有状态都有 24px 关闭按钮，使用 CSS 的 × 字形。这是通用字号和图标规则的局部例外。
3. 整窗底部居中，距底 64px 加安全区，层级 240。最多 3 条、同 key 替换，success/info 优先被移除，必要时其他最早项也会被移除。替换 ADR-0116 第 4 条的位置与不挤掉需要处理项的约定。
4. 普通 info/success/warning 默认 4 秒，调用方可覆盖，0 表示持续；error 和语音过程状态默认持续。没有自动动作 8 秒或进行中延迟 300ms 的公共逻辑。这替换 ADR-0116 第 3 条的统一时长分类；悬停、焦点、窗口失焦暂停保留。
5. ADR-0116 的不用页顶横幅、动作有常驻入口和主题 token 决定保留。旧 ADR 是历史决策，不用其当时的“产品仍为彩色胶囊”描述判断当前实现。

## 影响

Pixso 保留主组件和既有实例引用，更新现行外观；设计规格撤下公共 Toast 的代码修复项。此次没有新增交互、修改队列行为或声明完整应用运行验收通过。
