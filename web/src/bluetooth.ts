// Prints straight from the browser. Classic (SPP) printers go through Web Serial, BLE printers through Web Bluetooth.
import { toast } from './ui';

type Send = (bytes: Uint8Array) => Promise<void>;
const BLE_SERVICES = ['000018f0-0000-1000-8000-00805f9b34fb', '0000ff00-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', 'e7810a71-73ae-499d-8c15-faa9aef0c3f2'];

let send: Send | null = null, preferBle = false, busy = false;

async function connectSerial(serial: any): Promise<Send> {
  const port = (await serial.getPorts())[0] ?? await serial.requestPort();
  return async bytes => {
    await port.open({ baudRate: 9600 });
    try {
      const writer = port.writable.getWriter();
      await writer.write(bytes);
      await writer.close();
    } finally { await port.close(); }
  };
}

async function connectBle(bluetooth: any): Promise<Send> {
  const device = await bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BLE_SERVICES });
  return async bytes => {
    const gatt = device.gatt.connected ? device.gatt : await device.gatt.connect();
    for (const service of await gatt.getPrimaryServices()) {
      const out = (await service.getCharacteristics()).find((c: any) => c.properties.write || c.properties.writeWithoutResponse);
      if (!out) continue;
      // 20 bytes fits every printer's packet size.
      for (let i = 0; i < bytes.length; i += 20) {
        const part = bytes.slice(i, i + 20);
        if (out.properties.write) await out.writeValueWithResponse(part);
        else { await out.writeValueWithoutResponse(part); await new Promise(r => setTimeout(r, 20)); }
      }
      return;
    }
    throw new Error('no writable characteristic');
  };
}

export async function printBluetooth(data: string) {
  if (busy) return;
  const { serial, bluetooth } = navigator as any;
  if (!serial && !bluetooth) return toast('Browser ini belum mendukung Bluetooth. Pakai Chrome atau RawBT.');
  busy = true;
  try {
    send ??= serial && !(preferBle && bluetooth) ? await connectSerial(serial) : await connectBle(bluetooth);
    await send(Uint8Array.from(data, c => c.charCodeAt(0)));
    toast('Struk dikirim ke printer');
  } catch {
    send = null;
    preferBle = !preferBle; // the next tap searches the other kind of printer
    toast('Printer belum tersambung. Nyalakan printer, lalu ketuk Print lagi.');
  } finally { busy = false; }
}
