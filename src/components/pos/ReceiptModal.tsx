import { printOrder } from '../../services/printing';
import { useRef, useState } from 'react';
import { Printer } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Order } from '../../types/pos';
import { usePos } from '../../context/PosContext';
import { CustomerReceipt, PrintPaper, PaperSize } from './OrderDocuments';

export function ReceiptModal({isOpen,onClose,order}:{isOpen:boolean;onClose:()=>void;order:Order}) {
 const {settings}=usePos();
 const [message,setMessage]=useState("");
 const [busy,setBusy]=useState(false);
 const submitting=useRef(false);
 async function assignedPrint(){
  if(submitting.current)return;
  if(!window.confirm("This requests an additional printed copy. Inspect existing paper and queue first. Continue?"))return;
  submitting.current=true;setBusy(true);
  try{const result=await printOrder(order,settings,"receipt-copy",true);setMessage(result.jobs.map(j=>j.kind+": "+j.status).join(" | "));}
  catch(error){setMessage(error instanceof Error?error.message:"Printing failed.");}
  finally{submitting.current=false;setBusy(false);}
 }

 const [paper,setPaper]=useState<PaperSize>('A4');
 return <Modal isOpen={isOpen} onClose={onClose} title="Customer Bill Preview" subtitle={'Receipt for '+order.orderNumber} maxWidth="lg">
  <div className="space-y-4">
   {message&&<p role="status" className="text-sm p-2 border">{message}</p>}
   <div className="document-print-controls"><PrintPaper paper={paper} setPaper={setPaper}/><p className="text-xs text-slate-500">Choose the matching paper size in your printer dialog.</p></div>
   <div id="printable-receipt" className="receipt-preview" data-paper={paper}><CustomerReceipt order={order} settings={settings}/></div>
   <div className="flex gap-3 document-print-controls"><button type="button" className="primary-action flex-1" disabled={busy} onClick={()=>void assignedPrint()}><Printer size={16}/>Print assigned copy</button><button type="button" className="secondary-action" onClick={()=>window.print()}>Browser / PDF</button><button type="button" className="secondary-action" onClick={onClose}>Done</button></div>
  </div>
 </Modal>;
}
