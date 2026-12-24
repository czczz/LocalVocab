# 词映 · LocalVocab

免账号的视频语言学习扩展。面向桌面 Chrome / Edge（Chromium 111+），原生 JavaScript，解压后即可加载，不需要安装 Node 或运行服务器。

## 安装

1. 将压缩包解压到固定目录。
2. Chrome 打开 `chrome://extensions`，Edge 打开 `edge://extensions`。
3. 开启右上角「开发者模式」。
4. 点击「加载已解压的扩展程序」，选择包含 manifest.json 的文件夹。
5. 已经打开的视频页面需要刷新一次。打开 YouTube / Netflix / Prime Video 的视频，并开启平台字幕。
6. 右侧出现 PV 学习工具栏；点击「⚙」设置原文语言和译文语言，点击「词库」进入学习中心。扩展工具栏图标也可以打开学习中心。

插件本身不注册、不登录、不收费，也不限制收藏数量。Netflix、Prime Video 等视频网站自身的订阅和播放权限仍由视频网站管理。

## 已实现

- 播放器内双语字幕：YouTube 字幕轨道、JSON3、原生 textTracks、SRT / VTT / TTML；Netflix / Prime Video 页面字幕适配；平台轨道不能读取时回退到网页可见字幕。
- 原文字幕分词点击查词、多词选择、发音、近义词、上下文收藏；已收藏词和本地短语表高亮。
- 长句跨多个字幕条时自动拼接成完整原句，保存到单词卡片和词库；词库中可直接编辑或补充每条词条的原句。还可开启「AI 智能断句」，由当前 DeepSeek / OpenAI 兼容接口从前后字幕中语义提取包含目标词的完整句子。
- 独立的「翻译设置」页面：支持 Google 免费接口、DeepSeek API、OpenAI 兼容 API、Microsoft Translator、DeepL API 和 LibreTranslate，可查看每个接口的地址、认证方式和请求格式；API Key 单独保存在本机扩展存储中，不会进入词库或 JSON 备份。
- 可选的 GitHub 同步（默认关闭）：使用自己的私有仓库和细粒度 Token，在不同设备之间同步词库、原句、进度和偏好设置；不需要 GitHub 密码，Token 和翻译 API Key 不会同步；关闭后只保存在本机。
- 跟读句末暂停、难词/短语条件暂停、收藏回放、收藏词自动慢放及恢复原速、快捷键、字幕样式、影院显示和隐藏 Prime X-Ray。
- 学习工具条支持拖动，并记住上次位置；单词卡片跟随工具条，底部空间不足时翻到上方，并限制在可视区域边缘内，避免溢出。
- 工具条「⚙」或学习中心均可调节单词卡片背景透明度（0–100%），设置自动记忆，不改变字幕和文字透明度。
- 本地词库搜索、难词、标签、释义/词汇等级/类别维护、视频时间点链接；按来源视频统计词条数量并筛选，一键复制整个词库或单个视频的所有单词，以英文逗号分隔。
- 五档 SRS 评分、每日新词限制、每轮复习数量限制；Again 一分钟后重新到期，其他等级按间隔和难度排期，Learned 暂停排期。
- 选择题、原句填空、字母重组、配对、听写、记忆卡片；练习范围筛选。
- 学习目标、连续天数、12 周活动热力图、词汇与学习徽章。
- CSV 词库导出（可在 Anki 中映射列导入）、JSON 完整备份和合并恢复。

## 使用方法

「我的词库」的「按视频统计」显示每个来源视频的词条数量，点击视频可筛选下方词条，点击「全部来源」恢复。顶部「复制全部单词」始终复制整个词库，不受搜索、难词或视频筛选影响；每个视频旁的「复制单词」仅复制该视频的全部词条。复制结果只包含单词或短语，去除重复文本，以英文逗号和空格分隔，例如 `hello, world, take off`。新收藏会保存视频标题；旧词条按已有链接归类，缺少来源的显示为「未关联视频」。每个来源视频旁的「改名」可自定义显示名称，输入后点击「保存」（或按 Enter），也可取消或按 Escape 放弃。自定义名称会保存在本地，刷新后保留，同一视频之后新增的词条也沿用该名称；JSON 备份包含这些名称。

在视频里点击原文单词，查看释义后点击保存。保存时保留原句、来源网址和视频秒数；如果一句话跨多个相邻的短字幕条，保存前会自动拼接这些字幕片段（遇到句末标点、长停顿，或达到约 240 字符/16 秒时停止；本身已经超过 140 字符或 7 秒的字幕片段不会再继续扩展，避免把多句自动字幕拼成段落），单词卡片会显示拼接后的原句。保存成功后自动播放，卡片保持打开，字幕继续跟随进度。开启「保存后回放」时从单词附近回放后继续播放，关闭时从当前位置继续播放。选中多个词可查询短语。词库为空时，游戏和复习会提示先收藏词汇。

保存后如果发现自动拼接的原句仍不完整，可在「我的词库」每条词条的原句文本框中直接修改或补充；离开输入框即自动保存，清空输入框可移除原句。修改后的原句会用于搜索、复习、填空和导出备份。

更智能的原句提取：在「翻译设置」中开启「AI 智能断句」后，如果当前翻译后端是 DeepSeek 或 OpenAI 兼容接口，扩展会在查询单词时额外发送一次 LLM 请求，让模型根据点击位置附近的前后字幕提取包含目标词的单个完整句子（可补充标点，但不翻译）。这会增加少量 API 调用和费用；关闭、使用非 LLM 翻译后端或 AI 请求失败时，自动退回本地规则拼接。附近字幕的原句会发送给当前 LLM 服务。

拖动学习工具条可调整位置，下次打开时会恢复所记住的位置。单词卡片会跟随工具条移动；底部空间不够时显示在工具条上方，并通过边缘限制防止卡片溢出可视区域。

在工具条「⚙」或学习中心的「字幕与显示」中，可将「单词卡片背景透明度」设为 0–100%，设置会自动记忆。0% 为背景不透明，100% 为背景全透明；只调整卡片背景，不改变字幕和文字透明度。

学习中心左侧有独立的「翻译设置」菜单，可以在里面选择当前翻译后端、保存各接口的 API Key，并查看接口地址、认证方式、请求格式和费用说明。保存后重新加载视频页面，字幕逐句翻译和查词会使用所选接口。

| 翻译后端 | 接口地址 | 认证 / 说明 |
| --- | --- | --- |
| Google 免费接口 | `GET https://translate.googleapis.com/translate_a/single` | 无需 Key；公开接口，无可用性保证 |
| DeepSeek API | `POST https://api.deepseek.com/chat/completions` | `Authorization: Bearer <API Key>`；使用 `deepseek-flash` 非思考模式，按 token 计费 |
| OpenAI 兼容 API | 默认 `POST https://api.openai.com/v1/chat/completions` | `Authorization: Bearer <API Key>`（可选）；可自定义接口地址和模型名 |
| Microsoft Translator | `POST https://api.cognitive.microsofttranslator.com/translate?api-version=3.0` | `Ocp-Apim-Subscription-Key`，可填写 Azure 区域；按计费字符收费 |
| DeepL API | `POST https://api.deepl.com/v2/translate` | `Authorization: DeepL-Auth-Key <API Key>`；以 `:fx` 结尾的 Free Key 自动使用 `api-free.deepl.com` |
| LibreTranslate | 默认 `POST https://libretranslate.com/translate` | 表单参数 `q/source/target/format`，可选 `api_key`；可填写其他兼容实例地址 |

DeepSeek、Microsoft Translator、DeepL 通常需要自行申请 API Key；OpenAI 兼容接口和 LibreTranslate 的 Key 可以留空（取决于服务端要求）。「AI 智能断句」仅对 DeepSeek / OpenAI 兼容接口生效，默认关闭，开启后每次查词会额外调用一次 LLM。自定义 OpenAI 兼容或 LibreTranslate 接口地址时，Chrome/Edge 会在保存设置时请求该域名的访问权限。API Key 只保存在本机，升级前单独保存的 DeepSeek Key 会自动迁移；JSON 备份不包含 Key，恢复备份后需要重新填写。

### GitHub 同步（可选，默认关闭）

默认只保存在本机，不会连接 GitHub。学习中心左侧有独立的「同步设置」菜单；只有勾选「启用 GitHub 同步」、保存设置并点击「立即同步」才会读写 GitHub。关闭同步后扩展不再访问 GitHub，也不会删除 GitHub 上已经保存的同步文件。

配置步骤：

1. 在 GitHub 创建**私有仓库**，例如 `LocalVocabSync`。不要使用公开仓库，因为词库、原句和视频网址会保存在该仓库中。
2. 创建一个 **Fine-grained Personal Access Token**，Repository access 只选择这个同步仓库，Repository permissions → Contents 设为 `Read and write`。
3. 在「同步设置」填入仓库 `owner/repo`、分支（默认 `main`）和同步文件路径（默认 `sync/localvocab.json`），保存 Token 和设置，然后点击「立即同步」。
4. 其他设备使用同一仓库、分支、路径和各自创建的受限 Token。同步时会合并词库、活动进度和设置，删除操作通过删除标记同步；不会同步翻译 API Key 或 GitHub Token。

Token 只保存在本机扩展存储，不会进入同步文件或 JSON 备份。当前版本使用 GitHub Contents API，同步文件上限约 900 KB；如果词库很大，请先导出 JSON 备份。GitHub 同步是手动触发，不是实时同步。

默认快捷键（在设置里可修改）：

| 动作 | 快捷键 |
| --- | --- |
| 开关学习字幕 | Alt+Shift+K |
| 重听附近片段 | Alt+Shift+R |
| 保存当前查词或选词 | Alt+Shift+S |
| 上一个/下一个词 | Alt+Shift+← / → |
| 继续播放 | Alt+Shift+P |

如果页面未识别字幕，先开启播放器自身字幕并检查原文语言是否一致。也可以通过「⚙ → 导入本地 SRT / VTT 字幕」加载字幕；「恢复平台字幕」退出本地文件模式。视频没有字幕时，本扩展不会凭空生成语音转录。

## 目前的边界

这是独立实现的首版，覆盖同类功能流程，不包含 PrimeVocab 的代码、美术资源或服务。尚未完成真实 YouTube / Netflix / Prime Video 的逐站播放验收，不能宣称已达到原版全部细节一致。

- Netflix / Prime Video 的 DOM、DRM 播放器和字幕请求会因地区、页面更新而变化。只有时间轴字幕支持准确句末判断；网页字幕回退模式的暂停尽力匹配，面板会显示当前模式。
- 原文/目标语言的可用程度取决于平台实际字幕。可用的官方译文轨道优先；其余句子和查词请求「翻译设置」中当前选择的翻译服务。Google 免费接口没有可用性保证；DeepSeek、OpenAI 兼容、Microsoft Translator、DeepL 和 LibreTranslate 的可用性、语言覆盖范围及费用由各自服务商决定。密钥可能需要用户自行申请，本扩展不提供密钥；DeepSeek 翻译按 token 计费，其他接口按各自规则计费。
- 长句自动拼接依赖可解析的源字幕时间轴；自动字幕缺少标点时只能保守截断，不会把多句拼成超长段落。当回退到只有当前可见文本的网页字幕模式时，无法还原之前已经消失的字幕片段，请在词库中手动补充完整原句。
- 翻译失败时显示原文和错误提示。英文查词在词典可访问时降级为明确标注的英文释义；仍可保存词条并在词库补充释义。
- 内置 Word Atlas 的 7,298 个词头的 A1–C2 参考等级（CC BY 4.0，已保留署名）。这些是 AI 生成的估计难度，未经逐条人工审校，不是官方认证分级；未收录词标注「未分级」。可在词库手工调整等级，用于慢放和条件暂停。短语识别使用有限的本地词组表，不是完整语义分析模型。来源和修改详见 THIRD_PARTY_NOTICES.md。
- 发音使用浏览器语音合成；可用语音取决于系统安装的语音包。需要联网的语音由系统/浏览器决定。
- 当前交付桌面 Chromium 版本，未交付 Firefox / Android 安装包。
- 不包含扩展自带账号、会员或 Google Drive 同步。可选使用自己的私有 GitHub 仓库和细粒度 Token 手动同步；没有配置或关闭同步时仍通过 JSON 备份迁移数据。已有同语言同词条的导入不会覆盖本地内容；活动按日期取较大值，避免重复计数。

## 数据与隐私

词库、设置和学习记录保存于 `chrome.storage.local`。卸载扩展或清除扩展数据可能丢失，请定期备份。

句子翻译会将原句及语言发送到当前选择的翻译服务：Google 翻译（`translate.googleapis.com`）、DeepSeek API（`api.deepseek.com`）、OpenAI 兼容接口、Microsoft Translator（`api.cognitive.microsofttranslator.com`）、DeepL（`api.deepl.com` / `api-free.deepl.com`）或 LibreTranslate；英文单词查询会将词头发送到 `api.dictionaryapi.dev`。没有开发者自建数据收集服务器。页面桥接仅观察字幕和 YouTube 播放器响应，限制读取大小，不读取或上传网站账号信息。浏览器权限用于读取所支持视频页字幕、获取字幕轨道及提供翻译词典服务；自定义翻译接口只会在用户保存设置并授权对应 HTTPS 域名后访问。翻译接口的 API Key 单独保存在 `chrome.storage.local` 中，仅由扩展后台用于请求对应服务，不会写入词库、随查询发送给页面，也不会进入 JSON 备份。

如果启用 GitHub 同步并点击「立即同步」，扩展会访问 `api.github.com`，读写你指定的私有仓库同步文件；关闭同步后不会请求 GitHub。同步文件会包含词库、原句、视频网址和学习进度，请把同步仓库设为私有。GitHub Token 单独保存在 `chrome.storage.local` 中，不会写入同步文件、词库或 JSON 备份。

开启「AI 智能断句」时，点击的目标词和当前字幕前后的一段字幕窗口也会发送给当前 DeepSeek / OpenAI 兼容接口，用于提取完整句子；关闭时不会发送这段请求。

JSON 导入前会验证全部词条，验证失败不会部分写入；同一扩展内的数据写入由 service worker 串行处理，避免多标签页收藏互相覆盖。备份本身包含你收藏的视频网址和原句，请保存在自己的设备上。

## 验证

使用 Node 22+ 运行：

```sh
node tests/data.test.cjs
node tests/player.test.cjs
node tests/dashboard.test.cjs
```

数据测试覆盖并发保存、去重、SRS 排期、学会词排除、活动计数、参数限制、非法备份原子拒绝、备份往返和删除。播放器/学习页测试使用模拟 DOM，不能替代真实网站的端到端测试。

当前环境的 Chrome / Edge 隔离测试进程被 Windows 拒绝启动（Crashpad `OpenProcess: 拒绝访问`），所以没有真实浏览器截图或三站端到端通过的结论。安装后可按 CHECKLIST.md 验收真实视频操作。
