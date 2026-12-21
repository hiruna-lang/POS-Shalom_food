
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

const toolbarUrl=await compile('../src/components/pos/CashierToolbar.tsx',{
 './QuickCalculator':await compile('../src/components/pos/QuickCalculator.tsx',{
  '../../utils/calculator':await compile('../src/utils/calculator.ts'),
  'lucide-react':import.meta.resolve('lucide-react')
 }),
 '../../context/PosContext':contextUrl,
 '../../utils/billing':await compile('../src/utils/billing.ts'),
 '../../services/printing':await compile('../src/services/printing.ts'),
 '../common/Modal':dataUrl('export function Modal({isOpen,children}){return isOpen?children:null}'),
 '../common/ConfirmDialog':dataUrl('export function ConfirmDialog(){return null}'),
 'lucide-react':import.meta.resolve('lucide-react'),
 'react-router-dom':dataUrl("import React from '"+import.meta.resolve('react')+"';export function Link({to,children,...props}){return React.createElement('a',{href:to,...props},children)}")
});
const {CashierToolbar}=await import(toolbarUrl);
function mountToolbar(){
 globalThis.localStorage=storage();globalThis.sessionStorage=storage();
 globalThis.document={fullscreenEnabled:false,fullscreenElement:null,addEventListener(){},removeEventListener(){}};
 act(()=>{root=create(React.createElement(PosProvider,null,React.createElement(Probe),React.createElement(CashierToolbar,{onNewBill(){}})))});
}
const buttonNamed=name=>root.root.findAllByType('button').find(button=>button.children.includes(name));
test('New Bill safely holds current food/customer details; switching bills preserves both drafts',()=>{
 mountToolbar();add(2,'No chilli');
 act(()=>{state.setCustomerName('Alice');state.setCustomerPhone('0771111111');state.setSelectedTable(state.tables[0])});
 act(()=>buttonNamed('New Bill').props.onClick());
 assert.equal(state.cart.length,0);assert.equal(state.heldOrders.length,1);assert.equal(state.heldOrders[0].customerName,'Alice');
 assert.equal(state.customerName,'');assert.equal(state.customerPhone,'');assert.equal(state.selectedTable,null);
 add(3,'Extra gravy');act(()=>state.setCustomerName('Bob'));
 const alice=root.root.findAllByType('button').find(button=>button.props.title?.startsWith('Resume '));
 act(()=>alice.props.onClick());
 assert.equal(state.customerName,'Alice');assert.equal(state.cart[0].quantity,2);assert.equal(state.cart[0].notes,'No chilli');
 assert.equal(state.heldOrders.length,1);assert.equal(state.heldOrders[0].customerName,'Bob');assert.equal(state.heldOrders[0].cart[0].quantity,3);
 unmount();delete globalThis.document;
});
test('customer toolbar saves details to the active bill',()=>{
 mountToolbar();
 act(()=>root.root.findAllByType('button').find(button=>button.props.className?.includes('cashier-customer-button')).props.onClick());
 const name=root.root.findAllByType('input').find(input=>input.props.maxLength===100);
 const phone=root.root.findAllByType('input').find(input=>input.props.maxLength===30);
 act(()=>{name.props.onChange({target:{value:'  Customer One  '}});phone.props.onChange({target:{value:'0772222222'}})});
 act(()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
 assert.equal(state.customerName,'Customer One');assert.equal(state.customerPhone,'0772222222');
 unmount();delete globalThis.document;
});
test('calculator keypad handles decimals, errors and Escape without changing the bill',()=>{
 mountToolbar();add(2);const total=state.grandTotal;
 act(()=>root.root.findAllByType('button').find(button=>button.props['aria-label']==='Open calculator').props.onClick());
 const press=value=>act(()=>root.root.findAllByType('button').find(button=>button.props['aria-label']==='Calculator '+value).props.onClick());
 for(const value of ['1','2','.','5','+','7','.','5','='])press(value);
 assert.equal(root.root.findByType('output').children.join(''),'20');
 for(const value of ['C','9','\u00f7','0','='])press(value);
 assert.equal(root.root.findByType('output').children.join(''),'Error');
 assert.equal(state.grandTotal,total);assert.equal(state.cart[0].quantity,2);
 const panel=root.root.findByProps({id:'cashier-calculator'});
 act(()=>panel.props.onKeyDown({key:'Escape',preventDefault(){},stopPropagation(){}}));
 assert.equal(root.root.findAllByType('output').length,0);
 unmount();delete globalThis.document;
});
test('toolbar prevents starting another bill while a sent order awaits payment',()=>{
 mountToolbar();add();
 act(()=>state.createOrder(undefined,undefined,true));
 assert.equal(buttonNamed('New Bill').props.disabled,true);
 const pending=state.pendingPaymentOrder.id;
 act(()=>buttonNamed('New Bill').props.onClick());
 assert.equal(state.pendingPaymentOrder.id,pending);
 unmount();delete globalThis.document;
});

const modalStub=dataUrl("import React from '"+import.meta.resolve('react')+"';export function Modal({isOpen,children,footer}){return isOpen?React.createElement(React.Fragment,null,children,footer):null}");
const printingClient=await compile('../src/services/printing.ts');
const paymentUrl=await compile('../src/components/pos/PaymentModal.tsx',{
 '../../context/PosContext':contextUrl,
 '../../utils/billing':await compile('../src/utils/billing.ts'),
 '../common/Modal':modalStub,
 'lucide-react':import.meta.resolve('lucide-react')
});
const saleCompleteUrl=await compile('../src/components/pos/SaleCompleteModal.tsx',{
 '../../context/PosContext':contextUrl,
 '../../utils/billing':await compile('../src/utils/billing.ts'),
 '../../services/printing':printingClient,
 '../common/Modal':modalStub,
 'lucide-react':import.meta.resolve('lucide-react')
});
const cartUrl=await compile('../src/components/pos/CartPanel.tsx',{
 '../../context/PosContext':contextUrl,
 '../../utils/billing':await compile('../src/utils/billing.ts'),
 '../common/Modal':modalStub,
 '../common/ConfirmDialog':dataUrl('export function ConfirmDialog(){return null}'),
 './TableSelectorModal':dataUrl('export function TableSelectorModal(){return null}'),
 './PaymentModal':paymentUrl,
 './SaleCompleteModal':saleCompleteUrl,
 'lucide-react':import.meta.resolve('lucide-react')
});
const {CartPanel}=await import(cartUrl);
function mountCheckout(){
 globalThis.localStorage=storage();globalThis.sessionStorage=storage();
 act(()=>{root=create(React.createElement(PosProvider,null,React.createElement(Probe),React.createElement(CartPanel,{onEdit(){}})))});
}
test('checkout saves one paid sale, then prints only on request and starts another sale safely',async()=>{
 const previousFetch=globalThis.fetch;const requests=[];
 globalThis.fetch=async(url,options)=>{requests.push(JSON.parse(options.body));return new Response(JSON.stringify({jobs:[{kind:'customer',status:'queued'},{kind:'kitchen_1',status:'queued'}]}),{status:202,headers:{'Content-Type':'application/json'}})};
 try{
  mountCheckout();add(2);const before=state.orders.length;
  assert.equal(buttonNamed('Confirm & Print'),undefined);assert.equal(buttonNamed('Pay pending'),undefined);assert.equal(buttonNamed('Receipt'),undefined);
  act(()=>buttonNamed('Checkout').props.onClick());
  const notes=root.root.findByType('textarea');
  act(()=>notes.props.onChange({target:{value:'Pack separately'}}));
  const submit=root.root.findByType('form').props.onSubmit;
  act(()=>{submit({preventDefault(){}});submit({preventDefault(){}})});
  assert.equal(state.orders.length,before+1);assert.equal(state.orders[0].paymentStatus,'paid');assert.equal(state.orders[0].notes,'Pack separately');
  assert.equal(state.cart.length,0);assert.equal(requests.length,0);
  await act(async()=>{buttonNamed('Print Bill & KOTs').props.onClick();await new Promise(resolve=>setImmediate(resolve))});
  assert.equal(requests.length,1);assert.equal(requests[0].event,'initial');assert.equal(requests[0].order.paymentStatus,'paid');assert.equal(requests[0].order.items[0].quantity,2);
  assert.equal(buttonNamed('Print request saved').props.disabled,true);
  act(()=>buttonNamed('New Sale').props.onClick());
  assert.equal(state.orders.length,before+1);assert.equal(state.cart.length,0);assert.equal(buttonNamed('Print request saved'),undefined);
  unmount();
 }finally{globalThis.fetch=previousFetch;}
});
test('payment prevents insufficient cash and requires verification for an external card payment',()=>{
 mountCheckout();add();const before=state.orders.length;
 act(()=>buttonNamed('Checkout').props.onClick());
 act(()=>root.root.findAllByType('input').find(input=>input.props.className==='checkout-received').props.onChange({target:{value:'1'}}));
 assert.equal(buttonNamed('Complete Sale').props.disabled,true);
 act(()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
 assert.equal(state.orders.length,before);
 act(()=>buttonNamed('Card').props.onClick());
 assert.equal(buttonNamed('Complete Sale').props.disabled,true);
 act(()=>root.root.findAllByType('input').find(input=>input.props.type==='checkbox').props.onChange({target:{checked:true}}));
 assert.equal(buttonNamed('Complete Sale').props.disabled,false);
 act(()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
 assert.equal(state.orders.length,before+1);assert.equal(state.orders[0].paymentMethod,'card');
 unmount();
});
test('legacy pending checkout settles the same order and requests only a settlement receipt',async()=>{
 const previousFetch=globalThis.fetch;const requests=[];
 globalThis.fetch=async(url,options)=>{requests.push(JSON.parse(options.body));return new Response(JSON.stringify({jobs:[{kind:'customer',status:'queued'}]}),{status:202,headers:{'Content-Type':'application/json'}})};
 try{
  mountCheckout();add();let pending;
  act(()=>{pending=state.createOrder(undefined,undefined,true)});
  const count=state.orders.length;
  act(()=>buttonNamed('Checkout').props.onClick());
  act(()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
  assert.equal(state.orders.length,count);assert.equal(state.orders.find(o=>o.id===pending.id).paymentStatus,'paid');
  await act(async()=>{buttonNamed('Print Bill & KOTs').props.onClick();await new Promise(resolve=>setImmediate(resolve))});
  assert.equal(requests[0].event,'settlement');assert.equal(requests[0].order.id,pending.id);
  unmount();
 }finally{globalThis.fetch=previousFetch;}
});

test('payment discount recalculates the summary and exact cash before completion',()=>{
 mountCheckout();
 act(()=>state.login(state.users.find(user=>user.role==='admin').pin));
 add(2);
 act(()=>buttonNamed('Checkout').props.onClick());
 act(()=>buttonNamed('% Percent').props.onClick());
 const input=root.root.findAllByType('input').find(input=>input.props.id?.endsWith('-discount'));
 act(()=>input.props.onChange({target:{value:'10'}}));
 const expected=state.grandTotal,discount=state.discountAmount;
 const received=root.root.findAllByType('input').find(input=>input.props.className==='checkout-received');
 assert.equal(Number(received.props.value),expected);
 act(()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
 assert.equal(state.orders[0].total,expected);assert.equal(state.orders[0].discount,discount);
 assert.equal(state.orders[0].amountPaid,expected);assert.equal(state.orders[0].changeDue,0);
 unmount();
});
