---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: []
---

# 交易工位

## Scope

个人记账工作台。访客在收盘后核对真实成交，不在这里下单。模式是 Operate。

## Audience

使用者本人。桌面浏览器，偶尔在窄屏上回看。没有第二位用户。

## Job

把一笔交易从计划风险记到平仓结果，并让策略规则接受这些结果的检验。

## Constraints

简体中文。无登录。数据在 Supabase，项目暂停时允许本机缓冲。示例账本必须标明是示例。不发明使用者的真实业绩。

## Direction contract

THESIS: 下一笔交易要对照上一笔的计划来记，而不是打开一张行情看板。拒绝以报价和涨跌幅作为第一眼。
OWN-WORLD: 墨绿色侧栏，纸色工作区，白底单据配轻微偏移阴影；盈利用深林绿，亏损用陶土红；数字用 Geist 的等宽数字，中文走苹方。去掉内容后仍能认出这是一本账，不是交易所。
STORY: 先看到这段时间的净结果和资金曲线是否站得住，再打开策略核对当时的规则，然后把新成交连同计划风险记下来。
FIRST VIEWPORT: 左侧 WORKSPACE 栏。标题「交易总览」和一句说明。四个结果数字横排。下方宽表是资金曲线，旁边是纪律执行率。主操作「记录交易」在右上。
FORM: 整页方向由用户给出的四张界面钉死。seed: none (pinned) 「参考这个」：深色侧栏、浅色账本、总览 / 策略 / 记录 / 复盘。
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

签名交互：资金曲线在进入总览时沿路径画一次。`prefers-reduced-motion: reduce` 时直接呈现完整曲线。
