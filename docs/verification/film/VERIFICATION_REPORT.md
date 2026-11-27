# 宣传片与封面 · 验证报告

第 5 步「验证」和第 6 步「测试」，执行方 Claude Code，2026-11-27（北京时间）。这一页对应 v1.0.1。

- 机器可读结果：[results.json](results.json)，由 `film/verify-render.py` 生成。
- 原始输出：[evidence/](evidence/)。
- 复审记录：[film/REVIEW.md](../../../film/REVIEW.md)。

> 截图（`*.png`）不放进 git 仓库，统一放在 GitHub Release 的 `shenzhou_verification_shots.zip` 里，解压后的路径和本文链接一致。

## 结论：有条件达标

机器能查的项全部通过。**条件**：声音没有人耳试听，也没有在手机真机和各平台试传。这两项要你看一遍、听一遍才算闭环，见文末「没验的」。

## v1.0.1 改了什么

片子只改了一处：神舟五号那一拍（13.2–15.8 s）改用 2003 年当时的船型。

- 轨道舱两侧各加一片太阳翼，尺寸按官方数字定；前端换成舱口环，不画对接机构。
- 出处、哪些是推断、哪些没画，见 [CRAFT.md](CRAFT.md)。

新旧两版逐项比对，记录在 [evidence/old-vs-new.json](evidence/old-vs-new.json)：

- **构建**：`film/hf` 里只有 `assets/scene.js` 不同，其余 19 个文件逐字节相同。`.hyperframes/` 是 HyperFrames 自己的记录，不算在内。
- **静帧**：两份构建在同样的 19 个时刻各出一张 PNG，中间不经过视频编码。
  - 软件渲染下，16 个时刻逐字节相同，只有这一拍里的 13.3、14.4、15.7 s 不同。
  - 相同的时刻里有 0 s 和 61 s，就是封面取景的两帧，所以封面不用重做。
  - 硬件 GPU 下，取了 3.5、21、41 s 三个时刻：新构建渲两次逐字节相同，新旧构建之间也逐字节相同。
  - 14.4 s 的新旧两张图：[sz5-14.4s-v1.0.0.png](evidence/sz5-14.4s-v1.0.0.png)、[sz5-14.4s-v1.0.1.png](evidence/sz5-14.4s-v1.0.1.png)。
- **成片**：两版成片逐帧解码比对（脚本 [cut-drift.py](evidence/cut-drift.py)）。
  - 这一拍里，新旧差到 188 级亮度，是船型改了。
  - 这一拍以外，单个像素最多差 48–49 级，整帧平均不超过 0.78 级。
  - 同一次渲染出的国内版和国际版，在 81.73 s 之前本该是同一画面，彼此也差这么多：单个像素 47–52 级，整帧平均不超过 0.78 级。所以这一拍以外的差异，是每次渲染都有的采集和编码波动，不是画面改了。
  - 最后 4.27 s（81.73–86 s），新旧两版解码出来逐帧相同。
- **字距**：改完重扫了这一拍，30 个采样点，字和飞船最近 56 px，门槛 22 px，见 [evidence/text-subject-sweep.json](evidence/text-subject-sweep.json) 的 `rechecks`。

## 成片

| 版本 | 文件 | 大小 | SHA-256 | 用在哪 |
|---|---|---|---|---|
| 国际版 | `shenzhou_promo_intl.mp4` | 126,438,517 字节 | `f96f16306c300c457707b7ac9172c310133fb50b03d27765b39479d02428a963` | YouTube、X（第一帧即封面） |
| 国内版 | `shenzhou_promo_cn.mp4` | 126,406,874 字节 | `98b50a25fd3ba207d1414500270ec04e86643592d90d7a4e6569080be942e310` | 抖音、B站、小红书、微博 |

两版都在 2026-11-27 21:34–21:37 渲染，起止时间见 [evidence/render.time](evidence/render.time)。渲染用的是 `film/hf` 的同一份构建，构建输出见 [evidence/build.log](evidence/build.log)。配乐事件文件 `film/score/events.json` 的 SHA-256 前缀是 `688c20d8c10ec370`，和配乐生成时一致，所以 `score.wav` 仍然有效。

v1.0.0 的两版（国际版 `373bfbbd…`，国内版 `6aa154c2…`）仍在 [Release v1.0.0](https://github.com/dososo/shenzhou/releases/tag/v1.0.0)，不再推荐使用。

| 检查 | 结果 | 证据 |
|---|---|---|
| R1 格式 | 通过。H.264 High、yuv420p、1920×1080、30 fps、2580 帧；AAC 48 kHz 双声道 | [evidence/ffprobe-intl.json](evidence/ffprobe-intl.json)、[evidence/ffprobe-cn.json](evidence/ffprobe-cn.json) |
| R2 时长 ≤ 90 s | 通过。两版都是 86.000 s | 同上 |
| R3 响度 | 通过。两版都是 −15.1 LUFS（要求 −16 到 −14），真峰值 −1.4 dBTP（要求 ≤ −1），LRA 7.3 LU | [evidence/loudness-intl.log](evidence/loudness-intl.log)、[evidence/loudness-cn.log](evidence/loudness-cn.log) |
| R4 黑场 | 通过。只在预定的 73.07–73.87 s 出现，其他时间没有 | [evidence/blackdetect-intl.log](evidence/blackdetect-intl.log)、[evidence/blackdetect-cn.log](evidence/blackdetect-cn.log) |
| R5 两版差异 | 通过。两版缩到 192×108 后逐帧比对 2580 帧：81.73 s 之前最大差 7 级（编码噪声，门槛 12），从片尾网址那一行起才不同 | [evidence/cuts-diff.log](evidence/cuts-diff.log) |
| R6 第一帧 | 通过。第 0 帧就是封面：标题、年份、副标题完整 | [evidence/first-frame-intl.png](evidence/first-frame-intl.png) |
| R7 画面上的网址 | 通过。扫了 7 个合成文件：除了片尾 `shenzhou.win`，没有任何网址，也没有 `http://` 或 `https://`；这一行由变量 `domain` 控制，国内版不出现 | [results.json](results.json) |

## 画面

| 检查 | 结果 | 证据 |
|---|---|---|
| 字不压飞船 | 通过。每 0.1 s 比对 43 个带字片段。比法有两种：飞船各舱段的屏幕框；飞船整体（含太阳翼和对接目标）的白色剪影。剪影间距最小 30 px，门槛 22 px。只有封面那一行的框角离飞船框 15 px，那是框里的空角，剪影间距是 44 px。改之前的 5 处问题和修法见复审记录。v1.0.1 改了神舟五号那一拍，这一拍（13.0–16.0 s）重扫：最近 56 px，和改之前一样 | [evidence/text-subject-sweep.json](evidence/text-subject-sweep.json)，脚本：[sweep-measure.js](evidence/sweep-measure.js)、[sweep-boxes.js](evidence/sweep-boxes.js)、[sweep-silhouette.js](evidence/sweep-silhouette.js) |
| 字不压地球 | 通过。转场一句改成两行后，字的右缘在 x 685，地球左缘在 x 907–911，间距至少 222 px。取了 44.6、45.2、45.6、46.0 s 四帧 | [evidence/text-subject-sweep.json](evidence/text-subject-sweep.json) 的 `planet` 一节 |
| 事实 | 通过。画面上 55 行字，逐条对上 `src/data/missions.json` 的已核验条目。其中 35 行从事实原文截取、7 个数字、2 个日期、2 行转述、9 行自撰 | [FACTS.md](FACTS.md)、[evidence/facts.json](evidence/facts.json) |
| `hyperframes check` | 通过。版式、动效、对比度、音频都是 0 错误 0 告警。工艺项有 43 条 `line_unread`，都是有意保留，原因见复审记录 | 复审记录「有意保留的告警」 |
| 逐段目检 | v1.0.1 看过国际版每 0.5 s 一格的 4 张联系表，和国内版 72–86 s 那一张：没有穿帮，没有意外黑帧；神舟五号那一拍是新船型；国际版片尾有 `shenzhou.win`，国内版没有。国内版其余 3 张没有逐张看，因为 R5 已经证明两版在 81.73 s 之前是同一画面 | [evidence/contact-intl-00-24s.png](evidence/contact-intl-00-24s.png) 等 8 张，[evidence/endcard-intl.png](evidence/endcard-intl.png)、[evidence/endcard-cn.png](evidence/endcard-cn.png) |

## 封面

三张封面都取自片中的三维画面，生成脚本是 `node film/covers/make.mjs covers`，检查结果写在 `film/covers/out/results.json`。字的门槛有三条：

- 和三维主体的间距 ≥ 22 px；
- 对比度：大字 ≥ 3:1，小字 ≥ 4.5:1，背景取字下方亮度第 95 百分位的像素；
- 每个字都在字体里，页面没有报错。

| 封面 | 尺寸 | 画面 | 最低对比度 | 离主体最近 | SHA-256（jpg 前 16 位） | 结果 |
|---|---|---|---|---|---|---|
| 16:9 | 1920×1080 | 片头第 0 帧，和片子第一帧一致 | 3.28:1（红字「二十四艘」） | 29 px | `dacd8ad7f59a94bd` | 通过 |
| 4:3 | 1440×1080 | 同一帧，裁成 4:3 | 3.57:1（红字「二十四艘」） | 23 px | `9e6ec84356085bd8` | 通过 |
| 3:4 | 1080×1440 | 61 s，返回舱穿过黑障区；下半幅加了墨色渐变，托住地面上的字 | 5.91:1（小字注记） | 144 px | `322eddc19687cb5e` | 通过 |

封面的红字统一用片子和网站的红 `#ed403a`。第一轮用的是更暗的 `#d72627`，三张都没过对比度，已改。

v1.0.1 没有重做封面。封面取自 0 s 和 61 s 两帧，这两帧新旧构建逐字节相同（见上文「v1.0.1 改了什么」）。

## 没验的

1. **人耳试听**：响度、真峰值、钟声音准、频带间隔都是机器读数，没有人听过。
2. **手机真机播放**：复审看的是 1080p 帧和缩略图，没有在手机上放过。
3. **各平台转码**：上传后平台会重新压缩，暗部的星空和地球夜面可能出现色带。没有逐个平台试传。
4. **平台规则**：标题字数上限、话题和活动规则，大多只在 App 里能看到。文案里已经逐条标了「待确认」。
5. **神舟五号轨道舱前端的附加段**：没有找到能核对外形的资料，所以没画，前端只画了舱口环。见 [CRAFT.md](CRAFT.md)。
6. **渲染之间的波动从哪来**：同一份构建出的国内版和国际版，81.73 s 之前画面相同，编码后却不是逐像素相同。静帧比对证明三维画面本身没变。波动出在采集还是编码器，没有拆开验证，是推断。
