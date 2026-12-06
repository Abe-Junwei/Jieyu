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

## 待确认

- [ ] 确认规格分支 rebase 时点，以包含 #732 的主线为基准，执行后检查资料回收规则及规格差异。
- [ ] 拍板换源锁的三个边界。把仅有未赋时段、可恢复的软删层／语段、仅撤销可恢复时间的期望分别写入验收，覆盖读回、直接写入口及恢复路径。见[验收矩阵](./design.md#25-换源锁验收矩阵待确认)。

- [ ] 确定同一录音其他版本的时长容差，覆盖等于与超过边界；0.5 秒仅是示例。
- [ ] 对照 #732 的现有主动永久清除，确认是否保留主动清除例外；自动清理验证 30 天及实际提醒后 7 天两道门槛。

## 实施

- [ ] 补并确认 Pixso 关键帧，用 MCP 实读后写入设计的 UI 精稿对照，再开始桌面 UI。
- [ ] 从现行主线核对格式队列，更新正式格式 ADR、人工 DDL 合同、转写源 `asset_id`、图片顺序及媒体资格字段。
- [ ] 用有声 MP4、纯音频、无音轨视频和损坏文件跑三平台媒体探针。第一批覆盖视频的入库资格、波形与自动转写音轨，保留格式失败和未知结果证据。
- [ ] 实现资料行开稿预选，同资料多稿与相同字节不同资料记录的真实写后重开。取消后正文、时间、资料使用和自动转写状态都可核对。
- [ ] 接通普通换源和同录音其他版本独立入口。覆盖确认／取消、同字节切换、普通换源锁、容差边界、播放音轨、前后资料历史与撤销恢复。
- [ ] 从稿件页添加和移除各类型附件；词条图片从库选或本机入库后插图，词条附件仅收非图。测试两处附件均按加入时间，图片可独立重排、撤销与重开读回。
- [ ] 逐条清除用途备注、追加限制与通用关联编辑。删除拆分／合并的 `DesktopAssetAllocationFields`、`projectAssetAllocation.ts` 及对应输入、回执、词典键和测试；回归实际语段录音。
- [ ] 核对使用位置编辑往返与按资料身份读回。换版本后旧资料留库，同时保留其他稿、附件与共享原件的使用和删除保护。
- [ ] 验证软删满 30 天与实际提醒满 7 天各自达到／尚未达到的组合、重开与未实际显示提醒。主动清除按确认后的例外口径验收。
- [ ] 同步 JYT 相关闭包、完整项目包、日备份、撤销持有及恢复。更新用户指南，覆盖 1440／960 px、100%／140%、中英明暗与键盘。
- [ ] **独立后续子批：** 视频同步画面开关默认关闭。开启态验证画面与音轨同步、播放／暂停、跳段、循环、变速和切稿；关闭态回归第一批音轨流程。

## 完成门槛

- [ ] 运行 `npm run typecheck`、`npm run check:changed`、`npm run check:architecture-guard`、`npm run check:desktop-selectors`、`npm run check:agent-evals:smoke`。
- [ ] 运行 `npx vitest run src/db/desktop/schema.test.ts src/db/desktop/operationContract.test.ts src/db/desktop/projectAssetImport.test.ts src/db/desktop/attachments.test.ts src/db/desktop/projectExchange.test.ts src/db/desktop/projectExchangePayload.test.ts src/db/desktop/dailyBackup.test.ts`，加本片媒体锁与排序专项。
- [ ] 运行 `npm run test:e2e:desktop-project -- --grep 'project material use|1d2 asset library UI|Dashboard browse'`，更新相关旧关联断言。中英文各做真实操作、保存、重开及使用位置定位；打包三平台核验有声视频。
- [ ] 运行 `npm run check:docs-governance`，记录结果、截图命令与格式冻结证据。既有资料开关继续自用观察。
