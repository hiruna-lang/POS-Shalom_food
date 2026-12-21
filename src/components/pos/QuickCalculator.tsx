import { useEffect, useReducer, useRef, useState } from 'react';
import { Calculator } from 'lucide-react';
import { calculatorKey, emptyCalculator } from '../../utils/calculator';

const keys=['C','\u00b1','%','\u00f7','7','8','9','\u00d7','4','5','6','-','1','2','3','+','0','.','='];
export function QuickCalculator(){
 const [open,setOpen]=useState(false),[state,press]=useReducer(calculatorKey,emptyCalculator);
 const [position,setPosition]=useState({top:100,left:100,width:268});
 const anchor=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null);
 function locate(){
  const bounds=anchor.current?.getBoundingClientRect();
  const width=Math.min(268,(globalThis.innerWidth||1024)-16),height=360;
  setPosition({width,left:Math.max(8,Math.min((bounds?.right||width+8)-width,(globalThis.innerWidth||1024)-width-8)),top:Math.max(8,Math.min((bounds?.bottom||80)+6,(globalThis.innerHeight||768)-height-8))});
 }
 function close(){setOpen(false);anchor.current?.focus();}
 useEffect(()=>{
  if(!open)return;
  panel.current?.focus();
  const outside=(event:PointerEvent)=>{const target=event.target as Node;if(!anchor.current?.contains(target)&&!panel.current?.contains(target))setOpen(false)};
  const resize=()=>setOpen(false);
  document.addEventListener('pointerdown',outside);
  globalThis.addEventListener?.('resize',resize);
  return()=>{document.removeEventListener('pointerdown',outside);globalThis.removeEventListener?.('resize',resize)};
 },[open]);
 return <>
  <button ref={anchor} type="button" className="secondary-action" title="Calculator" aria-label="Open calculator" aria-expanded={open} aria-haspopup="dialog" aria-controls="cashier-calculator" onClick={()=>{locate();setOpen(value=>!value)}}><Calculator size={18}/></button>
  {open&&<div ref={panel} id="cashier-calculator" className="calculator-popover" style={position} role="dialog" aria-label="Quick calculator" tabIndex={-1} onKeyDown={event=>{
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
   const key=event.key==='Enter'?'=':event.key==='Delete'?'C':event.key;
   if(event.key==='Enter'&&event.target!==panel.current)return;
   if(/^[0-9.+*/%=-]$/.test(key)||['Backspace','C'].includes(key)){event.preventDefault();event.stopPropagation();press(key)}
  }}>
   <output className="calculator-display" aria-live="polite" aria-label="Calculator result" title={state.error||state.display}>{state.display}</output>
   {state.error&&<span className="sr-only" role="alert">{state.error}</span>}
   <div className="calculator-keypad">{keys.map(key=><button type="button" key={key} aria-label={'Calculator '+key} className={'calculator-key'+(key==='C'?' calculator-clear':key==='='?' calculator-equals':['\u00f7','\u00d7','-','+'].includes(key)?' calculator-operator':key==='0'?' calculator-zero':'')} onClick={()=>press(key)}>{key}</button>)}</div>
  </div>}
 </>;
}
