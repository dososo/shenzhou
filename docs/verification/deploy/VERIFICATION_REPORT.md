# 上线 · 验证报告

第 7 步「部署」，执行方 Claude Code，2026-11-28（北京时间）。机器可读结果见 [results.json](results.json)（线上比对）和 [gate/results.json](gate/results.json)（版式门禁第 10 轮），原始输出见 [evidence/](evidence/)。

> 截图（`*.png`）不放进 git 仓库。门禁只在发现问题时截图，第 10 轮没有发现问题，所以这一轮没有截图。报告里链接的截图（第 2 版页脚的分镜截图）在 GitHub Release v1.0.1 的 `shenzhou_verification_shots.zip` 里，解压后的路径和本文链接一致。

## 结论：达标

https://shenzhou.win 现在上线的是第 3 版：渲染修了三处，出处复读完其余 88 条记录。这一版先过版式门禁第 10 轮，再部署；部署后逐个文件比对，线上和门禁测过的构建一致。

| 检查 | 结果 | 证据 |
|---|---|---|
| 门禁前构建 | `npm run check` 通过：13 个测试文件、126 项测试，素材校验，构建，产物校验（25 次任务、263 条出处）；dist 指纹 `5920bc69…` | [evidence/check.log](evidence/check.log) |
| 版式门禁第 10 轮 | 通过。7120 个采样点；重叠、残影、压字、裁切、对比度不足、标签压飞船、页面报错都是 0；对比度检查 14860 行。用时 36 分钟 | [gate/results.json](gate/results.json)，起止时间见 [evidence/gate.time](evidence/gate.time) |
| 门禁之后 | 部署脚本先核对 dist 指纹仍是 `5920bc69…`，再构建、上传 | [evidence/vercel-output.log](evidence/vercel-output.log) |
| Vercel 构建产物 | 21 个文件逐字节和 dist 一致，指纹 `5920bc69…` | 同上 |
| 线上逐文件比对 | 21 个文件全部 200，SHA-256 与本地构建一致；线上指纹 `5920bc69…` | [results.json](results.json)、[evidence/live.log](evidence/live.log) |
| 跳转 | `https://www.shenzhou.win/` 和 `http://shenzhou.win/` 都 308 到 `https://shenzhou.win/` | 同上 |
| 证书 | shenzhou.win、www.shenzhou.win 各一张 Let's Encrypt 证书（签发者 YR2），2026-11-27 签发，有效期到 2027-02-25（UTC 日期） | [evidence/headers.log](evidence/headers.log) |
| 响应头 | HSTS `max-age=63072000`（Vercel 默认）、CSP `frame-ancestors 'none'; object-src 'none'; base-uri 'self'`、`X-Frame-Options: DENY`、`nosniff`、Referrer-Policy、Permissions-Policy 都在 | 同上 |
| 分享图 | `/og.jpg` 1200×630，200，`image/jpeg`，和第 2 版逐字节相同 | 同上 |
| 字体 | 构建出的首页和脚本包用到 791 个非 ASCII 字符，都在上一版 `src/` 里出现过；中文字体子集就是按 `src/` 生成的，文件没变，所以没有缺字。本机 fontTools 缺 brotli，没有直接读字体的字符表 | [evidence/glyphs.log](evidence/glyphs.log) |
| DNS | Cloudflare 上 A 记录 216.150.1.1、216.150.16.1，www 走 CNAME，仅 DNS（不过代理），用 DoH 查询核对（第 1 次上线时记录，之后没有改动） | [evidence/dns.log](evidence/dns.log) |
| 域名绑定 | shenzhou.win 加到 Vercel 项目，www 设为 308 跳到主域（第 1 次上线时记录） | [evidence/vercel-domains.log](evidence/vercel-domains.log) |

## 这一版改了什么

渲染三处，都用探针在本机 Chrome（ANGLE，Metal，Apple M4 Pro）上量过改前、改后。探针脚本是 [evidence/probe-fixes.js](evidence/probe-fixes.js)，结果在 [evidence/probe-fixes-before.log](evidence/probe-fixes-before.log)、[evidence/probe-fixes-after.log](evidence/probe-fixes-after.log)。

1. **泛光前加了坏像素保护**（`src/three/stage.ts`）。宣传片在 6.9 s 遇到过：个别机位下，HDR 渲染会写出 NaN 像素，泛光把它晕成地球上的一块黑斑。现在网站的渲染链和片子一样，渲染之后、泛光之前多一道 Sanitize：NaN 和无穷大的像素置黑，其余按 60000 封顶。着色器和 v1.0.1 片子里那一段逐字相同（[evidence/sanitize-shader-compare.log](evidence/sanitize-shader-compare.log)）。
   - 在 256×256 的画面里放 1 个 NaN 或无穷大像素：有保护时只有这 1 个像素变黑；把这道保护拿掉，整幅 65536 个像素全黑。
   - 正常画面（640×360，轨道一章和首页各一帧）：有、无保护相比，99 个和 131 个像素差 1 级色阶（1/255）；同样设置再画一次，0 个像素不同。
2. **降落伞的逆光辉光不再晚一帧**（`src/three/twin.ts`）。原来先算辉光、后移相机，辉光用的是上一帧的机位；现在先放好相机和星空，再算辉光。网站每帧仍只更新一次。
   - 网站：240 帧里，辉光和按当帧机位算出的值最大差 0.01756，改后是 0。
   - 片子：v1.0.1 每帧调两次更新，第一次只为把相机放好。同一帧的辉光强度，改前调一次是 0.7013、调两次是 0.3864；改后调一次、两次都是 0.3864，和 v1.0.1 调两次的值相同。片子仍调两次，相机的算法和 v1.0.1 一样。
3. **网站代码里的早期飞船，太阳翼改成官方尺寸**（`src/three/shenzhou.ts`）。轨道舱每侧 2 块 1.6 × 1.9 m，一对翼合计 12.16 m²、翼尖到翼尖 10.42 m；原来是 1.6 × 1.3 m、8.32 m²、8.02 m。网站不画早期飞船，页面像素不受影响。片子里神舟五号那一拍，翼板本来就是 1.6 × 1.9 m（片子自己搭的），见[片子的构造依据](../film/CRAFT.md)。

出处第 4 轮：主线程复读了其余 88 条记录，改了 2 处日期、1 处标题，撤下 3 处不支持的出处，删掉 1 条因此不再被引用的记录，页面上的出处从 194 条变成 193 条。另有 7 处待拍板，没有改。详见[出处验证报告](../sources/VERIFICATION_REPORT.md)。

和第 2 版的线上文件逐个比：`index.html` 和脚本包（`_astro/index.astro_astro_type_script_index_0_lang.DoOHDAna.js` 换成 `….DP5eWzhr.js`）不同；其余 19 个文件逐字节相同，包括两份 CSS、全部字体和地球贴图。

宣传片没有重渲，Release v1.0.1 里的两版片子还是原样。按代码推，重渲出来应和 v1.0.1 一样：Sanitize 原来由片子自己插进渲染链，现在 Stage 自带同一段着色器、在同一个位置，片子改成检查它在不在；辉光按上面第 2 条，调两次时改前、改后相同；早期飞船的翼板片子一直用自己的。这一点没有重渲验证，待确认。

## 怎么部署的

和第 2 版相同：

1. 本地 `vercel build --prod`，配置用 `vercel.json` 的一份副本，只把 `installCommand` 改成空字符串。原因：`npm ci` 会删掉 `node_modules` 再从网上重装，而这次只允许离线安装；空字符串时 Vercel 跳过安装这一步，其余配置不变。
2. 核对构建产物和门禁测过的 dist 逐字节一致。`vercel build` 会按 `buildCommand` 再构建一次 dist，所以构建后再核对一次 dist 的指纹。
3. `vercel deploy --prebuilt --prod`，上传的就是第 2 步核对过的文件，Vercel 不再重新构建。
4. `node scripts/check-live.mjs` 逐个文件下载比对，再用 curl 记录响应头和证书。

## 历史

- 第 2 版（构建 `5f0d20a2…`，门禁第 9 轮，6816 个采样点全部通过，页面末尾加了维护者信息）2026-11-27 19:42 部署上线，这次被第 3 版替换。它的门禁结果和线上比对记录被这一轮覆盖，原件在 git 历史里（提交 `d5a8384`）。维护者页脚的线上摘录和截图是第 2 版留下的，这一版页脚没有改：[evidence/footer.log](evidence/footer.log)、[storyboard/](storyboard/)。
- 第 1 版（构建 `a12ce76b…`，门禁第 8 轮，6848 个采样点全部通过）2026-11-27 18:33 部署上线，被第 2 版替换。
- 第 1 次部署后首页 404：`vercel.json` 开着 `cleanUrls`，Vercel 把 `index.html` 改挂到 `/index` 又把 `/index` 308 回 `/`。网站只有一页，去掉 `cleanUrls` 没有损失；现在 `/index.html` 也返回首页（200），canonical 指向 `https://shenzhou.win/`。

## 没有验证的

- 坏像素保护只用人为放进去的 NaN 和无穷大像素验证过。网站上从没观察到原来的黑斑，没法在真实机位上对照「改前有、改后没有」。
- 探针和门禁都只在本机 Chrome（ANGLE，Metal）上跑过，没有在别的显卡和浏览器上测。
- 宣传片没有重渲（见上，决策 1）。
- 只从本机（经代理）访问过，没有从国内其他网络、手机网络测过可达性和速度。
- 部署保护：Vercel 的部署预览地址需要登录才能看，没有改这个设置。
- HSTS 没有 `includeSubDomains` 和 `preload`，这是 Vercel 的默认值，没有改。
- 邮箱以明文显示在页面上，可能被爬虫收集。2026-11-27 决定保持明文：改成图片或混淆挡不住多少爬虫，还会让读者没法直接点开或复制。

## 已知风险

上一版列的两项，这一版都改了：泛光前的坏像素保护（上面第 1 条），降落伞辉光晚一帧（第 2 条）。目前没有新的已知风险。

## 开放决策清单

1. **要不要重渲宣传片，核对它和 v1.0.1 一样**：上面「宣传片没有重渲」一段是按代码推的，没有实测。
   - A：重渲一次，抽帧和 v1.0.1 比对。这是 GPU 任务，要单独排时间。
   - B：不单独重渲，下次改片子时一起核对。
   - 建议 B：线上的片子是 v1.0.1 渲好的成片，这一版没有动它。
