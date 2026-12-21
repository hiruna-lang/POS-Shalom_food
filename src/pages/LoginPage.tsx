import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Delete, LockKeyhole } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { usePreferences } from '../utils/preferences';

export function LoginPage() {
  const {login,settings}=usePos();
  const preferences=usePreferences();
  const navigate=useNavigate();
  const [pin,setPin]=useState('');
  const [error,setError]=useState('');
  const submitting=useRef(false);
  function submit(event:React.FormEvent) {
    event.preventDefault();
    if(submitting.current)return;
    if(!/^\d{4}$/.test(pin)){setError('Enter your four-digit PIN.');return;}
    submitting.current=true;
    const result=login(pin);
    if(result.success) navigate(result.user?.role==='cashier'&&preferences.cashierHome==='pos'?'/pos':'/',{replace:true});
    else {setError(result.message||'Incorrect PIN.');setPin('');submitting.current=false;}
  }
  function digit(value:string){setError('');setPin(previous=>(previous+value).slice(0,4));}
  return <main className="terminal-login">
    <form className="terminal-login-form" onSubmit={submit}>
      <LockKeyhole size={24} className="text-blue-700"/>
      <h1>{settings.general.restaurantName}</h1>
      <p>Enter your staff PIN to open the register.</p>
      <label htmlFor="staff-pin">Staff PIN</label>
      <input id="staff-pin" type="password" inputMode="numeric" autoComplete="off" autoFocus maxLength={4} value={pin} onChange={event=>{setError('');setPin(event.target.value.replace(/\D/g,''));}} aria-invalid={!!error} aria-describedby="login-error"/>
      <p id="login-error" role="alert" className="login-error">{error}</p>
      <div className="login-keypad">
        {['1','2','3','4','5','6','7','8','9'].map(value=><button key={value} type="button" onClick={()=>digit(value)}>{value}</button>)}
        <button type="button" onClick={()=>{setPin('');setError('');}}>Clear</button>
        <button type="button" onClick={()=>digit('0')}>0</button>
        <button type="button" aria-label="Delete last digit" onClick={()=>setPin(value=>value.slice(0,-1))}><Delete size={21}/></button>
      </div>
      <button type="submit" className="primary-action login-submit" disabled={pin.length!==4}>Sign in</button>
      <p className="text-center text-xs text-slate-500">Developed by Nexora Digital Solutions</p>
    </form>
  </main>;
}
