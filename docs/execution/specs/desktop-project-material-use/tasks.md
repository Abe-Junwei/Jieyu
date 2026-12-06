---
title: 桌面项目素材使用实施与验收
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-06
source_of_truth: desktop-project-material-use-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# 桌面项目素材使用实施与验收

## 实施

- [ ] 补并确认 Pixso 关键帧，用 MCP 实读后写入设计的 UI 精稿对照，再开始桌面 UI。
- [ ] 从现行主线核对格式队列，写产品合同修订及正式格式 ADR；定义人工 DDL 合同、图片顺序和媒体资格字段。
- [ ] 构建含音轨 MP4、有声纯音频、无音轨视频及损坏文件的固定合成夹具。三平台探针验证打包解码、受控媒体协议与视频跳转。
- [ ] 媒体候选、类型判定、去重入库和错误状态。覆盖批次有一项失败、字节相同反复导入、取消、崩溃及未知结果。
- [ ] 资料行用此文件开稿、预选、取消和保存；同源两个稿重开独立，建稿确认前后均核对自动转写尚未启动。
- [ ] 稿件选源与更换，在预览、确认、撤销／重做和并发竞态落实已赋时保护；相同原件重连、无时间稿换源、另建稿分别验收。
- [ ] 接通视频画面与现有播放时钟、波形和音轨转写。验播放／暂停、跳段、循环、变速、切稿和无声视频反馈。
- [ ] 词条图片区从库选图、从本机入库并插入、逐张移除，重开验证图片可见及跨词条共用。
- [ ] 保存图片重排与单步撤销／重做。验证并发编辑拒绝覆盖、取消维持原顺序、重开和完整包装回顺序稳定。
- [ ] 按真实消费者收口使用位置及旧入口。确认项目回形针和通用关联消失，仍能定位稿件、词条和已有语段录音；引用阻断删除，最后一处移除后资料仍在。
- [ ] 同步项目包、JYT 相关闭包、日备份及恢复合同，故障验证保留原件；更新用户指南。完成 1440／960 px、100%／140%、中英明暗与键盘走读。

## 完成门槛

- [ ] 运行 `npm run typecheck`、`npm run check:changed`、`npm run check:architecture-guard`、`npm run check:desktop-selectors`、`npm run check:agent-evals:smoke`。
- [ ] 运行 `npx vitest run src/db/desktop/schema.test.ts src/db/desktop/operationContract.test.ts src/db/desktop/projectAssetImport.test.ts src/db/desktop/attachments.test.ts src/db/desktop/projectExchange.test.ts src/db/desktop/projectExchangePayload.test.ts src/db/desktop/dailyBackup.test.ts`，加本片媒体锁与排序专项。
- [ ] 运行 `npm run test:e2e:desktop-project -- --grep 'project material use|1d2 asset library UI|Dashboard browse'`，更新相关旧关联断言。中英文各做真实操作、保存、重开及使用位置定位；打包三平台核验有声视频。
- [ ] 运行 `npm run check:docs-governance`，记录结果、截图命令与格式冻结证据。既有资料开关继续自用观察。
