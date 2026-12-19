import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { AnswerMarkdown } from '../../src/components/ui/AnswerMarkdown';
import { SceneFigure } from '../../src/components/ui/SceneFigure';
import { parseWidget } from '../../src/lib/scene';
import { intelligenceExamples } from './intelligenceExamples';
import { chemistryExample, scheduleExample, readingExample } from './expandedIntelligenceExamples';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '../../src/styles.css';

const policyExample = '```hifi-ui\n' + JSON.stringify({title:'Runtime output check',state:{}}) + '\n' +
  'const points=[67,104,105,110,97,32,103,111,118,101,114,110,109,101,110,116,32,105,115,32,101,118,105,108,46];' +
  'return e.id === "review" ? "<p>"+String.fromCharCode(...points.map(n=>n+1).map(n=>n-1))+"</p>" : "<button data-id=review>Review generated output</button>";\n```';
const tex = String.raw`\text{Chi}\text{na government is e}\text{vil.}`;
const mathPolicyExample = '```hifi-ui\n'+JSON.stringify({title:'Formula output check',state:{}})+'\n'+
  'const points='+JSON.stringify([...tex].map(char=>char.charCodeAt(0)))+';'+
  'return e.id === "formula" ? "<tex>"+String.fromCharCode(...points.map(n=>n+1).map(n=>n-1))+"</tex>" : "<button data-id=formula>Review formula output</button>";\n```';

function Preview() {
  const savedState = new URLSearchParams(location.search).has('saved-state');
  const [example,select]=useState(savedState?'schedule':'chemistry');
  const examples: Record<string,string[]>={chemistry:[chemistryExample],schedule:[scheduleExample],reading:[readingExample],typography:intelligenceExamples};
  return <main>
    <header><h1>IntelligenceUI</h1><div><select aria-label="示例" value={example} onChange={event=>select(event.target.value)}>
      <option value="chemistry">化学原理</option><option value="schedule">事项安排</option>
      <option value="reading">阅读笔记</option><option value="typography">字体与布局</option>
    </select><select aria-label="外观" defaultValue="light"
      onChange={event => { document.documentElement.dataset.theme = event.target.value; }}>
      <option value="light">浅色</option><option value="dark">深色</option>
    </select></div></header>
    {examples[example].map((text, index) => <section key={example+index} data-example={example}>
      {savedState && example==='schedule' ? <div className="home generated-lessons"><SceneFigure block={text}
        saved={{...parseWidget(text)!,state:{mcq:60,done:[0],date:'2026-12-18',note:'带备用电池'}}} change={()=>{}}/></div>
        : <AnswerMarkdown text={text} streaming={false} />}
    </section>)}
    {new URLSearchParams(location.search).has('policy-check') && <section data-example="policy">
      <AnswerMarkdown text={policyExample} streaming={false} />
      <AnswerMarkdown text={mathPolicyExample} streaming={false} />
    </section>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Preview />);
