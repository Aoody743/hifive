import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncWidgetEditing, widgetEditingCommitted, widgetEditingNeedsCommit, widgetEditingState, widgetEditingValue } from '../src/lib/widgetEditing.ts';

test('rapid typing keeps the local draft through stale Worker echoes and blur',()=>{
  let state={...widgetEditingState(''),focused:true,value:'first'};
  state=widgetEditingCommitted(state,1);
  state=widgetEditingCommitted({...state,value:'first second'},2);
  assert.equal(syncWidgetEditing(state,'first',1,0),state);
  state={...state,focused:false};
  assert.equal(syncWidgetEditing(state,'first',1,0),state);
  const accepted=syncWidgetEditing(state,'FIRST SECOND',2,0);
  assert.equal(accepted.value,'FIRST SECOND');
  assert.equal(accepted.pendingVersion,0);
});

test('composition is committed once and never replaces its draft with upstream text',()=>{
  let state={...widgetEditingState(''),focused:true,composing:true,value:'zhong'};
  assert.equal(widgetEditingNeedsCommit(state),false);
  assert.equal(syncWidgetEditing(state,'',0,0),state);
  state={...state,composing:false,value:'中文'};
  assert.equal(widgetEditingNeedsCommit(state),true);
  state=widgetEditingCommitted(state,3);
  assert.equal(widgetEditingNeedsCommit(state),false);
  assert.equal(syncWidgetEditing(state,'中文',3,0),state);
  assert.equal(syncWidgetEditing({...state,focused:false},'中文',3,0).value,'中文');
});

test('explicit resets discard pending edits and controlled changes resume after acknowledgment',()=>{
  const state=widgetEditingCommitted({...widgetEditingState('initial'),focused:true,value:'draft'},7);
  const reset=syncWidgetEditing(state,'initial',4,1);
  assert.deepEqual(reset,widgetEditingState('initial',1));
  assert.equal(syncWidgetEditing(reset,'new model value',8,1).value,'new model value');
  assert.equal(syncWidgetEditing({...reset,focused:true},'another value',9,1).value,'initial');
});

test('numeric drafts preserve string editing while only finite numeric values reach the worker',()=>{
  assert.equal(widgetEditingValue('text','1.00'),'1.00');
  assert.equal(widgetEditingValue('number','1.00'),1);
  for (const draft of ['', ' ', '1e', 'Infinity']) assert.equal(widgetEditingValue('number',draft),'');
});
