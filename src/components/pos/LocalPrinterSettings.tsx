import { useEffect, useState } from 'react';
import { usePos } from '../../context/PosContext';
import { Destination, LocalPrintConfig, PrintJob, printerApi, recoverPrintRequests } from '../../services/printing';

const stations: [Destination, string][] = [['customer', 'Cashier / customer bill'], ['kitchen_1', 'Kitchen 1 / Kottu and Rice'], ['kitchen_2', 'Kitchen 2 / Hoppers, String Hoppers and Rolls']];
type Installed = { name: string; port: string; offline: boolean; status: number };
export function LocalPrinterSettings() {
  const { settings } = usePos();
  const [config, setConfig] = useState<LocalPrintConfig | null>(null);
  const [printers, setPrinters] = useState<Installed[]>([]);
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false);
  async function refresh() {
    const [c, p, j] = await Promise.all([printerApi<LocalPrintConfig>('/config'), printerApi<Installed[]>('/printers'), printerApi<PrintJob[]>('/jobs')]);
    setConfig(c); setPrinters(p); setJobs(j); setDirty(false);
  }
  async function action(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); } catch (e) { setMessage(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  useEffect(() => { void action(refresh); }, []);
  function update(station: Destination, patch: Partial<LocalPrintConfig[Destination]>) {
    setConfig(c => c ? { ...c, [station]: { ...c[station], ...patch } } : c); setDirty(true);
  }
  async function test(station: Destination) {
    await printerApi('/test', 'POST', { station, general: settings.general });
    setMessage('Test queued. Refresh history and check the actual paper output.'); await refresh();
  }
  return <section className="space-y-4">
    <h3 className="text-lg font-bold">Automatic Windows printer routing</h3>
    <p className="text-sm text-slate-600">The cashier gets the complete bill. Each kitchen gets only its assigned items. A4 is available for testing.</p>
    {message && <p role="status" className="border border-blue-200 bg-blue-50 p-3 text-sm whitespace-pre-wrap">{message}</p>}
    <div className="flex flex-wrap gap-2">
      <button className="secondary-action" disabled={busy} onClick={() => void action(refresh)}>Detect printers / Refresh</button>
      <button className="secondary-action" disabled={busy} onClick={() => void action(async () => { const n = await recoverPrintRequests(); await refresh(); setMessage(n + ' saved print requests recovered; no new orders created.'); })}>Recover saved print requests</button>
    </div>
    {config && <>
      <div className="grid gap-3 xl:grid-cols-3">{stations.map(([station, label]) => <div className="border rounded p-3 space-y-3" key={station}>
        <h4 className="font-bold text-sm">{label}</h4>
        <label className="block text-xs font-semibold">Windows printer<select className="mt-1 w-full border rounded p-2 text-sm" value={config[station].name} onChange={e => update(station, { name: e.target.value })}>
          <option value="">Select printer</option>
          {config[station].name && !printers.some(p => p.name === config[station].name) && <option>{config[station].name}</option>}
          {printers.map(p => <option key={p.name}>{p.name}</option>)}
        </select></label>
        <label className="block text-xs font-semibold">Paper size<select className="mt-1 w-full border rounded p-2 text-sm" value={config[station].width} onChange={e => { const width = Number(e.target.value) as 58 | 80 | 210; update(station, { width, ...(width === 210 ? { mode: 'driver', cut: false } : {}) }); }}>
          <option value={80}>80 mm thermal</option><option value={58}>58 mm thermal</option><option value={210}>A4 (testing)</option>
        </select></label>
        <label className="block text-xs font-semibold">Method<select className="mt-1 w-full border rounded p-2 text-sm" value={config[station].mode} onChange={e => update(station, { mode: e.target.value as 'driver' | 'raw' })}>
          <option value="driver">Windows driver</option><option value="raw" disabled={config[station].width === 210}>Raw ESC/POS (compatible printers)</option>
        </select></label>
        <label className="flex gap-2 text-xs"><input type="checkbox" checked={config[station].cut} disabled={config[station].mode !== 'raw'} onChange={e => update(station, { cut: e.target.checked })} />Compatible cutter installed</label>
        <button className="secondary-action" disabled={busy || dirty || !config[station].name} onClick={() => void action(() => test(station))}>Print test ticket</button>
      </div>)}</div>
      <button className="primary-action" disabled={busy} onClick={() => void action(async () => { await printerApi('/config', 'PUT', config); setDirty(false); setMessage('Printer assignments saved on this Windows terminal.'); })}>Save printer assignments</button>
      {dirty && <p className="text-xs text-amber-700">Save changes before testing.</p>}
    </>}
    <p className="text-xs text-slate-600">Use Kitchen Routing to assign food categories to Kitchen 1 or Kitchen 2. An empty kitchen receives no job.</p>
    <h4 className="font-bold">Print history</h4>
    <p className="text-xs text-slate-600">Submitted means Windows accepted the job, not confirmed paper output. Inspect the Windows queue before retrying.</p>
    <div className="overflow-auto max-h-96"><table className="w-full text-xs text-left"><thead><tr><th className="p-2">Order / ticket</th><th>Printer</th><th>Status</th><th>Action</th></tr></thead><tbody>{jobs.map(j => <tr key={j.id} className="border-t">
      <td className="p-2">{j.orderNumber} / {j.kind}<details><summary>Details</summary><pre className="whitespace-pre-wrap">{j.text}</pre>{j.error || j.detail}</details></td>
      <td className="p-2">{j.target.name || 'Unassigned'}</td><td className="p-2">{j.status}</td>
      <td className="p-2"><button className="secondary-action" disabled={busy} onClick={() => void action(async () => { setMessage(JSON.stringify(await printerApi('/queue?name=' + encodeURIComponent(j.target.name)), null, 2)); })}>Queue</button>
        {['failed', 'uncertain'].includes(j.status) && <button className="secondary-action" disabled={busy} onClick={() => {
          if (window.confirm('Check paper and cancel stale Windows queue entries first. A retry may duplicate a ticket. Continue?')) void action(async () => { await printerApi('/jobs/' + j.id + '/retry', 'POST', { acknowledgeDuplicateRisk: true }); await refresh(); });
        }}>Retry</button>}
      </td>
    </tr>)}</tbody></table></div>
  </section>;
}
