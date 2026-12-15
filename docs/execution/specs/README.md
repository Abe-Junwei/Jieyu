---
title: execution/specs 文档索引
doc_type: execution-specs-index
status: active
owner: repo
last_reviewed: 2026-12-15
source_of_truth: execution-specs-index
---

# execution/specs

每个 feature-slug 子目录承载一个**中等及以上复杂度任务**的 Spec-Driven Development 三件套：

```
docs/execution/specs/
├── _template/               # 三件套模板（不要直接改名提交）
│   ├── requirements.md      # ≤ 60 行：What & Why & 受影响代码地图
│   ├── design.md            # ≤ 100 行：How & 落位 + trade-off + ADR 引用
│   └── tasks.md             # ≤ 60 行：可勾选 todo + 验证方式
└── <feature-slug>/          # 实际 feature 目录，由作者复制 _template/ 后改名
    ├── requirements.md
    ├── design.md
    └── tasks.md
```

## 触发条件（与 [copilot-instructions.md](../../../copilot-instructions.md) §5.2.1 一致）

跨模块新功能、重大架构调整、持久化格式或迁移、复杂交互使用三件套。单一文件类型和数量不决定立项。按上方 §5.2.1 判断，桌面 UI 仍需相应设计证据。

## 与 [docs/execution/plans/](../plans/) 的关系

- `plans/`：宏观规划、多 milestone 路线图。
- `specs/`：per-feature 三件套，颗粒度细到具体落位文件与验证命令。
- 一份 plan 可分解为多份 spec。
- 切片落地后删除该 spec 目录。git 历史保留原文。未完成的规格留在本目录。
