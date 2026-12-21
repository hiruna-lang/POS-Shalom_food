import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {z} from 'zod';
export const targetSchema=z.object({name:z.string().max(250),width:z.union([z.literal(58),z.literal(80),z.literal(210)]),mode:z.enum(['driver','raw']),cut:z.boolean()}).refine(t=>t.width!==210||t.mode==='driver','A4 requires Windows driver mode.');
export const configSchema=z.object({customer:targetSchema,kitchen_1:targetSchema,kitchen_2:targetSchema});
const text=z.string().max(500);
const lineSchema=z.object({quantity:z.number().int().min(1).max(999),portion:z.string().max(80).optional(),notes:text.optional(),kitchenTarget:z.enum(['kitchen_1','kitchen_2']),menuItem:z.object({id:z.string().max(100),name:text,price:z.number().finite().min(0).max(10000000),categoryId:z.string().max(100)})});
export const requestSchema=z.object({
 key:z.string().min(8).max(180),event:z.enum(['initial','settlement','receipt-copy','kot-copy']),
 acknowledgeReprint:z.boolean().default(false),
 general:z.object({restaurantName:z.string().min(1).max(150),address:text,phone:z.string().max(150),receiptFooter:text}),
 order:z.object({id:z.string().min(1).max(120),orderNumber:z.string().min(1).max(120),createdAt:z.string().datetime(),type:z.enum(['dine_in','takeaway','delivery']),tableName:text.optional(),customerName:text.optional(),cashierName:text,notes:text.optional(),items:z.array(lineSchema).min(1).max(150),subtotal:z.number().finite().nonnegative(),discount:z.number().finite().nonnegative(),tax:z.number().finite().nonnegative(),serviceCharge:z.number().finite().nonnegative(),total:z.number().finite().nonnegative(),paymentStatus:z.enum(['paid','pending']),paymentMethod:z.enum(['cash','card','qr']).optional(),amountPaid:z.number().finite().nonnegative().optional(),changeDue:z.number().finite().nonnegative().optional()})
}).superRefine((r,c)=>{
 if(r.event.endsWith('copy')&&!r.acknowledgeReprint)c.addIssue({code:'custom',message:'Acknowledge duplicate-print risk before requesting a copy.'});
 if(r.event==='settlement'&&r.order.paymentStatus!=='paid')c.addIssue({code:'custom',message:'Settlement receipt requires a paid order.'});
});
export const emptyConfig=()=>Object.fromEntries(['customer','kitchen_1','kitchen_2'].map(k=>[k,{name:'',width:80,mode:'driver',cut:false}]));
const rule=n=>'-'.repeat(n), money=n=>n.toFixed(2);
function wrap(s,n){return String(s).split(/\r?\n/).flatMap(l=>{const a=[];while(l.length>n){let at=l.lastIndexOf(' ',n);if(at<1)at=n;a.push(l.slice(0,at));l=l.slice(at).trimStart()}return [...a,l]});}
export function receipt(request,kind,width) {
 const o=request.order,g=request.general,n=width===58?32:width===210?80:48,kitchen=kind!=='customer';
 const lines=[g.restaurantName,...wrap(g.address,n),g.phone,rule(n),kitchen?'*** '+(kind==='kitchen_1'?'KOTTU / RICE KOT':'HOPPERS / ROLLS KOT')+' ***':'CUSTOMER BILL','ORDER #: '+o.orderNumber];
 if(request.event.endsWith('copy'))lines.push('*** REPRINT / FULL ORDER ***');
 lines.push('TIME: '+new Date(o.createdAt).toLocaleString('en-GB',{timeZone:'Asia/Colombo'}),'TYPE: '+o.type.replaceAll('_',' ').toUpperCase());
 if(o.tableName)lines.push('TABLE: '+o.tableName);
 lines.push(...wrap('CUSTOMER: '+(o.customerName||'Walk-in'),n),...wrap('CASHIER: '+o.cashierName,n),rule(n));
 for(const item of o.items.filter(i=>!kitchen||i.kitchenTarget===kind)) {
  lines.push(...wrap(item.quantity+' x '+item.menuItem.name+(item.portion?' / '+item.portion:''),n));
  if(!kitchen)lines.push(...wrap('  '+money(item.menuItem.price)+' each',n),money(Math.round(item.menuItem.price*100)*item.quantity/100).padStart(n));
  if(item.notes)lines.push(...wrap('NOTE: '+item.notes,n));
 }
 if(o.notes)lines.push(...wrap('ORDER NOTE: '+o.notes,n));
 lines.push(rule(n));
 if(kitchen)lines.push('--- END OF KOT ---');
 else {
  for(const [label,value] of [['Gross Amount',o.subtotal],['Discount',o.discount],['Tax',o.tax],['Service Charge',o.serviceCharge]])lines.push(label+': '+money(value));
  lines.push(rule(n),'TOTAL Rs. '+money(o.total),rule(n),o.paymentStatus==='paid'?'PAID - '+(o.paymentMethod||'').toUpperCase():'NOT PAID');
  if(o.paymentStatus==='paid')lines.push('Tendered: '+money(o.amountPaid??o.total),'Change: '+money(o.changeDue??0));
  lines.push(...wrap(g.receiptFooter,n),'',...wrap('Developed by Nexora Digital Solutions',n));
 }
 return lines.filter(l=>l!=='').flatMap(l=>wrap(l.replace(/[\x00-\x08\x0b-\x1f\x7f]/g,''),n)).join('\n');
}
export function plan(request,config) {
 const kinds=request.event==='kot-copy'?[...new Set(request.order.items.map(i=>i.kitchenTarget))]:request.event==='initial'?['customer',...new Set(request.order.items.map(i=>i.kitchenTarget))]:['customer'];
 return kinds.map(kind=>({id:randomUUID(),requestKey:request.key,kind,target:{...config[kind]},text:receipt(request,kind,config[kind].width),status:config[kind].name?'queued':'failed',error:config[kind].name?null:'Printer is unassigned. Select this destination in Printer Settings, then retry this job.',attempts:[],createdAt:new Date().toISOString(),order:request.order}));
}
export class PrintEngine {
 constructor(dir,adapter){this.dir=dir;this.adapter=adapter;this.chain=Promise.resolve();this.pumping=null;}
 exclusive(fn){const p=this.chain.then(fn);this.chain=p.catch(()=>{});return p;}
 async init(){
  await fs.mkdir(this.dir,{recursive:true});
  this.lock=path.join(this.dir,'service.lock');
  try{this.lockHandle=await fs.open(this.lock,'wx');}
  catch(e){
   if(e.code!=='EEXIST')throw e;
   const pid=Number(await fs.readFile(this.lock,'utf8'));let stale=false;
   if(!Number.isSafeInteger(pid)||pid<1)throw Error('Invalid printing lock; confirm the service is stopped before removing service.lock.');
   try{process.kill(pid,0)}catch(err){if(err.code==='ESRCH')stale=true;else throw err;}
   if(!stale)throw Error('Another printing service owns this data directory.');
   await fs.unlink(this.lock);this.lockHandle=await fs.open(this.lock,'wx');
  }
  await this.lockHandle.writeFile(String(process.pid));
  try{this.state=JSON.parse(await fs.readFile(path.join(this.dir,'state.json'),'utf8'));}
  catch(e){if(e.code!=='ENOENT')throw e;this.state={config:emptyConfig(),requests:[],jobs:[]};}
  for(const job of this.state.jobs)if(job.status==='submitting'){job.status='uncertain';job.error='Service stopped during submission. Check Windows queue and paper before retry.';}
  await this.save();
 }
 async close(){if(this.pumping)await this.pumping;await this.chain;await this.lockHandle?.close();await fs.unlink(this.lock).catch(()=>{});}
 async save(){const file=path.join(this.dir,'state.json');await fs.writeFile(file+'.tmp',JSON.stringify(this.state,null,2));await fs.rename(file+'.tmp',file);}
 view(){return structuredClone(this.state);}
 async configure(value){return this.exclusive(async()=>{this.state.config=configSchema.parse(value);await this.save();return this.state.config;});}
 async enqueue(input){return this.exclusive(async()=>{
  const request=requestSchema.parse(input),hash=createHash('sha256').update(JSON.stringify(request)).digest('hex'),old=this.state.requests.find(r=>r.key===request.key);
  if(old){if(old.hash!==hash)throw Object.assign(Error('This print key already belongs to a different request.'),{status:409});return this.state.jobs.filter(j=>old.jobIds.includes(j.id));}
  const jobs=plan(request,this.state.config);
  this.state.requests.push({key:request.key,hash,jobIds:jobs.map(j=>j.id),request});this.state.jobs.push(...jobs);await this.save();return structuredClone(jobs);
 });}
 pump(){
  if(this.pumping)return this.pumping;
  this.pumping=this.drain().finally(()=>{this.pumping=null;});
  return this.pumping;
 }
 async drain(){
  while(true){
   const queued=await this.exclusive(()=>this.state.jobs.filter(j=>j.status==='queued'));
   if(!queued.length)return;
   const groups=Map.groupBy(queued,j=>j.target.name);
   // Separate printers are dispatched concurrently. Each printer has an ordered queue.
   await Promise.all([...groups.values()].map(async jobs=>{
    for(const candidate of jobs){
     const job=await this.exclusive(async()=>{
      const j=this.state.jobs.find(j=>j.id===candidate.id);if(j.status!=='queued')return null;
      j.status='submitting';j.attempts.push({startedAt:new Date().toISOString()});await this.save();return structuredClone(j);
     });
     if(!job)continue;
     let result;
     try{result=await this.adapter(job);}
     catch(e){result={status:e.safe?'failed':'uncertain',error:e.message};}
     await this.exclusive(async()=>{
      const j=this.state.jobs.find(j=>j.id===job.id);Object.assign(j,result);
      Object.assign(j.attempts.at(-1),{endedAt:new Date().toISOString(),status:j.status,error:j.error,spoolerId:j.spoolerId});await this.save();
     });
    }
   }));
  }
 }
 async retry(id,ack){return this.exclusive(async()=>{
  if(ack!==true)throw Object.assign(Error('Inspect paper/queue and acknowledge duplicate-print risk.'),{status:400});
  const j=this.state.jobs.find(j=>j.id===id);if(!j)throw Object.assign(Error('Job not found.'),{status:404});
  if(!['failed','uncertain'].includes(j.status))throw Object.assign(Error('Only failed or uncertain jobs may be retried.'),{status:409});
  j.target={...this.state.config[j.kind]};
  const request=this.state.requests.find(r=>r.key===j.requestKey).request;j.text=receipt(request,j.kind,j.target.width);
  j.error=null;j.status='queued';await this.save();return structuredClone(j);
 });}
}
