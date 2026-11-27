# 上线 · 验证报告

第 7 步「部署」，执行方 Claude Code，2026-11-27（北京时间）。机器可读结果见 [results.json](results.json)（线上比对）和 [gate/results.json](gate/results.json)（版式门禁第 9 轮），原始输出见 [evidence/](evidence/)。

> 截图（`*.png`）不放进 git 仓库，统一放在 GitHub Release 的 `shenzhou_verification_shots.zip` 里，解压后的路径和本文链接一致。

## 结论：达标

https://shenzhou.win 现在上线的是第 2 版：页面末尾加了维护者信息。这一版先过版式门禁第 9 轮，再部署；部署后逐个文件比对，线上和门禁测过的构建一致。

| 检查 | 结果 | 证据 |
|---|---|---|
| 门禁前构建 | `npm run check` 通过：13 个测试文件、126 项测试，素材校验，构建，产物校验（25 次任务、264 条出处）；dist 指纹 `5f0d20a2…` | [evidence/check.log](evidence/check.log) |
| 版式门禁第 9 轮 | 通过。6816 个采样点；重叠、残影、压字、裁切、对比度不足、标签压飞船、页面报错都是 0；对比度检查 14861 行。用时 36 分钟 | [gate/results.json](gate/results.json)，起止时间见 [evidence/gate.time](evidence/gate.time) |
| 门禁之后 | 部署脚本先核对 dist 指纹仍是 `5f0d20a2…`，再构建、上传 | [evidence/vercel-output.log](evidence/vercel-output.log) |
| Vercel 构建产物 | 21 个文件逐字节和 dist 一致，指纹 `5f0d20a2…` | 同上 |
| 线上逐文件比对 | 21 个文件全部 200，SHA-256 与本地构建一致；线上指纹 `5f0d20a2…` | [results.json](results.json)、[evidence/live.log](evidence/live.log) |
| 跳转 | `https://www.shenzhou.win/` 和 `http://shenzhou.win/` 都 308 到 `https://shenzhou.win/` | 同上 |
| 证书 | shenzhou.win、www.shenzhou.win 各一张 Let's Encrypt 证书（签发者 YR2），2026-11-27 签发，有效期到 2027-02-25 | [evidence/headers.log](evidence/headers.log) |
| 响应头 | HSTS `max-age=63072000`（Vercel 默认）、CSP `frame-ancestors 'none'; object-src 'none'; base-uri 'self'`、`X-Frame-Options: DENY`、`nosniff`、Referrer-Policy、Permissions-Policy 都在 | 同上 |
| 分享图 | `/og.jpg` 1200×630，200，`image/jpeg` | 同上 |
| 维护者信息 | 线上首页含「维护者 · Maintainer」一节。用分镜脚本在同一构建（`5f0d20a2…`）上截了页脚：桌面 1440×900、手机 390×844 排版正常，没有重叠或截断。构建出的首页里，三个链接都是带 href 的真实链接：`https://x.com/thinkszyg`、`https://github.com/dososo`、`mailto:` 邮箱。没有逐个点开验证 | [evidence/footer.log](evidence/footer.log)（线上页脚原样摘出）、[storyboard/1440x900/end.png](storyboard/1440x900/end.png)、[storyboard/390x844/end.png](storyboard/390x844/end.png)、[storyboard/storyboard.json](storyboard/storyboard.json) |
| DNS | Cloudflare 上 A 记录 216.150.1.1、216.150.16.1，www 走 CNAME，仅 DNS（不过代理），用 DoH 查询核对（第 1 次上线时记录，这次没有改动） | [evidence/dns.log](evidence/dns.log) |
| 域名绑定 | shenzhou.win 加到 Vercel 项目，www 设为 308 跳到主域（第 1 次上线时记录） | [evidence/vercel-domains.log](evidence/vercel-domains.log) |

## 这一版改了什么

- 新增 `src/components/Maintainer.astro`，放在 `</main>` 之后：「维护者 · Maintainer」、爆裂队长NEXT · BLCaptain、X / Twitter @thinkszyg、GitHub github.com/dososo、邮箱 blteam2026@outlook.com。版式沿用出处一节：整宽细线、带朱红小方块的等宽小标题、7rem 标签列，标签和上方注释对齐；名字用页面数字的字体组合（中文 SZ Sans SC，拉丁字母 Barlow Condensed），字重 300。手机宽度（760px 以下）每行改成上下两行。
- 中文字体子集 `public/fonts/sz-sans-sc.woff2` 按新增的字重新生成（1174 个字符，其中汉字 1022 个，无缺字）；其余字体文件逐字节不变。
- 别的都没动。和第 1 版的线上文件逐个比：`index.html`、一份 CSS（`_astro/index.D15-Coy5.css` 换成 `_astro/index.BneFg1c5.css`，内容多了页脚的样式）、中文字体子集，这三个不同；其余 18 个文件逐字节相同，脚本没有变。

## 怎么部署的

1. 本地 `vercel build --prod`，配置用 `vercel.json` 的一份副本，只把 `installCommand` 改成空字符串。原因：`npm ci` 会删掉 `node_modules` 再从网上重装，而这次只允许离线安装；空字符串时 Vercel 跳过安装这一步，其余配置不变。
2. 核对构建产物和门禁测过的 dist 逐字节一致。
3. `vercel deploy --prebuilt --prod`，上传的就是第 2 步核对过的文件，Vercel 不再重新构建。
4. `node scripts/check-live.mjs` 逐个文件下载比对，再用 curl 记录响应头和证书。

## 历史

- 第 1 版（构建 `a12ce76b…`，门禁第 8 轮，6848 个采样点全部通过）同日 18:33 部署上线，这次被第 2 版替换。第 1 版的门禁结果和线上比对记录被这一轮覆盖，原件留在本地备份，没有放进仓库。
- 第 1 次部署后首页 404：`vercel.json` 开着 `cleanUrls`，Vercel 把 `index.html` 改挂到 `/index` 又把 `/index` 308 回 `/`。网站只有一页，去掉 `cleanUrls` 没有损失；现在 `/index.html` 也返回首页（200），canonical 指向 `https://shenzhou.win/`。

## 没有验证的

- 只从本机（经代理）访问过，没有从国内其他网络、手机网络测过可达性和速度。
- 部署保护：Vercel 的部署预览地址需要登录才能看，没有改这个设置。
- HSTS 没有 `includeSubDomains` 和 `preload`，这是 Vercel 的默认值，没有改。
- 邮箱以明文显示在页面上，可能被爬虫收集。2026-11-27 决定保持明文：改成图片或混淆挡不住多少爬虫，还会让读者没法直接点开或复制。

## 已知风险（这一版不改）

- **泛光前没有坏像素保护。** 宣传片在 6.9 s 遇到过：个别机位下，HDR 渲染会写出 NaN 像素，泛光把它晕成地球上的一块黑斑。片子已经在泛光前加了保护（`film/src/scene.ts` 的 Sanitize）。网站用的是同一套渲染，没有这道保护，但在网站上没有观察到这个问题。移植要改 `src/`，门禁要重跑，所以这一版先不动，留到下一轮。
- **降落伞的逆光辉光在网站上晚一帧。** 60 Hz 下约 17 ms，肉眼看不出，不处理。片子为了逐帧可复现已经改掉。
