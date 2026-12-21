
import { useRef, useState } from 'react';
import { Check, Plus, Printer } from 'lucide-react';
import { Order } from '../../types/pos';
import { usePos } from '../../context/PosContext';
import { printOrder } from '../../services/printing';
import { formatLkr } from '../../utils/billing';
import { Modal } from '../common/Modal';

export function SaleCompleteModal({order,event,onNewSale}:{order:Order;event:'initial'|'settlement';onNewSale:()=>void}){
 const {settings,addNotification}=usePos();
 const [busy,setBusy]=useState(false),[accepted,setAccepted]=useState(false),[message,setMessage]=useState('');
 const submitting=useRef(false);
 async function print(){
  if(submitting.current||accepted)return;submitting.current=true;setBusy(true);
  try{
   const {jobs}=await printOrder(order,settings,event);
   setAccepted(true);
   const detail=jobs.map(job=>job.kind+': '+job.status+(job.error?' - '+job.error:'')).join(' | ');
   setMessage(detail+'. Check actual paper output; job details are in Printer Settings.');
   addNotification({title:'Print request saved',message:detail,type:jobs.some(job=>job.status==='failed')?'warning':'info'});
  }catch(error){setMessage((error instanceof Error?error.message:'Printing failed.')+' The sale remains saved. Retry this same print request.');}
  finally{submitting.current=false;setBusy(false);}
 }
 const kitchenCount=new Set(order.items.map(item=>item.kitchenTarget||item.menuItem.kitchen)).size;
 return <Modal isOpen onClose={onNewSale} title="Sale Complete" maxWidth="lg" className="sale-complete-modal">
  <div className="sale-complete">
   <div className="sale-complete-icon"><Check size={34}/></div><h2>Sale Complete!</h2><span className="sale-order-number">{order.orderNumber}</span>
   <div className="sale-complete-total"><span>Total Amount</span><strong>{formatLkr(order.total)}</strong></div>
   <p className="sale-change">Change: <strong>{formatLkr(order.changeDue??0)}</strong></p>
   <p className="sale-print-help">{event==='settlement'?'Print the paid customer receipt. Kitchen tickets will not be repeated.':'Print one customer bill and '+kitchenCount+' kitchen ticket'+(kitchenCount===1?'':'s')+' to their assigned printers.'}</p>
   {message&&<p role="status" className="sale-print-message">{message}</p>}
   <button type="button" className="secondary-action" disabled={busy||accepted} onClick={()=>void print()}><Printer size={18}/>{busy?'Sending print request...':accepted?'Print request saved':message?'Retry same print request':'Print Bill & KOTs'}</button>
   <button type="button" className="primary-action" onClick={onNewSale}><Plus size={18}/>New Sale</button>
  </div>
 </Modal>;
}
