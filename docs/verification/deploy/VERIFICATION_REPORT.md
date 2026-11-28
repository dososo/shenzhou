# 上线 · 验证报告

第 7 步「部署」，执行方 Claude Code，2026-11-28（北京时间）。机器可读结果见 [results.json](results.json)（线上比对）和 [gate/results.json](gate/results.json)（版式门禁第 11 轮），原始输出见 [evidence/](evidence/)。

> 截图（`*.png`）不放进 git 仓库。门禁只在发现问题时截图，第 11 轮没有发现问题，所以这一轮没有截图。报告里链接的截图（第 2 版页脚的分镜截图）在 GitHub Release v1.0.1 的 `shenzhou_verification_shots.zip` 里，解压后的路径和本文链接一致。

## 结论：有条件达标

https://shenzhou.win 现在上线的是第 4 版：出处第 5 轮按决定处理完 7 项开放决策，中文字体子集补了 1 个字，网站代码没有改。这一版先过版式门禁第 11 轮，再部署；部署后逐个文件比对，线上的 html、css、js 和门禁测过的构建一致（指纹 `f824a6b2…`）。

有条件的地方只有一处：中文字体是门禁跑完以后才换的。门禁跑的时候，「众」还是由系统字体补的；换字体以后没有再跑门禁：用户 2026-11-28 说「门禁过了就直接部署」。见[没有验证的](#没有验证的)。

| 检查 | 结果 | 证据 |
|---|---|---|
| 门禁前构建 | `npm run check` 通过：13 个测试文件、126 项测试，素材校验，构建，产物校验（25 次任务、257 条出处）；dist 指纹 `f824a6b2…` | [evidence/check.log](evidence/check.log) |
| 版式门禁第 11 轮 | 通过。7368 个采样点；重叠、残影、压字、裁切、对比度不足、标签压飞船、页面报错都是 0；对比度检查 14869 行。用时 36 分钟 | [gate/results.json](gate/results.json)，起止时间见 [evidence/gate.time](evidence/gate.time) |
| 字体 | 构建产物用到 788 个非 ASCII 字符，逐个对着中文字体的字符表（cmap）核对，0 个缺字。门禁跑完后才查出「众」不在原来的子集里：它来自新补的 M18 来源栏「…微信公众号」。于是按现在的 `src/` 重新生成 `sz-sans-sc.woff2`，1174 字变成 1175 字，332632 字节变成 333440 字节。「众」宽 1 em，和子集里其他汉字一样宽。其余 6 个字体文件逐字节没变 | [evidence/glyphs.log](evidence/glyphs.log)、[evidence/fonts.log](evidence/fonts.log) |
| 门禁之后 | 部署脚本先核对两件事：dist 指纹仍是 `f824a6b2…`；dist 里的中文字体是重新生成的那份（`a56d4e9e…`，字体不算进构建指纹）。核对过才构建、上传 | [evidence/vercel-output.log](evidence/vercel-output.log) |
| Vercel 构建产物 | 21 个文件逐字节和 dist 一致，指纹 `f824a6b2…` | 同上 |
| 线上逐文件比对 | 21 个文件全部 200，SHA-256 与本地构建一致；线上指纹 `f824a6b2…` | [results.json](results.json)、[evidence/live.log](evidence/live.log) |
| 跳转 | `https://www.shenzhou.win/` 和 `http://shenzhou.win/` 都 308 到 `https://shenzhou.win/` | 同上 |
| 证书 | shenzhou.win、www.shenzhou.win 各一张 Let's Encrypt 证书（签发者 YR2），2026-11-27 签发，有效期到 2027-02-25（UTC 日期） | [evidence/headers.log](evidence/headers.log) |
| 响应头 | HSTS `max-age=63072000`（Vercel 默认）、CSP `frame-ancestors 'none'; object-src 'none'; base-uri 'self'`、`X-Frame-Options: DENY`、`nosniff`、Referrer-Policy、Permissions-Policy 都在 | 同上 |
| 分享图 | `/og.jpg` 1200×630，200，`image/jpeg`，和第 2、3 版逐字节相同 | 同上 |
| DNS | Cloudflare 上 A 记录 216.150.1.1、216.150.16.1，www 走 CNAME，仅 DNS（不过代理），用 DoH 查询核对（第 1 次上线时记录，之后没有改动） | [evidence/dns.log](evidence/dns.log) |
| 域名绑定 | shenzhou.win 加到 Vercel 项目，www 设为 308 跳到主域（第 1 次上线时记录） | [evidence/vercel-domains.log](evidence/vercel-domains.log) |

## 这一版改了什么

网站代码没有改，改了两样：

1. **出处第 5 轮**：第 4 轮留下 7 项开放决策，用户 2026-11-28 定了，这一轮照做。撤下 3 个栏目列表页（共 8 条记录），因为它们会随新任务翻页；补了 1 页国家航天局。页面上的出处从 193 条变成 191 条。详见[出处验证报告](../sources/VERIFICATION_REPORT.md)。
2. **中文字体子集补了「众」**：见上表「字体」一行和 [evidence/fonts.log](evidence/fonts.log)。
   - 本机没装 brotli 的 Python 包。没有下载，改用 Homebrew 的 brotli 1.2.0 C 库，和固定的 brotli==1.2.0 是同一个版本。fontTools 用 4.61.1，和 `scripts/requirements-fonts.txt` 一致。
   - 先用这套环境按 9537703 的 `src/` 重做现有字体，和已提交的比：6 个拉丁字体逐字节相同；中文字体只有 GPOS 表的二进制排布不同，反编译成 XML 后内容相同。

和第 3 版的线上文件逐个比：`index.html` 和 `fonts/sz-sans-sc.woff2` 不同；其余 19 个文件逐字节相同，包括脚本包（`_astro/index.astro_astro_type_script_index_0_lang.DP5eWzhr.js`）、两份 CSS、其余字体和地球贴图。

## 怎么部署的

和第 3 版相同，只在第 2 步多核对一项字体：

1. 本地 `vercel build --prod`，配置用 `vercel.json` 的一份副本，只把 `installCommand` 改成空字符串。原因：`npm ci` 会删掉 `node_modules` 再从网上重装，而这次只允许离线安装；空字符串时 Vercel 跳过安装这一步，其余配置不变。
2. 核对构建产物和门禁测过的 dist 逐字节一致，dist 里的中文字体是重新生成的那份。`vercel build` 会按 `buildCommand` 再构建一次 dist，所以构建后再核对一次 dist 的指纹。
3. `vercel deploy --prebuilt --prod`，上传的就是第 2 步核对过的文件，Vercel 不再重新构建。
4. `node scripts/check-live.mjs` 逐个文件下载比对，再用 curl 记录响应头和证书。

## 历史

- 第 3 版（构建 `5920bc69…`，门禁第 10 轮，7120 个采样点全部通过）2026-11-28 06:02 部署上线，这次被第 4 版替换。它改了三处渲染：泛光前加了坏像素保护；降落伞的逆光辉光不再晚一帧；早期飞船的太阳翼改成官方尺寸。改动说明和探针结果见提交 `4d994eb` 里的这份报告，以及 [evidence/probe-fixes-before.log](evidence/probe-fixes-before.log)、[evidence/probe-fixes-after.log](evidence/probe-fixes-after.log)。宣传片没有为它重渲（决策 1）。
- 第 2 版（构建 `5f0d20a2…`，门禁第 9 轮，6816 个采样点全部通过，页面末尾加了维护者信息）2026-11-27 19:42 部署上线，被第 3 版替换。原件在 git 历史里（提交 `d5a8384`）。维护者页脚的线上摘录和截图是第 2 版留下的，之后页脚没有改：[evidence/footer.log](evidence/footer.log)、[storyboard/](storyboard/)。
- 第 1 版（构建 `a12ce76b…`，门禁第 8 轮，6848 个采样点全部通过）2026-11-27 18:33 部署上线，被第 2 版替换。
- 第 1 次部署后首页 404：`vercel.json` 开着 `cleanUrls`，Vercel 把 `index.html` 改挂到 `/index` 又把 `/index` 308 回 `/`。网站只有一页，去掉 `cleanUrls` 没有损失；现在 `/index.html` 也返回首页（200），canonical 指向 `https://shenzhou.win/`。

## 没有验证的

- 门禁第 11 轮跑在旧字体上，「众」由系统字体补；换上新字体后没有重跑门禁。新子集里「众」宽 1 em，和其他汉字一样；常见中文系统字体的汉字也是 1 em，所以推断这一行的宽度不变。没有实测，待确认。
- 已提交的旧中文字体为什么 GPOS 排布不同：推测当时的环境装了 uharfbuzz。fontTools 找得到 uharfbuzz 时，会用 HarfBuzz 的 repacker 排 GSUB 和 GPOS；本机两个 Python 都没装它。待确认。
- 坏像素保护（第 3 版）只用人为放进去的 NaN 和无穷大像素验证过。网站上从没观察到原来的黑斑，没法在真实机位上对照「改前有、改后没有」。
- 探针和门禁都只在本机 Chrome（ANGLE，Metal）上跑过，没有在别的显卡和浏览器上测。
- 宣传片没有重渲（决策 1）。
- 只从本机（经代理）访问过，没有从国内其他网络、手机网络测过可达性和速度。
- 部署保护：Vercel 的部署预览地址需要登录才能看，没有改这个设置。
- HSTS 没有 `includeSubDomains` 和 `preload`，这是 Vercel 的默认值，没有改。
- 邮箱以明文显示在页面上，可能被爬虫收集。2026-11-27 决定保持明文：改成图片或混淆挡不住多少爬虫，还会让读者没法直接点开或复制。

## 已知风险

目前没有新的已知风险。

## 开放决策清单

1. **要不要重渲宣传片，核对它和 v1.0.1 一样**：第 3 版改了渲染代码，片子按代码推应和 v1.0.1 一样，没有实测。
   - A：重渲一次，抽帧和 v1.0.1 比对。这是 GPU 任务，要单独排时间。
   - B：不单独重渲，下次改片子时一起核对。
   - 建议 B：线上的片子是 v1.0.1 渲好的成片，第 3、4 版都没有动它。
