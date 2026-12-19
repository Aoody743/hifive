import {test} from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NODE_ENV:'test',STORAGE_DRIVER:'memory',REDIS_URL:'',DATABASE_URL:'',SMTP_ENABLED:'false',DEFAULT_MAGPIE_KEY:'',SMTP_PASS:''});
const {createApp}=await import('../dist/app.js');
const {store}=await import('../dist/db/store.js');
const {signAccessToken}=await import('../dist/security/jwt.js');
const {getAdapter}=await import('../dist/adapters/registry.js');

test('simple chat independent of advanced, API alias, weighted rotation and early failover', async()=>{
 const app=createApp();
 const token=role=>{
   const {id:sub,email,username}=store.users.find(u=>u.role===role);
   return signAccessToken({sub,email,username,role});
 };
 const admin=await token('super_admin'), user=await token('user');
 const req=(key,path,body,method=body?'POST':'GET')=>app.request(path,{method,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const provider=store.providers[0];
 Object.assign(provider,{kind:'magpie_gateway',status:'active',baseUrl:'http://127.0.0.1'});
 store.accounts=[{...store.accounts[0],providerId:provider.id,healthStatus:'healthy',cooldownUntil:null}];
 const model='hfi-balanced';
 const rule=(id,weight,scope='both')=>({...store.routingRules[0],providerId:provider.id,publicModelId:model,id,weight,scope,priority:10,enabled:true,isFallback:false,strategy:'weighted_rr',upstreamModelId:id});
 store.routingRules=[rule('aa',2),rule('bb',1),{...rule('cc',1,'chat'),publicModelId:'hfi-fast'}];
 const path='/api/v1/admin/model-access';
 assert.equal((await req(user,path)).status,403);
 const patch=await req(admin,'/api/v1/admin/routing-rules/aa',{...store.routingRules[0],weight:2},'PATCH');
 assert.equal(patch.status,200,await patch.text());
 const config=(await (await req(admin,path)).json()).data;
 config.tiers={fast:'',balanced:'',deep:''};
 const entry=config.entries.find(e=>e.id===store.models.find(m=>m.publicModelId===model).id);
 Object.assign(entry,{advanced:false,apiId:'study',apiLabel:'Study Plus'});
 config.defaultId=entry.id;
 assert.equal((await req(admin,path,config)).status,200);
 const catalog=(await (await req(user,'/api/v1/models/catalog')).json()).data;
 assert.equal(catalog.find(m=>m.chatDefault).advanced,false);
 const key=(await (await req(user,'/api/v1/keys',{name:'test'})).json()).data.rawKey;
 const list=(await (await req(key,'/v1/models')).json()).data;
 assert.deepEqual(list.map(m=>[m.id,m.display_name]),[['study','Study Plus']]);
 const calls=[];
 let failures=0;
 getAdapter(provider.kind).forward=async(_p,_a,ctx)=>{
   calls.push(ctx.upstreamModelId);
   if(failures>0){
     failures--;
     if(!ctx.stream)return {ok:false,httpStatus:502};
     return {ok:true,httpStatus:200,response:new Response('data: {"type":"error"}\n\n',{headers:{'content-type':'text/event-stream'}})};
   }
   const body={model:ctx.upstreamModelId,choices:[{message:{role:'assistant',content:'ok'}}]};
   return {ok:true,httpStatus:200,response:ctx.stream?new Response('data: '+JSON.stringify(body)+'\n\ndata: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}}):Response.json(body)};
 };
 const send=(chat,stream=false,id=chat?model:'study')=>req(chat?user:key,chat?'/api/v1/playground/chat':'/v1/chat/completions',{model:id,stream,messages:[{role:'user',content:'Explain derivatives'}]});
 assert.ok((await send(false,false,model)).status>=400);
 for(let i=0;i<3;i++)for(const chat of [true,false]){
   const res=await send(chat);
   const text=await res.text();
   assert.equal(res.status,200,text);
   if(!chat)assert.equal(JSON.parse(text).model,'study');
 }
 assert.deepEqual(calls,['aa','aa','bb','bb','aa','aa']);
 failures=1;
 const stream=await (await send(false,true)).text();
 assert.match(stream,/"model":"study"/);
 assert.deepEqual(calls.slice(-2),['aa','bb']);
 store.routingRules.push(rule('dd',1,'chat'),{...rule('ee',1,'chat'),isFallback:true});
 failures=3;
 const res=await send(true);
 assert.equal(res.status,200,await res.text());
 assert.equal(calls.at(-1),'ee');
});

test('route rename preserves discovery, tiers, upstream, pricing and key scope',async()=>{
 const app=createApp();
 const model=store.models.find(m=>m.publicModelId==='hfi-balanced');
 const before={...model};
 store.modelAccess=undefined;
 store.routingRules=[{...store.routingRules[0],enabled:true,publicModelId:'hfi-balanced',upstreamModelId:'aa'}];
 const key={allowedModels:['hfi-balanced','hfi-fast']};
 store.apiKeys.push(key);
 const rename=async(publicModelId,role='super_admin')=>{
   const {id:sub,email,username}=store.users.find(u=>u.role===role);
   const token=await signAccessToken({sub,email,username,role});
   return app.request('/api/v1/admin/models/'+model.id,{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({publicModelId})});
 };
 assert.equal((await rename('hifive-balanced','user')).status,403);
 assert.equal((await rename('hfi-fast')).status,409);
 assert.equal((await rename('hifive-balanced')).status,200);
 assert.deepEqual(model,{...before,publicModelId:'hifive-balanced'});
 assert.deepEqual(key.allowedModels,['hifive-balanced','hfi-fast']);
 assert.equal(store.modelAccess.defaultId,model.id);
 assert.equal(store.modelAccess.entries.find(e=>e.id===model.id).apiId,'hfi-balanced');
 assert.equal(store.routingRules.find(r=>r.upstreamModelId==='aa').publicModelId,'hifive-balanced');
 assert.equal((await rename('study-custom')).status,200);
 assert.equal(store.modelAccess.entries.find(e=>e.id===model.id).apiId,'hfi-balanced');
});
