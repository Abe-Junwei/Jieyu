---
title: ADR 0156 - 新项目创建发布、崩溃恢复与未知结果
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-05
source_of_truth: decision-record
depends_on:
  - ./0155-dashboard-creation-format.md
  - ./0129-edit-receipts-and-undo-guard.md
---

# ADR 0156：1d-1创建发布与中断恢复

> 当前修订：[ADR-0157](./0157-creation-failure-abandonment-and-record-retention.md)替代发布明确失败、未知放弃／记录清理及生产执行位置合同；初版ENOTSUP注入过早，不能据初版22项通过认为真实link失败恢复已验证。

本篇锁定1d-1的创建恢复协议，依据[可重复实验](../../scripts/experiments/desktop-1d1-creation-publication.mjs)，不表示Electron创建入口已接通。只使用新建临时合成目录、候选37 DDL和Node内置SQLite，不读真实项目；不修改当前36 schema／冻结记录。项目库格式仍按ADR-0155，本篇不新增项目表。

## 1. Research与现有缺口

采用[SQLite原子提交](https://www.sqlite.org/atomiccommit.html)、既有SIGKILL harness和[Node fs](https://nodejs.org/docs/latest-v24.x/api/fs.html)的排他创建／硬链接／fsync，不添加依赖或通用任务框架。SQLite事务只涵盖库内，不能把目录／硬链接一起回滚；先发布完整文件，结果不明先查身份，不按异常直接删除。
当前startTextProject只在内存Map去重、打开空库再补身份，不足以跨进程恢复。openProject临时库link到正式名后unlink临时名，崩溃可留下nlink=2，而普通打开拒绝多硬链接；必须在受控创建恢复中先核同inode再清本次别名，不能全局放宽打开检查。
既有项目锁是mtime租约，不能证明创建者已死；本协议的同机创建／恢复另以SQLite连接的BEGIN IMMEDIATE互斥，进程死后由OS释放，不靠10秒过期。它不代替项目写锁，也不保证网络文件系统或恶意同机进程安全。

## 2. 本机身份和边界

宿主私有位置为userData/preferences/project-creations/：coordinator.sqlite只作创建协调锁，<operationId>.json保存schemaVersion=1、operationId、项目ID、规范化请求digest、已授权的实际目标、目录dev/ino身份、publicationAttempted／published／cancelled事实。绝对路径只在本机记录，不进项目库、交换包或默认诊断；私有目录／文件权限分别0700／0600。
宿主由真实请求计算digest，包含目标位置、名称及对象／工作语言等完整创建载荷，不能信任renderer传入hash；同operationId换载荷即冲突。宿主生成的项目ID先持久保存，重试沿用；取消后保留取消事实，同号不能自动重试。不是在最近项目列表里塞操作日志；最近项写失败不撤销已创建项目。
coordinator在本机userData内初始化后，创建／查询／恢复／取消都先取得同一BEGIN IMMEDIATE锁，持有到文件动作结束；忙立即返回“创建者活动、结果待确认”，不重建、不取消。一次只处理一个创建的取舍在实验代码标注；业务数据仍在项目库的一次事务提交。宿主JSON以私有临时文件flush后替换，不把JSON阶段当项目数据提交证据。
目录授权及canonical父目录／名称验证仍由宿主负责；本机记录不是跨重启静默授予任意路径的权限。恢复须重新核授权、真实父路径和目录身份；搬动、替换、符号链接、缺少本机身份时保留原物、显式重定位或恢复处理，不扫描磁盘认领未知目录。

## 3. 发布步骤

1. 获创建协调锁，排他登记本次请求及项目ID；用户取消原生选择器发生在此之前，不建目录／项目。
2. mkdir排他保留准确新目标，存在即拒绝，包括空目录；不自动换“名称2”，不改写／接管别人的目录。同步父目录。
3. 写入仅本次的临时.jieyu-creation.json标记（操作／项目／摘要），再持久记录目录dev/ino。mkdir与所有权登记之间无法做到一个原子操作；此窗崩溃保留未知残留，绝不凭同路径自动认领／删除。
4. 在同目录私有.<operationId>.project.sqlite.tmp初始化精确schema；一次事务写项目、最小语言登记、两组语言关联及projectCreate回执。回执和项目同成同败，关闭后核读回并同步文件／目录；该暂存提交不等于已正式发布。
5. 持久写入publicationAttempted，执行linkSync(私有库,project.sqlite)，成功后同步目录；排他硬链接不覆盖已有文件，不退化为普通copy或可覆盖rename。不支持硬链接／目录同步时保留暂存及原因，不能声称已发布。
6. unlink本次私有别名、同步目录；持久记published，再删除本次创建标记并同步目录，才交给正常打开流程／返回结果。正式库和暂存若共用inode，只在精确证明nlink=2且另一名字正是本次私有名时修复；nlink>2、异inode、symlink均拒绝。

正常项目不留下创建标记或暂存库；本机操作记录保留用于回执查明。项目包不收创建标记、宿主JSON或协调库；遇到标记的打开入口先进入恢复准入，不沿现open自动初始化。只清本次证明持有的文件，目录用rmdir而非递归删除；任何无关条目出现就保留并提示。

## 4. 磁盘事实决定状态

查询在协调锁内核本机记录／授权、目录身份及标记；库的application_id、版本、全schema签名、quick_check、foreign_key_check和项目ID／回执digest须匹配。疑似hot journal时先复制库及日志到私有检查目录，在副本回放和检查，不能为“看看是否有效”先写原件。整个恢复提交仍须项目写锁及再次核对，不用预检取代执行保护。

| 中断点／事实 | 查询结果 | 后续 |
| --- | --- | --- |
| 意图已持久化，尚未保留目标 | not-submitted | 同号同载荷可继续，沿用项目ID |
| mkdir后，或标记已写但目录身份未持久 | unknown | 保留残留，不自动认领／删除 |
| 所有权已确认，schema初始化后或数据事务中被杀 | incomplete | 核已回滚、无回执／未发布；显式同号恢复可重建本次暂存，或取消清本次文件 |
| 项目和回执已提交私有库，尚无发布尝试 | staged | 同号继续发布原结果；不当作空库重建，不按取消删除已提交暂存 |
| 发布尝试已记录，正式文件不在 | unknown | 不凭缺文件说“没提交”；保留暂存和记录，不自动再发／另建 |
| 已link、未unlink；正式库回执匹配且仅两条本次别名 | committed，待别名收尾 | 先清本次别名，再恢复正常打开；项目和回执不重写 |
| 已unlink、宿主记录未更新，或标记删除前后响应丢失 | committed | 由正式库回执找回结果、补宿主收尾；仍返回原项目ID |
| 创建者活动、宿主记录坏／未知、库回执不匹配、目录被换、额外链接 | unknown／busy或冲突 | 不删、不造新号、保留输入与恢复说明；明确冲突不能冒充未提交 |
| 显式取消已被证明未发布、未提交的私有准备 | cancelled | 留取消事实，同号不自动再建；移除最近项也不删除项目 |

publishAttempted／published或已知目录身份存在时，正式文件／整个目录消失都不能推成not-submitted。已发布项目后续名称等可变，匹配的是项目身份与原回执，不用当前名称等于初始名称作为条件。响应查明不会自动导航离开用户当前项目；UI沿session/requestEpoch守卫接入。

## 5. 实验结果与可复验范围

命令：`node --test scripts/experiments/desktop-1d1-creation-publication.mjs`。实验直接使用ADR-0155候选完整schema，构造真实文件和SQLite事务，复用killWhenReady杀死写入子进程，并在另一个新进程按磁盘记录恢复；不从被杀进程继承去重Map。
2026-12-03本机darwin/arm64：22项通过，其中12个不同边界真实SIGKILL，覆盖意图／mkdir／标记／所有权／schema／活跃事务／私有提交／发布尝试／link／unlink／宿主记录及标记删除的关键状态（以脚本实际参数清单为准）。活跃事务验证了hot-journal魔数并在副本恢复，响应丢失／重复提交验证原项目ID与正式库字节不变；同号换载荷、空目录／外来文件竞争、取消保留未知条目、额外链接、符号链接替换、坏回执／坏记录和发布后丢文件均拒绝破坏性处理。
不支持硬链接的拒绝是注入ENOTSUP，不声称实际换到不支持的磁盘；SIGKILL不等于断电。未验证Windows／Linux、网络或可移动卷、真实ENOSPC／设备断开、恶意目录交换竞态。目录fsync在本机可用，其他平台须验证原语和失败保留行为，不能以普通复制兜底。主进程授权／项目锁／启动恢复UI尚未接入，实验不替代Electron实际流程。
实施时把实验合同接入src/desktop/skeleton/projectCreation、注册宿主入口和项目回执，补真实调用的进程退出／权限／空间故障测试；由生产测试接替后删除实验及专用夹具。创建实验完成不勾1c退出、F1产品交付或D01/D02销账。


## Windows原语实施适配（2026-12-05）

复用既有RecentProjectsStore对Windows目录同步的处理边界，并核[libuv Windows fsync实现](https://github.com/libuv/libuv/blob/v1.x/src/win/fs.c)与[Microsoft FlushFileBuffers](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers)：文件句柄必须有写权限。创建协议的普通文件在Windows用r+打开后fsync并finally关闭，不吞磁盘／权限／空间错误；POSIX继续原来的r句柄。

Node没有在这里提供受支持的Windows目录刷盘保证，Windows目录不调用fsync；文件内容刷盘、协调锁、排他hardlink／rename发布、持久回执及进程中断后的身份查证保持。该边界不提供整机掉电／内核崩溃的目录持久性保证，实验原本也只验证SIGKILL。目录不是普通文件错误的兜底：lstat失败、符号链接及普通文件fsync失败仍暴露，不把它们当同步成功。模拟Windows句柄限制＋真实文件I/O、内容不变和EIO传播回归已通过；实际三平台创建以PR #717矩阵为准。
