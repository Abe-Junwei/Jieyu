---
title: 桌面项目正字法管理的 ISO 标准与行业设计调研
doc_type: execution-plan
status: draft
owner: repo
last_reviewed: 2026-12-13
source_of_truth: execution-plan
---

# 桌面项目正字法管理的 ISO 标准与行业设计调研

本页保留研究依据和讨论时的候选做法。首期取舍以[合并后的范围审查](../specs/desktop-fieldwork-metadata-model/requirements.md#范围审查)为准。

## 1. ISO 各管什么

在 [ISO 书写与转写目录](https://www.iso.org/ics/01.140.10/x/)及下列标准的公开范围内，未找到能唯一标识任意社区正字法并完整定义其字符、拼写、输入、排序与转换的通用 ISO 代码。以下区分官方范围和解语的设计建议。核查依据为公开摘要及注册表，未做付费全文逐条合规认证。

| 问题 | 一手依据与范围 | 解语建议 |
| --- | --- | --- |
| 哪种语言或变体 | [ISO 639:2023](https://www.iso.org/standard/74575.html)规定语言和语言组的编码原则。[ISO 21636-3:2024](https://www.iso.org/standard/84966.html)给出识别、描述语言变体的框架应用 | 项目节点保留稳定身份，外部语言代码单列。方言归属、学术谱系和书写方案分别维护 |
| 使用哪种文字 | [ISO 15924:2022，含 2025 年修正案 1](https://www.iso.org/standard/81905.html)标识文字名称。[注册表](https://www.unicode.org/iso15924/iso15924-codes.html)中藏文为 `Tibt`，拉丁文为 `Latn` | 文字代码用于选择、检索和交换。两套同为拉丁字母的地方拼写方案可共存，不能按语言和文字代码自动合并 |
| 采用哪套转换体系 | [ISO 24229:2022](https://www.iso.org/standard/78143.html)规定如何为书面语言转换体系建立代码，覆盖转写和罗马化。[ISO 7098:2015](https://www.iso.org/standard/61420.html)针对现代汉语普通话罗马化，[ISO 843:1997](https://www.iso.org/standard/5215.html)针对希腊字符到拉丁字符的转换 | 转换桥单列源方案、目标方案、方向、规则版本及依据。有已注册代码才填，标准号和项目自编标识分别保存。不能从代码推出可执行规则或无损可逆性 |
| 按何顺序比较字符串 | [ISO/IEC 14651:2025](https://www.iso.org/standard/87359.html)给出比较方法和可按文字、语言调整的通用排序模板 | 将排序配置与原文、检索等价规则分开。用研究者给定的样例词表核实多字符、附加符号和声调的实际次序 |

以藏文资料为例，目标为拉丁文时，`Tibt` 和 `Latn` 只能说明两端文字。转写与按实际读音记录可以产生不同文本。建议为两套目标方案保留不同身份，实际采用的转换方法另行记录。仅靠两端文字无法决定该用哪套规则。

## 从文本标签到可执行方案

同一段藏语可以用藏文书写、用扩展威利转写，也可以用 IPA 记音。外部标签回答文本采用什么表示，项目还要知道采用哪版规则、谁在用以及能否安全转换。下表是对解语的设计建议，不构成标准符合性声明。

| 实际需要 | 一手依据 | 解语的处理建议 |
| --- | --- | --- |
| 标记语言、文字、地区和变体 | [BCP 47 / RFC 5646](https://www.rfc-editor.org/rfc/rfc5646)、[IANA 注册表](https://www.iana.org/assignments/language-subtag-registry/language-subtag-registry) | 验证注册子标签、组合和前缀建议，保留私用标签的项目解释。ISO 639-3 字段与对外语言标签分开，例如藏语代码 bod 与标签 bo。两套本地拼写法可以同为 bo-Latn，不能据此自动合并 |
| 区分音标、拼音和转换来源 | IANA 的 [fonipa](https://www.iana.org/assignments/lang-subtags-templates/fonipa.txt) 和 [pinyin](https://www.iana.org/assignments/lang-subtags-templates/pinyin.txt)，[RFC 6497](https://www.rfc-editor.org/rfc/rfc6497)，[CLDR 转换标识登记](https://github.com/unicode-org/cldr/blob/main/common/bcp47/transform.xml) | IPA 用 fonipa 变体，例如 bo-fonipa。bo-Latn-pinyin 指藏语拼音。扩展威利 EWTS 登记在 t 扩展的 m0 机制下。只有已知来源与转换方法时才标记，不能仅看到拉丁字符就推断转换过程 |
| 描述语言变体 | [ISO/TR 21636-2](https://www.iso.org/standard/76448.html)、[ISO 21636-3](https://www.iso.org/standard/84966.html) | 项目语言树表达研究者组织方式。外部分类、正字法和实际材料语言分别引用，不能用文字系统判定方言归属 |
| 维护字符表 | [UTS #35 Exemplars](https://unicode.org/reports/tr35/tr35-general.html#Exemplars)、[CLDF segments](https://github.com/cldf/segments) | 沿用主要、辅助、数字、标点、索引五组。示例集不能直接当作禁止输入其他字符的白名单。研究者可另列多字符书写单位及示例映射。元音、声调等分类是可选研究信息 |
| 编辑、检索与规范化 | [UAX #29](https://www.unicode.org/reports/tr29/)、[UAX #15](https://www.unicode.org/reports/tr15/) | 编辑边界以扩展字素簇为基础。原文与检索键分开。用预组 é 和 e 加 U+0301 验证规范等价。用 IPA 的 pʰ 与 ph 验证兼容规范化可能消除送气符号与普通字母的差别。搜索命中须映回原文偏移 |
| 排序与索引 | [UTS #10](https://www.unicode.org/reports/tr10/)、[CLDR 排序](https://unicode.org/reports/tr35/tr35-collation.html)、[FieldWorks 排序实例](https://software.sil.org/fieldworks/wp-content/uploads/sites/38/2019/09/FieldWorks-Sorting-With-ICU-Rules.pdf) | 排序可以将多个字符视为一个单位。用 ch 排在所有 c 开头的词之后、d 之前的样例验证定制排序。排序相等不能单独用作词条去重依据 |
| 渲染和输入 | [W3C 字符串语言和方向](https://www.w3.org/TR/string-meta/)、[LDML 键盘](https://unicode.org/reports/tr35/tr35-keyboards.html)、[FieldWorks 共享边界](https://software.sil.org/fieldworks/help/using-sendreceive/) | 项目可共享字符、候选字体及键盘说明。实际安装与个人选择由本机处理。区分键盘提示和可执行布局。混排、缺字体、组合输入和撤销分别验收 |
| 转换和逆转换 | [ICU Transforms](https://unicode-org.github.io/icu/userguide/transforms/general/) | 保存有向源、目标、规则版本和例句。多对一映射显式标损失。逆向规则独立测试，不能从可逆标记推导无损。规则更新后不自动重写材料 |

## 与现有实现的差距

- **共享定义与绑定。** [桌面 schema](../../../src/db/desktop/schema.ts) 的 orthographies.language_id 必填，project_languages、manuscript_languages、layer_languages 都通过正字法与语言组合外键约束绑定。建议保留项目级方案 ID，另设语言与方案的适用关系，让三处引用校验有效关系。共享的是方案定义，含语言的标签由具体绑定生成。继承变化先预览受影响的引用，不能只删外键。共享 IPA 后，两个语言使用同一对源、目标方案也可能需要不同转换规则，须按语言上下文消歧。
- **旧版复用。** [管理器](../../../src/pages/OrthographyManagerPage.tsx) 可保存示例字符、输入提示、规范化和排序配置。[创建器](../../../src/hooks/orthography/useOrthographyPicker.ts) 支持复制派生。[项目字符变体](../../../src/services/projectCharacterVariantStore.ts) 与[标注检索](../../../src/pages/annotation/annotationCharacterVariants.ts) 现为项目级折叠。新方案应分别验证配置读回与真实输入、检索和排序效果，旧版配置可保存不足以证明功能已经生效。
- **转换能力。** [旧规则执行器](../../../src/utils/orthographyBridges.ts) 实现表映射、规范化与部分规则替换，不能称为完整 ICU。先沿用[转换桥的样例校验](../../../src/components/OrthographyBridgeManager.tsx)，将规则方言和版本写清楚。未支持的规则应报告，不静默改用另一种语义。
- **交换与验收。** [既有互操作合同](../../architecture/provider-neutral-orthography-interop-contract.md) 允许外部格式降级。内部包要覆盖语言、方案、适用关系和必要转换依赖。测试两个语言共享 IPA、同语言两套同标签方案、父节点停用后已有引用受保护、规则变化后原文不变、单稿交换与项目恢复重开。外部格式只剩标签时保留歧义，要求显式匹配。

本次为标准调研及源码对照。没有实测语言数据包、系统输入法、排序引擎或跨应用往返。设计建议尚未改变项目规格与排期。

## 产品对照：研究者如何编写、检查和应用转换

以下依据产品手册和维护者公开代码，未安装实测。专用转换器仅证明特定转换可用，不能据此推断提供通用规则编辑器。

| 产品 | 已核实的工作流 | 对解语的启发 |
| --- | --- | --- |
| [NRC g2p / Studio](https://github.com/NRC-ILT/g2p#studio) | Studio 可建自定义映射表并导出 CSV。[映射格式和引擎](https://github.com/NRC-ILT/g2p#readme)支持输入、输出、前后文及输入输出位置对应，起初用于社区正字法与 IPA 的转换 | 普通规则提供四列和批量导入。用 sh→ʃ、一个符号展开为多个字符、删除及组合符号验证位置映射。按语言范围分段执行，禁止跨边界吃掉相邻语言字符 |
| [SIL FLExTrans 用户手册 §4.8–4.9](https://software.sil.org/downloads/r/flextrans/resources/UserDoc.htm) | Text In / Out Rules 用于翻译流程的输入输出处理。逐行设普通替换或正则，调整顺序、选择测试规则，上一行输出进入下一行 | 将顺序替换与字符表单次映射分开。用 a→b、b→c 测试输入 a，前者得 c，单次映射得 b。预览中显示每一步 |
| [SIL FieldWorks / FLEx](https://software.sil.org/fieldworks/features/orientation-to-fieldworks/lexicon/bulk-edit/) 与 [SIL Converters](https://software.sil.org/silconverters/) | 词典 Bulk Edit 支持筛选、预览、取消勾选和执行。Process 可调用转换器。SIL Converters 也支持文档文字转换 | 将规则试验与真实材料提交分开。确认时核对规则版本、原文与目标版本。排除项留清单，选中项一起提交 |
| [Lexurgy Sound Changer](https://www.lexurgy.com/sc) 与[示例](https://www.lexurgy.com/sc/docs/howto) | 音变工具可追踪中间变化、从指定规则开始，适合定位顺序问题 | 高级调试展示导致错误的第一条规则，不直接套用音变语法 |
| [Aksharamukha](https://github.com/virtualvinodh/aksharamukha) 和[在线转换页](https://aksharamukha.appspot.com/converter/) | 为南亚等文字提供预设转换和文字相关选项 | 使用已有方案时默认呈现来源、目标、选项和结果，另开规则编辑 |
| [OpenCC](https://github.com/BYVoid/OpenCC)、[配置示例](https://github.com/BYVoid/OpenCC/blob/master/data/config/s2twp.json) | 中文简繁、地区词汇及字词级词典组合转换 | 词组优先与单字回退分别验证，不能把地区词汇替换当纯字形变化 |
| [BDRC EWTS Converter](https://github.com/buda-base/ewts-converter) | Unicode 藏文与扩展威利的双向转换库 | 用公开方案校对藏文往返样例。字母转写不能单独推导地方语音 |

建议把旧版[转换桥编辑器](../../../src/components/OrthographyBridgeManager.tsx)中的样例、方向和状态保留。普通表格和高级规则可以按步骤组合，只有能无损表达的规则允许切换成表格。人工确认后生成独立新层，记录当次来源与规则版本，不持续同步。以上交互取舍仍待用户确认。
