import { AppSettings, Order } from '../types/pos';

export type PrintEvent = 'initial' | 'settlement' | 'receipt-copy' | 'kot-copy';
export type Destination = 'customer' | 'kitchen_1' | 'kitchen_2';
export type PrintTarget = { name: string; width: 58 | 80 | 210; mode: 'driver' | 'raw'; cut: boolean };
export type LocalPrintConfig = Record<Destination, PrintTarget>;
export type PrintJob = { id: string; kind: Destination; orderNumber?: string; status: string; error?: string; detail?: string; target: PrintTarget; text: string; attempts: unknown[]; createdAt: string };
const service = ((import.meta as {env?: Record<string, string>}).env?.VITE_PRINT_SERVICE_URL || 'http://127.0.0.1:3010/api').replace(/\/$/, '');
export async function printerApi<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(service + path, { method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error('Local printer service unavailable. Start npm run dev:print on the cashier terminal, then recover saved requests in Printer Settings.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Printer request failed.');
  return data as T;
}
type Request = { key: string; event: PrintEvent; acknowledgeReprint: boolean; order: Order; general: AppSettings['general'] };
const outboxKey = 'shalom-print-outbox-v1';
function outbox(): Request[] { return JSON.parse(localStorage.getItem(outboxKey) || '[]'); }
function save(requests: Request[]) { localStorage.setItem(outboxKey, JSON.stringify(requests)); }
export async function printOrder(order: Order, settings: AppSettings, event: PrintEvent, acknowledgeReprint = false) {
  const key = event.endsWith('copy') ? order.id + ':' + event + ':' + crypto.randomUUID() : order.id + ':' + event;
  const previous = outbox(), existing = previous.find(r => r.key === key);
  const request = existing || {
    key, event, acknowledgeReprint,
    order: { ...order, items: order.items.map(item => ({ ...item, kitchenTarget: item.kitchenTarget || settings.kitchenRouting[item.menuItem.categoryId] || item.menuItem.kitchen })) },
    general: { ...settings.general, address: !settings.general.address || settings.general.address.includes('No. 320, Galle Road') ? 'Gothatuwa New Town Junction, Sri Lanka' : settings.general.address },
  };
  if (!existing) save([...previous, request]);
  const result = await printerApi<{ jobs: PrintJob[] }>('/print', 'POST', request);
  save(outbox().filter(r => r.key !== key));
  return result;
}
export async function recoverPrintRequests() {
  const requests = outbox();
  for (const request of requests) {
    await printerApi('/print', 'POST', request);
    save(outbox().filter(r => r.key !== request.key));
  }
  return requests.length;
}
