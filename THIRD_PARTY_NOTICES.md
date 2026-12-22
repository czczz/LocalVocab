# 第三方内容声明 / Third-party notices

## Word Atlas CEFR 参考词表

**Word Atlas contributors — CC BY 4.0**

作品：词光 / Word Atlas。项目维护者：designfuchen。署名依照上游要求为 Word Atlas contributors。

- 项目：https://github.com/designfuchen/word-atlas
- 许可：Creative Commons Attribution 4.0 International，https://creativecommons.org/licenses/by/4.0/
- 许可法律文本：https://creativecommons.org/licenses/by/4.0/legalcode
- 固定来源提交：0f1bae41fe5428f0f44781e60282525407b5ae46
- 源数据：https://github.com/designfuchen/word-atlas/blob/0f1bae41fe5428f0f44781e60282525407b5ae46/data/word-atlas.json
- 实际下载地址：https://cdn.jsdelivr.net/gh/designfuchen/word-atlas@0f1bae41fe5428f0f44781e60282525407b5ae46/data/word-atlas.json
- 内容授权：https://github.com/designfuchen/word-atlas/blob/0f1bae41fe5428f0f44781e60282525407b5ae46/CONTENT_LICENSE.md
- 字段文档：https://github.com/designfuchen/word-atlas/blob/0f1bae41fe5428f0f44781e60282525407b5ae46/docs/dataset.md
- 获取日期：2026-11-14
- 源数据 UTF-8 SHA-256：`e4e3410809047711cd2a25fccafcebb46124ce1eeb98829dc12de0335de71234`

CC BY 4.0 允许复制、改编和商业使用，须保留署名、许可链接并注明修改；完整条件以许可法律文本为准。上游内容授权明确覆盖 data/ 下词库及其分级；源代码的 MIT 许可不是此数据的许可依据。

### 修改说明

cefr-data.js 仅提取 w（词头）与 cefr（等级），词头去除首尾空白、转换为小写、排序，转为 globalThis.PV_CEFR 对象。未复制释义、例句、音频或插画。未推断、补全或修改等级，未通过词长、词频或词形规则生成等级。

源数据 7298 条，输出 7298 个唯一词头。缺失词头或不属于 A1–C2 的等级跳过 0 条；相同词头相同等级合并；冲突等级词头排除 0 个。未收录词应留空，不赋予默认等级。

| 等级 | 词头数 |
| --- | ---: |
| A1 | 785 |
| A2 | 1039 |
| B1 | 1465 |
| B2 | 2127 |
| C1 | 1608 |
| C2 | 274 |

### 内容来源与局限

上游字段文档将 cefr 定义为“估计难度”。内容由 AI 模型生成，经过自动校验，未逐条人工审校，可能存在错误，仅作学习参考。这不是 CEFR 制定机构、考试机构或词典的官方认证或授权分级，不表示任何机构或上游作者为本扩展背书。

上游说明：The material above is offered under CC BY 4.0, to the extent of the rights the maintainers can grant. 上游仅在其可授予的权利范围内提供授权。内容按现状提供，不作准确性担保；不主张对单个英文单词或通用词表本身拥有专有权。Word Atlas 不是官方 IELTS 词表，与 IELTS 考试主办方无关。
