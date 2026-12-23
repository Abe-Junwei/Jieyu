---
title: ADR 0206 - 命名预设与历史前缀的项目格式
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-23
source_of_truth: decision-record
depends_on:
  - ./0154-workspace-foundation-format-and-coordination.md
  - ./0205-desktop-file-naming.md
---

# ADR 0206 · 项目命名预设

依照 [ADR-0154](0154-workspace-foundation-format-and-coordination.md) 和 [ADR-0205](0205-desktop-file-naming.md)，本次新增项目级预设与前缀归属。开发格式从 53 递增至 54，基线为 d26d26de3。首发前另行冻结。旧库、旧包及同版结构漂移须拒绝，保留原字节，不原地迁移。真实试用资料的跨版迁移仍需独立决定。

## 持久化边界

单项目库以 naming_presets.id 标识预设。规范名称键、当前前缀全项目唯一，含停用预设。每个实际用过的前缀由 naming_prefixes.prefix 唯一标识，外键指向归属预设。保留该前缀曾用的最大序号。历史归属不可清除、转让或降低，当前前缀也不得占用他人的历史前缀。手动命名和复用不写此表。

在同一个导入事务内先写实际用过的前缀，再更新预设的最高使用值、历史归属数、下一序号和修订。前缀从未使用时可释放。预设没有实际使用记录才可删除。手动调号、撤销和重做不得让下一序号低于最高使用值加一。仅实际使用 999999999 后可写内部耗尽值 1000000000。开库、打包及安装核对最大值、历史条数、名称及前缀规范。此检查能发现单项缺损，不提供对同步篡改全部一致性字段的认证。

## 交换与恢复

普通整库、全稿、单稿和两类视频交换保留空表，不传预设和实际前缀。完整备份按外键先恢复预设，再恢复前缀。格式 54 要求 data/project.json 明示 purpose 和 selection，后者与清单一致。仅未选稿的完整 JYM 可标为备份。缺表、类型错误、归属冲突、虚假耗尽、下限或计数不符及普通包混入私有预设均须在安装目标前拒绝。选稿不携带局部预设，项目合并与规则导入另议。

## 结构和验证

两表均使用 STRICT、WITHOUT ROWID。实测仅限制业务主键的 INSERT 和 UPDATE 时，指定旧归属行 rowid 的 REPLACE 仍可能删除原归属。取消隐式行键后，此写法和直接替换键、转让、降低下限、删除归属均被拒绝。

开发格式 54 含 71 表、655 列、62 个显式索引、78 个触发器。结构摘要为 5da65d0538d5ffa33d11591204fb54c3091dfe742e85cc7703d22f38f0ed9862。[逐版读写矩阵](../../scripts/check-fieldwork-formats.sh)以 53 的真实归档及新代码分别创建合成项目，核对异版拒绝、伪造头拒绝及原字节保护。[预设格式测试](../../src/db/desktop/namingPresetSchema.test.ts)核对归属、停用、耗尽、普通交换与备份隔离、损坏包拒绝及重开。[恢复测试](../../tests/format-preflight/current51.test.ts)另验日备份与独立恢复。
