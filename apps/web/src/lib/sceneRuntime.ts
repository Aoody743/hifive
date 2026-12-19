import variant from '@jitl/quickjs-singlefile-cjs-release-sync';
import { newQuickJSWASMModuleFromVariant, shouldInterruptAfterDeadline } from 'quickjs-emscripten-core';
import { frameResult, validWidgetState, widgetLimits, type FigureFont, type Frame, type Scene, type Widget } from './scene.ts';
import { FigureContentPolicyError, figureContentBlocked } from './scenePolicy.ts';

const engine = newQuickJSWASMModuleFromVariant('default' in variant ? (variant.default as typeof variant) : variant);
// Drawings are independent SVG images: use available local faces, without font URLs.
const svgFontFamilies: Record<FigureFont,string> = {
  sans: 'system-ui, PingFang SC, Microsoft YaHei, sans-serif',
  serif: 'Georgia, Songti SC, serif',
  rounded: 'ui-rounded, Hiragino Maru Gothic ProN, PingFang SC, sans-serif',
  mono: 'ui-monospace, SF Mono, Consolas, PingFang SC, monospace',
  hand: 'Chalkboard SE, Comic Sans MS, PingFang SC, sans-serif',
};

// This prelude runs inside QuickJS. No browser globals or host callbacks are exposed.
const drawing = `
const shapes=[], notes=[], clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const blue="#205ce4",green="#007c69",orange="#b74a14",gray="#969ca5";
function ink(x,y,value,color="ink"){
  const str=String(value).slice(0,48), pad=Math.min(230,7*str.length+6);
  notes.push([clamp(x,pad,480-pad),clamp(y,24,292),str,color==="blue"||color===blue?"blue":color==="green"||color===green?"green":"ink"])
}
function handle(x,y,color=blue){
  circle(x,y,14,color,"none",0,.14);
  circle(x,y,7,color,"white",2)
}
function guide(x1,y1,x2,y2){add("line",{x1,y1,x2,y2,stroke:gray,"stroke-dasharray":"4 5","stroke-width":1.4})}
function arrow(x,y,u,v,color=blue){
  const a=Math.atan2(v-y,u-x);
  line(x,y,u,v,color,3);
  for(const b of [a-.48,a+.48])line(u,v,u-11*Math.cos(b),v-11*Math.sin(b),color,3)
}
const num=x=>+Number(x).toFixed(3);
function add(tag,props,body=""){
  if(shapes.length>=198) throw Error("Too many shapes");
  const attrs=Object.entries(props).map(([k,v])=>k+'="'+(typeof v==='number'?num(v):v)+'"').join(' ');
  shapes.push('<'+tag+' '+attrs+'>'+body+'</'+tag+'>');
}
function line(x1,y1,x2,y2,stroke="#405068",width=2){add("line",{x1,y1,x2,y2,stroke,"stroke-width":width})}
function circle(cx,cy,r,fill=blue,stroke="none",width=2,opacity=1){add("circle",{cx,cy,r,fill,stroke,"stroke-width":width,opacity})}
function rect(x,y,width,height,fill="#deecff",stroke="none",w=2){add("rect",{x,y,width,height,fill,stroke,"stroke-width":w})}
function path(d,stroke="#2465cf",width=2,fill="none"){add("path",{d:d.replace(/-?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?/gi,num),stroke,"stroke-width":width,fill})}
function text(x,y,v,fill="#26374c",size=18,anchor="middle",font=defaultFont){
  add("text",{x,y,fill,"font-size":Math.max(16,Math.min(48,Number(size)||18)),"text-anchor":anchor,"font-family":Object.hasOwn(fontFamilies,font)?fontFamilies[font]:fontFamilies[defaultFont]},String(v).replaceAll("<","＜").replaceAll("&","＆"))
}`;

export async function drawScene(scene: Scene|Widget, frame: Frame) {
  if (figureContentBlocked(scene)) throw new FigureContentPolicyError();
  if (scene.type==='ui' && scene.mode==='static') {
    if (scene.code.length>widgetLimits.html) throw Error('Widget too large');
    return {state:scene.state,html:scene.code};
  }
  const module = await engine;
  const vm = module.newContext();
  try {
    vm.runtime.setMemoryLimit(16 * 1024 * 1024);
    vm.runtime.setMaxStackSize(128 * 1024);
    vm.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + 60));
    const program = scene.type==='ui' ? `
      const html=(()=>{\n${scene.code}\n})();
      JSON.stringify({state:s,html})` : `const fontFamilies=${JSON.stringify(svgFontFamilies)}, defaultFont=${JSON.stringify(scene.font??'sans')};\n${drawing}
      (()=>{\n${scene.code}\n})();
      JSON.stringify({state:s,svg:shapes.join(""),notes})`;
    const result = vm.evalCode(`"use strict";
      const s=JSON.parse(${JSON.stringify(JSON.stringify(scene.state))}), e=${JSON.stringify({dt:0,...frame})};
      ${program}`, 'drawing.js', { type:'global' });
    if (result.error) {
      result.error.dispose();
      throw Error('Drawing failed');
    }
    return result.value.consume(value => {
      if (vm.typeof(value) !== 'string') throw Error('Invalid output');
      const json=vm.getString(value);
      if (scene.type==='ui') {
        if(json.length>widgetLimits.html+widgetLimits.state+64) throw Error('Widget too large');
        const {state,html}=JSON.parse(json);
        if(!validWidgetState(state)||typeof html!=='string'||!html.trim()||html.length>widgetLimits.html) throw Error('Invalid widget');
        if(figureContentBlocked(scene,{html})) throw new FigureContentPolicyError();
        return {state,html};
      }
      const frame=frameResult(json, scene);
      if(figureContentBlocked(scene,frame)) throw new FigureContentPolicyError();
      return frame;
    });
  } finally { vm.dispose(); }
}
