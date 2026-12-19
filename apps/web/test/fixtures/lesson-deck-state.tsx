import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BookOpen01Icon } from '@hugeicons/core-free-icons';
import { LessonDeck } from '../../src/components/ui/LessonDeck';
import { useLessonActive } from '../../src/lib/lessonActivity';
import '../../src/styles.css';

function Counter({name,initial}: {name:string;initial:number}) {
  const [value,setValue] = useState(initial);
  const active = useLessonActive();
  return <div data-counter={name} data-active={active}>
    <label>{name} value <input type="number" value={value}
      onChange={event=>setValue(event.currentTarget.valueAsNumber)}/></label>
    <button type="button" onClick={()=>setValue(value+1)}>Increment {name}</button>
    <output aria-label={`${name} result`}>{value}</output>
  </div>;
}

createRoot(document.getElementById('root')!).render(<main className="home">
  <h1>Lesson state regression</h1>
  <LessonDeck items={[
    {label:'First panel',icon:BookOpen01Icon,content:<Counter name="First" initial={1}/>},
    {label:'Second panel',icon:BookOpen01Icon,content:<Counter name="Second" initial={4}/>},
  ]}/>
</main>);
