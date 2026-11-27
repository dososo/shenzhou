# 署名与授权清单

`schema_version: 1` · 授权状态核验日期 2026-11-27 · 核验方式：直读官方页面或包内授权原文（表中「核验」一栏写明读的是什么）

## 一、本项目自有部分

| 内容 | 授权 | 说明 |
|---|---|---|
| 全部源码（`src/`、`scripts/`、`tests/`、配置文件） | Apache-2.0，© 2026 BLCaptain（见 `LICENSE`） | 场景、飞船模型、地球着色、标注布局、配乐与音效、版式门禁均为本项目新写 |
| 页面文案、版式、图标 | Apache-2.0 | 文案里的事实取自公开资料，见第四节 |
| 配乐与音效 | Apache-2.0 | 由 `src/scripts/audio.ts` 在浏览器里实时合成，没有使用任何录音或采样 |
| 飞船三维模型 | Apache-2.0 | 依据公开资料由代码搭建的示意模型，不是工程图纸，比例与细节和真实飞船有差异 |
| 宣传片（`film/`，成片在 Release） | Apache-2.0 | 画面由本项目的三维场景逐帧渲染，配乐由 `src/scripts/audio.ts` 离线合成；画面里的地球影像来自 NASA（见第三节），字幕用第二节的字体子集 |

本项目是个人制作的非官方科普作品，与中国载人航天工程的官方机构没有隶属关系，也没有得到它们的认可；页面没有使用任何官方标志。

## 二、字体（子集，随仓库分发）

| 字体 | 文件 | 授权 | 核验 |
|---|---|---|---|
| Noto Sans SC（Copyright 2014-2021 Adobe） | `public/fonts/sz-sans-sc.woff2`，子集更名为 SZ Sans SC | SIL OFL 1.1；保留字体名「Source」，子集名不含该词 | 已读 google/fonts 的 `ofl/notosanssc/OFL.txt`，副本 `public/fonts/LICENSES/NotoSansSC-OFL.txt` |
| Barlow Condensed（Copyright 2017 The Barlow Project Authors） | `public/fonts/barlow-condensed-*.woff2` | SIL OFL 1.1；未声明保留字体名 | 已读 google/fonts 的 `ofl/barlowcondensed/OFL.txt`，副本 `public/fonts/LICENSES/BarlowCondensed-OFL.txt` |
| JetBrains Mono（Copyright 2020 The JetBrains Mono Project Authors） | `public/fonts/jetbrains-mono.woff2` | SIL OFL 1.1；未声明保留字体名 | 已读 google/fonts 的 `ofl/jetbrainsmono/OFL.txt`，副本 `public/fonts/LICENSES/JetBrainsMono-OFL.txt` |

字体原件的下载地址与 SHA-256 记在 `vendor/fonts/SOURCES.md`；原件本身不入库，`scripts/subset-fonts.py` 从原件重做子集。

## 三、地球影像

| 影像 | 文件 | 授权 | 核验 |
|---|---|---|---|
| NASA Earth Observatory「Blue Marble: Next Generation with Topography and Bathymetry」，2004 年 11 月 | `public/tex/earth-day.webp`（原件 `cg/assets/nasa/world.topo.bathy.200411.3x5400x2700.jpg`） | NASA Images and Media Usage Guidelines：一般不受美国版权保护，可用于教育与信息用途，须注明 NASA 为来源，不得暗示 NASA 认可 | 已读 science.nasa.gov 的影像页与 nasa.gov 的使用指南（2026-11-25），记录见 `public/tex/SOURCES.md` |
| NASA Earth Observatory「The Blue Marble (2002)」云层 | `public/tex/earth-clouds.webp`（原件 `cg/assets/nasa/cloud_combined_2048.jpg`） | 同上 | 同上 |

页面没有使用 NASA 标志或字标。

## 四、事实与出处

页面上的日期、时刻、人名、数字和一句话概述，引自或概括自 194 条公开资料（中国载人航天工程网、国家航天局、新华网、新华社、央视网、中国新闻网等），逐条记在 `src/data/sources.json`，页面底部「出处」一节按发布方列出。没有使用这些来源里的图片、音频或视频。

## 五、打包进页面的库（npm 依赖，不在本仓库里）

| 库 | 授权 | 核验 |
|---|---|---|
| three.js 0.187 | MIT，Copyright 2010-2026 three.js authors | 已读包内 `LICENSE` |
| GSAP 3.15（含 ScrollTrigger） | Standard「No Charge」GSAP License，Copyright 2008-2026 GreenSock | 2026-11-27 复读 gsap.com/standard-license（生效 2025-04-30，修订 2025-05-30）。许可允许在网站、网页应用和数字界面中使用、复制 GSAP，包括商用。限制两条：不得用于与 Webflow 竞争的无代码可视化动画工具；不得删改 GSAP 的专有标识。本仓库不收录 GSAP 文件：网站构建时从 npm 依赖打包，部署的 JS 保留了 GSAP 的版权注释；宣传片的 `film/hf/` 在构建时才从 `node_modules` 复制，已被 `.gitignore` 排除 |
| Lenis 1.3 | MIT，Copyright 2024 darkroom.engineering | 已读包内 `LICENSE` |

构建产物保留每个库自带的授权注释，三者的授权全文另见 `/THIRD-PARTY-NOTICES.txt`。

## 六、制作工具（不随页面分发）

| 工具 | 授权 | 核验 |
|---|---|---|
| Astro 7 | MIT | 已读包内 `package.json` |
| Vite 8、Rolldown 1 | MIT | 已读包内 `package.json` |
| TypeScript 7 | Apache-2.0 | 已读包内 `package.json` |
| Vitest 5 | MIT | 已读包内 `package.json` |
| Playwright 1.65 | Apache-2.0 | 已读包内 `LICENSE` |
| sharp 0.35（含 libvips） | Apache-2.0；libvips 为 LGPL-3.0-or-later | 已读包内 `LICENSE`；只在本地生成素材时调用 |
| Google Chrome | 专有软件，作门禁与录制的宿主 | 2026-11-27 读 google.com/chrome/terms（Chrome 附加服务条款，2025-09-30 修订）。条款没有限制在本机用 Chrome 渲染、录制自己的网页（包括无头模式和自动化），也没有对输出内容主张权利或要求署名。条款引用的 Google 通用服务条款未读 |
| HyperFrames 0.9.23 | Apache-2.0 | 已读包内 `package.json`（仓库 github.com/heygen-com/hyperframes）；只在本地渲染宣传片时调用 |
| fontTools 4.61.1 | MIT | 已读包内元数据；生成字体子集；版本固定在 `scripts/requirements-fonts.txt` |
| Brotli 1.2.0（Python 包） | MIT | 已读包内元数据；把网站的字体子集压成 WOFF2；版本固定在 `scripts/requirements-fonts.txt` |
| NumPy 2.2 | BSD-3-Clause | 已读包内元数据（BSD License）；配乐测量 |
| ffmpeg 8.1 | GPL-3.0-or-later（本机构建，`ffmpeg -L`） | 只作为外部程序调用，代码没有并入本项目 |
