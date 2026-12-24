---
title: ADR 0203 - 提示等待与提示条时长
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-23
source_of_truth: decision-record
depends_on:
  - ./0116-page-notices-as-toasts-with-durable-carriers.md
  - ./0147-toast-design-follows-current-implementation.md
---

# ADR 0203：提示等待与提示条时长

2026-12-23。用户确认图标提示和公共提示条改用新的等待与停留规则。外观、队列、常驻入口和暂停计时保持不变。

## 决定

1. 图标提示首次悬停 700ms 后出现；500ms 内移到同一弹窗或独立面板的相邻图标则立即出现。键盘焦点立即出现。跨弹窗、跨独立面板时重新计算首次等待。这替换现行 400ms / 300ms 等待。
2. 提示条按可见文案的字素计数：`2500 + 60 × (字素数 − 1)`。普通提示夹在 2.5–6 秒；错误或带动作的提示夹在 4–6 秒。错误自动关闭。这替换 [ADR-0147](./0147-toast-design-follows-current-implementation.md) 第 4 条的默认 4 秒、调用方可覆盖毫秒、以及 error 默认持续。
3. 只有这些情况持续到状态结束：保存中、结果未知、界面过期、语音操作过程。调用方不再为普通提示传入毫秒；持续情况传 `0`。
4. 悬停、焦点进入通知区和窗口失焦暂停计时保留。[ADR-0147](./0147-toast-design-follows-current-implementation.md) 第 5 条和 [ADR-0116](./0116-page-notices-as-toasts-with-durable-carriers.md) 第 2 条保留：提示条只负责告知，动作必须有常驻入口。

## 影响

`IconTip`、`ToastContext` 与设计正文按时长规则更新。历史 ADR 正文不改写。无项目格式变化。
