import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFragment } from 'parse5';
import { widgetDomId, widgetIdList, widgetInputType, widgetInputValue, widgetSelectValue, widgetSvgReference } from '../src/lib/widgetControl.ts';

const select = html => parseFragment('<select>'+html+'</select>').childNodes[0];

test('selected options keep generated selections visible after a state update', () => {
  const ascending=select('<option value="asc" selected>Ascending</option><option value="desc">Descending</option>');
  const descending=select('<option value="asc">Ascending</option><option value="desc" selected>Descending</option>');
  assert.equal(widgetSelectValue(ascending),'asc');
  assert.equal(widgetSelectValue(descending),'desc');
  assert.equal(widgetSelectValue(descending,'asc'),'asc');
  assert.equal(widgetSelectValue(descending,''),'');
});

test('native text values, disabled groups and empty option sets remain predictable', () => {
  assert.equal(widgetSelectValue(select('<option disabled>Choose</option><option>  first   item </option>')),'first item');
  assert.equal(widgetSelectValue(select('<optgroup disabled label="Unavailable"><option value="a">A</option></optgroup><option value="b">B</option>')),'b');
  assert.equal(widgetSelectValue(select('<option disabled selected value="">Choose</option><option value="b">B</option>')),'');
  assert.equal(widgetSelectValue(select('')),'');
});

test('references and radio groups stay within the individual widget namespace', () => {
  assert.equal(widgetDomId('widget-a','amount'),'widget-a-amount');
  assert.notEqual(widgetDomId('widget-a','amount'),widgetDomId('widget-b','amount'));
  assert.equal(widgetIdList('widget-a','heading hint'),'widget-a-heading widget-a-hint');
  assert.equal(widgetIdList('widget-a','heading bad/id hint'),'widget-a-heading widget-a-hint');
  assert.equal(widgetDomId('widget-a',''),undefined);
  assert.equal(widgetDomId('widget-a','outside#node'),undefined);
  assert.equal(widgetSvgReference('widget-a','url(#arrow)'),'url(#widget-a-arrow)');
  for (const value of ['url(https://example.com/a.svg#arrow)','url(data:image/svg+xml,bad)','url(#a) url(#b)','url("#arrow")']) {
    assert.equal(widgetSvgReference('widget-a',value),undefined);
  }
});

test('native control events preserve dates, text, colors and selected radio values', () => {
  for (const [type,value] of [['date','2026-12-17'],['time','08:00'],['color','#205ce4'],['radio','oxygen'],['text','2x'],['search','bond']]) {
    assert.equal(widgetInputType(type),type);
    assert.equal(widgetInputValue({type,value,checked:true,valueAsNumber:NaN}),value);
  }
  assert.equal(widgetInputType('file'),'text');
  assert.equal(widgetInputType('password'),'text');
  assert.equal(widgetInputValue({type:'checkbox',value:'on',checked:false,valueAsNumber:NaN}),false);
  assert.equal(widgetInputValue({type:'number',value:'2.5',checked:false,valueAsNumber:2.5}),2.5);
  assert.equal(widgetInputValue({type:'number',value:'',checked:false,valueAsNumber:NaN}),'');
});
