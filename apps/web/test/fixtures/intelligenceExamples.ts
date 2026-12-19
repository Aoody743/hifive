export const costExample = `\`\`\`hifi-ui
{"title":"人数如何改变总成本？","font":"sans","layout":"split","state":{"people":12}}
if(e.id==="people" && e.type==="input")s.people=Number(e.value)
const total=30+5*s.people
return '<svg viewBox="0 0 340 240" aria-label="固定成本与总成本的比较"><title>固定成本30元，总成本'+total+'元</title><text x="12" y="35" fill="currentColor" font-size="18">固定成本</text><rect x="12" y="52" width="48" height="32" fill="#007c69"/><text x="72" y="74" fill="currentColor" font-size="18">30 元</text><text x="12" y="121" fill="currentColor" font-size="18">总成本</text><rect x="12" y="138" width="'+total*1.6+'" height="32" fill="#205ce4"/><text x="12" y="204" fill="currentColor" font-size="18">'+total+' 元</text></svg><section><h3>固定 + 随人数增加的费用</h3><p>示例：固定成本 30 元，每人增加 5 元。</p><label>人数 <input type="range" data-id="people" aria-label="人数" min="1" max="30" step="1" value="'+s.people+'"> '+s.people+'</label><p aria-live="polite">总成本：'+total+' 元</p></section>'
\`\`\``;

export const evidenceExample = `\`\`\`hifi-ui
{"title":"观察与推断有什么区别？","font":"serif","layout":"compare","state":{"choice":""}}
if(e.type==="click")s.choice=e.id
return '<section><h3>观察</h3><blockquote>The clock stopped at 4:17.</blockquote><button data-id="observation" aria-pressed="'+(s.choice==="observation")+'">选择观察</button><p aria-live="polite">'+(s.choice==="observation"?'这是文本直接呈现的事实。':'')+'</p></section><section><h3>推断</h3><blockquote>He wanted to preserve that moment.</blockquote><button data-id="inference" aria-pressed="'+(s.choice==="inference")+'">选择推断</button><p aria-live="polite">'+(s.choice==="inference"?'这是根据行为得出的解释，需要证据支持。':'')+'</p></section>'
\`\`\``;

export const processExample = `\`\`\`hifi-ui
{"title":"水循环中的能量如何变化？","font":"rounded","layout":"stack","state":{"stage":0}}
if(e.type==="click" && e.id.startsWith("stage-"))s.stage=Number(e.id.slice(6))
const names=["蒸发","凝结","降水"]
const notes=["水吸收热量，从液态变成水蒸气。","水蒸气放出热量，形成细小水滴。","水滴聚集并下落，回到地表。"]
return '<div>'+names.map((name,i)=>'<button data-id="stage-'+i+'" aria-pressed="'+(s.stage===i)+'">'+name+'</button>').join(' ')+'</div><svg viewBox="0 0 480 160" aria-label="蒸发、凝结、降水的先后顺序"><path d="M94 65H378" stroke="#007c69" stroke-width="3" fill="none"/>'+names.map((name,i)=>'<circle cx="'+(70+i*170)+'" cy="65" r="30" fill="'+(s.stage===i?'#205ce4':'#deebff')+'"/><text x="'+(70+i*170)+'" y="125" text-anchor="middle" fill="currentColor" font-size="20">'+name+'</text>').join('')+'</svg><p aria-live="polite">'+notes[s.stage]+'</p>'
\`\`\``;

export const codeExample = `\`\`\`hifi-ui
{"title":"同一组数值如何排序？","font":"mono","layout":"stack","density":"compact","state":{"direction":"ascending"}}
if(e.id==="direction")s.direction=e.value
const values=[8,3,12,5].sort((a,b)=>s.direction==="ascending"?a-b:b-a)
return '<label>顺序 <select data-id="direction" aria-label="顺序"><option value="ascending" '+(s.direction==="ascending"?'selected':'')+'>升序</option><option value="descending" '+(s.direction==="descending"?'selected':'')+'>降序</option></select></label><div data-layout="grid">'+values.map(v=>'<section><h3>'+v+'</h3><svg viewBox="0 0 100 100" aria-label="数值'+v+'"><rect x="30" y="'+(88-v*6)+'" width="40" height="'+v*6+'" fill="#007c69"/></svg></section>').join('')+'</div>'
\`\`\``;

export const drawingExample = `\`\`\`hifi-draw
{"title":"拖动边角，面积如何变化？","font":"hand","state":{"w":200,"h":120},"controls":[["w","宽",30,400],["h","高",30,210]],"result":"面积 = {{area}}"}
if(e.down||e.drag){s.w=clamp(e.x-30,30,400);s.h=clamp(e.y-20,30,210)}
s.area=s.w*s.h
rect(30,20,s.w,s.h,"#deebff",blue,2)
handle(30+s.w,20+s.h)
text(240,270,"Width x height",blue,22)
ink(240,240,"A = "+Math.round(s.area))
\`\`\``;

export const intelligenceExamples = [costExample, evidenceExample, processExample, codeExample, drawingExample];
