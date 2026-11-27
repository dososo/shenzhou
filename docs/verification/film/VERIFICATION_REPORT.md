# 宣传片与封面 · 验证报告

第 5 步「验证」和第 6 步「测试」，执行方 Claude Code，2026-11-27（北京时间）。

- 机器可读结果：[results.json](results.json)，由 `film/verify-render.py` 生成。
- 原始输出：[evidence/](evidence/)。
- 复审记录：[film/REVIEW.md](../../../film/REVIEW.md)。

> 截图（`*.png`）不放进 git 仓库，统一放在 GitHub Release 的 `shenzhou_verification_shots.zip` 里，解压后的路径和本文链接一致。

## 结论：有条件达标

机器能查的项全部通过。**条件**：声音没有人耳试听，也没有在手机真机和各平台试传。这两项要你看一遍、听一遍才算闭环，见文末「没验的」。

## 成片

| 版本 | 文件 | 大小 | SHA-256 | 用在哪 |
|---|---|---|---|---|
| 国际版 | `shenzhou_promo_intl.mp4` | 126,418,553 字节 | `373bfbbdb2d45242fa3320b41c959424ad6181a1316e028e5ac0d96d91f20d3a` | YouTube、X（第一帧即封面） |
| 国内版 | `shenzhou_promo_cn.mp4` | 126,374,857 字节 | `6aa154c235476601f2a42980341dd15d95a2aab0492579ac4e45cf6cb838efa3` | 抖音、B站、小红书、微博 |

两版都在 2026-11-27 20:10–20:13 渲染，起止时间见 [evidence/render.time](evidence/render.time)。渲染用的是 `film/hf` 的同一份构建，构建输出见 [evidence/build.log](evidence/build.log)。配乐事件文件 `film/score/events.json` 的 SHA-256 前缀是 `688c20d8c10ec370`，和配乐生成时一致，所以 `score.wav` 仍然有效。

| 检查 | 结果 | 证据 |
|---|---|---|
| R1 格式 | 通过。H.264 High、yuv420p、1920×1080、30 fps、2580 帧；AAC 48 kHz 双声道 | [evidence/ffprobe-intl.json](evidence/ffprobe-intl.json)、[evidence/ffprobe-cn.json](evidence/ffprobe-cn.json) |
| R2 时长 ≤ 90 s | 通过。两版都是 86.000 s | 同上 |
| R3 响度 | 通过。两版都是 −15.1 LUFS（要求 −16 到 −14），真峰值 −1.4 dBTP（要求 ≤ −1），LRA 7.3 LU | [evidence/loudness-intl.log](evidence/loudness-intl.log)、[evidence/loudness-cn.log](evidence/loudness-cn.log) |
| R4 黑场 | 通过。只在预定的 73.07–73.87 s 出现，其他时间没有 | [evidence/blackdetect-intl.log](evidence/blackdetect-intl.log)、[evidence/blackdetect-cn.log](evidence/blackdetect-cn.log) |
| R5 两版差异 | 通过。逐帧比对 2580 帧：81.73 s 之前最大像素差 7（编码噪声），从片尾网址那一行起才不同 | [evidence/cuts-diff.log](evidence/cuts-diff.log) |
| R6 第一帧 | 通过。第 0 帧就是封面：标题、年份、副标题完整 | [evidence/first-frame-intl.png](evidence/first-frame-intl.png) |
| R7 画面上的网址 | 通过。扫了 7 个合成文件：除了片尾 `shenzhou.win`，没有任何网址，也没有 `http://` 或 `https://`；这一行由变量 `domain` 控制，国内版不出现 | [results.json](results.json) |

## 画面

| 检查 | 结果 | 证据 |
|---|---|---|
| 字不压飞船 | 通过。每 0.1 s 比对 43 个带字片段。比法有两种：飞船各舱段的屏幕框；飞船整体（含太阳翼和对接目标）的白色剪影。剪影间距最小 30 px，门槛 22 px。只有封面那一行的框角离飞船框 15 px，那是框里的空角，剪影间距是 44 px。改之前的 5 处问题和修法见复审记录 | [evidence/text-subject-sweep.json](evidence/text-subject-sweep.json)，脚本：[sweep-measure.js](evidence/sweep-measure.js)、[sweep-boxes.js](evidence/sweep-boxes.js)、[sweep-silhouette.js](evidence/sweep-silhouette.js) |
| 字不压地球 | 通过。转场一句改成两行后，字的右缘在 x 685，地球左缘在 x 907–911，间距至少 222 px。取了 44.6、45.2、45.6、46.0 s 四帧 | [evidence/text-subject-sweep.json](evidence/text-subject-sweep.json) 的 `planet` 一节 |
| 事实 | 通过。画面上 55 行字，逐条对上 `src/data/missions.json` 的已核验条目。其中 35 行从事实原文截取、7 个数字、2 个日期、2 行转述、9 行自撰 | [FACTS.md](FACTS.md)、[evidence/facts.json](evidence/facts.json) |
| `hyperframes check` | 通过。版式、动效、对比度、音频都是 0 错误 0 告警。工艺项有 43 条 `line_unread`，都是有意保留，原因见复审记录 | 复审记录「有意保留的告警」 |
| 逐段目检 | 两版每 0.5 s 一格的联系表各 4 张，加上两版片尾，都看过：没有穿帮，没有意外黑帧；国际版片尾有 `shenzhou.win`，国内版没有 | [evidence/contact-intl-00-24s.png](evidence/contact-intl-00-24s.png) 等 8 张，[evidence/endcard-intl.png](evidence/endcard-intl.png)、[evidence/endcard-cn.png](evidence/endcard-cn.png) |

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

## 没验的

1. **人耳试听**：响度、真峰值、钟声音准、频带间隔都是机器读数，没有人听过。
2. **手机真机播放**：复审看的是 1080p 帧和缩略图，没有在手机上放过。
3. **各平台转码**：上传后平台会重新压缩，暗部的星空和地球夜面可能出现色带。没有逐个平台试传。
4. **平台规则**：标题字数上限、话题和活动规则，大多只在 App 里能看到。文案里已经逐条标了「待确认」。
