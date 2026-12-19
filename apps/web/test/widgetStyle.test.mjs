import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widgetStyles } from '../src/lib/widgetStyle.ts';
import { figureFontFamilies } from '../src/lib/scene.ts';

test('visual styles support responsive graphics and controlled font families', () => {
  assert.deepEqual(widgetStyles('display:grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,14rem),1fr)); row-gap:16px; aspect-ratio:4/3; font-family:"Nunito",sans-serif; font-size:12px'), {
    display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,14rem),1fr))',rowGap:'16px',aspectRatio:'4/3',
    fontFamily:figureFontFamilies.rounded,fontSize:'max(1rem, 12px)',
  });
  assert.deepEqual(widgetStyles('font-family:serif; font-size:1.25rem; color:#123456'), {
    fontFamily:figureFontFamilies.serif,fontSize:'max(1rem, 1.25rem)',color:'#123456',
  });
});

test('untrusted styles cannot import fonts, reach host variables or escape their contained widget', () => {
  assert.deepEqual(widgetStyles('font-family:remote-font; background:url(https://example.com); position:fixed; z-index:999; transform:matrix(1,0,0,1,0,0); color:var(--secret); margin:env(safe-area-inset-top); font-size:10vw'), {});
  assert.deepEqual(widgetStyles('background:expression(alert(1)); color:red!important; border:1px solid blue; --font:serif; font-family:"Nunito"'), {
    border:'1px solid blue',fontFamily:figureFontFamilies.rounded,
  });
});

test('local positioning and scientific layout remain available inside the contained canvas', () => {
  assert.deepEqual(widgetStyles('position:relative; overflow:hidden; box-sizing:border-box; grid-auto-flow:column; grid-auto-columns:minmax(0,1fr); inset:0; z-index:2; transform:translate(20px, 10px) rotate(15deg); transform-origin:center; stroke-width:2'),{
    position:'relative',overflow:'hidden',boxSizing:'border-box',gridAutoFlow:'column',gridAutoColumns:'minmax(0,1fr)',inset:'0',zIndex:'2',transform:'translate(20px, 10px) rotate(15deg)',transformOrigin:'center',strokeWidth:'2',
  });
  assert.equal(widgetStyles('position:absolute').position,'absolute');
  assert.deepEqual(widgetStyles('position:sticky; z-index:-1; filter:blur(10px); isolation:auto; contain:none'),{});
});
