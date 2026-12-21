
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {PrintEngine,emptyConfig,plan,receipt,requestSchema,configSchema} from '../print-service/engine.js';
const target=name=>({name,width:80,mode:'driver',cut:false});
const config={customer:target('Cashier'),kitchen_1:target('Kottu kitchen'),kitchen_2:target('Hoppers kitchen')};
const line=(name,station,quantity=1)=>({quantity,kitchenTarget:station,menuItem:{id:name,name,categoryId:station,price:100}});
function request(items=[line('Chicken Kottu','kitchen_1')],key='order-initial'){
 return requestSchema.parse({key,event:'initial',general:{restaurantName:'Shalom Food',address:'Gothatuwa New Town Junction',phone:'',receiptFooter:'Thank you'},order:{id:'order-1',orderNumber:'ORD-1001',createdAt:'2026-12-21T10:00:00Z',type:'takeaway',cashierName:'Cashier',items,subtotal:600,discount:0,tax:0,serviceCharge:0,total:600,paymentStatus:'pending'}});
}
async function engine(adapter,fn){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'shalom-print-test-'));
 const e=new PrintEngine(dir,adapter);await e.init();await e.configure(config);
 try{await fn(e,dir)}finally{await e.close();await fs.rm(dir,{recursive:true,force:true});}
}
test('one Kottu: customer and Kottu tickets only; no Hoppers job',()=>{
 const jobs=plan(request(),config);
 assert.deepEqual(jobs.map(j=>j.kind),['customer','kitchen_1']);
 assert.equal(jobs[1].target.name,'Kottu kitchen');
});
test('Hoppers-only: customer and Hoppers tickets only',()=>{
 const jobs=plan(request([line('Plain Hopper','kitchen_2',5)]),config);
 assert.deepEqual(jobs.map(j=>j.kind),['customer','kitchen_2']);
 assert.match(jobs[1].text,/5 x Plain Hopper/);
});
test('mixed Kottu and five Hoppers: combined bill, two isolated KOTs, same order',()=>{
 const jobs=plan(request([line('Chicken Kottu','kitchen_1'),line('Plain Hopper','kitchen_2',5)]),config);
 assert.equal(jobs.length,3);
 assert.match(jobs[0].text,/Chicken Kottu/);assert.match(jobs[0].text,/Plain Hopper/);
 assert.match(jobs[1].text,/Chicken Kottu/);assert.doesNotMatch(jobs[1].text,/Plain Hopper/);
 assert.match(jobs[2].text,/5 x Plain Hopper/);assert.doesNotMatch(jobs[2].text,/Chicken Kottu/);
 assert.ok(jobs.every(j=>j.text.includes('ORDER #: ORD-1001')));
});
test('settling a pending order prints paid bill without repeating KOTs',()=>{
 const r=request();r.event='settlement';r.order.paymentStatus='paid';r.order.paymentMethod='cash';
 const jobs=plan(r,config);assert.deepEqual(jobs.map(j=>j.kind),['customer']);assert.match(jobs[0].text,/PAID - CASH/);
});
test('separate printers dispatch concurrently, with one attempt per destination',async()=>{
 const started=[];let release;const gate=new Promise(resolve=>release=resolve);
 await engine(async job=>{started.push(job.kind);await gate;return{status:'submitted'}},async e=>{
  await e.enqueue(request([line('Kottu','kitchen_1'),line('Hopper','kitchen_2')]));
  const pending=e.pump();
  for(let n=0;n<200&&started.length<3;n++)await new Promise(resolve=>setTimeout(resolve,5));
  release();await pending;
  assert.equal(started.length,3);assert.ok(e.view().jobs.every(j=>j.status==='submitted'&&j.attempts.length===1));
 });
});
test('repeated submission never repeats attempted print jobs or creates another request',async()=>{
 let calls=0;
 await engine(async()=>{calls++;return{status:'submitted'}},async e=>{
  const r=request(),first=await e.enqueue(r);await e.pump();
  const second=await e.enqueue(r);await e.pump();
  assert.deepEqual(first.map(j=>j.id),second.map(j=>j.id));assert.equal(calls,2);assert.equal(e.view().requests.length,1);
  await assert.rejects(()=>e.enqueue({...r,order:{...r.order,notes:'different'}}),/different request/);
 });
});
test('failed preflight retry preserves job IDs and uses repaired destination',async()=>{
 await engine(async job=>{if(job.target.name==='Cashier')throw Object.assign(Error('Offline'),{safe:true});return{status:'submitted'}},async e=>{
  const jobs=await e.enqueue(request());await e.pump();const job=jobs[0];
  assert.equal(e.view().jobs[0].status,'failed');
  await assert.rejects(()=>e.retry(job.id,false),/acknowledge/);
  await e.configure({...config,customer:target('Replacement')});await e.retry(job.id,true);await e.pump();
  const state=e.view();assert.equal(state.jobs[0].id,job.id);assert.equal(state.jobs[0].attempts.length,2);assert.equal(state.jobs[0].status,'submitted');assert.equal(state.requests.length,1);
 });
});
test('ambiguous submission is uncertain and never automatically retried',async()=>{
 let count=0;
 await engine(async()=>{count++;throw Error('Timeout after possible write')},async e=>{
  await e.enqueue(request());await e.pump();await e.pump();
  assert.equal(count,2);assert.ok(e.view().jobs.every(j=>j.status==='uncertain'));
 });
});
test('configuration and completed jobs persist; interrupted job recovers as uncertain',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'shalom-restart-'));
 const e=new PrintEngine(dir,async()=>({status:'submitted'}));await e.init();await e.configure(config);await e.enqueue(request());
 await e.exclusive(async()=>{e.state.jobs[0].status='submitting';await e.save()});await e.close();
 const restarted=new PrintEngine(dir,async()=>({status:'submitted'}));
 try{await restarted.init();assert.deepEqual(restarted.view().config,config);assert.equal(restarted.view().jobs[0].status,'uncertain');await restarted.pump();assert.equal(restarted.view().jobs[0].status,'uncertain');}
 finally{await restarted.close();await fs.rm(dir,{recursive:true,force:true});}
});
test('A4 requires driver mode; copies require explicit duplicate-risk acknowledgment',()=>{
 assert.throws(()=>configSchema.parse({...config,customer:{...config.customer,width:210,mode:'raw'}}));
 assert.throws(()=>requestSchema.parse({...request(),event:'receipt-copy'}));
 assert.equal(plan(request(),emptyConfig())[0].target.name,'');
});
test('receipt widths and notes are bounded; user text cannot inject raw control commands',()=>{
 for(const width of [58,80,210]){
  const r=request();r.order.notes='A'.repeat(200)+'\x1b@';
  const text=receipt(r,'customer',width);
  assert.ok(text.split('\n').every(l=>l.length<=(width===58?32:width===80?48:80)));assert.ok(!text.includes('\x1b'));
 }
});

test('browser print outbox recovers the same saved order and key after a lost connection',async()=>{
 const ts=(await import('typescript')).default;
 const code=ts.transpileModule(await fs.readFile(new URL('../src/services/printing.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const client=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const values=new Map(),previousFetch=globalThis.fetch,previousStorage=globalThis.localStorage;
 globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 const r=request();const settings={general:r.general,kitchenRouting:{}};
 try{
  globalThis.fetch=async()=>{throw Error('offline')};
  await assert.rejects(()=>client.printOrder(r.order,settings,'initial'),/unavailable/);
  const original=JSON.parse(values.get('shalom-print-outbox-v1'))[0];
  r.order.notes='modified after failure';
  let recovered;
  globalThis.fetch=async(url,options)=>{recovered=JSON.parse(options.body);return new Response(JSON.stringify({jobs:[]}),{status:202,headers:{'Content-Type':'application/json'}})};
  assert.equal(await client.recoverPrintRequests(),1);
  assert.equal(recovered.key,original.key);assert.deepEqual(recovered.order,original.order);
  assert.equal(JSON.parse(values.get('shalom-print-outbox-v1')).length,0);
 }finally{globalThis.fetch=previousFetch;globalThis.localStorage=previousStorage;}
});
