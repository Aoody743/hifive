function widget(header: Record<string, unknown>, code: string) {
  return '```hifi-ui\n'+JSON.stringify(header)+'\n'+code.trim()+'\n```';
}

export const chemistryExample = widget({title:'为什么催化剂能让反应加快？',state:{catalyst:true,progress:25}},String.raw`
if(e.id==='catalyst')s.catalyst=Boolean(e.value)
if(e.id==='progress')s.progress=Number(e.value)
if(e.id==='reactants')s.progress=0
if(e.id==='products')s.progress=100
const energy=(x,barrier)=>x<=.5?barrier*(1-Math.cos(2*Math.PI*x))/2:-30+(barrier+30)*(1+Math.cos(2*Math.PI*(x-.5)))/2
const path=barrier=>Array.from({length:81},(_,i)=>{const x=i/80;return(i?'L':'M')+(54+x*380).toFixed(1)+' '+(200-energy(x,barrier)).toFixed(1)}).join(' ')
const x=s.progress/100, barrier=s.catalyst?80:140
return '<figure><svg viewBox="0 0 490 280" aria-label="催化剂降低能垒，反应物和生成物能量不变">'+
'<defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10Z" fill="currentColor"/></marker></defs>'+
'<path d="M34 24V245H460" fill="none" stroke="currentColor" stroke-width="1.5" marker-end="url(#arrow)"/>'+
'<text x="40" y="20" fill="currentColor" font-size="21">相对能量</text><text x="365" y="274" fill="currentColor" font-size="21">反应进程</text>'+
'<path d="'+path(140)+'" fill="none" stroke="#d36b2c" stroke-width="3" stroke-dasharray="6 5"/>'+
(s.catalyst?'<path d="'+path(80)+'" fill="none" stroke="#007c69" stroke-width="4"/>':'')+
'<text x="244" y="42" fill="currentColor" text-anchor="middle" font-size="22">无催化剂</text>'+
(s.catalyst?'<text x="244" y="110" fill="currentColor" text-anchor="middle" font-size="22">有催化剂</text>':'')+
'<g data-id="reactants" aria-label="查看反应物"><circle cx="54" cy="200" r="6" fill="currentColor"/><text x="58" y="226" fill="currentColor" font-size="22">反应物</text></g>'+
'<g data-id="products" aria-label="查看生成物"><circle cx="434" cy="230" r="6" fill="currentColor"/><text x="368" y="219" fill="currentColor" font-size="22">生成物</text></g>'+
'<circle cx="'+(54+x*380).toFixed(1)+'" cy="'+(200-energy(x,barrier)).toFixed(1)+'" r="7" fill="'+(s.catalyst?'#007c69':'#d36b2c')+'" stroke="white" stroke-width="2"/>'+
'</svg><figcaption>能量曲线为原理示意，不代表实测值或真实反应机理。</figcaption></figure>'+
'<div style="display:flex;flex-wrap:wrap;align-items:center;gap:12px"><label><input type="checkbox" data-id="catalyst" '+(s.catalyst?'checked':'')+'> 加入催化剂</label></div>'+
'<label>反应进程 <input type="range" data-id="progress" aria-label="反应进程" min="0" max="100" step="1" value="'+s.progress+'"><output>'+s.progress+'%</output></label>'+
'<section><h3>改变路径，不改变反应的起点和终点</h3><p aria-live="polite">'+(s.catalyst?'催化剂提供活化能较低的反应途径；相同温度下，能跨过能垒的粒子比例增加。':'移除催化剂后，反应仍然可以进行，但图中的活化能更高。')+'</p>'+
'<p>以过氧化氢分解为例：</p><tex display>\\ce{2 H2O2(aq) ->[MnO2] 2 H2O(l) + O2(g)}</tex>'+
'<dl><dt>保持不变</dt><dd>反应焓变、该温度下的平衡常数。</dd><dt>发生变化</dt><dd>反应速率；催化剂同时加快正、逆反应，不移动平衡位置。</dd></dl></section>'
`);

export const scheduleExample = widget({title:'考试时间分配',state:{mcq:40,done:[],date:'',note:''}},String.raw`
if(e.id==='mcq')s.mcq=Number(e.value)
if(e.id==='date')s.date=String(e.value)
if(e.id==='note')s.note=String(e.value)
if(e.id && e.id.startsWith('ready-')){const id=Number(e.id.slice(6));s.done=e.value?[...new Set([...s.done,id])]:s.done.filter(value=>value!==id)}
const clock=n=>String(8+Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
const tasks=['07:55 前到达考场','铅笔和橡皮（MCQ 答题卡）','黑色或蓝色笔（FRQ）','计算器充电']
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
return '<section><h3>08:00–10:00 · Room 605</h3><div style="display:grid;grid-template-columns:'+s.mcq+'fr '+(120-s.mcq)+'fr;gap:6px;margin-top:16px">'+
'<div style="padding:16px 12px;background:#205ce4;color:white;border-radius:6px"><strong>MCQ</strong><br>'+s.mcq+' min</div>'+
'<div style="padding:16px 12px;background:#007c69;color:white;border-radius:6px"><strong>FRQ</strong><br>'+(120-s.mcq)+' min</div></div>'+
'<div style="display:grid;grid-template-columns:'+s.mcq+'fr '+(120-s.mcq)+'fr;margin-top:8px;font-variant-numeric:tabular-nums"><div style="display:flex;justify-content:space-between"><time>08:00</time><time>'+clock(s.mcq)+'</time></div><time style="text-align:right">10:00</time></div>'+
'<label>MCQ 时长 <input type="range" data-id="mcq" aria-label="MCQ 时长" min="20" max="80" step="5" value="'+s.mcq+'"><output>'+s.mcq+' 分钟</output></label></section>'+
'<section style="border-top:1px solid #7e879344;padding-top:16px"><h3>考前准备</h3>'+tasks.map((task,index)=>'<div><label><input type="checkbox" data-id="ready-'+index+'" '+(s.done.includes(index)?'checked':'')+'> <span style="'+(s.done.includes(index)?'text-decoration:line-through;opacity:.65':'')+'">'+task+'</span></label></div>').join('')+
'<output aria-live="polite">已准备 '+s.done.length+' / '+tasks.length+'</output></section>'+
'<details><summary>日期与备注</summary><label for="exam-date">考试日期</label><input id="exam-date" type="date" data-id="date" value="'+escape(s.date)+'">'+
'<label for="exam-note">备注</label><textarea id="exam-note" data-id="note" rows="3" placeholder="记下需要补充的事项">'+escape(s.note)+'</textarea></details>'
`);

export const readingExample = widget({state:{view:'evidence',note:''}},String.raw`
if(e.id==='view')s.view=String(e.value)
if(e.id==='note')s.note=String(e.value)
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
return '<section><h2>同一句话，如何读出两层意思？</h2><blockquote data-font="serif">The clock stopped at 4:17. He never repaired it.</blockquote></section>'+
'<fieldset><legend>阅读视角</legend><label><input type="radio" name="view" data-id="view" value="evidence" '+(s.view==='evidence'?'checked':'')+'> 证据</label> <label><input type="radio" name="view" data-id="view" value="inference" '+(s.view==='inference'?'checked':'')+'> 推断</label></fieldset>'+
'<div data-layout="compare"><section><h3>'+(s.view==='evidence'?'文本明确写了什么':'读者可以怎样解释')+'</h3><p aria-live="polite">'+(s.view==='evidence'?'时钟停在 4:17；人物一直没有修好它。':'他可能想保留与这个时刻有关的记忆。但这仍然需要上下文支持。')+'</p></section><section><h3>从细节到论点</h3><ol><li>摘出直接证据</li><li>解释细节之间的联系</li><li>用上下文检验推断</li></ol></section></div>'+
'<label for="reading-note">你的解释</label><textarea id="reading-note" data-id="note" rows="4" placeholder="试着用“细节 → 解释 → 证据”组织一句分析">'+escape(s.note)+'</textarea>'+
'<p><output aria-live="polite">'+(s.note.trim()?'已记录 '+s.note.length+' 个字符':'')+'</output></p>'
`);
