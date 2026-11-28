# 出处一节修复 · 验证报告

第 1—3 轮在第 6 步「上线前补齐」，第 4 轮（复读其余 88 条记录）在下一版修订的第 5 步「验证」，都在 2026-11-27（北京时间）；第 5 轮（按用户的决定处理 7 项开放决策）从第 4 步「开发」到第 5 步「验证」，在 2026-11-28。执行方都是 Claude Code。机器可读结果见 [results.json](results.json)，原始输出见 [evidence/](evidence/)。

## 结论：达标

**第 5 轮**：第 4 轮留下的 7 项开放决策，用户 2026-11-28 都定了，这一轮按决定改完，见[第五轮](#第五轮按决定处理-7-项开放决策)。撤下 15 处出处：8 条栏目列表页记录全部撤下，另有 sz11.duration 的 S7。加引 3 处，新增 2 条记录，神舟十一号的着陆时刻 13:59 上了页面。页面上的出处从 193 条变成 191 条，〔〕说明没有了。改完以后 `npm run check` 通过（[evidence/check-5.log](evidence/check-5.log)）。版式门禁第 11 轮在改完的构建上通过（构建指纹 `f824a6b2…`），见[版式门禁](#版式门禁)。新补的 M18 来源栏里有个「众」字，原来的中文字体子集里没有，门禁之后按 `src/` 重新生成了字体，见[部署验证报告](../deploy/VERIFICATION_REPORT.md)。 神舟二十二号的详情页两次都没读到，撤下理由里的一句话对它待确认；页面上的值不受影响，见[没有验证的](#没有验证的待确认)。

**第 4 轮**：`sources.json` 里写着「主线程未复读」的 88 条记录（81 个网址），全部由主线程打开原文复读，每条都写明了复读日期和结论，见[每条记录](#每条记录)。189 对「事实—出处」里，139 对支持，46 对部分支持，4 对不支持。这一轮改了 2 处日期、1 处标题，撤下 3 处不支持的出处，删掉 1 条因此不再被引用的记录，页面上的出处从 194 条变成 193 条。另有 7 处需要拍板，列在[开放决策清单](#开放决策清单)里，都没有改。改完以后 `npm run check` 通过（[evidence/check-4.log](evidence/check-4.log)）。版式门禁第 10 轮在改完的构建上通过（构建指纹 `5920bc69…`），见[版式门禁](#版式门禁)。

**第 1—3 轮**（上一版）：数据、构建、测试和版式门禁都通过了。版式门禁第 8 轮绑定构建指纹 `a12ce76b…`，6848 个采样点里重叠、残影、压字、裁切、对比度不足、标签压飞船、页面报错都是 0；第三轮修复后重新构建，指纹没变（[evidence/check-3.log](evidence/check-3.log)）。逐对复核只覆盖了 537 对里的 27 对；第 4 轮之后是 534 对里的 201 对，第 5 轮之后是 527 对里的 217 对，见「没有验证的」。

- 页面「出处」原来列 259 条，其中 64 条是重复的。去重后剩 195 条；第二轮又撤下 1 个挂错的视频页，列 194 条，一个网页只出现一次。在构建好的页面上数过：194 个链接，194 个不同网址，导语里写的也是 194 条。第 4 轮又删掉 1 条，变成 193 条；第 5 轮撤下 3 个栏目列表页、补 1 个国家航天局页面，现在是 191 条。每一轮构建后都同样数过（[results.json](results.json) 的 `built_page`）。
- 标题里的调研备注、网页模板自动加的网站名，全部去掉了。原先用调研描述代替的标题，换成了逐字核对过的原标题。栏目列表页本来就没有标题，当时换成〔〕说明，导语里注明「〔〕内为本站所加说明，非原标题」。第 5 轮列表页记录全部撤下，〔〕说明和导语里这句话都不再出现。
- 一共撤掉 7 处挂错的出处：那些页面讲的是别的任务，或者只是顺带提了一句，或者根本没写。撤掉的页面原本被认为支持哪几句，主线程都在剩下的出处里逐句复读找到了。
- 调研时有 9 个出处只看过搜索摘要，没打开原文，而页面用到了它们。这次逐页打开核对：8 页写着页面上那句话，1 页是视频页，撤掉了（算在上面 7 处里）。
- 单元测试 126 项全部通过，其中 9 项是新加的，专门防止重复和标题问题再出现。第二轮数据跑 `npm run check` 通过（[evidence/check-2.log](evidence/check-2.log)），第三轮之后又跑了一次，也通过（[evidence/check-3.log](evidence/check-3.log)）。

## 原来的问题

1. **同一篇文章重复列出。** 出处编号是按任务分的，同一个网址在不同任务下各有一个编号，页面又是按编号列的，所以一篇被三次任务引用的报道就列了三遍。
2. **标题不干净。** 50 条带着网页模板加的网站名，比如「_中国载人航天官方网站」「-新华网」。18 条带着调研备注，比如「标题未逐字记录」「疑似截断」。还有一个列表页，在三个编号下写了三个不同的标题。
3. **出处挂错。** sz17.docking 和 sz19.docking 都挂了一篇神舟二十一号对接的报道。另外请子代理把 15 处可疑的出处逐页读了一遍，又查出 4 处：页面只顺带提到，或者根本没写。
4. **有些出处只看过搜索摘要。** 记录里写着「仅见搜索结果」「据搜索摘要」，原文没打开过。页面用到的这类出处有 9 个。

## 改了什么

- **显示层**：新增 `src/lib/sources-list.ts`，按网址去重、按发布方分组；`src/components/Sources.astro` 改用这个函数。
- **数据层**：每一处改动都先写进 fixes 文件，再由修复脚本执行。脚本改之前先核对原值，原值对不上就整体停下，一处都不写；写文件时先写临时文件再改名。一共五轮：
  - **第一轮**（[fixes.json](fixes.json)，105 处，逐条见 [evidence/fix-sources.log](evidence/fix-sources.log)）：18 个网页（23 条记录）换成原标题，其中 11 条补上了发布日期；3 个栏目列表页（8 条记录）换成〔〕说明；48 条去掉网站名后缀；撤掉 6 处挂错的出处；删掉 4 条已经没有事实引用的记录，它们的网址仍被别的记录引用，页面条数不受影响；5 条「主线程未复读」的记录改成复读记录。
  - **第二轮**（[fixes-2.json](fixes-2.json)，13 处，见 [evidence/fix-sources-2.log](evidence/fix-sources-2.log)）：只看过搜索摘要的 9 个出处逐页打开核对，8 页通过，备注改成已核对；另有 1 页在第一轮已经复读过，备注一并更新；撤掉 sz15.S16（视频页），它的记录随之删掉；sz7 的两条事实备注原来写着「仅见搜索结果」，换成原文里的句子。
  - **第三轮**（[fixes-3.json](fixes-3.json)，1 处，见 [evidence/fix-sources-3.log](evidence/fix-sources-3.log)）：sz15.story 撤掉 S16 以后剩下 S9，主线程打开原文，三句都在，把它的备注改成已核对。这一处只改了 `access` 备注，备注不上页面（构建产物里搜不到任何备注文字）。
  - **第四轮**（[fixes-4.json](fixes-4.json)，95 处，见 [evidence/fix-sources-4.log](evidence/fix-sources-4.log)）：88 条「主线程未复读」的记录改成复读记录；按原文改了 2 处日期、1 处标题；撤下 3 处出处，sz12.S8 因此不再被引用，删掉。前三轮的修复脚本没有放进仓库，这一轮的脚本放在 [evidence/fix-sources-4.py](evidence/fix-sources-4.py)，在改之前的数据上可以重放。另做了一次反向测试：故意把一处原值写错再跑，脚本整体停下，两份数据的 SHA-256 都没变（[evidence/fix-sources-4-abort.log](evidence/fix-sources-4-abort.log)）。
  - **第五轮**（[fixes-5.json](fixes-5.json)，39 处，见 [evidence/fix-sources-5.log](evidence/fix-sources-5.log)）：按用户对 7 项开放决策的决定，新增 2 条记录，加引 3 处，撤下 15 处，改 1 条事实的值和状态，改 6 条事实的注释、3 条记录的备注；8 条栏目列表页记录因此不再被引用，删掉。脚本放在 [evidence/fix-sources-5.py](evidence/fix-sources-5.py)，比第四轮多了新增记录、加引、改值三种操作；改完还要核对记录数、网址数、状态分布，和 fixes 文件里写的预期对不上也整体停下。反向测试同样做了一次，两份数据的 SHA-256 都没变，也没留下临时文件（[evidence/fix-sources-5-abort.log](evidence/fix-sources-5-abort.log)）。
- **测试**：新增 `tests/unit/sources-list.test.ts`，共 9 项：同一网址只列一次、同一网址的标题、发布方和日期必须一致、标题里不能有调研备注和网站名、〔〕必须包住整个标题、每条记录都要有事实引用。

## 撤掉的 7 处

| 事实 | 撤掉的出处 | 为什么 | 剩下的出处里写着什么 |
|---|---|---|---|
| sz17.docking | sz17.S7 | 这页报道的是神舟二十一号对接，没写神舟十七号 | S6：「神舟十七号载人飞船成功对接于空间站天和核心舱前向端口」 |
| sz19.docking | sz19.S11 | 同一篇神舟二十一号的报道，全文没有出现神舟十九号 | S5（当天的对接报道）：「成功对接于空间站天和核心舱前向端口」，标题是「神舟十九号载人飞船与空间站组合体完成自主快速交会对接」 |
| sz9.docking | sz9.S11 | 这页是神舟十号的发布会实录，只把神舟八号、神舟九号合起来说成「共4次交会对接」，没有单独说神舟九号，也没有提到刘旺 | S6：「航天员刘旺操作平移和姿态控制手柄」；S5：「天宫一号与神舟九号成功实现自动交会对接」 |
| sz21.eva | sz21.S11 | 这页是神舟二十号返回的消息，只写到 2025-12-09 那一次出舱，没写出舱次数，也没写人员和时长 | S8：「乘组进行了3次出舱活动」；S5（就是 12-09 那一次）：「经过约8小时的出舱活动」「出舱航天员张陆、武飞」 |
| sz22.docking | sz22.S5 | 这页讲的是神舟二十三号的研制，只顺带说这项技术「经过神舟二十一号和神舟二十二号应急发射的多次验证」，没写对接端口。这句是子代理读到的；正文要靠脚本渲染，主线程离线没法复核 | S4：「自主快速交会对接」「天和核心舱前向端口」 |
| sz22.return_note | sz22.S7 | 这页只能支持「上行舷窗裂纹处置装置」这一句，页面里的「无人状态」说的是神舟二十号返回 | S1 三句都有：「神舟二十二号飞船为无人状态，装载了……针对神舟二十号飞船舷窗裂纹的处置装置」「后续将作为神舟二十一号航天员乘组的返回飞船」 |
| sz15.story | sz15.S16 | 这页是视频页，正文只有一句「执着坚守近25年终圆飞天梦想的邓清明」，「1998年1月」「备份」「24年10个月」都搜不到 | S9：「1998年1月5日，邓清明成为航天员大队其中一员」「邓清明作为“备份”」「首次以主份的身份在这里亮相。为了这一刻，他整整等了24年10个月」 |

有两处只支持部分内容，但留下了，理由如下：

- **sz20.eva 的 S10**：总数「4次」只有这一页写明；每次的人员和时长，由另外四篇出舱报道 S6 到 S9 支持。
- **sz21.story 的 S11**：「配合舷窗裂纹的应急处置」这层用途只有这一页写了；「第一次出舱」「巡检拍照」由 S5 支持。

另外，sz22.docking 的 S1 里没有「快速」两个字，「快速」靠 S4 逐字支持。

## 只看过搜索摘要的 9 个出处

| 出处 | 支撑的事实 | 原文里的句子 | 结果 |
|---|---|---|---|
| sz19.S5 | sz19.docking | 「成功对接于空间站天和核心舱前向端口」 | 通过 |
| ms0916.M16 | program.tiangong1_launch_bjt | 「北京时间9月29日晚21时16分……“天宫一号”目标飞行器发射升空」 | 通过 |
| ms0916.M17 | program.tiangong1_launch_bjt | 「２１时１６分０３秒」，页面没有显示日期，只支持时刻；日期由 M16 等支持 | 通过（时刻） |
| sz17.S9 | sz17.eva | 两次出舱的人员、「约7.5小时」「约8小时」「除了完成两次出舱任务」 | 通过 |
| sz20.S4 | sz20.crew | 「陈冬担任指令长」「航天驾驶员陈中瑞、飞行工程师王杰」 | 通过 |
| sz23.S4 | sz23.launch_bjt | 「5月24日23时08分」 | 通过 |
| sz7.S13 | sz7.landing_bjt | 「北京时间9月28日17点37分，神舟七号载人飞船返回舱安全着陆」 | 通过 |
| sz7.S14 | sz7.landing_bjt、sz7.duration | 「１７时３７分，飞船成功着陆」「距翟志刚他们离开大地２天又２０小时２７分钟」（原文是全角数字） | 通过 |
| sz15.S16 | sz15.story | 视频页，三处关键词都搜不到 | 撤掉 |

sz7.S13 的网页标题结尾多一个逗号（「神舟七号载人航天飞行任务圆满完成，」），像是被截断了；列表里略去这个逗号，备注里写明。

## 第四轮：复读其余 88 条记录

第 5 步「验证」，执行方 Claude Code，2026-11-27。

前三轮之后，`sources.json` 里还有 88 条记录（81 个网址）写着「主线程未复读」。这些页面调研时分项人员打开过，主线程没有复读，其中 25 条的引文还是依据压缩前的摘要写的。这一轮由主线程逐页打开原文，比对每条记录的标题、日期、发布方，以及它支撑的每一对「事实—出处」。只读官方原页，没有用转载页代替。

- **怎么读的**：23 页用 curl 经本机代理取回，去掉标签后逐句搜索，全角数字按半角也搜一遍。其余 58 页 curl 读不到（cmse.gov.cn、cnsa.gov.cn、www.gov.cn 连不上，big5.cctv.com 返回 403，epaper.gmw.cn 空回复），改用 web-reader 读：文本模式，不取图，不用缓存。
- **记在哪里**：每页的标题、日期、发布方，每一对的判断和原文句子，逐条在 [evidence/main-thread-reread-4.log](evidence/main-thread-reread-4.log)；机器可读的版本是 [evidence/main-thread-reread-4.json](evidence/main-thread-reread-4.json)。每条记录的 `access` 备注改成「2026-11-27 打开原文核对（curl 或 web-reader）」，有出入的写在备注后半句。备注不上页面。
- **怎么判断**：
  - 支持：页面写着这个值，或者意思相同的话。
  - 部分支持：只写了一部分。比如发射前公布的计划，只有日期没有时刻，驻留时长按月写，只写其中一次出舱或只写次数。
  - 不支持：页面没写，或者写的是另一个数。
  - conflict 和 na 条目没有单一取值，不上页面，核对的是注释里写这一页的那句话。

### 结果

| 项目 | 数量 |
|---|---|
| 网址 / 记录 | 81 / 88 |
| 「事实—出处」对 | 189：上页面的 179 对，不上页面的 10 对 |
| 支持 | 139 |
| 部分支持 | 46 |
| 不支持 | 4：撤下 3 对，1 对待决策 |

部分支持的 46 对，按原因分：

| 原因 | 对数 |
|---|---|
| 发射前公布的计划或任务目的 | 13 |
| 只有日期，没有时刻 | 6 |
| 驻留时长按月写 | 4 |
| 只写其中一次出舱，或只写次数 | 19 |
| 对接只写自动或手控一种 | 2 |
| 人物故事只写一部分 | 2 |

这些事实大多另有出处完整支持，例外有两种。出舱几条（sz12—sz16 的 eva）的每个出处都只写一次出舱，逐条核对过，合起来人员、时长、次数都齐，只有 sz13.eva 的总数没有出处写明（决策 3）。sz15.headline 只有一个出处，而且只写了计划（决策 2）。

### 不一致，逐条

| # | 记录或事实 | 页面上是什么 | 处理 |
|---|---|---|---|
| 1 | sz10.S11 的日期 | 记录是 2018-01-30，取自网址路径；页面显示「2018-1-31」，publishDate 20180131144306 | 改为 2018-01-31 |
| 2 | sz16.S11 的日期 | 记录是 2023-05-29，取的是电头「新华社酒泉5月29日电」；网页发布时间是 2023-05-30 00:22:01。新华网的其他记录都按网页发布时间记，同一篇文章的另一个网址 sz11.S11 也记 2023-05-30 | 改为 2023-05-30 |
| 3 | sz10.S6 的标题 | 记录是「神舟十号载人飞行任务第二场新闻发布会（王兆耀通报任务情况）」；原标题没有括号里的话，那是调研时加的说明 | 去掉括号 |
| 4 | sz12.docking 引 sz12.S7 | 这页只写撤离：「神舟十二号载人飞船与空间站天和核心舱成功实施分离」，没写对接端口，也没写对接方式 | 撤下；S7 仍支撑 sz12.duration（「90天」） |
| 5 | sz12.docking 引 sz12.S8 | 这页讲的是撤离以后的「绕飞及径向交会试验」 | 撤下；这条记录不再被任何事实引用，删掉，页面出处从 194 条变成 193 条 |
| 6 | sz13.headline 引 sz13.S2 | 发射前的发布会，只有计划：「三是航天员将首次在轨驻留6个月」 | 撤下 |
| 7 | sz11.duration 引 sz11.S7 | 「为期30天的驻留」，是组合体驻留，没有 33 天；注释有意引它来说明组合体驻留 30 天 | 没改，见决策 1 |
| 8 | sz15.headline 引 sz15.S1 | 唯一的出处，写的是发射前的任务目的 | 没改，见决策 2 |
| 9 | sz13.eva 的「2次」 | 现有出处 S5—S8 分别写第一次、第二次；写明总数的 S11 不在这条事实的 src 里 | 没改，见决策 3 |
| 10 | sz13.S4、sz13.S13 的发布方 | 页面来源栏写「新华每日电讯」「中国载人航天」，记录写「新华网」 | 没改，见决策 4 |
| 11 | sz11.S9、sz10.S10、sz9.S10 的日期 | 页面不显示日期，网址路径和 metadata pubDate 对不上 | 没改，见决策 5 |
| 12 | sz11.landing_bjt（conflict） | 5 页里 13:59 和 14:03 都有，逐页和注释所记一致 | 没改，见决策 6 |

撤下的 3 处，留下的出处同一轮读过，原文都写着那句话：

- sz12.docking：S3「于北京时间2021年6月17日15时54分，采用自主快速交会对接模式成功对接于天和核心舱前向端口」，S4 有同一句。
- sz13.headline：S13「创造了中国航天员连续在轨飞行时间的最长纪录」。

另有几页和记录一致，但读的时候要注意：

- sz9.S7 是央视网的繁体转码页，标题和记录里的简体标题逐字对应。
- sz9.S8 的标题只差破折号前一个空格。
- sz15.S1、sz12.S1、sz10.S2 页面显示的发布日期和网址路径不同：2022-11-28 对 20221129，2021-06-17 对 20210616，2013-06-10 对 2020 年重新上架的 202003。记录按页面显示的日期记，一致。

### 每条记录

88 条记录都是 2026-11-27 复读的。「页面」一栏的编号（p00—p80）对应日志里的条目。表里的「部分」指部分支持。

| 记录 | 页面（日志里的编号） | 复读 | 标题 · 日期 · 发布方 | 支撑的事实 |
|---|---|---|---|---|
| ms0916.M1 | p24 cmse.gov.cn | 11-27 web-reader | 一致 | tiangong1_launch_bjt 部分；tiangong2_launch_bjt 部分；cz5b_maiden_bjt 部分；tianhe_launch_bjt 部分；wentian_launch_bjt 部分 |
| ms0916.M2 | p56 cmse.gov.cn | 11-27 web-reader | 一致 | tiangong1_launch_bjt 支持 |
| ms0916.M4 | p80 xinhuanet.com | 11-27 curl | 一致 | tiangong2_launch_bjt 支持 |
| ms0916.M5 | p48 cmse.gov.cn | 11-27 web-reader | 一致 | tiangong2_launch_bjt 部分 |
| ms0916.M7 | p15 cmse.gov.cn | 11-27 web-reader | 一致 | tianhe_launch_bjt 支持 |
| ms0916.M8 | p23 cmse.gov.cn | 11-27 web-reader | 一致 | wentian_launch_bjt 支持 |
| ms0916.M9 | p25 cmse.gov.cn | 11-27 web-reader | 一致 | mengtian_launch_bjt 支持 |
| ms0916.M10 | p26 cmse.gov.cn | 11-27 web-reader | 一致 | t_shape_complete_bjt 支持 |
| ms0916.M12 | p33 cmse.gov.cn | 11-27 web-reader | 一致 | station_built 支持 |
| sz9.S2 | p53 cmse.gov.cn | 11-27 web-reader | 一致 | rocket 支持；crew 支持；commander 支持；eva 与注释一致（本次无出舱，不上页面） |
| sz9.S3 | p18 cmse.gov.cn | 11-27 web-reader | 一致 | crew 支持；story 支持 |
| sz9.S4 | p19 cmse.gov.cn | 11-27 web-reader | 一致 | crew 支持 |
| sz9.S7 | p00 big5.cctv.com | 11-27 web-reader | 一致（繁体转码页） | launch_bjt 支持；launch_site 支持；landing_bjt 支持；duration 支持 |
| sz9.S8 | p58 cnsa.gov.cn | 11-27 web-reader | 一致 | launch_bjt 支持；rocket 支持；docking 支持；landing_bjt 支持；duration 支持；story 部分 |
| sz9.S9 | p24 cmse.gov.cn | 11-27 web-reader | 一致 | crew 支持 |
| sz9.S10 | p14 cmse.gov.cn | 11-27 web-reader | 日期待确认（决策 5） | crew 支持 |
| sz10.S2 | p55 cmse.gov.cn | 11-27 web-reader | 一致 | rocket 支持；crew 支持；commander 支持；docking 部分；eva 与注释一致（本次无出舱，不上页面）；duration 部分 |
| sz10.S3 | p20 cmse.gov.cn | 11-27 web-reader | 一致 | docking 部分 |
| sz10.S4 | p61 cnsa.gov.cn | 11-27 web-reader | 一致 | docking 部分 |
| sz10.S6 | p09 cmse.gov.cn | 11-27 web-reader | 标题带调研说明，已去掉 | launch_bjt 支持；launch_site 支持；crew 支持；docking 支持；landing_bjt 支持 |
| sz10.S7 | p08 cmse.gov.cn | 11-27 web-reader | 一致 | duration 支持 |
| sz10.S8 | p57 cnsa.gov.cn | 11-27 web-reader | 一致 | crew 支持；landing_bjt 支持；story 部分 |
| sz10.S9 | p24 cmse.gov.cn | 11-27 web-reader | 一致 | headline 支持 |
| sz10.S10 | p14 cmse.gov.cn | 11-27 web-reader | 日期待确认（决策 5） | crew 支持 |
| sz10.S11 | p05 news.cctv.com | 11-27 curl | 日期不一致，已改为 2018-01-31 | story 支持 |
| sz10.S12 | p04 epaper.gmw.cn | 11-27 web-reader | 一致 | crew 支持 |
| sz11.S1 | p10 cmse.gov.cn | 11-27 web-reader | 一致 | launch_bjt 支持；launch_site 支持；rocket 支持；docking 部分 |
| sz11.S2 | p54 cmse.gov.cn | 11-27 web-reader | 一致 | launch_bjt 部分；rocket 支持；crew 支持；commander 支持；eva 与注释一致（本次无出舱，不上页面） |
| sz11.S3 | p78 xinhuanet.com | 11-27 curl | 一致 | docking 支持 |
| sz11.S4 | p12 cmse.gov.cn | 11-27 web-reader | 一致 | launch_bjt 支持；launch_site 支持；docking 支持；eva 与注释一致（本次无出舱，不上页面）；landing_bjt 与注释一致（conflict，不上页面）；landing_date 支持 |
| sz11.S5 | p11 cmse.gov.cn | 11-27 web-reader | 一致 | landing_bjt 与注释一致（conflict，不上页面）；landing_date 支持 |
| sz11.S6 | p79 xinhuanet.com | 11-27 curl | 一致 | landing_bjt 与注释一致（conflict，不上页面）；landing_date 支持 |
| sz11.S7 | p01 cpc.people.com.cn | 11-27 curl | 一致 | docking 支持；landing_bjt 与注释一致（conflict，不上页面）；landing_date 支持；duration 不支持（决策 1）；headline 支持 |
| sz11.S8 | p24 cmse.gov.cn | 11-27 web-reader | 一致 | eva 与注释一致（本次无出舱，不上页面）；headline 支持 |
| sz11.S9 | p13 cmse.gov.cn | 11-27 web-reader | 日期待确认（决策 5） | crew 支持；landing_bjt 与注释一致（conflict，不上页面）；landing_date 支持；duration 支持 |
| sz11.S10 | p41 cmse.gov.cn | 11-27 web-reader | 一致 | duration 支持 |
| sz11.S11 | p76 news.cn | 11-27 curl | 一致 | story 支持 |
| sz12.S1 | p43 cmse.gov.cn | 11-27 web-reader | 一致 | launch_bjt 支持；launch_site 支持；rocket 支持 |
| sz12.S2 | p59 cnsa.gov.cn | 11-27 web-reader | 一致 | launch_bjt 部分；rocket 支持；crew 支持；commander 支持 |
| sz12.S3 | p60 cnsa.gov.cn | 11-27 web-reader | 一致 | docking 支持 |
| sz12.S4 | p02 cpc.people.com.cn | 11-27 curl | 一致 | launch_bjt 支持；launch_site 支持；docking 支持；headline 支持 |
| sz12.S5 | p44 cmse.gov.cn | 11-27 web-reader | 一致 | eva 部分 |
| sz12.S6 | p17 cmse.gov.cn | 11-27 web-reader | 一致 | eva 部分 |
| sz12.S7 | p45 cmse.gov.cn | 11-27 web-reader | 一致 | docking 不支持，撤下；duration 支持 |
| sz12.S8 | p46 cmse.gov.cn | 11-27 web-reader | 一致；撤下后不再被引用，已删 | docking 不支持，撤下 |
| sz12.S9 | p47 cmse.gov.cn | 11-27 web-reader | 一致 | landing_bjt 支持；duration 部分 |
| sz12.S10 | p24 cmse.gov.cn | 11-27 web-reader | 一致 | duration 部分 |
| sz12.S11 | p16 cmse.gov.cn | 11-27 web-reader | 一致 | crew 支持 |
| sz12.S12 | p64 news.cn | 11-27 curl | 一致 | story 支持 |
| sz12.S14 | p03 cpc.people.com.cn | 11-27 curl | 一致 | crew 支持；headline 支持 |
| sz12.S15 | p41 cmse.gov.cn | 11-27 web-reader | 一致 | headline 支持 |
| sz13.S1 | p51 cmse.gov.cn | 11-27 web-reader | 一致 | launch_bjt 支持；launch_site 支持；rocket 支持 |
| sz13.S2 | p50 cmse.gov.cn | 11-27 web-reader | 一致 | rocket 支持；crew 支持；commander 支持；docking 部分；headline 不支持，撤下 |
| sz13.S3 | p70 news.cn | 11-27 curl | 一致 | docking 支持 |
| sz13.S4 | p71 news.cn | 11-27 curl | 发布方写法不同（决策 4） | story 支持 |
| sz13.S5 | p52 cmse.gov.cn | 11-27 web-reader | 一致 | eva 部分 |
| sz13.S6 | p73 news.cn | 11-27 curl | 一致 | eva 部分 |
| sz13.S7 | p74 news.cn | 11-27 curl | 一致 | eva 部分 |
| sz13.S8 | p62 gov.cn | 11-27 web-reader | 一致 | eva 部分 |
| sz13.S11 | p65 news.cn | 11-27 curl | 一致 | landing_bjt 支持；duration 部分 |
| sz13.S13 | p77 xinhuanet.com | 11-27 curl | 发布方写法不同（决策 4） | duration 支持；headline 支持 |
| sz13.S14 | p49 cmse.gov.cn | 11-27 web-reader | 一致 | crew 支持；commander 支持 |
| sz13.S15 | p24 cmse.gov.cn | 11-27 web-reader | 一致 | duration 支持 |
| sz14.S1 | p63 gov.cn | 11-27 web-reader | 一致 | launch_bjt 支持；launch_site 支持；rocket 支持 |
| sz14.S2 | p21 cmse.gov.cn | 11-27 web-reader | 一致 | launch_bjt 部分；rocket 支持；crew 支持；commander 支持；docking 部分 |
| sz14.S3 | p22 cmse.gov.cn | 11-27 web-reader | 一致 | docking 支持 |
| sz14.S4 | p66 news.cn | 11-27 curl | 一致 | eva 部分 |
| sz14.S5 | p69 news.cn | 11-27 curl | 一致 | eva 部分 |
| sz14.S6 | p27 cmse.gov.cn | 11-27 web-reader | 一致 | eva 部分 |
| sz14.S7 | p31 cmse.gov.cn | 11-27 web-reader | 一致 | eva 部分；landing_bjt 支持；duration 部分 |
| sz14.S8 | p75 news.cn | 11-27 curl | 一致 | eva 部分；duration 支持；headline 支持；story 支持 |
| sz15.S1 | p28 cmse.gov.cn | 11-27 web-reader | 一致 | launch_bjt 部分；rocket 支持；crew 支持；commander 支持；docking 部分；headline 部分（决策 2） |
| sz15.S2 | p29 cmse.gov.cn | 11-27 web-reader | 一致 | launch_bjt 支持；launch_site 支持；rocket 支持 |
| sz15.S3 | p30 cmse.gov.cn | 11-27 web-reader | 一致 | docking 支持 |
| sz15.S6 | p39 cmse.gov.cn | 11-27 web-reader | 一致 | eva 部分；landing_bjt 支持 |
| sz15.S7 | p68 news.cn | 11-27 curl | 一致 | duration 支持 |
| sz15.S10 | p32 cmse.gov.cn | 11-27 web-reader | 一致 | eva 部分 |
| sz15.S11 | p06 paper.people.com.cn | 11-27 curl | 一致 | crew 支持；eva 部分 |
| sz15.S12 | p07 chinanews.com.cn | 11-27 curl | 一致 | eva 部分 |
| sz15.S13 | p34 cmse.gov.cn | 11-27 web-reader | 一致 | eva 部分 |
| sz15.S14 | p35 cmse.gov.cn | 11-27 web-reader | 一致 | eva 部分 |
| sz16.S1 | p36 cmse.gov.cn | 11-27 web-reader | 一致 | launch_bjt 部分；rocket 支持；crew 支持；docking 部分；headline 支持 |
| sz16.S2 | p37 cmse.gov.cn | 11-27 web-reader | 一致 | launch_bjt 支持；launch_site 支持；rocket 支持 |
| sz16.S3 | p38 cmse.gov.cn | 11-27 web-reader | 一致 | docking 支持 |
| sz16.S5 | p42 cmse.gov.cn | 11-27 web-reader | 一致 | eva 部分；landing_bjt 支持；duration 支持 |
| sz16.S6 | p40 cmse.gov.cn | 11-27 web-reader | 一致 | eva 部分 |
| sz16.S10 | p67 news.cn | 11-27 curl | 一致 | crew 支持；commander 支持；headline 支持 |
| sz16.S11 | p72 news.cn | 11-27 curl | 日期不一致，已改为 2023-05-30 | crew 支持；headline 支持；story 支持 |

## 第五轮：按决定处理 7 项开放决策

第 4 步「开发」到第 5 步「验证」，执行方 Claude Code，2026-11-28。用户让按建议处理第 4 轮留下的 7 项开放决策。第 7 项的原建议做不了，问过用户以后改选。

- **怎么改的**：先写 [fixes-5.json](fixes-5.json)，再由 [evidence/fix-sources-5.py](evidence/fix-sources-5.py) 执行，一共 39 处，逐条见 [evidence/fix-sources-5.log](evidence/fix-sources-5.log)。
- **读了哪些页**：当天由主线程用 web-reader 打开 21 页，没有用子代理：4 个栏目列表页、7 个任务详情页、10 个出处页。神舟二十二号的详情页两次都返回 500，没读到。读到的 26 对「事实—出处」里，支持 13 对，部分支持 2 对，不支持 11 对。不支持的 11 对都是列表页已经不列那项任务，值本身没错。
- **记在哪里**：逐页记录在 [evidence/main-thread-reread-5.log](evidence/main-thread-reread-5.log)，机器可读的是 [evidence/main-thread-reread-5.json](evidence/main-thread-reread-5.json)。另外用搜索找过详情页的网址，没有引用搜索结果。

### 每项怎么处理的

| # | 决策 | 选的 | 做了什么 |
|---|---|---|---|
| 1 | sz11.duration 的 sz11.S7 | A | 撤下 S7，注释里引 S7 的半句删掉。留下的 S9 写「33天！景海鹏、陈冬刷新中国航天员太空驻留时间的纪录」，S10 写「两名航天员顺利完成33天中期驻留」 |
| 2 | sz15.headline 只有发射前的 S1 | A | 新增记录 sz15.S18，就是 sz14.S7 那一页（神舟十四号着陆通稿），加引到 sz15.headline：「与神舟十五号航天员首次完成在轨交接班」。出处按任务分组，所以同一页给神舟十五号另记一条，页面上仍只列一次 |
| 3 | sz13.eva 的「2次」 | A | 加引 sz13.S11：「航天员在轨飞行期间，先后进行了2次出舱活动」。这页只写次数，算部分支持；人员和时长仍由 S5—S8 支持 |
| 4 | sz13.S4、sz13.S13 的发布方 | B | 不改数据，等统一核对 38 条「新华网」记录的来源栏时一起改，见[开放决策清单](#开放决策清单) |
| 5 | 3 条日期 | A | 日期保持网址路径。sz11.S9、sz10.S10、sz9.S10 备注里的「待确认」改成已定，并写明工程网 art/ 下的 pubDate 不可靠 |
| 6 | 神舟十一号着陆时刻 | A | 取 2016-11-18 13:59，状态从 conflict 改成 verified，上页面。注释仍写着两个时刻各出自哪页。5 个出处第 4 轮都读过：S6、S7、S9 只写 13:59；S5 正文写 13:59，页面摘要写 14:03；S4 通报开头写 14:03，按流程叙述的段落写 13:59 |
| 7 | 栏目列表页会往后挪 | 改选 | 见下 |

### 第 7 项为什么改选

原建议是改引各任务自己的详情页。2026-11-28 打开 7 个详情页，正文都没有发射时刻。神舟一号、五号、六号只写到月份，五号、六号的火箭只写「长征二号F」，没有「遥五」「遥六」。长征五号B首飞、神舟九号、神舟十号、神舟二十一号的栏目页只有新闻列表。这些数据只写在「飞行任务」栏目列表页上。

列表页又确实挪了。2026-11-27 第一轮读的时候，index_3 的分页条写「共5页」。两天读到的对比如下：

| 网址 | 11-27 列的 | 11-28 列的 |
|---|---|---|
| /fxrw/ | 天舟九号至神舟二十四号 | 不变 |
| /fxrw/index_3.html | 长征五号B首飞至神舟七号 | 神舟十四号至天舟二号 |
| /fxrw/index_4.html | 神舟六号至神舟一号 | 天和核心舱至神舟八号 |
| /fxrw/index_5.html | 没读 | 神舟七号至神舟二号 |

首页没变，后面几页多出 7 个条目，网站没有说明原因。线上第 3 版引的 8 条列表页记录里，有 6 条所在的那一页已经不列那项任务了。值本身没错，只是换到了别的页。

问过用户以后，改成撤下全部 8 条列表页记录（3 个网址）。这 8 条记录支撑 14 条事实。其中 13 条留下的出处写着同样的值，当天复读过或第 4 轮读过。剩下一条是长征五号B首飞的发射时刻：撤下以后只剩大事记，大事记只写日期。所以补引国家航天局《长征五号B运载火箭首飞成功》（ms0916.M18）。

| 事实 | 撤下的列表页记录 | 留下的出处里写着什么 |
|---|---|---|
| program.cz5b_maiden_bjt | ms0916.M6 | M18（新加）：「2020年5月5日18时00分，长征五号B运载火箭……在我国文昌航天发射场点火升空」 |
| program.emergency_launch | cu1724.C16 | C17：「中国载人航天工程首次应急发射任务取得圆满成功」 |
| sz1.launch_bjt | sz1.S13 | S1：「发射时间 ： 1999年11月20日6时30分7秒」 |
| sz5.launch_bjt | sz5.S12 | S1：「发射时间 ： 2003年10月15日9时整」；S10 也写着 |
| sz5.rocket | sz5.S12 | S1：「运载火箭 ： 新型长征二号F遥五火箭」 |
| sz6.rocket | sz6.S11 | S1：「运载火箭 ： 新型长征二号F遥六火箭」 |
| sz9 的发射时刻、地点、火箭 | sz9.S1 | S7：「神舟九號於６月１６日１８時３７分由酒泉衛星發射中心發射升空」；S2：「长征二号F 遥九火箭」；S8 时刻和火箭都有（第 4 轮读过） |
| sz10 的发射时刻、地点、火箭 | sz10.S1 | S6：「2013年6月11日17时38分，神舟十号飞船承载着3名航天员在酒泉卫星发射中心，由长征二号F运载火箭成功发射」；S2：「长征二号F遥十火箭」（第 4 轮读过） |
| sz21 的发射时刻、地点 | sz21.S1 | S4：「10月31日23时44分，搭载神舟二十一号载人飞船的长征二号F遥二十一运载火箭在酒泉卫星发射中心点火发射」 |

撤下理由里还写了一句「任务自己的详情页正文没有这项数据」。7 个详情页读到了，确实没有。神舟二十二号的详情页 /fxrw/SZ22/ 两次 web-reader 都返回 500，没读到，这一句对它待确认。撤下 cu1724.C16 不靠这一句：用户选的是撤下全部列表页记录，留下的 C17 写着同样的内容。

### 结果

| 项目 | 第 4 轮之后 | 第 5 轮之后 |
|---|---|---|
| 记录 | 263 | 257：新增 2 条，删掉 8 条列表页记录 |
| 数据里的网址 | 195 | 193 |
| 页面列的出处 | 193 | 191：撤下 3 个列表页网址，补 1 个国家航天局网址 |
| 〔〕说明 | 3 个网址，导语里有那句注 | 没有了，导语里的注也不显示了 |
| 页面上的「事实—出处」对 | 534 | 527：撤下 15 对，加引 3 对，sz11.landing_bjt 上页面带进 5 对 |
| 逐对核对过 | 201 | 217：主线程 213 对，另外 4 对只有子代理读过 |
| 已核对的对里不支持的 | 1（sz11.duration@S7） | 0 |
| 备注写着「待确认」的记录 | 3 | 0 |
| 事实的状态 | verified 280，conflict 5，na 29，pending 6 | verified 281，conflict 4，na 29，pending 6 |

构建后在页面上数过：191 个链接，191 个不同网址，导语写的也是 191 条；没有〔〕说明；html 里没有「待确认」；神舟十一号的「返回」一栏显示 2016.11.18 13:59（[results.json](results.json) 的 `built_page`）。`npm run check` 通过：13 个测试文件 126 项，validate 读到 25 次任务、257 条出处，dist 指纹 `f824a6b2…`（[evidence/check-5.log](evidence/check-5.log)）。

## 怎么核对的

- **主线程用 curl 复读了 9 页**，把正文里的关键句逐一搜了一遍，全角、半角数字都搜，输出见 [evidence/main-thread-curl.log](evidence/main-thread-curl.log)。
- **主线程用 web-reader 复读了 15 页**，见 [evidence/main-thread-webreader.log](evidence/main-thread-webreader.log)。cmse.gov.cn 和 cnsa.gov.cn 这两个网站，从本机用 curl 连不上，只能用 web-reader 读。
- **子代理用 web-reader 读了 15 处出处和 14 个标题**，原始结果见 [evidence/subagent-verify.json](evidence/subagent-verify.json)。子代理的结论只当线索用：每撤一处出处之前，主线程都先确认剩下的出处确实写着那句话。主线程抽查了子代理读过的 5 项，结论全部一致。
- **第四轮由主线程读完 81 个网址**：curl 23 页，web-reader 58 页，没有用子代理。每页读到了什么，见 [evidence/main-thread-reread-4.log](evidence/main-thread-reread-4.log)。
- **第五轮由主线程用 web-reader 读了 21 页**，1 页没读到，没有用子代理。每页读到了什么，见 [evidence/main-thread-reread-5.log](evidence/main-thread-reread-5.log)。生成这份记录时，每一句引文都和当时保存下来的 web-reader 原文逐字比对过，对不上就不写。
- 逐对的核对记录（谁读的、读到哪句、怎么处理）都在 [results.json](results.json) 的 `support_checks` 里，共 250 条，其中第 4 轮 189 条，第 5 轮 27 条。

## 没有验证的（待确认）

- 中文字体在门禁之后换过（补「众」），换完以后没有重跑门禁；新子集里「众」宽 1 em，和其他汉字一样，推断行宽不变，没有实测，见[部署验证报告](../deploy/VERIFICATION_REPORT.md)。
- 页面上一共有 527 对「事实—出处」，逐对核对过 217 对：主线程 213 对，另外 4 对只有子代理读过。其余 310 对仍依赖调研阶段的记录，这些记录的备注是「已打开原文」或者没有备注，这几轮都没有逐对重读。`sources.json` 里已经没有写着「主线程未复读」或「待确认」的记录。
- cmse.gov.cn、cnsa.gov.cn、www.gov.cn、big5.cctv.com、epaper.gmw.cn 这五个站点，从本机用 curl 读不到，只用 web-reader 读过，没有第二种工具交叉核对。
- 神舟二十二号的详情页 /fxrw/SZ22/ 没读到：2026-11-28 两次 web-reader 都返回 500。撤下 cu1724.C16 的理由里「任务自己的详情页正文没有这项数据」这一句，对它待确认。
- sz11.S9、sz10.S10、sz9.S10 的日期按网址路径记，这是决策 5 定的。三页正文都不显示日期，metadata pubDate 不可靠，没有第三种依据。
- sz13.S4、sz13.S13 的发布方没改（决策 4 选 B），等统一核对 38 条「新华网」记录的来源栏时一起改。
- 9 个国家航天局页面的标题和日期，只有子代理读过。主线程抽查了同一批里的 3 页，和子代理读到的逐字一致。
- sz5.S10（中国航天科技集团「载人飞船」页）第 5 轮只读到正文，标题和日期没读到，沿用调研时的记录。
- sz23.S10 也只看过搜索摘要，没有打开。它只支撑一条待确认的事实，那条事实不上页面，所以这次没有处理。

## 开放决策清单

第 4 轮留下的 7 项，用户 2026-11-28 都定了：1、2、3、5、6 选 A，4 选 B，7 改选「撤下列表页，补 1 条」。处理结果见上面的[第五轮](#第五轮按决定处理-7-项开放决策)。

还要你拍板的 1 项：

1. **统一核对 38 条「新华网」记录的来源栏**（决策 4 留下的）：sz13.S4、sz13.S13 的页面来源栏写的是「新华每日电讯」「中国载人航天」，记录都写「新华网」。其余 36 条的来源栏没有逐条看过。
   - A：下一轮做。主线程逐页读这 38 页的来源栏，转载的统一写成「新华网（来源：原发方）」。
   - B：不做，保持现状。
   - 建议 A：别的网站的转载记录都写成「主站（来源：原发方）」，只有新华网这 38 条没这样核对过。

### 第 4 轮的 7 项（原文，已处理）

1. **sz11.duration 的 sz11.S7**：页面只写「为期30天的驻留」，说的是组合体驻留，没有 33 天。注释有意引它，用来说明「其中组合体驻留30天」。
   - A：撤下 S7，注释里引 S7 的半句一起改掉。
   - B：保留。
   - 建议 A：页面上显示的是「33天」，S7 不支撑这个数。
2. **sz15.headline 只有发射前的 sz15.S1**：S1 的任务目的逐字写着「实现航天员乘组首次在轨轮换」，但那是计划。sz14.S7（神舟十四号着陆通稿）写着结果：「与神舟十五号航天员首次完成在轨交接班」。
   - A：给 sz15.headline 加引 sz14.S7。修复脚本要新增「加引」操作。
   - B：保持现状。
   - 建议 A。
3. **sz13.eva 的「2次」没有出处写明**：现有四个出处 S5—S8 分别写第一次、第二次出舱。sz13.S11 写着「先后进行了2次出舱活动」，注释也说总数出自 S11，但 S11 不在 sz13.eva 的 src 里。
   - A：给 sz13.eva 加引 sz13.S11。
   - B：保持现状。
   - 建议 A。
4. **sz13.S4、sz13.S13 的发布方写法**：页面来源栏分别写「新华每日电讯」「中国载人航天」，记录都写「新华网」。现有的转载记录多写成「主站（来源：原发方）」。
   - A：改成「新华网（来源：新华每日电讯）」「新华网（来源：中国载人航天）」。
   - B：先不改，等统一核对 38 条「新华网」记录的来源栏时一起改。
   - 建议 B：只改两条，会和没核对的那些更不一致。
5. **3 条日期待确认**：sz11.S9 的网址路径是 2017-09-25，metadata pubDate 是 2017-12-08；sz10.S10 与 sz9.S10 是同一网址，路径是 2018-03-28，pubDate 是 2018-03-30。三页正文都不显示日期。工程网 art/ 下的 pubDate 不可靠：sz11.S1 的 pubDate 比它报道的发射时刻还早。
   - A：保持网址路径日期。
   - B：改成 pubDate。
   - 建议 A。
6. **sz11.landing_bjt：13:59 还是 14:03**：第 4 轮读到的 5 页和注释所记一致。4 页正文写 13:59；S4 通报开头写 14:03，按流程叙述的段落写 13:59；S5 正文写 13:59，页面摘要写 14:03。这条是 conflict，不上页面。
   - A：采用 13:59，上页面。这是多数原文和按流程叙述的时刻，上页面要重跑门禁。
   - B：维持 conflict，不上页面。
   - 建议 A，放到下一版。
7. **栏目列表页会往后挪**（上一版留下的）：3 个栏目列表页上引用的条目，等新任务上线，可能挪到下一页。
   - A：改成引用各任务自己的详情页。
   - B：保持现状，每次上线前复查。
   - 建议 A，放到下一版。

## 版式门禁

第 5 轮只改了出处数据，网站代码没改。改完以后跑了第 11 轮门禁，绑定的构建指纹是 `f824a6b25b6ae474d53ef3ae441236da81d879cc56b36e744f9400be78a2d103`，结果在 [../deploy/gate/results.json](../deploy/gate/results.json)：采样 7368 个，对比度检查 14869 行，其余各项都是 0，用时 36 分钟。门禁跑完以后查出新补的 M18 来源栏里有个「众」字不在中文字体子集里，于是按 `src/` 重新生成了字体。字体文件不算进构建指纹；换字体以后没有再跑门禁：用户 2026-11-28 说「门禁过了就直接部署」，见[部署验证报告](../deploy/VERIFICATION_REPORT.md)。

第 3 版：第 4 轮改完以后，网站代码也改了三处（见[部署验证报告](../deploy/VERIFICATION_REPORT.md)），两样一起在第 10 轮门禁上通过。绑定的构建指纹是 `5920bc697cbb1b1fd9318029ee37b662e9b04ad7f834f53f82b4628af3b9fa24`，结果在 [../deploy/gate/results.json](../deploy/gate/results.json)：采样 7120 个，对比度检查 14860 行，其余各项都是 0，用时 36 分钟。中间的第 9 轮测的是页面末尾加维护者信息的那一版（`5f0d20a2…`），出处数据和第 8 轮相同。

更早一版：第 8 轮通过，绑定的构建指纹是 `a12ce76b19b71843d7468cf6da99a4a38f1b42069e774fa375cfa642aac4d3ef`：采样 6848 个，对比度检查 14860 行，其余各项都是 0。第 6、7 轮跑的构建后来又被出处修复改过，都在中途停掉了。

更早那一版的第三轮只改了不上页面的备注。第 8 轮门禁结束后用当时的数据重新构建，指纹仍是 `a12ce76b…`，门禁结果有效。
