import { QuickCalculator } from './QuickCalculator';

import { useEffect, useState } from 'react';
import { ClipboardList, Maximize, Minimize, PauseCircle, PlayCircle, Plus, Printer, Trash2, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePos } from '../../context/PosContext';
import { formatLkr } from '../../utils/billing';
import { printerApi } from '../../services/printing';
import { Modal } from '../common/Modal';
import { ConfirmDialog } from '../common/ConfirmDialog';

export function CashierToolbar({onNewBill}:{onNewBill:()=>void}) {
 const {cart,heldOrders,holdCurrentOrder,recallHeldOrder,deleteHeldOrder,clearCart,customerName,setCustomerName,customerPhone,setCustomerPhone,setSelectedTable,grandTotal,pendingPaymentOrder}=usePos();
 const [heldOpen,setHeldOpen]=useState(false),[customerOpen,setCustomerOpen]=useState(false);
 const [removeHeld,setRemoveHeld]=useState<string|null>(null),[notice,setNotice]=useState(''),[checking,setChecking]=useState(false);
 const [fullScreen,setFullScreen]=useState(false);
 const [name,setName]=useState(''),[phone,setPhone]=useState('');
 useEffect(()=>{const update=()=>setFullScreen(!!document.fullscreenElement);document.addEventListener('fullscreenchange',update);return()=>document.removeEventListener('fullscreenchange',update)},[]);
 function newBill(){
  if(pendingPaymentOrder)return;
  if(cart.length)holdCurrentOrder();else clearCart();
  setCustomerName('');setCustomerPhone('');setSelectedTable(null);
  setNotice(cart.length?'Previous bill held. New bill ready.':'New bill ready.');onNewBill();
 }
 function resume(id:string){
  if(pendingPaymentOrder)return;
  if(cart.length)holdCurrentOrder();
  recallHeldOrder(id);setHeldOpen(false);setNotice('Held bill resumed.');onNewBill();
 }
 async function toggleScreen(){
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
  catch{setNotice('Fullscreen is unavailable. Use the browser fullscreen key instead.');}
 }
 async function checkPrinter(){
  setChecking(true);
  try{await printerApi('/health');setNotice('Local print service is available. Check printer history and paper to verify output.');}
  catch(error){setNotice(error instanceof Error?error.message:'Printer service unavailable.');}
  finally{setChecking(false);}
 }
 function openCustomer(){setName(customerName);setPhone(customerPhone);setCustomerOpen(true);}
 return <>
  <div className="cashier-toolbar" aria-label="Cashier quick actions">
   <div className="cashier-bill-tools">
    <button type="button" className="primary-action" disabled={!!pendingPaymentOrder} title={pendingPaymentOrder?'Settle pending order first':'Start new bill; unfinished items are held automatically'} onClick={newBill}><Plus size={17}/>New Bill</button>
    <button type="button" className="secondary-action" disabled={!cart.length} onClick={()=>{holdCurrentOrder();setNotice('Current bill held.')}}><PauseCircle size={16}/>Hold</button>
    <button type="button" className="secondary-action" disabled={!heldOrders.length} onClick={()=>setHeldOpen(true)}><PlayCircle size={16}/>Held ({heldOrders.length})</button>
   </div>
   <div className="cashier-bill-tabs" aria-label="Open and held bills">
    <span className="cashier-active-bill">{pendingPaymentOrder?pendingPaymentOrder.orderNumber+' / payment due':'Current bill'}<b>{cart.reduce((n,item)=>n+item.quantity,0)}</b></span>
    {heldOrders.map(bill=><button type="button" key={bill.id} disabled={!!pendingPaymentOrder} onClick={()=>resume(bill.id)} title={'Resume '+bill.label+'; current items will be held'}>{bill.label}<span>{formatLkr(bill.subtotal)}</span></button>)}
   </div>
   <div className="cashier-quick-tools">
    <button type="button" className="secondary-action cashier-customer-button" disabled={!!pendingPaymentOrder} onClick={openCustomer}><UserRound size={16}/><span>{pendingPaymentOrder?.customerName||customerName||'Walk-in customer'}</span></button>
    <Link to="/orders" className="secondary-action" title="Order history" aria-label="Open order history"><ClipboardList size={18}/></Link>
    <QuickCalculator/>
    <button type="button" className="secondary-action" disabled={checking} title="Check printer service" aria-label="Check local printer service" onClick={()=>void checkPrinter()}><Printer size={18}/></button>
    <button type="button" className="secondary-action" disabled={!document.fullscreenEnabled} title={fullScreen?'Exit fullscreen':'Fullscreen'} aria-label={fullScreen?'Exit fullscreen':'Enter fullscreen'} onClick={()=>void toggleScreen()}>{fullScreen?<Minimize size={18}/>:<Maximize size={18}/>}</button>
   </div>
  </div>
  {notice&&<div className="cashier-tool-notice" role="status"><span>{notice}</span><button type="button" onClick={()=>setNotice('')} aria-label="Dismiss toolbar message">Dismiss</button></div>}
  <Modal isOpen={customerOpen} onClose={()=>setCustomerOpen(false)} title="Customer details" maxWidth="sm">
   <form className="space-y-4" onSubmit={event=>{event.preventDefault();setCustomerName(name.trim());setCustomerPhone(phone.trim());setCustomerOpen(false);}}>
    <p className="text-sm text-slate-600">Leave blank for walk-in. Details are attached to the current bill.</p>
    <label className="block text-sm font-semibold">Customer name<input autoFocus className="mt-1 w-full border rounded p-3 font-normal" maxLength={100} value={name} onChange={event=>setName(event.target.value)}/></label>
    <label className="block text-sm font-semibold">Phone (optional)<input className="mt-1 w-full border rounded p-3 font-normal" type="tel" maxLength={30} value={phone} onChange={event=>setPhone(event.target.value)}/></label>
    <div className="flex gap-2"><button type="button" className="secondary-action" onClick={()=>{setName('');setPhone('')}}>Walk-in</button><button type="submit" className="primary-action flex-1">Save customer</button></div>
   </form>
  </Modal>
  <Modal isOpen={heldOpen} onClose={()=>setHeldOpen(false)} title="Held bills" maxWidth="md">
   <p className="mb-3 text-sm text-slate-600">{pendingPaymentOrder?'Settle pending order before resuming a bill.':'Resuming another bill automatically holds current items.'}</p>
   <div className="space-y-2">{heldOrders.map(bill=><div key={bill.id} className="border rounded flex items-center justify-between gap-2 p-3">
    <div><strong className="text-sm">{bill.label}</strong><p className="text-xs text-slate-600">{bill.timestamp} / {bill.cart.reduce((n,item)=>n+item.quantity,0)} items / {formatLkr(bill.subtotal)}</p></div>
    <button type="button" className="secondary-action" disabled={!!pendingPaymentOrder} onClick={()=>resume(bill.id)}>Resume</button>
    <button type="button" className="secondary-action text-rose-700" aria-label={'Delete held bill '+bill.label} onClick={()=>setRemoveHeld(bill.id)}><Trash2 size={16}/></button>
   </div>)}</div>
  </Modal>
  <ConfirmDialog isOpen={!!removeHeld} onClose={()=>setRemoveHeld(null)} title="Delete held bill?" message="This removes the saved held bill and its items." confirmText="Delete held bill" onConfirm={()=>{if(removeHeld)deleteHeldOrder(removeHeld);setRemoveHeld(null)}}/>
 </>;
}
