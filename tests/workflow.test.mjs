
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import React from 'react';
import {create,act} from 'react-test-renderer';

const dataUrl = text => 'data:text/javascript;base64,'+Buffer.from(text).toString('base64');
async function compile(path, replacements={}) {
 const source=await readFile(new URL(path,import.meta.url),'utf8');
 let code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 for(const [name,url] of Object.entries({...replacements,'react':import.meta.resolve('react'),'react/jsx-runtime':import.meta.resolve('react/jsx-runtime')})) {
   code=code.replaceAll("'"+name+"'",JSON.stringify(url)).replaceAll('"'+name+'"',JSON.stringify(url));
 }
 return dataUrl(code);
}
const contextUrl=await compile('../src/context/PosContext.tsx',{
 '../utils/portions':await compile('../src/utils/portions.ts'),
 '../utils/billing':await compile('../src/utils/billing.ts'),
 '../data/mockData':await compile('../src/data/mockData.ts')
});
const {PosProvider,usePos}=await import(contextUrl);
const storage=()=>{const values=new Map();return{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};};
let state,root,renders;
function Probe(){state=usePos();renders++;return null;}
function mount(reset=true){
 if(reset){globalThis.localStorage=storage();globalThis.sessionStorage=storage();}
 renders=0;
 act(()=>{root=create(React.createElement(PosProvider,null,React.createElement(Probe)))});
}
function unmount(){act(()=>root.unmount())}
function add(quantity=1,notes=''){const food=state.menuItems[0];act(()=>state.addToCart(food,quantity,notes,'Small'));}
test('idle POS starts empty and has no global interval refreshing business state',async()=>{
 let intervals=0;const original=globalThis.setInterval;
 globalThis.setInterval=(...args)=>{intervals++;return original(...args)};
 try{
  mount();assert.equal(state.cart.length,0);
  const before=renders;
  await new Promise(resolve=>setTimeout(resolve,1100));
  assert.equal(renders,before);assert.equal(intervals,0);
  unmount();
 }finally{globalThis.setInterval=original;}
});
test('cashier additions merge matching lines, preserve instructions, and update total',()=>{
 mount();act(()=>state.setOrderType('takeaway'));
 add(2);add(1);assert.equal(state.cart.length,1);assert.equal(state.cart[0].quantity,3);
 const subtotal=state.menuItems[0].price*3;assert.equal(state.subtotal,subtotal);assert.equal(state.serviceChargeAmount,0);
 add(1,'No chilli');assert.equal(state.cart.length,2);
 const id=state.cart[0].lineId;act(()=>state.updateCartQuantity(id,-1));assert.equal(state.cart[0].quantity,2);
 act(()=>state.removeFromCart(id));assert.equal(state.cart.length,1);
 assert.equal(state.cart[0].notes,'No chilli');unmount();
});
test('hold and recall restore bill quantities, notes and order type',()=>{
 mount();act(()=>state.setOrderType('takeaway'));add(2,'Less spicy');
 act(()=>state.setOrderNotes('Pack separately'));
 const amount=state.grandTotal;
 const hold=state.holdCurrentOrder;
 act(()=>{hold('Customer waiting');hold('Customer waiting')});
 assert.equal(state.cart.length,0);assert.equal(state.heldOrders.length,1);
 act(()=>state.recallHeldOrder(state.heldOrders[0].id));
 assert.equal(state.cart[0].quantity,2);assert.equal(state.cart[0].notes,'Less spicy');
 assert.equal(state.orderNotes,'Pack separately');assert.equal(state.orderType,'takeaway');assert.equal(state.grandTotal,amount);assert.equal(state.heldOrders.length,0);
 unmount();
});
test('KOT submission and rapid repeat create one pending order; payment settles it once',()=>{
 mount();add(2);const before=state.orders.length;
 const submit=state.createOrder;let first,duplicate;
 act(()=>{first=submit(undefined,undefined,true);duplicate=submit(undefined,undefined,true)});
 assert.equal(first.id,duplicate.id);assert.equal(state.orders.length,before+1);assert.equal(state.cart.length,0);
 assert.equal(state.pendingPaymentOrder.id,first.id);
 assert.equal(first.items[0].kitchenTarget,first.items[0].menuItem.kitchen);
 assert.ok(Object.values(first.kitchenStatus).includes('sent'));
 assert.equal(state.completePendingPayment('cash',first.total-1),null);
 const pay=state.completePendingPayment;let paid,repeat;
 act(()=>{paid=pay('cash',first.total+100);repeat=pay('cash',first.total+100)});
 assert.equal(paid.id,first.id);assert.equal(paid.changeDue,100);assert.equal(repeat,null);
 assert.equal(state.pendingPaymentOrder,null);assert.equal(state.orders.length,before+1);
 assert.equal(state.orders.find(order=>order.id===first.id).paymentStatus,'paid');
 unmount();
});
test('direct paid order survives reload and kitchen progression remains independent',()=>{
 mount();add();const count=state.orders.length;let order;
 act(()=>{order=state.createOrder('cash',state.grandTotal+50,true)});
 assert.equal(order.changeDue,50);assert.equal(order.paymentStatus,'paid');assert.equal(state.orders.length,count+1);
 unmount();mount(false);
 const stored=state.orders.find(o=>o.id===order.id);assert.equal(stored.paymentStatus,'paid');
 const station=stored.items[0].kitchenTarget;
 act(()=>state.advanceKitchenStation(order.id,station));
 act(()=>state.advanceKitchenStation(order.id,station));
 assert.equal(state.orders.find(o=>o.id===order.id).orderStatus,'ready');
 unmount();
});
test('draft persists across reload and notification list stays bounded',()=>{
 mount();add(3,'No salt');act(()=>state.setOrderNotes('Collect at counter'));
 unmount();mount(false);
 assert.equal(state.cart[0].quantity,3);assert.equal(state.cart[0].notes,'No salt');assert.equal(state.orderNotes,'Collect at counter');
 act(()=>{for(let n=0;n<100;n++)state.addNotification({title:'Test',message:String(n),type:'info'})});
 assert.equal(state.notifications.length,50);
 unmount();
});
