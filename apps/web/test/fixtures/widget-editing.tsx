import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WidgetBody } from '../../src/components/ui/WidgetBody';
import type { Frame } from '../../src/lib/scene';
import '../../src/styles.css';

const initial={text:'',notes:'',quantity:1};
const escape=(value:string)=>value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');

function EditingPreview() {
  const [model,setModel]=useState(initial);
  const [ackVersion,setAckVersion]=useState(0);
  const [resetVersion,setResetVersion]=useState(0);
  const generation=useRef(0);
  const queue=useRef(Promise.resolve());
  function send(frame:Frame,version=0) {
    const current=generation.current;
    queue.current=queue.current.then(()=>new Promise<void>(resolve=>setTimeout(()=>{
      if (current===generation.current) {
        setModel(previous=>({...previous,[frame.id!]:frame.id==='quantity'?Math.max(0,Math.min(100,Number(frame.value))):String(frame.value)}));
        setAckVersion(previous=>Math.max(previous,version));
      }
      resolve();
    },120)));
  }
  const html=`<label for="fast-text">快速输入</label><input id="fast-text" data-id="text" value="${escape(model.text)}"><label for="notes">多行输入</label><textarea id="notes" data-id="notes">${escape(model.notes)}</textarea><label for="quantity">数值</label><input id="quantity" data-id="quantity" type="number" value="${model.quantity}">`;
  return <main className="generated-lessons" style={{maxWidth:640,padding:24,margin:'auto'}}>
    <WidgetBody html={html} code="" send={send} ackVersion={ackVersion} resetVersion={resetVersion}/>
    <button type="button" onClick={()=>{generation.current++;setModel(initial);setResetVersion(value=>value+1);}}>重置输入</button>
    <output aria-label="模型文本">{model.text}</output>
    <output aria-label="模型笔记">{model.notes}</output>
    <output aria-label="模型数值">{model.quantity}</output>
  </main>;
}

createRoot(document.getElementById('root')!).render(<EditingPreview/>);
