# Hallmark 三套主题 × 两个页面，生成静态 HTML（截图用）。颜色字体全部走 tokens.css 的数值。
import os, html
根 = os.path.dirname(os.path.abspath(__file__))
SEED = "mac-app-8d91·a9ffd052·2026-11-02·r0"

主题 = {
 "ribbon": dict(序=1, 名="Ribbon", 轴="light/grotesk-sans/chromatic-teal", 姿="committed", 招=" · ribbon: machined parts lit from above, one teal signal",
   批="P4 H4 E5 S4 R4 V4 · weakest: H, a calm console reads quiet; the 要你处理 queue carries the eye with the only filled controls",
   刻度="""
  --c-shell: var(--color-paper-2); --c-panel: var(--color-paper); --c-sunk: var(--color-paper-3);
  --r-panel: 14px; --r-ctl: var(--radius-part); --r-box: 8px;
  --panel-edge: var(--edge-light), 0 0 0 1px var(--color-rule);
  --ctl-face: linear-gradient(var(--metal-hi), var(--metal-lo)); --ctl-shadow: var(--shadow-part), var(--edge-light);
  --f-ui: var(--font-body); --f-head: var(--font-display); --f-num: var(--font-outlier);
  --live: var(--color-success); --wait: oklch(62% 0.12 75); --idle: var(--color-muted); --bad: var(--color-error);
"""),
 "terminal": dict(序=2, 名="Terminal", 轴="dark/mono/chromatic-green", 姿="committed", 招="",
   批="P4 H4 E4 S4 R5 V4 · weakest: E, mono everywhere is dense for Chinese; kept Chinese body in the system face and mono for figures, times and tool lines",
   刻度="""
  --c-shell: var(--color-paper); --c-panel: var(--color-paper-2); --c-sunk: var(--color-paper-3);
  --r-panel: var(--radius-card); --r-ctl: var(--radius-card); --r-box: var(--radius-card);
  --panel-edge: 0 0 0 1px var(--color-rule);
  --ctl-face: var(--color-paper-3); --ctl-shadow: 0 0 0 1px var(--color-rule-2);
  --f-ui: var(--font-body), "PingFang SC", system-ui; --f-head: var(--font-display); --f-num: var(--font-display);
  --live: var(--color-accent); --wait: oklch(80% 0.13 85); --idle: var(--color-muted); --bad: var(--color-error);
"""),
 "refract": dict(序=3, 名="Refract", 轴="light/grotesk-sans/cool", 姿="restrained", 招=" · refract: clear surfaces casting a tinted shadow, one pool-blue signal",
   批="P4 H4 E5 S4 R4 V5 · weakest: S, a clear-glass panel is close to any light dashboard; the tinted cast shadow under the queue is the one object you remember",
   刻度="""
  --c-shell: var(--color-paper-2); --c-panel: var(--color-light); --c-sunk: var(--color-paper-3);
  --r-panel: var(--radius-card); --r-ctl: var(--radius-pill); --r-box: var(--radius-inner);
  --panel-edge: var(--edge-light), var(--shadow-card);
  --ctl-face: var(--color-light); --ctl-shadow: 0 0 0 1px var(--color-rule);
  --f-ui: var(--font-body); --f-head: var(--font-display); --f-num: var(--font-body);
  --live: oklch(55% 0.11 175); --wait: oklch(62% 0.12 70); --idle: var(--color-muted); --bad: var(--color-error);
"""),
}

板块们 = [("脑壳","闲",34,"等锤子交回块 1"),("锤子","在干活",62,"副本里跑测试，31 / 44"),("版本之子","在干活",18,"巡检磁盘"),("复盘","闲",9,"今天没有活")]
消息 = [("09:12","脑壳","锤子","派单","参考项目研究块 1：整理四个场景的面板清单"),
       ("09:13","脑壳","版本之子","派单","准备 Node 22 环境，清掉旧的依赖缓存"),
       ("09:31","版本之子","脑壳","回执","环境好了，清出 2.4 GB，证据在巡检快照"),
       ("09:40","锤子","版本之子","商量","副本放哪个盘比较空？"),
       ("09:41","版本之子","锤子","商量","放项目盘，还剩 212 GB"),
       ("09:58","看门狗","锤子","催回执","块 1 的回执等了 46 分钟")]
处理们 = [("待发","飞书","参考项目群","周报草稿：本周叹生长了「报时」插件","放行","撤回"),
        ("待发","邮件","供应商","续费确认：下月起按原价，请回复确认","放行","撤回"),
        ("申请","锤子","改页面","加一块「测试结果」面板，放在交接下面","同意","拒绝"),
        ("要你定","脑壳","参考项目研究","要不要真跑一次？会花钱","去看",None)]

def 态(态名):
    类 = {"在干活":"live","闲":"idle","等你":"wait"}[态名]
    return f'<span class="state state-{类}">{态名}</span>'

def 面板(标题, 小字, 位置, 内容, 类=""):
    c,r,w,h = 位置
    return f'''<section class="panel {类}" style="grid-column:{c} / span {w};grid-row:{r} / span {h}" aria-labelledby="h-{标题}">
<header class="panel-head"><h2 id="h-{标题}">{标题}</h2><span class="panel-sub">{小字}</span>
<button type="button" class="icon-btn" aria-label="点开 {标题}"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M8 2h4v4M6 12H2V8M12 2 8 6M2 12l4-4" fill="none" stroke="currentColor" stroke-width="1.3"/></svg></button></header>
<div class="panel-body">{内容}</div></section>'''

def 对话(板块):
    if 板块=="脑壳":
        条=[("我","帮我把参考项目工作台研究一下，看看哪些做法能直接搬过来。"),
           ("AI","先对齐：要的是哪些做法能搬、怎么搬，每条有出处和改法就算完，对吗？"),
           ("我","对，不用写代码。"),
           ("工具","记对齐　参考项目研究"),("工具","拆活　2 块，给锤子和版本之子"),
           ("AI","拆成两块派出去了：锤子整理四个场景的面板清单，版本之子准备环境。版本之子已经交回，锤子还在做，回来我整体验一遍再告诉你。")]
    else:
        条=[("AI","收到脑壳的派单：整理参考项目四个场景的面板清单。先读 01-场景模式。"),
           ("工具","read　01-场景模式/面板类型总览.md"),("工具","grep　renderers[　24 处"),
           ("AI","24 种面板，分 7 族。我在副本里写清单，顺手给每种标能搬、要改还是不要。"),
           ("工具","write　项目记忆/参考项目研究.md"),("工具","bash　bin/test　31 / 44 在跑"),
           ("我","对话面板那块写细一点。"),
           ("AI","好，对话面板单独列一节：三个字段、口子、怎么换模型。")]
    行=[]
    for 谁,话 in 条:
        if 谁=="工具": 行.append(f'<li class="tool"><code>{html.escape(话)}</code></li>')
        else: 行.append(f'<li class="turn turn-{"me" if 谁=="我" else "ai"}"><p>{html.escape(话)}</p></li>')
    return f'''<ol class="chat">{"".join(行)}</ol>
<form class="composer" onsubmit="return false"><label class="visually-hidden" for="say-{板块}">和{板块}说</label>
<textarea id="say-{板块}" name="say" rows="1" placeholder="和{板块}说点什么"></textarea>
<button type="submit" class="btn btn-quiet">发送 <kbd>⌘↩</kbd></button></form>'''

def 板块卡():
    s=[]
    for 名,态名,占,句 in 板块们:
        s.append(f'''<li class="board"><div class="board-top"><b>{名}</b>{态(态名)}</div>
<div class="meter" role="meter" aria-label="{名}上下文" aria-valuenow="{占}" aria-valuemin="0" aria-valuemax="100"><span style="inline-size:{占}%"></span></div>
<div class="board-foot"><span class="muted clip">{句}</span><span class="num">{占}%</span></div></li>''')
    return f'<ul class="boards">{"".join(s)}</ul>'

def 处理():
    s=[]
    for 类,甲,乙,句,主,次 in 处理们:
        钮 = f'<button type="button" class="btn btn-primary">{主}</button>' if 主 in ("放行","同意") else f'<button type="button" class="btn">{主}</button>'
        if 次: 钮 += f'<button type="button" class="btn">{次}</button>'
        s.append(f'''<li class="ask"><span class="tag tag-{"wait" if 类!="待发" else "plain"}">{类}</span>
<div class="ask-text"><div class="ask-who"><b>{甲}</b><span class="muted">{乙}</span></div><p class="muted clip">{句}</p></div><div class="ask-act">{钮}</div></li>''')
    return f'<ul class="asks">{"".join(s)}</ul>'

def 流(只=None):
    s=[]
    for 时,甲,乙,类,句 in 消息:
        if 只 and 只 not in (甲,乙): continue
        签类 = {"派单":"plain","回执":"good","商量":"line","催回执":"bad"}[类]
        s.append(f'''<li class="msg"><time class="num muted">{时}</time><span class="who">{甲}<svg width="12" height="8" viewBox="0 0 12 8" aria-label="发给"><path d="M0 4h10M7 1l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>{乙}</span>
<span class="tag tag-{签类}">{类}</span><p class="msg-text clip">{句}</p></li>''')
    return f'<ol class="msgs">{"".join(s)}</ol>'

def 项目():
    return '''<dl class="projects">
<div class="project"><dt><b>参考项目研究</b><span class="muted">归脑壳</span></dt>
<dd><ul class="parts"><li><span>块 1，锤子</span>''' + 态("在干活") + '''</li><li><span>块 2，版本之子</span><span class="state state-done">已回执</span></li></ul>
<div class="meter" role="meter" aria-label="参考项目研究进度" aria-valuenow="50" aria-valuemin="0" aria-valuemax="100"><span style="inline-size:50%"></span></div></dd></div>
<div class="project"><dt><b>叹生自身</b><span class="muted">归锤子</span></dt><dd class="muted">上次加了「报时」插件，中档，自动验过</dd></div></dl>'''

def 交接():
    return '''<dl class="handoff"><dt>干到哪</dt><dd>参考项目 24 种面板读完，清单写了 15 种</dd>
<dt>下一步</dt><dd>写完剩下 9 种，对话面板单独一节</dd>
<dt>卡在哪</dt><dd>没卡，测试 31 / 44 在跑</dd>
<dt>上次交接</dt><dd class="muted">今天 09:50</dd></dl>'''

def 台账():
    return '''<div class="ledger"><h3>我欠谁</h3><ul class="owe"><li><b>脑壳</b><span class="muted">块 1 的回执，等了 <span class="num">46</span> 分钟</span></li></ul>
<h3>谁欠我</h3><p class="empty muted">没有人欠你回执。你派出去的单都销账了。</p></div>'''

def 记忆():
    return '''<ul class="files"><li><span>私有记忆.md</span><span class="num muted">18 KB</span></li><li class="dir">项目记忆</li>
<li class="in"><span>参考项目研究.md</span><span class="num muted">3 KB</span></li><li class="in"><span>叹生自身.md</span><span class="num muted">2 KB</span></li>
<li class="dir">技能</li><li class="in"><span>写插件.md</span><span class="num muted">4 KB</span></li></ul>'''

公共CSS = """
html, body { block-size: 100%; }
body { background: var(--c-shell); font-family: var(--f-ui); font-size: var(--text-sm); line-height: 1.5; }
.app { display: grid; grid-template-rows: 52px 1fr; block-size: 100vh; }
.bar { display: flex; align-items: center; gap: var(--space-2xs); padding-inline: 84px var(--space-md); border-block-end: 1px solid var(--color-rule); background: var(--c-shell); }
.tabs { display: flex; gap: var(--space-2xs); list-style: none; margin: 0; padding: 0; }
.tab { display: inline-flex; align-items: center; gap: var(--space-xs); min-block-size: 32px; padding-inline: var(--space-sm); border: 0; border-radius: var(--r-ctl); background: transparent; color: var(--color-muted); cursor: pointer; transition: background-color var(--dur-micro) var(--ease-out), color var(--dur-micro) var(--ease-out); }
.tab:hover { color: var(--color-ink); background: var(--c-sunk); }
.tab[aria-selected="true"] { color: var(--color-ink); background: var(--c-panel); box-shadow: var(--panel-edge); }
.tab .state { font-size: var(--text-xs); }
.bar-right { margin-inline-start: auto; display: flex; gap: var(--space-xs); align-items: center; }
.count { font-family: var(--f-num); font-variant-numeric: tabular-nums; min-inline-size: 20px; padding-inline: var(--space-2xs); border-radius: var(--r-box); background: var(--bad); color: var(--color-accent-ink); font-size: var(--text-xs); text-align: center; }
.grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); grid-template-rows: repeat(8, minmax(0, 1fr)); gap: var(--space-sm); padding: var(--space-md); min-block-size: 0; }
.panel { display: flex; flex-direction: column; min-inline-size: 0; min-block-size: 0; overflow: hidden; background: var(--c-panel); color: var(--color-ink); border-radius: var(--r-panel); box-shadow: var(--panel-edge); }
.panel-head { display: flex; align-items: center; gap: var(--space-xs); padding: var(--space-sm) var(--space-md); border-block-end: 1px solid var(--color-rule-2); }
.panel-head h2 { max-inline-size: none; font-family: var(--f-head); font-size: var(--text-md); letter-spacing: 0; line-height: 1.2; }
.panel-sub { margin-inline-start: auto; color: var(--color-muted); font-size: var(--text-xs); }
.panel-body { flex: 1; min-block-size: 0; overflow: auto; padding: var(--space-sm) var(--space-md); display: flex; flex-direction: column; gap: var(--space-sm); }
.icon-btn { display: grid; place-items: center; inline-size: 28px; block-size: 28px; border: 0; border-radius: var(--r-ctl); background: transparent; color: var(--color-muted); cursor: pointer; transition: background-color var(--dur-micro) var(--ease-out); }
.icon-btn:hover { background: var(--c-sunk); color: var(--color-ink); }
.btn { display: inline-flex; align-items: center; gap: var(--space-2xs); min-block-size: 32px; padding-inline: var(--space-sm); border: 0; border-radius: var(--r-ctl); background: var(--ctl-face); box-shadow: var(--ctl-shadow); color: var(--color-ink-2); cursor: pointer; white-space: nowrap; transition: transform var(--dur-micro) var(--ease-out), opacity var(--dur-micro) var(--ease-out); }
.btn:hover { color: var(--color-ink); } .btn:active { transform: translateY(1px); }
.btn:disabled { opacity: 0.55; cursor: not-allowed; }
.btn-primary { background: var(--color-accent); color: var(--color-accent-ink); box-shadow: none; }
.btn-quiet { background: transparent; box-shadow: none; color: var(--color-muted); }
kbd { font-family: var(--f-num); font-size: var(--text-xs); color: var(--color-muted); }
.muted { color: var(--color-muted); } .num { font-family: var(--f-num); font-variant-numeric: tabular-nums; }
.clip { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-inline-size: 0; }
.state { display: inline-flex; align-items: center; gap: var(--space-2xs); color: var(--color-muted); white-space: nowrap; }
.state-live { color: var(--live); font-weight: 500; }
.state-wait { color: var(--wait); } .state-done { color: var(--color-muted); }
.tag { display: inline-block; padding: var(--space-3xs) var(--space-xs); border-radius: var(--r-box); font-size: var(--text-xs); white-space: nowrap; background: var(--c-sunk); color: var(--color-ink-2); }
.tag-wait { color: var(--wait); }
.tag-good { color: var(--live); }
.tag-bad { color: var(--bad); }
.tag-line { background: transparent; box-shadow: inset 0 0 0 1px var(--color-rule); color: var(--color-muted); }
.chat { list-style: none; margin: 0; padding: 0; flex: 1; display: flex; flex-direction: column; gap: var(--space-sm); }
.turn p { max-inline-size: 56ch; padding: var(--space-xs) var(--space-sm); border-radius: var(--r-box); line-height: 1.6; }
.turn-ai p { background: var(--c-sunk); }
.turn-me { align-self: flex-end; } .turn-me p { background: color-mix(in oklab, var(--color-accent) 14%, var(--c-panel)); color: var(--color-ink); }
.tool code { font-family: var(--f-num); font-size: var(--text-xs); color: var(--color-muted); padding-inline-start: var(--space-sm); border-inline-start: 2px solid var(--color-accent); white-space: pre; }
.composer { display: flex; align-items: center; gap: var(--space-xs); padding: var(--space-2xs) var(--space-2xs) var(--space-2xs) var(--space-sm); border-radius: var(--r-box); box-shadow: inset 0 0 0 1px var(--color-rule); background: var(--c-panel); }
.composer textarea { flex: 1; resize: none; border: 0; background: transparent; color: var(--color-ink); min-block-size: 32px; padding-block: var(--space-2xs); }
.composer textarea:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 2px; }
.composer textarea::placeholder { color: var(--color-muted); }
.boards { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-sm); }
.board { display: flex; flex-direction: column; gap: var(--space-xs); padding: var(--space-sm); border-radius: var(--r-box); background: var(--c-sunk); min-inline-size: 0; }
.board-top, .board-foot { display: flex; align-items: center; justify-content: space-between; gap: var(--space-xs); }
.meter { block-size: 4px; border-radius: var(--radius-pill); background: color-mix(in oklab, var(--color-ink) 10%, transparent); overflow: hidden; }
.meter span { display: block; block-size: 100%; background: var(--color-accent); }
.asks, .msgs, .owe, .files, .parts { list-style: none; margin: 0; padding: 0; }
.ask { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: var(--space-sm); padding-block: var(--space-xs); border-block-end: 1px solid var(--color-rule-2); }
.ask:last-child { border: 0; }
.ask-who { display: flex; gap: var(--space-xs); } .ask-act { display: flex; gap: var(--space-2xs); }
.msg { display: grid; grid-template-columns: auto auto 1fr; align-items: center; gap: var(--space-3xs) var(--space-xs); padding-block: var(--space-xs); border-block-end: 1px solid var(--color-rule-2); }
.msg:last-child { border: 0; }
.msg .who { display: inline-flex; align-items: center; gap: var(--space-2xs); font-weight: 500; }
.msg .who svg { color: var(--color-muted); }
.msg .tag { justify-self: start; }
.msg-text { grid-column: 1 / -1; color: var(--color-ink-2); }
.projects { margin: 0; display: flex; flex-direction: column; gap: var(--space-md); }
.project dt { display: flex; gap: var(--space-xs); } .project dd { margin: var(--space-2xs) 0 0; display: flex; flex-direction: column; gap: var(--space-xs); }
.parts li { display: flex; justify-content: space-between; }
.handoff { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: var(--space-sm) var(--space-lg); }
.handoff dt { color: var(--color-muted); } .handoff dd { margin: 0; }
.ledger h3 { font-family: var(--f-ui); font-size: var(--text-xs); color: var(--color-muted); font-weight: 400; letter-spacing: 0; }
.ledger { display: flex; flex-direction: column; gap: var(--space-xs); }
.owe li { display: flex; gap: var(--space-xs); }
.empty { padding: var(--space-xs) 0; }
.files li { display: flex; justify-content: space-between; padding-block: var(--space-2xs); } .files .dir { color: var(--color-muted); } .files .in { padding-inline-start: var(--space-md); }
"""

额外 = {
 "ribbon": ".panel-head h2 { font-weight: 500; } .board { background: var(--c-panel); box-shadow: var(--edge-light), 0 0 0 1px var(--color-rule); }",
 "terminal": """.panel-head { border-color: var(--color-rule); } .panel-head h2 { font-stretch: var(--stretch-display); font-size: var(--text-sm); font-weight: 500; }
.panel-sub, .tab, .tag, .num, time, kbd { font-family: var(--font-display); }
.turn-me p { background: var(--color-accent-wash); } .tab[aria-selected="true"] { background: var(--color-accent-wash); box-shadow: inset 0 -2px 0 var(--color-accent); }
.btn-primary { color: var(--color-accent-ink); }""",
 "refract": ".panel-head { border: 0; padding-block-end: 0; } .panel-head h2 { font-weight: 500; font-size: var(--text-lg); letter-spacing: var(--tracking-display); } .board { background: var(--color-paper); } ",
}

def 页(键, t, 板块):
    if 板块=="脑壳":
        格=[面板("和脑壳说","总览，在线",(1,1,5,8),对话("脑壳")),
           面板("四个板块","刚刚更新",(6,1,7,2),板块卡()),
           面板("要你处理","4 件",(6,3,4,3),处理()),
           面板("板块间消息","6 条新",(10,3,3,6),流()),
           面板("项目进度","2 个",(6,6,4,3),项目())]
        招牌 = "the 要你处理 queue, the only filled controls on the screen"
    else:
        格=[面板("和锤子说","在干活，上下文 62%",(1,1,7,8),对话("锤子")),
           面板("交接","09:50",(8,1,5,2),交接()),
           面板("我欠谁，谁欠我","1 笔",(8,3,3,3),台账()),
           面板("记忆","5 个文件",(11,3,2,3),记忆()),
           面板("和锤子有关的消息","4 条",(8,6,5,3),流("锤子"))]
        招牌 = "the conversation with its tool trail, each tool call one quiet mono line"
    签=[]
    for 名,态名,占,句 in 板块们:
        选 = "true" if 名==板块 else "false"
        标 = "脑壳（总览）" if 名=="脑壳" else 名
        签.append(f'<li><button type="button" class="tab" role="tab" aria-selected="{选}">{标} {态(态名)}</button></li>')
    css = f"""/* Hallmark · shape: app screen · genre: atmospheric · theme: {t['名']} (deal {t['序']}/3, seed {SEED})
 * nav: top bar of page tabs, one per 板块 · signature: {招牌} · states: full, empty (谁欠我), live per 板块 in the live colour, no dots{t['招']}
 * axes: {t['轴']} · posture: {t['姿']} · contrast: pass · v2.0.0 */
/* Hallmark · pre-emit critique: {t['批']} */
/* Hallmark · answered: mock is the window content only, the real traffic lights sit in the 84px inset of the top bar (11: no drawn OS window); dismissed F4: the two \"filled\" items are the selected page tab and a status, not buttons */
@import url("./tokens.css");
@import url("./base.css");
:root {{{t['刻度']}}}
{公共CSS}
{额外[键]}
"""
    return f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>叹生 · {板块}</title>
<meta name="description" content="叹生工作台{板块}页面的样子。"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>{css}</style></head><body><div class="app">
<header class="bar"><h1 class="visually-hidden">叹生，{板块}的页面</h1><ul class="tabs" role="tablist">{"".join(签)}</ul>
<div class="bar-right"><button type="button" class="btn btn-quiet">要你处理 <span class="count">4</span></button><button type="button" class="btn btn-quiet">找面板 <kbd>⌘K</kbd></button></div></header>
<main class="grid">{"".join(格)}</main></div></body></html>'''

for 键,t in 主题.items():
    for 板块,文件 in (("脑壳","总览"),("锤子","锤子")):
        open(os.path.join(根,键,f"{文件}.html"),"w",encoding="utf-8").write(页(键,t,板块))
print("ok")
