import { scanner, stopBarcodeScanner } from '../scanner';
import { closeModal, openModal, toast } from '../ui';

declare const BarcodeDetector: {
  new (options: { formats: string[] }): { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> };
  getSupportedFormats(): Promise<string[]>;
};

export async function openBarcodeScanner(targetId: string) {
  if (!navigator.mediaDevices?.getUserMedia || !('BarcodeDetector' in window))
    return toast('Browser ini belum mendukung pemindaian barcode kamera. Gunakan pencarian SKU/barcode.');
  try {
    const supported = await BarcodeDetector.getSupportedFormats();
    const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'].filter(x => supported.includes(x));
    if (!formats.length) return toast('Format barcode belum didukung browser ini.');
    const detector = new BarcodeDetector({ formats });
    scanner.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    openModal('Pindai barcode', <>
      <video id="barcodeVideo" autoPlay muted playsInline style={{ width: '100%', borderRadius: 14, background: '#111', maxHeight: '48vh', objectFit: 'cover' }} />
      <p className="tool-note">Arahkan kamera ke barcode produk. Pastikan izin kamera diberikan.</p>
      <button className="secondary" style={{ width: '100%' }} onClick={closeModal}>Tutup pemindai</button>
    </>);
    const video = document.getElementById('barcodeVideo') as HTMLVideoElement;
    video.srcObject = scanner.stream;
    await video.play();
    const scan = async () => {
      if (!scanner.stream || !video.isConnected) return;
      try {
        const codes = await detector.detect(video);
        if (codes.length) {
          const code = codes[0].rawValue;
          stopBarcodeScanner(); closeModal();
          const target = document.getElementById(targetId) as HTMLInputElement | null;
          if (target) {
            // Use the native setter so React sees the change.
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(target, code);
            target.dispatchEvent(new Event('input', { bubbles: true }));
            toast('Barcode ditemukan: ' + code);
          }
          return;
        }
      } catch { /* a frame that cannot be decoded is skipped */ }
      scanner.frame = requestAnimationFrame(scan);
    };
    scanner.frame = requestAnimationFrame(scan);
  } catch {
    stopBarcodeScanner();
    toast('Kamera tidak dapat dibuka. Periksa izin kamera dan gunakan HTTPS atau browser yang mendukung kamera.');
  }
}
