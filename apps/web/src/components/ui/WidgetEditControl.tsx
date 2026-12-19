import { createElement, useLayoutEffect, useRef, useState, type ChangeEvent, type CompositionEvent, type FocusEvent } from 'react';
import { syncWidgetEditing, widgetEditingCommitted, widgetEditingNeedsCommit, widgetEditingState, widgetEditingValue, type WidgetEditingState } from '@/lib/widgetEditing';

type EditableElement = HTMLInputElement | HTMLTextAreaElement;

export function WidgetEditControl({element,attributes,value,ackVersion,resetVersion,commit}:{
  element:'input'|'textarea'; attributes:Record<string,unknown>; value:string;
  ackVersion:number; resetVersion:number; commit:(value:string|number)=>number;
}) {
  const [editing,setEditing]=useState(()=>widgetEditingState(value,resetVersion));
  const latest=useRef(editing);
  function update(next:WidgetEditingState) {
    latest.current=next;
    setEditing(next);
  }
  function submit(next:WidgetEditingState) {
    if (widgetEditingNeedsCommit(next)) {
      const version=commit(widgetEditingValue(String(attributes.type??'text'),next.value));
      next=widgetEditingCommitted(next,version);
    }
    update(next);
  }
  useLayoutEffect(()=>{
    const next=syncWidgetEditing(latest.current,value,ackVersion,resetVersion);
    if (next!==latest.current) update(next);
  },[value,ackVersion,resetVersion,editing.focused,editing.composing,editing.pendingVersion]);
  return createElement(element,{
    ...attributes,value:editing.value,
    onFocus:()=>update({...latest.current,focused:true}),
    onChange:(event:ChangeEvent<EditableElement>)=>{
      const next={...latest.current,value:event.currentTarget.value};
      if (next.composing || (event.nativeEvent as InputEvent).isComposing) update(next);
      else submit(next);
    },
    onCompositionStart:()=>update({...latest.current,composing:true}),
    onCompositionEnd:(event:CompositionEvent<EditableElement>)=>submit({...latest.current,composing:false,value:event.currentTarget.value}),
    onBlur:(event:FocusEvent<EditableElement>)=>submit({...latest.current,focused:false,composing:false,value:event.currentTarget.value}),
  });
}
