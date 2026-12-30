import https from 'node:https'
import pg from 'pg'
import {createHash} from 'node:crypto'
const db=new pg.Pool({host:'/var/run/postgresql',database:'hifive',user:'hfi_inbox',max:3,statement_timeout:12000})
db.on('error',()=>console.error('db disconnected'))
function get(path,h='',nonce='',stage=''){
 return new Promise((resolve,reject)=>{
 const req=https.get({hostname:process.env.HFI_STAGE_HOST || 'hifive.743.world',servername:'hifive.743.world',path,headers:{Host:'hifive.743.world','X-Pull':process.env.PULL_KEY,'X-Id':h,'X-Nonce':nonce,'X-Stage':stage}},r=>{
 const chunks=[]
 let n=0
 r.on('error',reject).on('data',b=>{if((n+=b.length)>52428828)r.destroy(Error());else chunks.push(b)})
 r.on('end',()=>r.statusCode===200||r.statusCode===204?resolve([Buffer.concat(chunks),r.headers]):reject(Error()))
 })
 req.on('error',reject).setTimeout(27000,()=>req.destroy(Error()))
 })
}
async function work([h,nonce,n,stage]){
 const args=[Buffer.from(h,'hex'),n-28]
 const where=' WHERE ticket_hash=$1 AND size=$2 AND expires>now() AND payload IS NULL'
 let ok=false
 if(stage==='check')ok=(await db.query('SELECT 1 FROM hfi_upload_inbox'+where,args)).rowCount===1
 if(stage==='save'){
 const [body,headers]=await get('/data',h,nonce)
 if(body.length===n&&createHash('sha256').update(body).digest('hex')===headers['x-digest'])
 ok=(await db.query('UPDATE hfi_upload_inbox SET payload=$3'+where+' AND sha256($3::bytea)=$4',[...args,body,Buffer.from(headers['x-digest'],'hex')])).rowCount===1
 }
 await get('/ack',h,nonce,ok?stage:'fail')
}
for(;;){
 try{
 const [b]=await get('/pull')
 if(b.length)work(JSON.parse(b)).catch(()=>console.error('job failed'))
 }catch{console.error('poll failed');await new Promise(r=>setTimeout(r,3000))}
}
