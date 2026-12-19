import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {UsageReader} from '../dist/gateway/usage.js';
import {listEmailTemplatePreviews} from '../dist/mail/templates.js';

test('SSE usage survives arbitrary byte boundaries and counts cached inputs once', () => {
  const reader = new UsageReader();
  for (const byte of Buffer.from('data: {"text":"你好"}\r\n\r\ndata: {"response":{"usage":{"input_tokens":100,"input_tokens_details":{"cached_tokens":40},"output_tokens":5}}}\n\ndata: [DONE]')) {
    reader.push(Uint8Array.of(byte));
  }
  assert.deepEqual(reader.finish(), {inputTokens:60, outputTokens:5, cacheReadTokens:40, cacheWriteTokens:0});
});

test('message start and delta usage are cumulative', () => {
  const reader = new UsageReader();
  reader.parse('{"message":{"usage":{"input_tokens":12,"cache_read_input_tokens":3,"cache_creation_input_tokens":4}}}');
  reader.parse('{"usage":{"output_tokens":22}}');
  assert.deepEqual(reader.finish(), {inputTokens:12,outputTokens:22,cacheReadTokens:3,cacheWriteTokens:4});
});

test('English email previews preserve branding and do not expose codes in subjects', () => {
  for (const mail of listEmailTemplatePreviews(undefined, 'en')) {
    assert.match(mail.subject,/^\[HiFive\]/);
    assert.doesNotMatch(mail.subject,/\d{6}/);
    assert.doesNotMatch(mail.html,/\p{Script=Han}/u);
  }
});

test('usage logging persists without charging account balances', async t => {
  const dir = mkdtempSync(join(tmpdir(),'hfi-console-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  Object.assign(process.env, {HFI_DATA_DIR:dir, STORAGE_DRIVER:'file', NODE_ENV:'development', REDIS_URL:'', SMTP_ENABLED:'false', DEFAULT_MAGPIE_KEY:''});
  const {loadStore,saveStore} = await import('../dist/db/persistence.js');
  const {store} = await import('../dist/db/store.js');
  const {settleUsageAndLog} = await import('../dist/gateway/billing.js');
  const {signAccessToken} = await import('../dist/security/jwt.js');
  const {createApp} = await import('../dist/app.js');
  await loadStore();
  const user = store.users[0];
  store.requestLogs = [];
  const initial = user.creditBalance;
  const initialConsumed = user.totalConsumed;
  const initialTransactions = store.transactions.length;
  const model = {...store.models[0],inputPricePer1m:1,outputPricePer1m:1,cacheReadPricePer1m:1,cacheWritePricePer1m:1};
  for(let i=0;i<502;i++) {
    settleUsageAndLog({traceId:`fixture-${i}`,user:i===501?store.users[1]:user,model,publicModelId:model.publicModelId,
      httpStatus:200,ttftMs:i===0 ? 0 : null,ingressProtocol:'playground',usage:{inputTokens:10,outputTokens:5,cacheReadTokens:2,cacheWriteTokens:3}});
  }
  assert.equal(user.creditBalance, initial);
  assert.equal(user.totalConsumed, initialConsumed);
  assert.equal(store.transactions.length, initialTransactions);
  await saveStore();
  assert.ok(!readFileSync(join(dir,'console-v1.enc'),'utf8').includes('fixture-0'));
  store.requestLogs=[];
  user.creditBalance=0;
  await loadStore();
  assert.equal(store.users[0].creditBalance, initial);
  assert.equal(store.users[0].totalConsumed, initialConsumed);
  assert.equal(store.requestLogs.length,502);
  const token = await signAccessToken({sub:user.id,role:user.role,email:user.email,username:user.username});
  const response=await createApp().request('/api/v1/stats/overview?scope=mine&pageSize=5&page=101',{headers:{Authorization:`Bearer ${token}`}});
  const {data,meta}=await response.json();
  assert.equal(meta.total,501);
  assert.equal(data.kpis.totalTokens,10020);
  assert.equal(data.kpis.ttftSamples,1);
  assert.equal(data.kpis.avgTtftMs,0);
  assert.equal(data.kpis.totalCostUsd,.01002);
  assert.equal(data.recentLogs.length,1);
  assert.equal(data.recentLogs[0].traceId,'fixture-0');
});
