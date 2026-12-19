import { createElement, useId, useRef, type ChangeEvent, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type SyntheticEvent } from 'react';
import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5';
import { figureFontFamilies, figureFonts, widgetDensities, widgetLayouts, type Frame, type Widget } from '@/lib/scene';
import { safeWidgetValue, widgetStyles } from '@/lib/widgetStyle';
import { widgetDomId, widgetIdList, widgetInputType, widgetInputValue, widgetSelectValue, widgetSvgReference } from '@/lib/widgetControl';
import { Formula } from './Formula';
import { WidgetEditControl } from './WidgetEditControl';
import './widget-body.css';

const htmlTags = new Set('article section header footer main aside div span p h1 h2 h3 h4 h5 h6 b i u s em strong small mark sub sup blockquote cite br hr pre code kbd ul ol li dl dt dd table thead tbody tfoot th tr td caption colgroup col details summary button input textarea select optgroup option datalist output label fieldset legend progress meter figure figcaption time abbr ruby rt tex'.split(' '));
const svgTags = new Set('svg g path line rect circle ellipse polygon polyline text tspan title desc defs linearGradient radialGradient stop marker clipPath'.split(' '));
const attrs = new Set('x y dx dy x1 x2 y1 y2 cx cy r rx ry fx fy fr width height viewBox fill stroke opacity transform points d offset orient'.split(' '));
const references = new Set(['fill','stroke','marker-start','marker-mid','marker-end','clip-path']);
const svgNames = new Map(Object.entries({
  'stroke-width':'strokeWidth', 'stroke-linecap':'strokeLinecap', 'stroke-linejoin':'strokeLinejoin',
  'stroke-dasharray':'strokeDasharray', 'fill-opacity':'fillOpacity', 'text-anchor':'textAnchor',
  'font-size':'fontSize', 'font-weight':'fontWeight', 'dominant-baseline':'dominantBaseline',
  'stop-color':'stopColor', 'stop-opacity':'stopOpacity', 'gradientUnits':'gradientUnits',
  'gradientTransform':'gradientTransform', 'spreadMethod':'spreadMethod', 'markerWidth':'markerWidth',
  'markerHeight':'markerHeight', 'markerUnits':'markerUnits', 'refX':'refX', 'refY':'refY',
  'clipPathUnits':'clipPathUnits', 'clip-rule':'clipRule', 'fill-rule':'fillRule',
  'marker-start':'markerStart', 'marker-mid':'markerMid', 'marker-end':'markerEnd', 'clip-path':'clipPath',
}));

// Parse as data, never mount raw HTML or copy event handlers, URLs or arbitrary attributes.
export function WidgetBody({html,code,send,font='sans',layout='stack',density='comfortable',ackVersion=0,resetVersion=0}:{
  html:string;code:string;send:(frame:Frame,editVersion?:number)=>void;ackVersion?:number;resetVersion?:number;
} & Pick<Widget,'font'|'layout'|'density'>) {
  const scope = `widget-${useId().replace(/[^\w-]/g,'')}`;
  const editSequence=useRef(0);
  let count=0;
  // Recover a single unambiguous event binding in older generated widgets.
  const ids = new Set(Array.from(code.matchAll(/\be\.id\s*===?\s*["']([\w.-]+)["']/g), m => m[1]));
  const fallback = ids.size === 1 && html.match(/<(?:input|button|select|textarea)\b/gi)?.length === 1 ? [...ids][0] : undefined;
  function render(node:DefaultTreeAdapterTypes.ChildNode, key:number, depth=0):ReactNode {
    if (++count>2400 || depth>32) return null;
    if ('value' in node) return node.value;
    if (!('tagName' in node)) return null;
    const tag=node.tagName;
    if (node.namespaceURI==='http://www.w3.org/2000/svg' ? !svgTags.has(tag) : !htmlTags.has(tag)) return null;
    const a=Object.fromEntries(node.attrs.map(({name,value})=>[name,value]));
    if(tag==='tex') return <Formula key={key} display={'display' in a}
      tex={node.childNodes.map(n=>'value' in n?n.value:'').join('')}/>;
    const props:Record<string,unknown>={key,style:widgetStyles(a.style??'')};
    if (a.id) props.id=widgetDomId(scope,a.id);
    for (const name of ['aria-label','aria-pressed','aria-expanded','aria-checked','aria-valuetext','title','lang','dir']) {
      if(name in a) props[name]=a[name];
    }
    for (const name of ['aria-labelledby','aria-describedby','aria-controls']) {
      if (a[name]) props[name]=widgetIdList(scope,a[name]);
    }
    if(a['aria-hidden']==='true'||a['aria-hidden']==='false') props['aria-hidden']=a['aria-hidden'];
    if(['off','polite','assertive'].includes(a['aria-live'])) props['aria-live']=a['aria-live'];
    if(a['aria-atomic']==='true'||a['aria-atomic']==='false') props['aria-atomic']=a['aria-atomic'];
    if (['img','group','status','alert','region','note','list','listitem','presentation'].includes(a.role)) props.role=a.role;
    if ('hidden' in a) props.hidden=true;
    if (figureFonts.includes(a['data-font'] as typeof figureFonts[number])) {
      props['data-font']=a['data-font'];
      (props.style as CSSProperties).fontFamily=figureFontFamilies[a['data-font'] as typeof figureFonts[number]];
    }
    if (widgetLayouts.includes(a['data-layout'] as typeof widgetLayouts[number])) props['data-layout']=a['data-layout'];
    if (widgetDensities.includes(a['data-density'] as typeof widgetDensities[number])) props['data-density']=a['data-density'];
    if(svgTags.has(tag)) {
      for(const [name,value] of Object.entries(a)) {
        if (references.has(name) && /url\s*\(/i.test(value)) {
          const reference=widgetSvgReference(scope,value);
          if (reference) props[svgNames.get(name)??name]=reference;
          continue;
        }
        if ((attrs.has(name)||svgNames.has(name)) && (['d','points'].includes(name)
          ? /^[MmLlHhVvQqTtCcSsAaZzEe0-9+,.\s-]{1,8192}$/.test(value) : safeWidgetValue(value))) {
          props[svgNames.get(name)??name]=value;
        }
      }
      if (tag==='text' && a['font-size']!==undefined) {
        const size=Number(a['font-size']);
        props.fontSize=Number.isFinite(size)?Math.max(16,Math.min(48,size)):16;
      }
    }
    if(tag==='svg' && a['data-drag']) {
      const point=(event:PointerEvent<SVGSVGElement>,action:'down'|'drag'|'up')=>{
        const el=event.currentTarget;
        if(action==='down') el.setPointerCapture(event.pointerId);
        else if(!el.hasPointerCapture(event.pointerId)) return;
        const ctm=el.getScreenCTM();
        if(!ctm) return;
        const {x,y}=new DOMPoint(event.clientX,event.clientY).matrixTransform(ctm.inverse());
        if(Number.isFinite(x)&&Number.isFinite(y)) send({type:action,id:a['data-drag'],x,y,[action]:true});
      };
      props.style={...(props.style as CSSProperties),touchAction:'none',cursor:'crosshair'};
      props.onPointerDown=(e:PointerEvent<SVGSVGElement>)=>point(e,'down');
      props.onPointerMove=(e:PointerEvent<SVGSVGElement>)=>point(e,'drag');
      props.onPointerUp=props.onPointerCancel=(e:PointerEvent<SVGSVGElement>)=>point(e,'up');
    }
    const id=a['data-id']?.trim() || a.id || a.name || a['data-key'] || fallback;
    if (id && ['button','input','select','textarea','details'].includes(tag)) props['data-id']=id;
    if(tag==='button') {
      props.type='button';
      props.disabled='disabled' in a;
      props.onClick=()=>send({id,type:'click'});
    }
    if (tag==='label' || tag==='output') props.htmlFor=widgetIdList(scope,a.for);
    if (tag==='fieldset') props.disabled='disabled' in a;
    if (tag==='time') props.dateTime=a.datetime;
    if (tag==='details') {
      const open='open' in a;
      if (open) props.open=true;
      if (a['data-id']) {
        props.open=open;
        props.onToggle=(event:SyntheticEvent<HTMLDetailsElement>)=>{
          if (event.currentTarget.open!==open) send({type:'toggle',id,value:event.currentTarget.open});
        };
      }
    }
    if(tag==='progress'||tag==='meter') Object.assign(props,{value:a.value,max:a.max,min:a.min});
    if(tag==='select') {
      Object.assign(props,{value:widgetSelectValue(node,a.value),disabled:'disabled' in a});
      props.onChange=(event:ChangeEvent<HTMLSelectElement>)=>send({type:'input',id,value:event.currentTarget.value});
    }
    if(tag==='option') Object.assign(props,{value:a.value,disabled:'disabled' in a});
    if(tag==='optgroup') Object.assign(props,{label:a.label,disabled:'disabled' in a});
    if(tag==='textarea') {
      Object.assign(props,{placeholder:a.placeholder,rows:Math.max(2,Math.min(16,Number(a.rows)||4)),maxLength:2048,
        disabled:'disabled' in a,readOnly:'readonly' in a,autoComplete:'off'});
      return <WidgetEditControl key={id??key} element="textarea" attributes={props}
        value={a.value??node.childNodes.map(child=>'value' in child?child.value:'').join('')}
        ackVersion={ackVersion} resetVersion={resetVersion} commit={value=>{
          const version=++editSequence.current;
          send({type:'input',id,value},version);
          return version;
        }}/>;
    }
    if(tag==='input'){
      const type=widgetInputType(a.type);
      Object.assign(props,{type,min:a.min,max:a.max,step:a.step,placeholder:a.placeholder,autoComplete:'off',maxLength:512});
      props.disabled='disabled' in a;
      props.readOnly='readonly' in a;
      props.list=widgetDomId(scope,a.list);
      if (a.name) props.name=widgetDomId(scope,a.name);
      if (['text','search','number'].includes(type)) {
        return <WidgetEditControl key={id??key} element="input" attributes={props} value={a.value??''}
          ackVersion={ackVersion} resetVersion={resetVersion} commit={value=>{
            const version=++editSequence.current;
            send({type:'input',id,value},version);
            return version;
          }}/>;
      }
      if(type==='checkbox'||type==='radio') {
        props.checked='checked' in a && a.checked!=='false';
        props.value=a.value??'on';
      }
      else props.value=a.value??'';
      props.onChange=(event:ChangeEvent<HTMLInputElement>)=>{
        const el=event.currentTarget;
        if (type!=='radio' || el.checked) send({type:'input',id,value:widgetInputValue(el)});
      };
    }
    const actionId=a['data-id']?.trim();
    if (actionId && !['button','input','select','textarea','details','option'].includes(tag) && !a['data-drag']) {
      props['data-id']=actionId;
      props.role='button';
      props.tabIndex=0;
      props.onClick=(event:SyntheticEvent<HTMLElement>)=>{
        if ((event.target as Element).closest('[data-id]')===event.currentTarget) send({type:'click',id:actionId});
      };
      props.onKeyDown=(event:KeyboardEvent<HTMLElement>)=>{
        if (event.target!==event.currentTarget) return;
        if (event.key==='Enter'||event.key===' ') {
          event.preventDefault();
          event.stopPropagation();
          send({type:'click',id:actionId});
        }
      };
    }
    if(tag==='th' && ['row','col','rowgroup','colgroup'].includes(a.scope)) props.scope=a.scope;
    if(tag==='td'||tag==='th') for(const name of ['colspan','rowspan']) {
      const value=Number(a[name]);
      if(Number.isInteger(value)&&value>=1&&value<=12) props[name==='colspan'?'colSpan':'rowSpan']=value;
    }
    if(tag==='input'||tag==='br'||tag==='hr'||tag==='col') return createElement(tag,props);
    const children=node.childNodes.map((child,i)=>render(child,i,depth+1));
    return createElement(['article','header','footer','main'].includes(tag)?'div':tag,props,children);
  }
  return <div className="widget-body" data-font={font} data-layout={layout} data-density={density}
    style={{fontFamily:figureFontFamilies[font]}}>{parseFragment(html).childNodes.map((n,i)=>render(n,i))}</div>;
}
