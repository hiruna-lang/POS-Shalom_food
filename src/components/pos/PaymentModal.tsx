
import { useEffect, useId, useRef, useState } from 'react';
import { Banknote, Check, CreditCard, QrCode, ReceiptText } from 'lucide-react';
import { Modal } from '../common/Modal';
import { usePos } from '../../context/PosContext';
import { Order, PaymentMethod } from '../../types/pos';
import { formatLkr } from '../../utils/billing';

interface PaymentModalProps {
 isOpen:boolean;onClose:()=>void;totalAmount:number;onPaymentSuccess:(order:Order)=>void;pendingOrder?:Order|null;
}
export function PaymentModal({isOpen,onClose,totalAmount,onPaymentSuccess,pendingOrder=null}:PaymentModalProps){
 const {cart,discount,setDiscount,discountType,setDiscountType,discountAmount,subtotal,taxAmount,serviceChargeAmount,orderNotes,setOrderNotes,createOrder,completePendingPayment,currentUser}=usePos();
 const [method,setMethod]=useState<PaymentMethod>('cash'),[received,setReceived]=useState(''),[verified,setVerified]=useState(false),[error,setError]=useState('');
 const submitted=useRef(false),editedAmount=useRef(false);
 const formId=useId(),lines=pendingOrder?.items||cart,canDiscount=!pendingOrder&&currentUser.role!=='cashier';
 const due=pendingOrder?.total??totalAmount;
 useEffect(()=>{if(isOpen){setMethod('cash');setReceived(due.toFixed(2));setVerified(false);setError('');submitted.current=false;editedAmount.current=false;}},[isOpen,pendingOrder?.id]);
 useEffect(()=>{if(isOpen&&!editedAmount.current)setReceived(due.toFixed(2));},[due,isOpen]);
 const amount=received.trim()===''?NaN:Number(received);
 const sufficient=Number.isFinite(amount)&&Math.round(amount*100)>=Math.round(due*100);
 const canComplete=lines.length>0&&(method==='cash'?sufficient:verified);
 const change=method==='cash'&&sufficient?(Math.round(amount*100)-Math.round(due*100))/100:0;
 function complete(event:React.FormEvent){
  event.preventDefault();if(submitted.current||!canComplete)return;submitted.current=true;setError('');
  try{
   const order=pendingOrder?completePendingPayment(method,method==='cash'?amount:due):createOrder(method,method==='cash'?amount:due,true);
   if(!order){submitted.current=false;setError('Payment could not be saved. Review the order and try again.');return;}
   onPaymentSuccess(order);
  }catch(e){submitted.current=false;setError(e instanceof Error?e.message:'Payment could not be saved.');}
 }
 const summarySubtotal=pendingOrder?.subtotal??subtotal,summaryDiscount=pendingOrder?.discount??discountAmount;
 const summaryTax=pendingOrder?.tax??taxAmount,summaryService=pendingOrder?.serviceCharge??serviceChargeAmount;
 return <Modal isOpen={isOpen} onClose={onClose} title="Process Payment" maxWidth="4xl" className="checkout-modal" footer={<div className="checkout-footer"><button type="button" className="secondary-action" onClick={onClose}>Cancel</button><button form={formId} type="submit" className="primary-action" disabled={!canComplete}><Check size={18}/>Complete Sale</button></div>}>
  <form id={formId} onSubmit={complete} className="checkout-layout">
   <div className="checkout-fields">
    <div className="checkout-overview"><span>Items: <strong>{lines.reduce((n,item)=>n+item.quantity,0)}</strong></span><strong>{formatLkr(due)}</strong></div>
    <section className="checkout-discount"><label htmlFor={formId+'-discount'}>Discount Amount</label><div className="checkout-discount-controls"><input id={formId+'-discount'} type="number" min={0} max={discountType==='percentage'?100:undefined} step="0.01" value={pendingOrder?pendingOrder.discount:discount} disabled={!canDiscount} onChange={event=>{setDiscount(Math.max(0,Number(event.target.value)||0));setVerified(false)}}/><button type="button" disabled={!canDiscount} aria-pressed={discountType==='percentage'} onClick={()=>{setDiscountType('percentage');setVerified(false)}}>% Percent</button><button type="button" disabled={!canDiscount} aria-pressed={discountType==='fixed'} onClick={()=>{setDiscountType('fixed');setVerified(false)}}>Rs. Amount</button></div>{!canDiscount&&!pendingOrder&&<small>Discounts require a manager.</small>}</section>
    <fieldset className="checkout-methods"><legend>Payment Method</legend><div>{([{id:'cash',label:'Cash',Icon:Banknote},{id:'card',label:'Card',Icon:CreditCard},{id:'qr',label:'LankaQR',Icon:QrCode}] as const).map(({id,label,Icon})=><button key={id} type="button" aria-pressed={method===id} onClick={()=>{setMethod(id);setVerified(false);setError('')}}><Icon size={18}/>{label}</button>)}</div></fieldset>
    {method==='cash'?<div><label className="checkout-field-label" htmlFor={formId+'-received'}>Amount Received (Rs.)</label><input autoFocus id={formId+'-received'} className="checkout-received" type="number" min="0" step="0.01" value={received} onChange={event=>{editedAmount.current=true;setReceived(event.target.value)}} onFocus={event=>event.target.select()}/><div className="checkout-cash-shortcuts"><button type="button" onClick={()=>{editedAmount.current=false;setReceived(due.toFixed(2))}}>Exact amount</button>{[500,1000,2000,5000].map(value=><button key={value} type="button" onClick={()=>{editedAmount.current=true;setReceived(String(value))}}>{value.toLocaleString()}</button>)}</div><p className={sufficient?'checkout-change':'checkout-short'}>{sufficient?'Change: '+formatLkr(change):'Enter enough cash to cover '+formatLkr(due)}</p></div>:<label className="checkout-verification"><input type="checkbox" checked={verified} onChange={event=>setVerified(event.target.checked)}/>I verified payment on the {method==='card'?'card terminal':'LankaQR merchant app'}. This POS records the result.</label>}
    <label className="checkout-field-label" htmlFor={formId+'-notes'}>Notes (Optional)<textarea id={formId+'-notes'} maxLength={500} rows={2} disabled={!!pendingOrder} value={pendingOrder?.notes??orderNotes} onChange={event=>setOrderNotes(event.target.value)} placeholder="Add notes for this order"/></label>
    {error&&<p role="alert" className="checkout-short">{error}</p>}
   </div>
   <aside className="checkout-summary">
    <h3><ReceiptText size={18}/>Sale Summary</h3>
    <div className="checkout-summary-items">{lines.map((line,index)=><div key={line.lineId||index}><div><strong>{line.menuItem.name}</strong><small>{line.portion||'Standard'} / Qty: {line.quantity}</small></div><b>{formatLkr(Math.round(line.menuItem.price*100)*line.quantity/100)}</b></div>)}</div>
    <dl><div><dt>Subtotal</dt><dd>{formatLkr(summarySubtotal)}</dd></div><div><dt>Discount</dt><dd>- {formatLkr(summaryDiscount)}</dd></div>{summaryTax>0&&<div><dt>Tax</dt><dd>{formatLkr(summaryTax)}</dd></div>}{summaryService>0&&<div><dt>Service charge</dt><dd>{formatLkr(summaryService)}</dd></div>}<div className="checkout-summary-total"><dt>Total Amount</dt><dd>{formatLkr(due)}</dd></div></dl>
   </aside>
  </form>
 </Modal>;
}
