# 宣传片字幕出处表

由 `node film/build.mjs` 生成，数据 `src/data/missions.json`（SHA-256 `e41d9a0706069bd6…`）。
「截取」= 字幕是该条已核验事实的子序列（只删字，不增字、不换序）；「数字」= 数字按事实原文出现；「日期」= 由事实里的时间排出；「转述」= 片子自己的措辞，依据该条事实，人工核对；「自撰」= 片子自己的话。

| 位置 | 字幕 | 类型 | 出处 | 事实原文 | 结果 |
|---|---|---|---|---|---|
| sz1 first | 中国载人航天工程的首次飞行 | 截取 | sz1.headline | 中国载人航天工程的首次飞行 | 通过 |
| sz1 sub | 北京时间 11 月 20 日 06:30 发射 | 日期 | sz1.launch_bjt | 1999-11-20 06:30 | 通过 |
| sz2 first | 首次在飞船上进行科学实验 | 截取 | sz2.headline | 我国首次在飞船上进行空间生命科学等领域的实验 | 通过 |
| sz3 first | 飞船状态与载人完全一致 | 截取 | sz3.headline | 飞船技术状态与载人状态完全一致 | 通过 |
| sz4 first | 突破我国低温发射纪录 | 截取 | sz4.headline | 突破了我国低温发射的历史纪录 | 通过 |
| sz5 first | 我国首次载人航天飞行 | 截取 | sz5.headline | 我国首次载人航天飞行 | 通过 |
| sz5 sub | 航天员 杨利伟 | 转述 | sz5.crew | 杨利伟 | 通过 |
| sz6 first | 第一艘执行多人多天任务 | 截取 | sz6.headline | 中国第一艘执行多人多天任务的载人飞船 | 通过 |
| sz7 first | 翟志刚完成我国首次空间出舱 | 截取 | sz7.headline | 航天员翟志刚圆满完成我国首次空间出舱任务 | 通过 |
| sz8 first | 首次无人空间交会对接 | 截取 | sz8.headline | 我国首次实现无人空间交会对接 | 通过 |
| sz9 first | 首次手控交会对接 | 截取 | sz9.headline | 我国首次航天员手控交会对接 | 通过 |
| sz10 first | 首次太空授课 | 截取 | sz10.headline | 我国首次太空授课，王亚平成为首位太空教师 | 通过 |
| sz10 sub | 王亚平成为首位太空教师 | 截取 | sz10.headline | 我国首次太空授课，王亚平成为首位太空教师 | 通过 |
| sz11 first | 首次中期在轨驻留 | 截取 | sz11.headline | 首次实现了我国航天员中期在轨驻留 | 通过 |
| sz12 first | 中国人首次进入自己的空间站 | 截取 | sz12.headline | 中国人首次进入自己的空间站 | 通过 |
| sz13 first | 连续在轨最长纪录 | 截取 | sz13.headline | 创造了中国航天员连续在轨飞行时间的最长纪录 | 通过 |
| sz14 first | 首次进入问天、梦天 | 截取 | sz14.headline | 首次进入问天、梦天，开启中国人太空三居室时代 | 通过 |
| sz15 first | 乘组首次在轨轮换 | 截取 | sz15.headline | 实现航天员乘组首次在轨轮换 | 通过 |
| sz16 first | 载荷专家首次飞行 | 截取 | sz16.headline | 航天飞行工程师和载荷专家的首次飞行 | 通过 |
| sz17 first | 首次舱外设施维修 | 截取 | sz17.headline | 我国航天员首次完成在轨航天器舱外设施维修任务 | 通过 |
| sz18 first | 首次在轨水生生态研究 | 截取 | sz18.headline | 将实施国内首次在轨水生生态研究项目 | 通过 |
| sz19 first | 首次迎来90后访客 | 截取 | sz19.headline | 浩瀚太空首次迎来中国90后访客 | 通过 |
| sz20 first | 首次换乘飞船平安归来 | 截取 | sz20.headline | 中国航天员首次通过换乘载人飞船的方式平安归来 | 通过 |
| sz21 first | 交会对接最快纪录 | 截取 | sz21.headline | 创造了神舟飞船与空间站交会对接的最快纪录 | 通过 |
| sz22 first | 首次应急发射 | 截取 | sz22.headline | 中国载人航天史上首次应急发射 | 通过 |
| sz23 first | 首次一年期在轨驻留 | 截取 | sz23.headline | 首次有一名航天员进行一年期在轨驻留 | 通过 |
| sz24 first | 中国空间站首次迎来外籍航天员到访 | 截取 | sz24.headline | 中国空间站首次迎来外籍航天员到访 | 通过 |
| sz24 sub | 北京时间 11 月 25 日 08:18 发射 | 日期 | sz24.launch_bjt | 2026-11-25 08:18 | 通过 |
| step om number | 约 390 公里 | 数字 | program.om_sep_sequence | 两次调姿、轨返分离，在约 390 公里高度完成 | 通过 |
| step om label | 轨返分离 | 截取 | program.om_sep_sequence | 两次调姿、轨返分离，在约 390 公里高度完成 | 通过 |
| step sm number | 约 145 公里 | 数字 | program.sm_fate | 约 145 公里高度与返回舱分离，穿越大气层时烧毁 | 通过 |
| step sm label | 推返分离 | 自撰 |  |  | 通过 |
| step sm note | 推进舱穿越大气层时烧毁 | 转述 | program.sm_fate | 约 145 公里高度与返回舱分离，穿越大气层时烧毁 | 通过 |
| step v number | 约 7 公里/秒 | 数字 | program.reentry_speed | 约 100 公里高度，返回舱以约 7 公里每秒的速度冲进大气层 | 通过 |
| step v label | 返回舱冲进大气层 | 截取 | program.reentry_speed | 约 100 公里高度，返回舱以约 7 公里每秒的速度冲进大气层 | 通过 |
| step bo number | 约 80—40 公里 | 数字 | program.blackout | 约 80 至 40 公里高度，返回舱外形成等离子壳，与地面的无线电通信中断，这一阶段称为「黑障区」 | 通过 |
| step bo label | 黑障区 | 截取 | program.blackout | 约 80 至 40 公里高度，返回舱外形成等离子壳，与地面的无线电通信中断，这一阶段称为「黑障区」 | 通过 |
| step bo note | 与地面的无线电通信中断 | 截取 | program.blackout | 约 80 至 40 公里高度，返回舱外形成等离子壳，与地面的无线电通信中断，这一阶段称为「黑障区」 | 通过 |
| step chute number | 约 10 公里 | 数字 | program.parachute | 约 10 公里高度开伞，三级开伞：引导伞、减速伞，最后是主伞 | 通过 |
| step chute label | 开伞 | 截取 | program.parachute | 约 10 公里高度开伞，三级开伞：引导伞、减速伞，最后是主伞 | 通过 |
| step chute note | 引导伞、减速伞，最后是主伞 | 截取 | program.parachute | 约 10 公里高度开伞，三级开伞：引导伞、减速伞，最后是主伞 | 通过 |
| step area number | 1200 平方米 | 数字 | program.main_chute | 1200 平方米的主伞打开后，下降速度降到每秒 7 到 8 米 | 通过 |
| step area label | 主伞 | 截取 | program.main_chute | 1200 平方米的主伞打开后，下降速度降到每秒 7 到 8 米 | 通过 |
| step area note | 下降速度降到每秒 7 到 8 米 | 截取 | program.main_chute | 1200 平方米的主伞打开后，下降速度降到每秒 7 到 8 米 | 通过 |
| step retro number | 距地面 1 米左右 | 数字 | program.landing | 距地面 1 米左右，4 个着陆反推发动机同时点火，以每秒 2 米左右的速度安全着陆 | 通过 |
| step retro label | 4 个着陆反推发动机同时点火 | 截取 | program.landing | 距地面 1 米左右，4 个着陆反推发动机同时点火，以每秒 2 米左右的速度安全着陆 | 通过 |
| step retro note | 以每秒 2 米左右的速度安全着陆 | 截取 | program.landing | 距地面 1 米左右，4 个着陆反推发动机同时点火，以每秒 2 米左右的速度安全着陆 | 通过 |
| cover title | 神舟 | 自撰 |  |  | 通过 |
| cover span | 1999—2026 | 自撰 | sz1.launch_bjt 1999-11-20 06:30 · sz24.launch_bjt 2026-11-25 08:18 |  | 通过 |
| cover promise | 二十七年，二十四艘神舟，一次看完 | 自撰 | 27 years from the launch years; 24 = the flights in missions.json |  | 通过 |
| cover note | 三维示意动画，非实拍 | 自撰 | what the film is |  | 通过 |
| turn | 每一次出发，都要回家 | 自撰 | the film's premise, not a claim about any flight |  | 通过 |
| payoff | 二十七年，二十四次出发 | 自撰 | 27 years; 24 flights |  | 通过 |
| end disclaimer | 三维示意动画，非实拍 · 非官方科普作品 | 自撰 | what the film is |  | 通过 |
| end domain (international cut) | shenzhou.win | 自撰 | the site |  | 通过 |
