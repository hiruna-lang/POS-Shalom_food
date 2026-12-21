import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const exec=promisify(execFile),script=fileURLToPath(new URL('./windows.ps1',import.meta.url));
async function call(action,payload={}) {
 if(process.platform!=='win32')throw Error('The local printing service requires Windows.');
 try {
  const {stdout}=await exec('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,action,Buffer.from(JSON.stringify(payload)).toString('base64')],{windowsHide:true,timeout:45000,maxBuffer:2097152});
  return JSON.parse(stdout.replace(/^\uFEFF/,'').trim());
 }catch(e){throw Error((e.stderr||e.message).trim());}
}
export const detectPrinters=()=>call('list');
export const queueStatus=name=>call('queue',{name});
export async function submit(job) {
 const printers=await detectPrinters(),printer=printers.find(p=>p.name===job.target.name);
 const fail=message=>{throw Object.assign(Error(message),{safe:true})};
 if(!printer)fail('Assigned printer is not installed. Save a printer in Settings.');
 if(printer.offline||[6,7].includes(printer.status))fail('Windows reports the printer stopped or offline.');
 if(/PORTPROMPT|FILE:|nul:/i.test(printer.port)||/Microsoft Print to PDF|XPS|OneNote|Fax/i.test(printer.name))fail('Choose a physical printer; virtual queues are not supported.');
 const raw=Buffer.from('\x1b@\x1bE\x01'+job.text+'\x1bE\x00\n\n\n'+(job.target.cut?'\x1dV\x00':''),'ascii');
 return call('print',{...job.target,text:job.text,title:'Shalom '+job.order.orderNumber+' '+job.kind,raw:raw.toString('base64')});
}
