import express from 'express';
import os from 'node:os';
import path from 'node:path';
import {PrintEngine,configSchema,requestSchema} from './engine.js';
import {randomUUID} from 'node:crypto';
import {detectPrinters,queueStatus,submit} from './printers.js';
const engine=new PrintEngine(process.env.PRINT_DATA_DIR||path.join(process.env.LOCALAPPDATA||os.homedir(),'ShalomFoodPOS','printing'),submit);
await engine.init();
const app=express(),port=Number(process.env.PRINT_PORT||3010);
const allowed=new Set(['http://localhost:5173','http://127.0.0.1:5173',...(process.env.PRINT_ALLOWED_ORIGINS||'').split(',').filter(Boolean)]);
app.use((req,res,next)=>{
 if(!['localhost','127.0.0.1'].includes((req.headers.host||'').split(':')[0]))return res.status(403).json({error:'Local printing service only.'});
 const origin=req.headers.origin;
 if(origin&&!allowed.has(origin))return res.status(403).json({error:'Browser origin is not allowed.'});
 if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
 res.setHeader('Access-Control-Allow-Methods','GET,POST,PUT,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');
 if(req.method==='OPTIONS')return res.sendStatus(204);
 next();
});
app.use(express.json({limit:'1mb'}));
app.get('/api/health',(req,res)=>res.json({status:'ok',platform:process.platform,physicalOutput:'unconfirmed'}));
app.get('/api/printers',async(req,res)=>res.json(await detectPrinters()));
app.get('/api/config',(req,res)=>res.json(engine.view().config));
app.put('/api/config',async(req,res)=>{
 const config=configSchema.parse(req.body),printers=await detectPrinters();
 for(const target of Object.values(config))if(target.name&&!printers.some(p=>p.name===target.name))throw Object.assign(Error('Printer not installed: '+target.name),{status:400});
 res.json(await engine.configure(config));
});
app.get('/api/jobs',(req,res)=>{const s=engine.view();res.json(s.jobs.toReversed().map(({order,...job})=>({...job,orderNumber:order.orderNumber})));});
app.get('/api/queue',async(req,res)=>{if(typeof req.query.name!=='string')return res.status(400).json({error:'Printer name required.'});res.json(await queueStatus(req.query.name));});
const pump=()=>engine.pump().catch(e=>console.error('Print queue stopped:',e.message));
app.post('/api/print',async(req,res)=>{const jobs=await engine.enqueue(req.body);res.status(202).json({jobs});setImmediate(pump);});
app.post('/api/test',async(req,res)=>{
 const station=req.body.station;
 if(!['customer','kitchen_1','kitchen_2'].includes(station))return res.status(400).json({error:'Select a valid print destination.'});
 const target=station==='kitchen_2'?'kitchen_2':'kitchen_1';
 const input=requestSchema.parse({key:'test-'+randomUUID(),event:station==='customer'?'receipt-copy':'kot-copy',acknowledgeReprint:true,general:req.body.general,order:{id:'test-'+randomUUID(),orderNumber:'TEST',createdAt:new Date().toISOString(),type:'takeaway',cashierName:'Printer test',customerName:'Test only',items:[{quantity:1,kitchenTarget:target,menuItem:{id:'test',name:station==='kitchen_2'?'Plain Hopper':'Chicken Kottu',categoryId:'test',price:100}}],subtotal:100,discount:0,tax:0,serviceCharge:0,total:100,paymentStatus:'pending'}});
 const jobs=await engine.enqueue(input);res.status(202).json({jobs});setImmediate(pump);
});
app.post('/api/jobs/:id/retry',async(req,res)=>{const job=await engine.retry(req.params.id,req.body.acknowledgeDuplicateRisk);res.json(job);setImmediate(pump);});
app.use((error,req,res,next)=>res.status(error.name==='ZodError'?400:error.status||500).json({error:error.name==='ZodError'?error.issues.map(i=>i.message).join('; '):error.message}));
const server=app.listen(port,'127.0.0.1',()=>{console.log('Shalom local printer service: http://127.0.0.1:'+port);pump();});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(async()=>{await engine.close();process.exit(0);}));
server.on('error',async e=>{console.error(e.message);await engine.close();process.exit(1);});
